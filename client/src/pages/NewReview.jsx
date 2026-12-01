import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, streamRun } from "../api.js";
import { Badge, EmailCard, Rail, StageCard } from "../components/ui.jsx";
import ReviewActions from "../components/ReviewActions.jsx";

const STAGES = ["Completeness", "Format validation", "Cross-reference", "Risk screening"];
const DOCS = [["incorporation_certificate", "Certificate of incorporation"], ["tax_certificate", "Tax registration certificate"], ["bank_letter", "Bank letter or cancelled cheque"]];
const COUNTRIES = ["IN", "US", "GB", "DE"];
const EMPTY = { legalName: "", country: "IN", taxId: "", contactEmail: "", bankAccountHolder: "", bankAccountNumber: "", bankCode: "", documents: [] };

export default function NewReview() {
  const [params] = useSearchParams();
  const fromId = params.get("from") || undefined;

  const [sub, setSub] = useState(EMPTY);
  const [samples, setSamples] = useState([]);
  const [mode, setMode] = useState("form");
  const [json, setJson] = useState("");
  const [done, setDone] = useState([]);
  const [active, setActive] = useState(null);
  const [final, setFinal] = useState(null);
  const [running, setRunning] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { api.samples().then(setSamples).catch(() => {}); }, []);
  useEffect(() => {
    if (!fromId) return;
    api.run(fromId).then((r) => load(r.submission)).catch((e) => setError(e.message));
  }, [fromId]);

  const set = (k, v) => setSub((s) => ({ ...s, [k]: v }));
  const load = (d) => { const n = { ...EMPTY, ...d, documents: d.documents ?? [] }; setSub(n); setJson(JSON.stringify(n, null, 2)); };
  const docOf = (t) => sub.documents.find((d) => d.type === t);
  const toggleDoc = (t) => setSub((s) => ({ ...s, documents: s.documents.some((d) => d.type === t) ? s.documents.filter((d) => d.type !== t) : [...s.documents, { type: t, nameOnDocument: s.legalName }] }));
  const nameDoc = (t, v) => setSub((s) => ({ ...s, documents: s.documents.map((d) => (d.type === t ? { ...d, nameOnDocument: v } : d)) }));

  function switchMode(m) {
    setError("");
    if (m === "json") { setJson(JSON.stringify(sub, null, 2)); setMode("json"); return; }
    try { const p = JSON.parse(json); setSub({ ...EMPTY, ...p, documents: p.documents ?? [] }); setMode("form"); }
    catch { setError("Fix the JSON before switching back to the form."); }
  }

  async function onFiles(files) {
    if (!files?.length) return;
    setExtracting(true); setNote(""); setError("");
    try {
      const j = await api.extract(files);
      load(j.submission);
      const s = j.submission;
      if (![s.legalName, s.taxId, s.bankAccountHolder, s.bankAccountNumber].filter(Boolean).length) {
        setError("The documents were read, but no vendor details were found. Check that the files are legible, or fill in the form.");
      } else {
        const bad = j.files.filter((f) => !f.ok).length;
        setNote(`Read ${j.files.length - bad} of ${j.files.length} files. Check the fields, then run the review.`);
      }
    } catch (e) {
      setError(e.message);
    }
    setExtracting(false);
  }

  async function run() {
    setDone([]); setFinal(null); setError("");
    let payload = sub;
    if (mode === "json") { try { payload = JSON.parse(json); } catch { setError("The submission is not valid JSON. Check for a missing comma or quote."); return; } }
    setRunning(true);
    try {
      await streamRun(payload, fromId, (e) => {
        if (e.type === "start") setActive(e.stage);
        else if (e.type === "stage") setDone((d) => [...d, e]);
        else if (e.type === "done") setFinal(e);
        else if (e.type === "error") setError(e.message);
      });
    } catch (e) { setError(e.message); }
    setActive(null); setRunning(false);
  }

  const idle = !done.length && !active && !final;

  return (
    <>
      <div className="page-head">
        <div><h1>New review</h1><p className="muted">Upload documents or enter details, then watch each check run.</p></div>
      </div>

      <div className="review-grid">
        <section className="run-col">
          <Rail names={STAGES} done={done} active={active} />
          {idle && <div className="card empty-run"><h3>Nothing running yet</h3><p className="muted">Results appear here, stage by stage, once you start a review.</p></div>}
          {done.map((s) => <StageCard key={s.stage} s={s} />)}
          {active && <div className="running"><span className="spin" />Running {active.toLowerCase()}…</div>}
          {final && (
            <>
              <div className={`verdict ${final.decision}`}>
                <div className="verdict-top"><h3>Decision</h3><Badge d={final.decision} /></div>
                <p>{final.summary}</p>
                <Link to={`/records/${final.id}`}>Open the saved record →</Link>
              </div>
              {final.decision === "pending" && (
                <ReviewActions id={final.id} onDecided={(d) => setFinal((f) => ({ ...f, decision: d.status, summary: d.summary, email: d.email }))} />
              )}
              <EmailCard e={final.email} />
            </>
          )}
        </section>

        <aside className="intake card">
          <label className="drop">
            <input type="file" hidden multiple accept="application/pdf,image/png,image/jpeg" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
            {extracting ? <strong>Reading documents with Gemini…</strong> : <><strong>Upload documents</strong><span>PDF or image, up to 5 files. The form fills itself.</span></>}
          </label>
          {note && <div className="notice">{note}</div>}
          {fromId && <div className="notice info">Resubmission: the earlier details are loaded. Fix them and run again.</div>}

          <h4>Try a scenario</h4>
          <div className="scenarios">
            {samples.map((s) => (
              <button key={s.label} className={`scn ${s.expect}`} onClick={() => load(s.data)} title={`Expected outcome: ${s.expect}`}>
                <i />{s.label}
              </button>
            ))}
          </div>

          <div className="tabs">
            <button className={mode === "form" ? "on" : ""} onClick={() => switchMode("form")}>Form</button>
            <button className={mode === "json" ? "on" : ""} onClick={() => switchMode("json")}>JSON</button>
          </div>

          {mode === "json" ? (
            <textarea className="json" value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} aria-label="Vendor submission JSON" />
          ) : (
            <div className="form">
              <div className="field full"><label>Legal name</label><input value={sub.legalName} onChange={(e) => set("legalName", e.target.value)} /></div>
              <div className="field"><label>Country</label>
                <select value={sub.country} onChange={(e) => set("country", e.target.value)}>
                  {COUNTRIES.map((c) => <option key={c}>{c}</option>)}
                  {sub.country && !COUNTRIES.includes(sub.country) && <option>{sub.country}</option>}
                </select>
              </div>
              <div className="field"><label>Tax ID</label><input value={sub.taxId} onChange={(e) => set("taxId", e.target.value)} /></div>
              <div className="field full"><label>Contact email</label><input type="email" value={sub.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} /></div>
              <div className="field full"><label>Bank account holder</label><input value={sub.bankAccountHolder} onChange={(e) => set("bankAccountHolder", e.target.value)} /></div>
              <div className="field"><label>Account number or IBAN</label><input value={sub.bankAccountNumber} onChange={(e) => set("bankAccountNumber", e.target.value)} /></div>
              <div className="field"><label>IFSC or routing number</label><input value={sub.bankCode ?? ""} onChange={(e) => set("bankCode", e.target.value)} /></div>
              <div className="field full"><label>Documents attached, with the name printed on each</label>
                {DOCS.map(([t, label]) => (
                  <div key={t} className="docrow">
                    <input type="checkbox" checked={!!docOf(t)} onChange={() => toggleDoc(t)} aria-label={label} />
                    {docOf(t)
                      ? <input value={docOf(t).nameOnDocument ?? ""} onChange={(e) => nameDoc(t, e.target.value)} placeholder={label} aria-label={`${label} name`} />
                      : <span className="muted">{label}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <button className="btn wide" onClick={run} disabled={running || extracting}>{running ? "Reviewing…" : "Run review"}</button>
          {error && <p className="err">{error}</p>}
        </aside>
      </div>
    </>
  );
}
