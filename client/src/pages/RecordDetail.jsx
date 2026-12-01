import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { Badge, EmailCard, StageCard } from "../components/ui.jsx";
import ReviewActions from "../components/ReviewActions.jsx";

export default function RecordDetail() {
  const { id } = useParams();
  const [run, setRun] = useState(null);
  const [error, setError] = useState("");

  const load = () => api.run(id).then(setRun).catch((e) => setError(e.message));
  useEffect(() => { setRun(null); load(); }, [id]);

  if (error) return <><p className="err">{error}</p><Link to="/">← Back to records</Link></>;
  if (!run) return <p className="muted">Loading record…</p>;

  return (
    <>
      <p className="crumb"><Link to="/">← Back to records</Link></p>
      <div className={`verdict ${run.status}`}>
        <div className="verdict-top"><h3>{run.vendor}</h3><Badge d={run.status} /></div>
        <p>{run.summary}</p>
        <p className="muted small">{new Date(run.createdAt).toLocaleString()}</p>
        {run.override && <p className="small strong">Manual decision on {new Date(run.override.at).toLocaleString()}. The automated result was pending.</p>}
        {(run.parent || run.children.length > 0) && (
          <div className="links">
            {run.parent && <Link to={`/records/${run.parent.id}`}>↩ Resubmission of an earlier attempt ({run.parent.status})</Link>}
            {run.children.map((c) => <Link key={c.id} to={`/records/${c.id}`}>↪ Later attempt ({c.status})</Link>)}
          </div>
        )}
      </div>

      {run.status === "pending" && <ReviewActions id={run.id} onDecided={() => load()} />}

      <div className="detail-grid">
        <div>{run.stages.map((s) => <StageCard key={s.stage} s={s} />)}</div>
        <div>
          <EmailCard e={run.email} />
          <div className="card"><h3>Original submission</h3><pre className="code">{JSON.stringify(run.submission, null, 2)}</pre></div>
        </div>
      </div>
    </>
  );
}
