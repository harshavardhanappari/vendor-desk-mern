import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { Badge, ago } from "../components/ui.jsx";

const FILTERS = ["all", "approved", "pending", "rejected"];

function exportCsv(rows) {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = ["id,vendor,country,status,reason,created", ...rows.map((r) => [r.id, r.vendor, r.country, r.status, r.summary, r.createdAt].map(esc).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "vendor-reviews.csv";
  a.click();
}

export default function Dashboard() {
  const nav = useNavigate();
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [oldest, setOldest] = useState(false);

  const load = () => api.runs().then(setRuns).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const count = (s) => (runs || []).filter((r) => r.status === s).length;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const rows = (runs || []).filter((r) => (filter === "all" || r.status === filter) && (!t || `${r.vendor} ${r.country} ${r.summary}`.toLowerCase().includes(t)));
    return oldest ? [...rows].reverse() : rows;
  }, [runs, q, filter, oldest]);

  async function reset() {
    if (!window.confirm("Delete all review records?")) return;
    await api.reset();
    load();
  }

  if (error) return <p className="err">Could not load records: {error}. Is the API running?</p>;
  if (!runs) return <p className="muted">Loading records…</p>;

  const pct = (s) => (runs.length ? (count(s) / runs.length) * 100 : 0);

  return (
    <>
      <div className="page-head">
        <div><h1>Review records</h1><p className="muted">Every vendor submission, its status and the reason behind it.</p></div>
        <div className="row">
          <button className="btn ghost" onClick={reset} disabled={!runs.length}>Clear all</button>
          <Link to="/review" className="btn">New review</Link>
        </div>
      </div>

      <div className="kpis">
        {[["Total reviews", runs.length, "total"], ["Approved", count("approved"), "approved"], ["Pending", count("pending"), "pending"], ["Rejected", count("rejected"), "rejected"]].map(([k, v, c]) => (
          <div key={k} className={`kpi ${c}`}><span>{k}</span><b>{v}</b></div>
        ))}
      </div>

      <div className="card split-card">
        <div className="grow">
          <div className="split-top"><strong>Outcome mix</strong><span className="muted small">{runs.length ? `${Math.round(pct("approved"))}% approved` : "No reviews yet"}</span></div>
          <div className="bar" role="img" aria-label="Outcome split">
            <i style={{ width: `${pct("approved")}%`, background: "var(--ok)" }} />
            <i style={{ width: `${pct("pending")}%`, background: "var(--warn)" }} />
            <i style={{ width: `${pct("rejected")}%`, background: "var(--bad)" }} />
          </div>
        </div>
        {count("pending") > 0 && (
          <button className="attn" onClick={() => setFilter("pending")}><b>{count("pending")}</b> waiting for a decision</button>
        )}
      </div>

      <div className="toolbar">
        <input type="search" placeholder="Search vendor, country or reason…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search records" />
        <div className="seg">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f}<span>{f === "all" ? runs.length : count(f)}</span>
            </button>
          ))}
        </div>
        <button className="chip" onClick={() => setOldest((o) => !o)}>{oldest ? "Oldest first" : "Newest first"}</button>
        <button className="chip" onClick={() => exportCsv(shown)} disabled={!shown.length}>Export CSV</button>
      </div>

      <div className="card table-card">
        {shown.length === 0 ? (
          <div className="empty">
            <h3>{runs.length ? "No records match" : "No reviews yet"}</h3>
            <p className="muted">{runs.length ? "Try a different search or filter." : "Run your first review to see it here."}</p>
            {!runs.length && <Link to="/review" className="btn">Start a review</Link>}
          </div>
        ) : (
          <table>
            <thead><tr><th>Vendor</th><th>Country</th><th>Status</th><th>Reason</th><th>When</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} tabIndex={0} onClick={() => nav(`/records/${r.id}`)} onKeyDown={(e) => e.key === "Enter" && nav(`/records/${r.id}`)}>
                  <td><Link to={`/records/${r.id}`} onClick={(e) => e.stopPropagation()} className="vendor">{r.vendor}</Link>{r.reviewed && <em className="tag">manual</em>}</td>
                  <td>{r.country || "-"}</td>
                  <td><Badge d={r.status} /></td>
                  <td className="muted">{r.summary}</td>
                  <td className="muted nowrap" title={new Date(r.createdAt).toLocaleString()}>{ago(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
