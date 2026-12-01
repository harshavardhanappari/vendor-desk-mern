// Run with: npm test  (no database or API key needed)
import assert from "node:assert/strict";
import { PIPELINE, decide, draftEmail, similarity } from "./validate.js";
import { getSamples } from "./samples.js";

const MASTER = [{ vendor: "Globex Supplies Ltd", taxId: "07AAACG1234A1Z2", account: "123456789012" }];
const findDuplicates = async (taxId, account) => {
  const hits = [];
  for (const v of MASTER) {
    if (taxId && v.taxId === taxId) hits.push({ ...v, by: "tax" });
    if (account && v.account === account) hits.push({ ...v, by: "bank" });
  }
  return hits;
};

async function review(sub) {
  const stages = [];
  for (const st of PIPELINE) stages.push({ stage: st.name, checks: await st.run(sub, { findDuplicates }) });
  return { ...decide(stages), stages };
}

let failed = 0;
for (const s of getSamples()) {
  const r = await review(s.data);
  const ok = r.decision === s.expect;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${s.label.padEnd(28)} expected ${s.expect.padEnd(9)} got ${r.decision.padEnd(9)} ${r.summary}`);
}
assert.ok(similarity("Northwind Components Pvt Ltd", "NORTHWIND COMPONENTS PRIVATE LIMITED") >= 0.92);
assert.ok(draftEmail({ legalName: "X" }, "pending", (await review(getSamples()[1].data)).stages).body.includes("1."));
if (failed) { console.error(`\n${failed} scenario(s) failed`); process.exit(1); }
console.log("\nAll scenarios behave as expected.");
