// Pure rule engine. No database imports here: duplicate lookups are injected via ctx,
// which keeps every rule easy to unit test.

export const REQUIRED_DOCS = {
  incorporation_certificate: "certificate of incorporation",
  tax_certificate: "tax registration certificate",
  bank_letter: "bank letter or cancelled cheque",
};

export const TAX = {
  IN: { name: "GSTIN", re: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, example: "27AAPFU0939F1ZV" },
  US: { name: "EIN", re: /^\d{2}-\d{7}$/, example: "12-3456789" },
  GB: { name: "VAT number", re: /^GB\d{9}$/, example: "GB123456789" },
  DE: { name: "VAT ID", re: /^DE\d{9}$/, example: "DE123456789" },
};

export const STAGE_NAMES = ["Completeness", "Format validation", "Cross-reference", "Risk screening"];

const SANCTIONED = ["black orchid trading", "volkov global exports"];
const FREE_MAIL = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "proton.me"];
const SUFFIX = /\b(private|pvt|limited|ltd|llc|inc|incorporated|corp|corporation|co|company|gmbh|plc|llp)\b/g;

export const norm = (s) =>
  (s || "").toLowerCase().replace(/[.,&]/g, " ").replace(SUFFIX, "").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function similarity(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  return 1 - lev(x, y) / Math.max(x.length, y.length);
}

function ibanOk(s) {
  const t = (s || "").replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(t)) return false;
  const n = (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of n) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1;
}

const ck = (id, label, status, detail, ask) => ({ id, label, status, detail, ask });

function nameCheck(id, label, a, b, what) {
  const s = similarity(a, b), pct = Math.round(s * 100);
  if (s >= 0.92) return ck(id, label, "pass", `"${a}" matches "${b}" after ignoring legal suffixes (${pct}% similar).`);
  if (s >= 0.75)
    return ck(id, label, "warn", `"${a}" is close to "${b}" but not identical (${pct}%).`,
      `Please confirm that "${a}" and "${b}" are the same legal entity.`);
  return ck(id, label, "fail", `"${a}" does not match "${b}" (${pct}%). Possible wrong account or fraud risk.`,
    `The ${what} shows "${a}", which differs from your legal name "${b}". Provide a bank letter in the company's name, or documents explaining the relationship.`);
}

