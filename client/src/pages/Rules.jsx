import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Badge } from "../components/ui.jsx";

const OUTCOMES = [
  ["approved", "Every check passes."],
  ["pending", "Something is missing, invalid or does not match. The vendor gets a list of what to fix, or a reviewer decides."],
  ["rejected", "A hard block: a sanctions match, or a tax ID or bank account that already belongs to another vendor."],
];

export default function Rules() {
  const [rules, setRules] = useState(null);
  useEffect(() => { api.rules().then(setRules).catch(() => setRules({ docs: [], tax: [] })); }, []);

  return (
    <>
      <div className="page-head"><div><h1>Rulebook</h1><p className="muted">Every rule the desk applies. The checks are plain code you can read; Gemini only reads documents.</p></div></div>

      <div className="cols3">
        {OUTCOMES.map(([d, t]) => <div key={d} className="card"><Badge d={d} /><p>{t}</p></div>)}
      </div>

      <h2>Name matching</h2>
      <p className="muted">Legal suffixes (Pvt, Private, Ltd, Limited, LLC, Inc, GmbH and similar) and punctuation are ignored first.</p>
      <div className="cols3">
        <div className="card"><b>92% or higher</b><p>Passes. "Northwind Components Pvt Ltd" matches "NORTHWIND COMPONENTS PRIVATE LIMITED".</p></div>
        <div className="card"><b>75% to 91%</b><p>Warning. The vendor is asked to confirm both names are the same entity.</p></div>
        <div className="card"><b>Below 75%</b><p>Fails. Treated as a possible wrong account or a fraud signal.</p></div>
      </div>

      <h2>Required documents</h2>
      <div className="card table-card"><table><tbody>
        {(rules?.docs || []).map((d) => <tr key={d}><td className="cap">{d}</td></tr>)}
      </tbody></table></div>

      <h2>Tax ID formats</h2>
      <div className="card table-card"><table>
        <thead><tr><th>Country</th><th>Type</th><th>Example</th></tr></thead>
        <tbody>{(rules?.tax || []).map((r) => <tr key={r.country}><td>{r.country}</td><td>{r.name}</td><td><code>{r.example}</code></td></tr>)}</tbody>
      </table></div>

      <h2>Risk screening</h2>
      <div className="card table-card"><table><tbody>
        <tr><td>Name matches a sanctions-list entry (above 85%)</td><td><Badge d="rejected" /></td></tr>
        <tr><td>Tax ID already registered to a different vendor</td><td><Badge d="rejected" /></td></tr>
        <tr><td>Bank account already used by a different vendor</td><td><Badge d="rejected" /></td></tr>
        <tr><td>Known vendor, but the bank account differs from the one on file</td><td><Badge d="pending" /></td></tr>
        <tr><td>Free email provider (Gmail, Yahoo and similar)</td><td><Badge d="pending" /></td></tr>
      </tbody></table></div>
    </>
  );
}
