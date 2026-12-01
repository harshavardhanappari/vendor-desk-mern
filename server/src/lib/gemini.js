// Gemini document reader. Sends a PDF or image and gets back the fields we care about.

const API = "https://generativelanguage.googleapis.com/v1beta";

const PROMPT = `You read vendor onboarding documents. Return ONLY a JSON object with exactly these keys:
documentType ("incorporation_certificate" | "tax_certificate" | "bank_letter" | "other"),
nameOnDocument, country (2-letter code like IN, US, GB, DE if clear, else ""), taxId,
bankAccountHolder, bankAccountNumber (the IBAN if one is printed), bankCode (IFSC or routing number; "" for IBAN), contactEmail.
Use "" for anything not on the document. Copy values exactly as printed. Never correct, normalise or guess them.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const configured = () =>
  (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || "gemini-2.5-flash,gemini-2.5-flash-lite")
    .split(",").map((m) => m.trim()).filter(Boolean);

const clean = (o) => {
  const src = Array.isArray(o) ? o[0] : o;
  return Object.fromEntries(Object.entries(src ?? {}).map(([k, v]) => [k, String(v ?? "").trim()]));
};

// Tolerates "Tax Certificate", "tax_certificate", "GST registration" etc. and falls back to content.
export function kindOf(r) {
  const t = (r.documentType || "").toLowerCase();
  if (t.includes("incorp")) return "incorporation_certificate";
  if (t.includes("tax") || t.includes("gst") || t.includes("vat") || t.includes("regist")) return "tax_certificate";
  if (t.includes("bank") || t.includes("cheque") || t.includes("check")) return "bank_letter";
  if (r.bankAccountNumber) return "bank_letter";
  if (r.taxId) return "tax_certificate";
  return "";
}

// Errors that retrying or switching model cannot fix. They are shown to the user as-is.
class FatalGeminiError extends Error {}

function explain(status, text) {
  const t = String(text || "");
  if (status === 401 || status === 403 || /API key (not valid|expired)|API_KEY_INVALID|PERMISSION_DENIED/i.test(t))
    return new FatalGeminiError("Gemini rejected the API key. Check GEMINI_API_KEY in server/.env, make sure it is an AI Studio key, then restart the server.");
  return null;
}

// Asks Gemini which models this key can actually use, newest flash models first.
async function discoverModels(skip) {
  const res = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY } });
  if (!res.ok) return [];
  const j = await res.json();
  return (j.models ?? [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /flash/i.test(n) && !/(image|tts|live|audio|embedding|thinking|exp)/i.test(n) && !skip.includes(n))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .slice(0, 4);
}

async function tryModels(models, body, log) {
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await fetch(`${API}/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
          body,
        });
      } catch (e) {
        log.push(`${model}: network error (${e.cause?.code || e.message})`);
        break;
      }
      if (res.ok) {
        const j = await res.json();
        const parts = j.candidates?.[0]?.content?.parts ?? [];
        const text = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("").replace(/```json|```/g, "").trim();
        if (!text) { log.push(`${model}: empty reply (${j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || "unknown"})`); break; }
        try { return { data: clean(JSON.parse(text)), model }; }
        catch { log.push(`${model}: reply was not valid JSON`); break; }
      }
      const errText = (await res.text()).slice(0, 300);
      log.push(`${model}: HTTP ${res.status} ${errText}`);
      const fatal = explain(res.status, errText);
      if (fatal) throw fatal;
      if (res.status === 429 || res.status >= 500) { if (attempt === 0) { await sleep(1500); continue; } }
      break; // 404 (unknown model), 400 (bad request) or retries used up: try the next model
    }
  }
  return null;
}

export async function extractFromFile(file) {
  const data = file.buffer.toString("base64");
  const body = JSON.stringify({
    contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: file.mimetype || "application/pdf", data } }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0 },
  });
  const log = [];
  const tried = configured();
  let out = await tryModels(tried, body, log);
  if (!out) out = await tryModels(await discoverModels(tried), body, log); // configured names may be retired for this key
  if (out) { console.log(`[gemini] ${file.originalname} read with ${out.model}`); return out.data; }

  console.error(`[gemini] could not read ${file.originalname}:\n  ${log.join("\n  ")}`);
  const last = log[log.length - 1] || "no model could be reached";
  if (/HTTP 429/.test(log.join(" "))) throw new Error("Gemini quota or rate limit reached for this key. Wait a minute and try again, or use a different key.");
  throw new Error(`Gemini could not read this file. Last response: ${last}`);
}