export const PIPELINE = [
  {
    name: "Completeness",
    run: async (s) => {
      const out = [];
      const fields = [["legalName", "legal name"], ["country", "country"], ["taxId", "tax ID"],
        ["contactEmail", "contact email"], ["bankAccountHolder", "bank account holder"], ["bankAccountNumber", "bank account number"]];
      const missing = fields.filter(([k]) => !String(s[k] ?? "").trim());
      out.push(missing.length
        ? ck("fields", "Required fields", "fail", `Missing: ${missing.map((m) => m[1]).join(", ")}.`, `Please provide your ${missing.map((m) => m[1]).join(", ")}.`)
        : ck("fields", "Required fields", "pass", "All required fields are present."));
      const have = new Set((s.documents || []).map((d) => d.type));
      const noDocs = Object.keys(REQUIRED_DOCS).filter((d) => !have.has(d));
      out.push(noDocs.length
        ? ck("docs", "Required documents", "fail", `Missing: ${noDocs.map((d) => REQUIRED_DOCS[d]).join(", ")}.`, `Please upload your ${noDocs.map((d) => REQUIRED_DOCS[d]).join(" and ")}.`)
        : ck("docs", "Required documents", "pass", "Incorporation, tax and bank documents are all attached."));
      return out;
    },
  },
  {
    name: "Format validation",
    run: async (s) => {
      const out = [], c = (s.country || "").toUpperCase(), rule = TAX[c];
      if (!rule)
        out.push(ck("country", "Supported country", "warn", `No validation rules for "${s.country}". Manual review needed.`, "Our team will review your country manually."));
      if (rule && s.taxId)
        out.push(rule.re.test(s.taxId)
          ? ck("tax", "Tax ID format", "pass", `${s.taxId} is a valid ${rule.name} format for ${c}.`)
          : ck("tax", "Tax ID format", "fail", `"${s.taxId}" is not a valid ${rule.name} for ${c}.`, `Your tax ID isn't in the ${rule.name} format for ${c} (e.g. ${rule.example}). Please correct it.`));
      if (s.contactEmail)
        out.push(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.contactEmail)
          ? ck("email", "Email format", "pass", "Email address is well-formed.")
          : ck("email", "Email format", "fail", `"${s.contactEmail}" is not a valid email.`, "Please provide a valid contact email."));
      if (s.bankAccountNumber) {
        const a = s.bankAccountNumber, b = s.bankCode || "";
        let ok = true, why = "";
        if (c === "IN") { ok = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(b) && /^\d{9,18}$/.test(a); why = "an IFSC code and a 9 to 18 digit account number"; }
        else if (c === "US") { ok = /^\d{9}$/.test(b) && /^\d{4,17}$/.test(a); why = "a 9-digit routing number and an account number"; }
        else if (c === "GB" || c === "DE") { ok = ibanOk(a); why = "an IBAN with a valid checksum"; }
        out.push(ok
          ? ck("bank", "Bank details format", "pass", `Bank details are valid for ${c || "the declared country"}.`)
          : ck("bank", "Bank details format", "fail", `Bank details are invalid; ${c} needs ${why}.`, `Your bank details are invalid. For ${c} we need ${why}.`));
      }
      return out;
    },
  },
  {
    name: "Cross-reference",
    run: async (s) => {
      const out = [];
      if (s.legalName && s.bankAccountHolder)
        out.push(nameCheck("holder", "Bank account name vs legal name", s.bankAccountHolder, s.legalName, "bank account"));
      for (const d of s.documents || [])
        if (d.nameOnDocument && s.legalName)
          out.push(nameCheck(`doc-${d.type}`, `${REQUIRED_DOCS[d.type] ?? d.type} vs legal name`, d.nameOnDocument, s.legalName, REQUIRED_DOCS[d.type] ?? d.type));
      const c = (s.country || "").toUpperCase();
      if ((c === "GB" || c === "DE") && ibanOk(s.bankAccountNumber))
        out.push(s.bankAccountNumber.replace(/\s/g, "").toUpperCase().startsWith(c)
          ? ck("iban-country", "IBAN country vs declared country", "pass", `IBAN prefix matches ${c}.`)
          : ck("iban-country", "IBAN country vs declared country", "fail", `IBAN starts with ${s.bankAccountNumber.slice(0, 2)} but the vendor declared ${c}.`, "Your bank account is in a different country than your registered address. Please explain."));
      if (!out.length) out.push(ck("xref", "Cross-reference", "pass", "Nothing to cross-check yet."));
      return out;
    },
  },
  {
    name: "Risk screening",
    run: async (s, ctx) => {
      const out = [];
      const hit = SANCTIONED.find((n) => similarity(n, s.legalName) > 0.85 || similarity(n, s.bankAccountHolder) > 0.85);
      out.push(hit
        ? ck("sanctions", "Sanctions list", "block", `Name matches a sanctions-list entry ("${hit}"). Escalate to compliance.`)
        : ck("sanctions", "Sanctions list", "pass", "No match on the sanctions watchlist."));

      const dups = await ctx.findDuplicates(s.taxId, s.bankAccountNumber);
      const sameVendor = (v) => similarity(v, s.legalName) >= 0.92;
      const taxOther = dups.find((d) => d.by === "tax" && !sameVendor(d.vendor));
      const taxSelf = dups.find((d) => d.by === "tax" && sameVendor(d.vendor));
      const bankOther = dups.find((d) => d.by === "bank" && !sameVendor(d.vendor));
      const bankSelf = dups.find((d) => d.by === "bank" && sameVendor(d.vendor));

      if (taxOther)
        out.push(ck("dup-tax", "Duplicate tax ID", "block", `Tax ID is already registered to a different vendor, "${taxOther.vendor}".`));
      else if (taxSelf && taxSelf.account !== s.bankAccountNumber)
        out.push(ck("dup-tax", "Duplicate tax ID", "warn",
          `Tax ID is already on file for "${taxSelf.vendor}" (same vendor), but the bank account differs from the one on file. Bank-change requests are a common fraud pattern.`,
          "Your bank details differ from what we have on file. Please send a signed bank letter confirming the change."));
      else if (taxSelf)
        out.push(ck("dup-tax", "Duplicate tax ID", "pass", `Tax ID is already on file for "${taxSelf.vendor}" (same vendor). Treated as a re-check, not a duplicate.`));
      else out.push(ck("dup-tax", "Duplicate tax ID", "pass", "Tax ID is not registered to any existing vendor."));

      if (bankOther)
        out.push(ck("dup-bank", "Duplicate bank account", "block", `Bank account already belongs to a different vendor, "${bankOther.vendor}". Classic payment-diversion pattern.`));
      else if (bankSelf)
        out.push(ck("dup-bank", "Duplicate bank account", "pass", `Bank account is already on file for "${bankSelf.vendor}" (same vendor).`));
      else out.push(ck("dup-bank", "Duplicate bank account", "pass", "Bank account is not used by any existing vendor."));

      const dom = (s.contactEmail || "").split("@")[1]?.toLowerCase();
      if (dom && FREE_MAIL.includes(dom))
        out.push(ck("mail", "Business email domain", "warn", `${dom} is a free email provider.`, "Please use an email address on your company domain."));
      return out;
    },
  },
];

export function decide(stages) {
  const all = stages.flatMap((s) => s.checks);
  const blocks = all.filter((c) => c.status === "block");
  const open = all.filter((c) => c.status === "fail" || c.status === "warn");
  if (blocks.length) return { decision: "rejected", summary: `Rejected: ${blocks.map((b) => b.label.toLowerCase()).join(", ")}.` };
  if (open.length) return { decision: "pending", summary: `Pending: ${open.length} item(s) need vendor action.` };
  return { decision: "approved", summary: `Approved: all ${all.length} checks passed.` };
}

export function draftEmail(s, decision, stages) {
  const name = s.legalName || "there";
  if (decision === "approved")
    return { subject: `Welcome aboard, ${name}`, body: `Hi ${name},\n\nYour onboarding is complete and you are approved as a vendor. You can now receive purchase orders.\n\nProcurement Team` };
  if (decision === "rejected")
    return {
      subject: "Update on your vendor application",
      body: `Hi ${name},\n\nThank you for applying. We are unable to proceed with your application at this time.\n\nProcurement Team`,
      internal: "Escalated to compliance. Do not share the reason with the vendor.",
    };
  const asks = stages.flatMap((st) => st.checks).filter((c) => c.ask && c.status !== "pass").map((c, i) => `${i + 1}. ${c.ask}`);
  return {
    subject: `Action needed: vendor onboarding for ${name}`,
    body: `Hi ${name},\n\nThanks for your submission. Before we can approve it, we need the following:\n\n${asks.join("\n")}\n\nReply with the updates and we will re-review right away.\n\nProcurement Team`,
  };
}
