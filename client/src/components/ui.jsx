export const ICON = { pass: "✓", warn: "!", fail: "✕", block: "⛔" };
const RANK = { pass: 0, warn: 1, fail: 2, block: 3 };
export const worst = (checks) => checks.reduce((w, c) => (RANK[c.status] > RANK[w] ? c.status : w), "pass");

export const Badge = ({ d }) => <span className={`badge ${d}`}>{d}</span>;

export function StageCard({ s }) {
  return (
    <section className={`stagecard ${worst(s.checks)}`}>
      <header><h3>{s.stage}</h3><small>{s.checks.length} checks · {s.ms} ms</small></header>
      {s.checks.map((c) => (
        <div key={c.id} className={`check ${c.status}`}>
          <span className="ico">{ICON[c.status]}</span>
          <div><strong>{c.label}</strong><p>{c.detail}</p></div>
        </div>
      ))}
    </section>
  );
}

// Vertical rail: one node per stage, filled in as the stream delivers results.
export function Rail({ names, done, active }) {
  return (
    <ol className="rail">
      {names.map((n, i) => {
        const r = done.find((d) => d.stage === n);
        const state = r ? worst(r.checks) : active === n ? "active" : "idle";
        return (
          <li key={n} className={state}>
            <span className="node">{r ? ICON[state] : i + 1}</span>
            <span className="rail-label">{n}</span>
          </li>
        );
      })}
    </ol>
  );
}

export const EmailCard = ({ e }) => (
  <div className="card email">
    <h3>Message drafted for the vendor</h3>
    <p className="subject">{e.subject}</p>
    <pre>{e.body}</pre>
    {e.internal && <p className="muted small">Internal note (never sent): {e.internal}</p>}
  </div>
);

export function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}
