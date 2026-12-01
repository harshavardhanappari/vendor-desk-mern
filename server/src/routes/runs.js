import { Router } from "express";
import mongoose from "mongoose";
import Run from "../models/Run.js";
import Vendor from "../models/Vendor.js";
import { PIPELINE, REQUIRED_DOCS, TAX, decide, draftEmail } from "../lib/validate.js";
import { getSamples } from "../lib/samples.js";

const router = Router();

async function findDuplicates(taxId, account) {
  const hits = [];
  const or = [];
  if (taxId) or.push({ taxId });
  if (account) or.push({ account });
  const master = or.length ? await Vendor.find({ $or: or }).lean() : [];
  const orRuns = [];
  if (taxId) orRuns.push({ taxId });
  if (account) orRuns.push({ bankAccount: account });
  const approved = orRuns.length ? await Run.find({ status: "approved", $or: orRuns }).lean() : [];
  const rows = [
    ...master.map((v) => ({ vendor: v.vendor, taxId: v.taxId, account: v.account })),
    ...approved.map((r) => ({ vendor: r.vendor, taxId: r.taxId, account: r.bankAccount })),
  ];
  for (const v of rows) {
    if (taxId && v.taxId === taxId) hits.push({ ...v, by: "tax" });
    if (account && v.account === account) hits.push({ ...v, by: "bank" });
  }
  return hits;
}

const shape = (r) => ({
  id: String(r._id), createdAt: r.createdAt, vendor: r.vendor, status: r.status, summary: r.summary,
  submission: r.submission, stages: r.stages, email: r.email,
  parentId: r.parentId ? String(r.parentId) : null, override: r.override || null,
});

const validId = (id) => mongoose.isValidObjectId(id);
// Express 4 does not catch rejected promises, so forward them to the error handler.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get("/samples", (_req, res) => res.json(getSamples()));

router.get("/rules", (_req, res) =>
  res.json({
    docs: Object.values(REQUIRED_DOCS),
    tax: Object.entries(TAX).map(([country, r]) => ({ country, name: r.name, example: r.example })),
  })
);

// Streams one JSON line per pipeline event so the UI can show each stage as it finishes.
router.post("/runs", async (req, res) => {
  const body = req.body ?? {};
  if (!body.submission || typeof body.submission !== "object") return res.status(400).json({ error: "Missing submission." });
  const sub = { documents: [], ...body.submission };
  const parentId = validId(body.parentId) ? body.parentId : null;

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-store");
  const send = (o) => res.write(JSON.stringify(o) + "\n");

  try {
    const stages = [];
    for (const st of PIPELINE) {
      send({ type: "start", stage: st.name });
      await new Promise((r) => setTimeout(r, 700)); // slow enough to watch during a demo
      const t = Date.now();
      const checks = await st.run(sub, { findDuplicates });
      stages.push({ stage: st.name, checks, ms: Date.now() - t });
      send({ type: "stage", ...stages[stages.length - 1] });
    }
    const { decision, summary } = decide(stages);
    const email = draftEmail(sub, decision, stages);
    const run = await Run.create({
      vendor: sub.legalName || "(unnamed)", country: sub.country || "", taxId: sub.taxId || "",
      bankAccount: sub.bankAccountNumber || "", status: decision, summary, submission: sub, stages, email, parentId,
    });
    send({ type: "done", id: String(run._id), decision, summary, email });
  } catch (e) {
    send({ type: "error", message: String(e.message || e) });
  }
  res.end();
});

router.get("/runs", ah(async (_req, res) => {
  const rows = await Run.find({}, "vendor country status summary override createdAt").sort({ createdAt: -1 }).limit(200).lean();
  res.json(rows.map((r) => ({
    id: String(r._id), vendor: r.vendor, country: r.country, status: r.status, summary: r.summary,
    reviewed: !!r.override, createdAt: r.createdAt,
  })));
}));

router.get("/runs/:id", ah(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Record not found." });
  const run = await Run.findById(req.params.id).lean();
  if (!run) return res.status(404).json({ error: "Record not found." });
  const parent = run.parentId ? await Run.findById(run.parentId, "vendor status").lean() : null;
  const children = await Run.find({ parentId: run._id }, "vendor status createdAt").sort({ createdAt: 1 }).lean();
  res.json({
    ...shape(run),
    parent: parent ? { id: String(parent._id), status: parent.status } : null,
    children: children.map((c) => ({ id: String(c._id), status: c.status })),
  });
}));

router.post("/runs/:id/review", ah(async (req, res) => {
  const { action, note } = req.body ?? {};
  if (action !== "approved" && action !== "rejected") return res.status(400).json({ error: "Invalid action." });
  const text = String(note ?? "").trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: "Add a short note for the audit trail." });
  if (!validId(req.params.id)) return res.status(404).json({ error: "Record not found." });

  const run = await Run.findById(req.params.id).lean();
  if (!run) return res.status(404).json({ error: "Record not found." });
  if (run.status !== "pending") return res.status(409).json({ error: "This review has already been decided." });

  const email = draftEmail(run.submission, action, run.stages);
  const summary = `${action === "approved" ? "Approved" : "Rejected"} by reviewer: ${text}`;
  const override = { from: "pending", to: action, note: text, at: new Date().toISOString() };
  // The status filter makes the update atomic: a second reviewer cannot overwrite the first.
  const updated = await Run.findOneAndUpdate(
    { _id: run._id, status: "pending" },
    { status: action, summary, override, email },
    { new: true }
  ).lean();
  if (!updated) return res.status(409).json({ error: "This review has already been decided." });
  res.json({ ok: true, status: action, summary, email });
}));

router.delete("/runs", ah(async (_req, res) => {
  await Run.deleteMany({});
  res.json({ ok: true });
}));

export default router;
