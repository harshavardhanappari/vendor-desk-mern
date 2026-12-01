import { Router } from "express";
import multer from "multer";
import { extractFromFile, kindOf } from "../lib/gemini.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 4 * 1024 * 1024 } });
const router = Router();

router.post("/", upload.array("files", 5), async (req, res) => {
  if (!process.env.GEMINI_API_KEY)
    return res.status(503).json({ error: "GEMINI_API_KEY is not set. Use the form or a sample scenario instead." });
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: "No files uploaded." });

  const settled = await Promise.allSettled(files.map(extractFromFile));
  const results = settled.map((s, i) => ({
    name: files[i].originalname,
    ok: s.status === "fulfilled",
    error: s.status === "rejected" ? String(s.reason?.message ?? s.reason) : undefined,
    data: s.status === "fulfilled" ? s.value : {},
  }));
  const good = results.filter((r) => r.ok).map((r) => ({ ...r.data, _kind: kindOf(r.data) }));
  if (!good.length) return res.status(502).json({ error: results[0]?.error || "Could not read the files." });

  const of = (k) => good.find((r) => r._kind === k);
  const first = (key) => good.map((r) => r[key]).find(Boolean) || "";
  const inc = of("incorporation_certificate"), tax = of("tax_certificate"), bank = of("bank_letter");

  const submission = {
    legalName: inc?.nameOnDocument || tax?.nameOnDocument || first("nameOnDocument"),
    country: first("country").toUpperCase().slice(0, 2),
    taxId: tax?.taxId || first("taxId"),
    contactEmail: first("contactEmail"),
    bankAccountHolder: bank?.bankAccountHolder || first("bankAccountHolder") || bank?.nameOnDocument || "",
    bankAccountNumber: bank?.bankAccountNumber || first("bankAccountNumber"),
    bankCode: bank?.bankCode || first("bankCode"),
    documents: good.filter((r) => r._kind).map((r) => ({ type: r._kind, nameOnDocument: r.nameOnDocument })),
  };
  res.json({ submission, files: results.map(({ name, ok, error }) => ({ name, ok, error })) });
});

// multer errors (file too large, too many files) come back as clean JSON
router.use((err, _req, res, _next) => {
  const msg = err.code === "LIMIT_FILE_SIZE" ? "Each file must be under 4 MB."
    : err.code === "LIMIT_UNEXPECTED_FILE" ? "Upload at most 5 files." : err.message;
  res.status(400).json({ error: msg });
});

export default router;
