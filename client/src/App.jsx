import { NavLink, Route, Routes } from "react-router-dom";
import Dashboard from "./pages/Dashboard.jsx";
import NewReview from "./pages/NewReview.jsx";
import RecordDetail from "./pages/RecordDetail.jsx";
import Rules from "./pages/Rules.jsx";

const NAV = [
  ["/", "Records", "▤"],
  ["/review", "New review", "＋"],
  ["/rules", "Rulebook", "§"],
];

export default function App() {
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><span className="brand-mark">VD</span><div><b>Vendor Desk</b><small>Onboarding control</small></div></div>
        <nav>
          {NAV.map(([to, label, ico]) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "nav-item on" : "nav-item")}>
              <i>{ico}</i>{label}
            </NavLink>
          ))}
        </nav>
        <p className="side-note">Every decision is backed by a rule you can read, and every override carries a note.</p>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/review" element={<NewReview />} />
          <Route path="/records/:id" element={<RecordDetail />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="*" element={<p className="muted">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
