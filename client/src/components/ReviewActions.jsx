import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";

export default function ReviewActions({ id, onDecided }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go(action) {
    if (!note.trim()) { setErr("Add a short note for the audit trail."); return; }
    setBusy(true); setErr("");
    try { onDecided(await api.review(id, action, note)); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div className="card decision">
      <h3>A person needs to decide</h3>
      <p className="muted">Approve or reject now, or send the vendor's reply back through the checks.</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this decision? (required, saved to the audit trail)" aria-label="Review note" />
      <div className="row">
        <button className="btn good" disabled={busy} onClick={() => go("approved")}>{busy ? "Saving…" : "Approve vendor"}</button>
        <button className="btn danger" disabled={busy} onClick={() => go("rejected")}>Reject vendor</button>
        <Link to={`/review?from=${id}`} className="btn ghost">Resubmit with fixes</Link>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}
