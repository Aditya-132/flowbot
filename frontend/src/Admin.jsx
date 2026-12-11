import { useCallback, useEffect, useMemo, useState } from "react";
import { getToken, setToken } from "./api.js";
import "./admin.css";

const NAV = [
  ["overview", "◫", "Overview"],
  ["users", "♙", "Users"],
  ["deletions", "↶", "Deletion queue"],
  ["bots", "▦", "Bots"],
  ["billing", "₹", "Billing"],
  ["plans", "◇", "Plans & pricing"],
  ["usage", "⌁", "Usage & costs"],
  ["integrations", "⌘", "Integrations"],
  ["system", "⚙", "System health"],
  ["audit", "≡", "Audit log"],
];
const money = (v, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(v || 0));
const ZERO_DECIMAL = new Set(["BIF","CLP","DJF","GNF","JPY","KMF","KRW","MGA","PYG","RWF","UGX","VND","VUV","XAF","XOF","XPF"]);
const paymentsAmount = (minor, currency = "INR") => {
  const code = String(currency || "INR").toUpperCase();
  const major = ZERO_DECIMAL.has(code) ? Number(minor || 0) : Number(minor || 0) / 100;
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: code }).format(major); }
  catch { return String(major) + " " + code; }
};
const date = (v) => v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
const number = (v) => new Intl.NumberFormat("en-IN").format(Number(v || 0));

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: "Bearer " + token } : {}), ...(options.headers || {}) };
  const response = await fetch("/api/admin" + path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "Request failed (" + response.status + ")");
    error.status = response.status;
    error.code = payload.code;
    throw error;
  }
  return payload;
}
const send = (path, body, method = "POST") => request(path, { method, body: JSON.stringify(body) });

function Metric({ label, value, note, icon }) {
  return <div className="adm-metric"><div className="adm-metric-top"><span>{label}</span><b>{icon}</b></div><strong>{value}</strong><small>{note || "All time"}</small></div>;
}
function Pill({ children, tone = "neutral" }) { return <span className={"adm-pill " + tone}>{children}</span>; }
function SectionHead({ title, subtitle, action }) {
  return <div className="adm-section-head"><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</div>;
}
function Table({ columns, rows, empty = "No records found.", rowKey = "id" }) {
  return <div className="adm-table-wrap"><table className="adm-table"><thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead><tbody>
    {rows.length ? rows.map((row, i) => <tr key={row[rowKey] || i}>{columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : row[c.key] ?? "—"}</td>)}</tr>) : <tr><td colSpan={columns.length} className="adm-empty">{empty}</td></tr>}
  </tbody></table></div>;
}
function Loading() { return <div className="adm-loading"><span className="adm-spinner"/>Loading admin data…</div>; }

export default function AdminApp() {
  const [admin, setAdmin] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [section, setSection] = useState("overview");
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedUser, setSelectedUser] = useState(null);
  const [detail, setDetail] = useState(null);
  const [planChoice, setPlanChoice] = useState("free");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [durationDays, setDurationDays] = useState(30);
  const [actionBusy, setActionBusy] = useState(false);

  const checkAdmin = useCallback(async () => {
    if (!getToken()) { setAuthChecked(true); return; }
    try {
      const result = await request("/me");
      setAdmin(result.admin);
    } catch (e) {
      setAdmin(null);
      if (e.status === 401 || e.status === 403) setToken(null);
      setLoginError(e.message);
    } finally { setAuthChecked(true); }
  }, []);

  useEffect(() => { checkAdmin(); }, [checkAdmin]);

  const load = useCallback(async (target = section, q = search, pageOffset = offset) => {
    if (!admin) return;
    setLoading(true); setError("");
    try {
      let result;
      if (target === "overview") result = await request("/overview");
      else if (target === "users") result = await request("/users?q=" + encodeURIComponent(q) + "&limit=25&offset=" + pageOffset);
      else if (target === "deletions") result = await request("/deletion-queue?q=" + encodeURIComponent(q) + "&limit=25&offset=" + pageOffset);
      else if (target === "bots") result = await request("/bots?q=" + encodeURIComponent(q));
      else if (target === "plans") result = await request("/plans");
      else if (target === "billing") {
        const [subscriptions, payments] = await Promise.all([request("/subscriptions"), request("/payments")]);
        result = { ...subscriptions, ...payments };
      } else if (target === "usage") result = await request("/usage");
      else if (target === "integrations") result = await request("/integrations");
      else if (target === "system") result = await request("/system");
      else if (target === "audit") result = await request("/audit");
      setData((previous) => ({ ...previous, [target]: result || {} }));
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [admin, section, search, offset]);

  useEffect(() => { if (admin) load(section); }, [admin, section, load]);

  const openUser = async (user) => {
    setSelectedUser(user); setDetail(null);
    try {
      const result = await request("/users/" + encodeURIComponent(user.id));
      setDetail(result);
      const current = result.subscriptions.find((s) => s.status === "active" && new Date(s.ends_at).getTime() > Date.now());
      if (current) { setPlanChoice(current.plan_id); setBillingCycle(current.billing_cycle); }
      else setPlanChoice("free");
    } catch (e) { setError(e.message); }
  };

  const handleLogin = async (event) => {
    event.preventDefault(); setLoginBusy(true); setLoginError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Login failed.");
      setToken(payload.token);
      const result = await request("/me");
      setAdmin(result.admin);
      setLoginError("");
    } catch (e) { setToken(null); setAdmin(null); setLoginError(e.message); }
    finally { setLoginBusy(false); setAuthChecked(true); }
  };

  const cancelDeletion = async (user) => {
    if (!user || !window.confirm("Cancel scheduled deletion for " + user.email + "? Their account and previously active bots will be restored.")) return;
    setActionBusy(true);
    try {
      await send("/users/" + encodeURIComponent(user.id) + "/cancel-deletion", {});
      await load("deletions");
      await load("users");
      if (selectedUser?.id === user.id) await openUser({ ...user, status: "active" });
    } catch (e) { setError(e.message); }
    finally { setActionBusy(false); }
  };

  const changeUserStatus = async () => {
    if (!selectedUser || !detail) return;
    const next = detail.user.status === "suspended" ? "active" : "suspended";
    const reason = next === "suspended" ? window.prompt("Reason for suspension (optional):", "Policy violation") : "";
    if (next === "suspended" && reason === null) return;
    setActionBusy(true);
    try {
      await send("/users/" + encodeURIComponent(selectedUser.id) + "/status", { status: next, reason: reason || "" });
      await openUser(selectedUser); await load("users");
    } catch (e) { setError(e.message); }
    finally { setActionBusy(false); }
  };

  const assignPlan = async (event) => {
    event.preventDefault();
    if (!selectedUser) return;
    setActionBusy(true);
    try {
      await send("/users/" + encodeURIComponent(selectedUser.id) + "/plan", {
        planId: planChoice, billingCycle, durationDays: Number(durationDays), notes: "Assigned from owner admin panel",
      });
      await openUser(selectedUser); await load("users"); await load("overview");
    } catch (e) { setError(e.message); }
    finally { setActionBusy(false); }
  };

  const logout = async () => {
    try { await fetch("/api/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + getToken() } }); } catch {}
    setToken(null); setAdmin(null); setData({}); setLoginError("");
  };

  const title = NAV.find((item) => item[0] === section)?.[2] || "Overview";
  const plans = data.plans?.plans || [];
  const planOptions = plans.length ? plans : [
    { id: "free", name: "Free" }, { id: "starter", name: "Starter" }, { id: "growth", name: "Growth" }, { id: "pro", name: "Pro" },
  ];

  if (!authChecked) return <div className="adm-auth-shell"><Loading/></div>;
  if (!admin) return <div className="adm-login-shell">
    <div className="adm-login-card">
      <div className="adm-brand"><span className="adm-brand-mark">F</span><div><b>FlowBot</b><small>Owner Console</small></div></div>
      <div className="adm-login-icon">⌘</div>
      <h1>Admin sign in</h1><p>Sign in with your FlowBot owner account. Only allowlisted owner emails can enter this console.</p>
      <form onSubmit={handleLogin}>
        <label>Email<input type="email" autoComplete="username" required value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} placeholder="owner@example.com"/></label>
        <label>Password<input type="password" autoComplete="current-password" required value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} placeholder="Your FlowBot password"/></label>
        {loginError && <div className="adm-error">{loginError}</div>}
        <button className="adm-primary" disabled={loginBusy}>{loginBusy ? "Verifying…" : "Continue to Admin"} <span>→</span></button>
      </form>
      <small className="adm-login-foot">Protected by server-side owner email verification</small>
    </div>
  </div>;

  return <div className="adm-app">
    <aside className="adm-sidebar">
      <div className="adm-brand"><span className="adm-brand-mark">F</span><div><b>FlowBot</b><small>Admin Console</small></div></div>
      <div className="adm-nav-label">WORKSPACE</div>
      <nav>{NAV.map(([id, icon, label]) => <button key={id} className={section === id ? "active" : ""} onClick={() => { setSection(id); setError(""); setSearch(""); setOffset(0); }}><span>{icon}</span>{label}{section === id && <i/>}</button>)}</nav>
      <div className="adm-sidebar-bottom"><div className="adm-owner-avatar">{(admin.name || admin.email || "O").slice(0,1).toUpperCase()}</div><div className="adm-owner-meta"><b>{admin.name || "Owner"}</b><small>{admin.email}</small></div><button title="Sign out" onClick={logout}>↪</button></div>
    </aside>
    <main className="adm-main">
      <header className="adm-topbar"><div><span className="adm-breadcrumb">FlowBot /</span> <b>{title}</b></div><div className="adm-top-actions"><Pill tone="green">OWNER ACCESS</Pill><button className="adm-icon-btn" onClick={() => load(section)} title="Refresh">↻</button><a href="/app" className="adm-back-link">Open builder ↗</a></div></header>
      <div className="adm-content">
        {error && <div className="adm-error adm-banner">{error}<button onClick={() => setError("")}>×</button></div>}
        {loading && <div className="adm-loading-inline"><span className="adm-spinner"/>Refreshing data…</div>}

        {section === "overview" && <Overview data={data.overview || {}} onNavigate={setSection}/>}
        {section === "users" && <UsersView data={data.users || {}} search={search} setSearch={(v) => { setSearch(v); setOffset(0); }} onSearch={() => load("users", search, 0)} onOpen={openUser} onPage={(v) => { setOffset(v); load("users", search, v); }}/>} 
        {section === "deletions" && <DeletionQueueView data={data.deletions || {}} search={search} setSearch={(v) => { setSearch(v); setOffset(0); }} onSearch={() => load("deletions", search, 0)} onCancel={cancelDeletion} onPage={(v) => { setOffset(v); load("deletions", search, v); }}/>}
        {section === "bots" && <BotsView data={data.bots || {}} search={search} setSearch={setSearch} onSearch={() => load("bots", search, 0)}/>}
        {section === "billing" && <BillingView data={data} onRefresh={() => load("billing")}/>}
        {section === "plans" && <PlansView data={data.plans || {}} onSave={async (plan) => { await send("/plans/" + plan.id, plan, "PUT"); await load("plans"); }}/>}
        {section === "usage" && <UsageView data={data.usage || {}}/>}
        {section === "integrations" && <IntegrationsView data={data.integrations || {}}/>}
        {section === "system" && <SystemView data={data.system || {}}/>}
        {section === "audit" && <AuditView data={data.audit || {}}/>}
      </div>
    </main>
    {selectedUser && <div className="adm-drawer-backdrop" onClick={() => { setSelectedUser(null); setDetail(null); }}>
      <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="adm-drawer-head"><div><span>ACCOUNT DETAILS</span><h2>{detail?.user?.name || selectedUser.name || "User"}</h2></div><button onClick={() => { setSelectedUser(null); setDetail(null); }}>×</button></div>
        {!detail ? <Loading/> : <>
          <div className="adm-user-identity"><div className="adm-user-avatar">{(detail.user.name || detail.user.email).slice(0,1).toUpperCase()}</div><div><b>{detail.user.email}</b><small>{detail.user.country_code} {detail.user.phone}</small></div><Pill tone={detail.user.status === "suspended" ? "red" : "green"}>{detail.user.status}</Pill></div>
          <div className="adm-detail-grid"><div><small>BOTS</small><b>{detail.bots.length}</b></div><div><small>AI REQUEST DAYS</small><b>{detail.usage.length}</b></div><div><small>JOINED</small><b>{date(detail.user.created_at)}</b></div></div>
          <section className="adm-drawer-section"><h3>Assign a plan</h3><form className="adm-plan-form" onSubmit={assignPlan}>
            <label>Plan<select value={planChoice} onChange={(e) => setPlanChoice(e.target.value)}>{planOptions.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <div className="adm-form-row"><label>Billing<select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value)}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label><label>Duration (days)<input type="number" min="1" max="3650" value={durationDays} onChange={(e) => setDurationDays(e.target.value)}/></label></div>
            <button className="adm-primary" disabled={actionBusy}>Assign plan</button>
          </form></section>
          <section className="adm-drawer-section"><div className="adm-inline-head"><h3>Bot accounts</h3><b>{detail.bots.length}</b></div>{detail.bots.map((bot) => <div className="adm-mini-row" key={bot.id}><span>{bot.name}</span><Pill tone={bot.active ? "green" : "neutral"}>{bot.active ? "Active" : "Draft"}</Pill></div>)}</section>
          <section className="adm-drawer-section"><h3>Recent subscriptions</h3>{detail.subscriptions.length ? detail.subscriptions.map((s) => <div className="adm-mini-row" key={s.id}><span>{s.plan_name} · {s.billing_cycle}</span><small>{date(s.ends_at)}</small></div>) : <p className="adm-muted">No subscription history.</p>}</section>
          <section className="adm-drawer-section"><h3>Recent AI usage</h3>{detail.usage.slice(0,7).map((u) => <div className="adm-mini-row" key={String(u.usage_date)}><span>{date(u.usage_date)}</span><b>{number(u.request_count)} requests</b></div>)}</section>
          <button className={detail.user.status === "suspended" ? "adm-secondary" : "adm-danger"} disabled={actionBusy || detail.user.id === admin.id} onClick={changeUserStatus}>{detail.user.status === "suspended" ? "Restore account" : "Suspend account"}</button>
        </>}
      </aside>
    </div>}
  </div>;
}

function Overview({ data, onNavigate }) {
  const metrics = [
    ["Registered users", number(data.users_total), "+" + number(data.users_new_7d) + " in 7 days", "♙"],
    ["Bots created", number(data.bots_total), number(data.bots_active) + " active", "▦"],
    ["Customer sessions", number(data.conversations_30d), "Last 30 days", "◌"],
    ["AI requests", number(data.ai_requests_today), "Today · all accounts", "✧"],
    ["Active subscriptions", number(data.active_subscriptions), "Current manual assignments", "◇"],
    ["Estimated MRR", money(data.estimated_mrr), "Based on active plan assignments", "₹"],
    ["Customer payment volume", money(data.payment_volume_inr), number(data.paid_transactions_inr) + " successful non-test INR payments", "↗"],
    ["Suspended accounts", number(data.users_suspended), "Account access blocked", "⊘"],
  ];
  return <><SectionHead title="Platform overview" subtitle="A live snapshot of your FlowBot business and product activity." action={<span className="adm-live-dot">● LIVE DATABASE</span>}/><div className="adm-metrics-grid">{metrics.map((m) => <Metric key={m[0]} label={m[0]} value={m[1]} note={m[2]} icon={m[3]}/>)}</div>
    <div className="adm-overview-grid"><div className="adm-card"><div className="adm-card-head"><div><h3>Quick actions</h3><p>Jump into the most-used admin controls.</p></div></div><div className="adm-quick-actions"><button onClick={() => onNavigate("users")}><b>♙</b><span><strong>Manage users</strong><small>View, suspend or assign plans</small></span><i>→</i></button><button onClick={() => onNavigate("plans")}><b>◇</b><span><strong>Configure plans</strong><small>Edit plan prices and limits</small></span><i>→</i></button><button onClick={() => onNavigate("usage")}><b>⌁</b><span><strong>Inspect usage</strong><small>AI and automation activity</small></span><i>→</i></button><button onClick={() => onNavigate("integrations")}><b>⌘</b><span><strong>Integration status</strong><small>Sarvam, Sidekick, MCP and providers</small></span><i>→</i></button></div></div>
      <div className="adm-card adm-note-card"><div className="adm-card-head"><div><h3>Revenue definitions</h3><p>Keep platform revenue separate from provider charges.</p></div></div><div className="adm-note"><b>Estimated MRR</b><p>Calculated from active manually assigned plans. It is not collected subscription revenue until billing checkout and renewals are connected.</p></div><div className="adm-note"><b>Gateway payment volume</b><p>Sum of successful non-test customer payments recorded by bot payment blocks, converted from minor units. It is not FlowBot subscription revenue.</p></div></div></div>
  </>;
}

function UsersView({ data, search, setSearch, onSearch, onOpen, onPage }) {
  const columns = [
    { key: "user", label: "Account", render: (u) => <button className="adm-cell-user" onClick={() => onOpen(u)}><span className="adm-user-avatar small">{(u.name || u.email).slice(0,1).toUpperCase()}</span><span><b>{u.name || "—"}</b><small>{u.email}</small></span></button> },
    { key: "status", label: "Status", render: (u) => <Pill tone={u.status === "suspended" ? "red" : "green"}>{u.status}</Pill> },
    { key: "plan_name", label: "Plan" },
    { key: "bot_count", label: "Bots", render: (u) => number(u.bot_count) },
    { key: "ai_requests_today", label: "AI today", render: (u) => number(u.ai_requests_today) },
    { key: "created_at", label: "Joined", render: (u) => date(u.created_at) },
    { key: "action", label: "", render: (u) => <button className="adm-table-action" onClick={() => onOpen(u)}>View account →</button> },
  ];
  return <><SectionHead title="Users & accounts" subtitle={number(data.total)} action={<form className="adm-search" onSubmit={(e) => { e.preventDefault(); onSearch(); }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search email, name or phone"/><button>Search</button></form>}/><div className="adm-card"><Table columns={columns} rows={data.users || []} empty="No matching accounts yet."/></div><div className="adm-pagination"><span>Showing {data.users?.length || 0} of {number(data.total)} accounts</span><div><button disabled={!data.offset} onClick={() => onPage(Math.max(0, data.offset - data.limit))}>← Previous</button><button disabled={(data.offset || 0) + (data.limit || 25) >= (data.total || 0)} onClick={() => onPage((data.offset || 0) + (data.limit || 25))}>Next →</button></div></div></>;
}

function DeletionQueueView({ data, search, setSearch, onSearch, onCancel, onPage }) {
  const columns = [
    { key: "account", label: "Account", render: (u) => <span className="adm-strong-cell">{u.name || "—"}<small>{u.email}</small></span> },
    { key: "phone", label: "Phone", render: (u) => (u.country_code || "") + " " + (u.phone || "—") },
    { key: "bot_count", label: "Bots", render: (u) => number(u.bot_count) },
    { key: "deletion_requested_at", label: "Requested", render: (u) => date(u.deletion_requested_at) },
    { key: "scheduled_purge_at", label: "Permanent deletion", render: (u) => date(u.scheduled_purge_at) },
    { key: "days_remaining", label: "Days left", render: (u) => <Pill tone={Number(u.days_remaining) <= 3 ? "red" : "neutral"}>{number(u.days_remaining)} days</Pill> },
    { key: "action", label: "", render: (u) => <button className="adm-table-action" onClick={() => onCancel(u)}>Cancel deletion</button> },
  ];
  return <><SectionHead title="Scheduled account deletions" subtitle={number(data.total)} action={<form className="adm-search" onSubmit={(e) => { e.preventDefault(); onSearch(); }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search email, name or phone"/><button>Search</button></form>}/><div className="adm-info-banner">Only accounts still inside the 30-day recovery window appear here. Cancelling deletion restores the account and its previously active bots; the user can sign in again.</div><div className="adm-card"><Table columns={columns} rows={data.users || []} empty="No accounts are currently scheduled for deletion."/></div><div className="adm-pagination"><span>Showing {data.users?.length || 0} of {number(data.total)} scheduled accounts</span><div><button disabled={!data.offset} onClick={() => onPage(Math.max(0, data.offset - data.limit))}>← Previous</button><button disabled={(data.offset || 0) + (data.limit || 25) >= (data.total || 0)} onClick={() => onPage((data.offset || 0) + (data.limit || 25))}>Next →</button></div></div></>;
}

function BotsView({ data, search, setSearch, onSearch }) {
  const columns = [
    { key: "name", label: "Bot", render: (b) => <span className="adm-strong-cell">{b.name || "Untitled bot"}<small>{b.id}</small></span> },
    { key: "owner_email", label: "Owner" },
    { key: "provider", label: "Channel / provider", render: (b) => <Pill>{b.provider}</Pill> },
    { key: "active", label: "Status", render: (b) => <Pill tone={b.active ? "green" : "neutral"}>{b.active ? "Active" : "Draft"}</Pill> },
    { key: "blocks", label: "Blocks" },
    { key: "conversations", label: "Conversations", render: (b) => number(b.conversations) },
    { key: "updated_at", label: "Updated", render: (b) => date(b.updated_at) },
  ];
  return <><SectionHead title="Bot inventory" subtitle="All customer bots across the FlowBot platform." action={<form className="adm-search" onSubmit={(e) => { e.preventDefault(); onSearch(); }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bot or owner"/><button>Search</button></form>}/><div className="adm-card"><Table columns={columns} rows={data.bots || []}/></div></>;
}

function BillingView({ data }) {
  const subscriptions = data.subscriptions || [];
  const payments = data.payments || [];
  const subCols = [
    { key: "user_name", label: "Customer", render: (s) => <span className="adm-strong-cell">{s.user_name}<small>{s.email}</small></span> },
    { key: "plan_name", label: "Plan" }, { key: "billing_cycle", label: "Cycle" },
    { key: "status", label: "Status", render: (s) => <Pill tone={s.status === "active" ? "green" : "neutral"}>{s.status}</Pill> },
    { key: "ends_at", label: "Ends", render: (s) => date(s.ends_at) },
  ];
  const payCols = [
    { key: "owner_email", label: "Customer" }, { key: "bot_name", label: "Bot" }, { key: "provider", label: "Gateway" },
    { key: "amount", label: "Amount", render: (p) => paymentsAmount(p.amount, p.currency) },
    { key: "status", label: "Status", render: (p) => <Pill tone={p.status === "paid" ? "green" : p.status === "failed" ? "red" : "neutral"}>{p.status}</Pill> },
    { key: "is_test", label: "Mode", render: (p) => p.is_test ? <Pill>Test</Pill> : "Live" },
    { key: "created_at", label: "Created", render: (p) => date(p.created_at) },
  ];
  return <><SectionHead title="Billing & subscriptions" subtitle="Manual plan assignments and customer payment records."/><div className="adm-info-banner">Subscription assignments are currently admin-managed records. Customer checkout, automatic renewal and refunds are not enabled by this panel.</div><div className="adm-card"><div className="adm-card-head"><div><h3>Subscriptions</h3><p>Latest 200 subscription records.</p></div></div><Table columns={subCols} rows={subscriptions} empty="No subscription records yet."/></div><div className="adm-card adm-gap-top"><div className="adm-card-head"><div><h3>Payment transactions</h3><p>Customer payments created by bot Payment Gateway blocks. Test payments are labelled.</p></div></div><Table columns={payCols} rows={payments} empty="No payment transactions recorded yet."/></div></>;
}

function PlansView({ data, onSave }) {
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState("");
  const plans = data.plans || [];
  useEffect(() => { setDrafts(Object.fromEntries(plans.map((p) => [p.id, { ...p, monthlyPrice: p.monthly_price, yearlyPrice: p.yearly_price, limitsText: JSON.stringify(p.limits || {}, null, 2), featuresText: (p.features || []).join("\n") }]))); }, [data.plans]);
  const update = (id, key, value) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
  const save = async (id) => {
    const d = drafts[id]; if (!d) return;
    let limits, features;
    try { limits = JSON.parse(d.limitsText || "{}"); if (!limits || Array.isArray(limits) || typeof limits !== "object") throw new Error(); }
    catch { window.alert("Limits must be a valid JSON object."); return; }
    features = String(d.featuresText || "").split("\n").map((x) => x.trim()).filter(Boolean);
    setSaving(id);
    try { await onSave({ id, name: d.name, monthlyPrice: Number(d.monthlyPrice), yearlyPrice: Number(d.yearlyPrice), limits, features, active: d.active }); }
    catch (e) { window.alert(e.message); }
    finally { setSaving(""); }
  };
  return <><SectionHead title="Plans & pricing" subtitle="Edit the plan catalogue and default entitlements. Changes are saved to PostgreSQL."/><div className="adm-info-banner">Feature access, daily AI quotas, bot creation and catalog capacity are enforced server-side. Additional capacity settings remain configurable in plan metadata.</div><div className="adm-plan-grid">{plans.map((p) => { const d = drafts[p.id] || p; return <div className="adm-card adm-plan-card" key={p.id}><div className="adm-plan-top"><div><span className="adm-plan-id">{p.id.toUpperCase()}</span><h3>{d.name}</h3></div><Pill tone={d.active ? "green" : "red"}>{d.active ? "Active" : "Hidden"}</Pill></div><div className="adm-form-row"><label>Monthly price (₹)<input type="number" min="0" value={d.monthlyPrice ?? p.monthly_price} onChange={(e) => update(p.id, "monthlyPrice", e.target.value)}/></label><label>Yearly price (₹)<input type="number" min="0" value={d.yearlyPrice ?? p.yearly_price} onChange={(e) => update(p.id, "yearlyPrice", e.target.value)}/></label></div><label>Limits (JSON)<textarea rows="5" value={d.limitsText ?? JSON.stringify(p.limits || {}, null, 2)} onChange={(e) => update(p.id, "limitsText", e.target.value)}/></label><label>Features (one per line)<textarea rows="4" value={d.featuresText ?? (p.features || []).join("\n")} onChange={(e) => update(p.id, "featuresText", e.target.value)}/></label><label className="adm-check"><input type="checkbox" checked={!!d.active} onChange={(e) => update(p.id, "active", e.target.checked)}/> Available for assignment</label><button className="adm-primary" disabled={saving === p.id} onClick={() => save(p.id)}>{saving === p.id ? "Saving…" : "Save plan changes"}</button></div>; })}</div></>;
}

function UsageView({ data }) {
  const aiCols = [{ key: "email", label: "Account" }, { key: "usage_date", label: "Usage date", render: (r) => date(r.usage_date) }, { key: "request_count", label: "AI requests", render: (r) => number(r.request_count) }];
  const autoCols = [{ key: "email", label: "Account" }, { key: "executions", label: "Automation events (30d)", render: (r) => number(r.executions) }, { key: "conversations", label: "Conversations", render: (r) => number(r.conversations) }];
  const max = Math.max(1, ...(data.daily || []).map((d) => Number(d.executions)));
  return <><SectionHead title="Usage & costs" subtitle="AI requests and recorded automation events across customer accounts."/><div className="adm-card"><div className="adm-card-head"><div><h3>Automation activity</h3><p>Recorded bot events over the last 14 days.</p></div></div><div className="adm-bars">{(data.daily || []).map((d) => <div className="adm-bar-row" key={d.day}><span>{d.day.slice(5)}</span><div><i style={{ width: (Number(d.executions) / max * 100) + "%" }}/></div><b>{number(d.executions)}</b></div>)}</div></div><div className="adm-card adm-gap-top"><div className="adm-card-head"><div><h3>AI usage by account</h3><p>Latest 100 account-day records. This is request count, not token or dollar cost.</p></div></div><Table columns={aiCols} rows={data.aiUsage || []}/></div><div className="adm-card adm-gap-top"><div className="adm-card-head"><div><h3>Automation by account</h3><p>Last 30 days.</p></div></div><Table columns={autoCols} rows={data.automationUsage || []}/></div></>;
}

function IntegrationsView({ data }) {
  const cards = [
    ["Groq AI", data.ai?.groqConfigured, data.ai?.groqConfigured ? "Configured · AI Reply and standard-tier AI" : "GROQ_API_KEY missing"],
    ["Sarvam AI", data.ai?.sarvamConfigured, data.ai?.sarvamConfigured ? "Configured · Scale-tier AI Takeover and Shopping" : "SARVAM_API_KEY missing"],
    ["FlowBot Sidekick", data.sidekick?.configured, data.sidekick?.configured ? "Worker URL and service secret configured" : "Worker configuration incomplete"],
    ["MCP endpoint", true, "Endpoint path: " + (data.mcp?.endpoint || "/mcp")],
    ["Shopify", Number(data.shopify?.connections) > 0, number(data.shopify?.connections) + " stores · " + number(data.shopify?.merchants) + " merchants"],
    ["Instagram", false, "Not currently available in the live channel catalog"],
  ];
  return <><SectionHead title="Integrations" subtitle="Configuration visibility only; credentials and secrets are never displayed."/><div className="adm-integration-grid">{cards.map((c) => <div className="adm-card adm-integration-card" key={c[0]}><div className="adm-integration-icon">{(c[0] === "Sarvam AI" || c[0] === "Groq AI") ? "✧" : c[0] === "Shopify" ? "S" : c[0] === "Instagram" ? "◎" : "⌘"}</div><div><h3>{c[0]}</h3><Pill tone={c[1] ? "green" : "neutral"}>{c[1] ? "Configured / available" : "Not configured"}</Pill><p>{c[2]}</p></div></div>)}</div><div className="adm-card adm-gap-top"><div className="adm-card-head"><div><h3>Bot providers</h3><p>Configured provider type counts from stored flows.</p></div></div><Table columns={[{ key: "provider", label: "Provider" }, { key: "bots", label: "Bots" }, { key: "active_bots", label: "Active bots" }]} rows={data.providers || []}/></div><p className="adm-muted adm-small">Sidekick status checks deployment configuration only; it does not make a live Worker health request. MCP active token count may be zero between requests because Sidekick revokes temporary tokens after each call.</p></>;
}

function SystemView({ data }) {
  const bytes = (v) => (Number(v || 0) / 1024 / 1024).toFixed(1) + " MB";
  const services = Object.entries(data.services || {});
  return <><SectionHead title="System health" subtitle="Runtime and dependency configuration from this backend instance."/><div className="adm-health-hero"><span className={data.database === "healthy" ? "adm-health-check" : "adm-health-bad"}>●</span><div><b>Database {data.database || "unknown"}</b><small>PostgreSQL connectivity check</small></div><Pill tone={data.database === "healthy" ? "green" : "red"}>{data.database || "Unknown"}</Pill></div><div className="adm-metrics-grid adm-metrics-4"><Metric label="Uptime" value={number(Math.floor((data.uptimeSeconds || 0) / 3600)) + "h"} note={number(data.uptimeSeconds)} seconds/><Metric label="Node runtime" value={data.node || "—"} note={data.environment || "—"}/><Metric label="Heap used" value={bytes(data.memory?.heapUsed)} note={"Heap total " + bytes(data.memory?.heapTotal)}/><Metric label="RSS memory" value={bytes(data.memory?.rss)} note="Resident set size"/></div><div className="adm-card adm-gap-top"><div className="adm-card-head"><div><h3>Service configuration</h3><p>Presence flags only. No secrets are returned.</p></div></div>{services.map(([name, active]) => <div className="adm-mini-row" key={name}><span>{name.replace(/[A-Z]/g, (m) => " " + m).replace(/^./, (m) => m.toUpperCase())}</span><Pill tone={active ? "green" : "neutral"}>{active ? "Configured" : "Missing"}</Pill></div>)}</div></>;
}

function AuditView({ data }) {
  const columns = [
    { key: "created_at", label: "Time", render: (r) => date(r.created_at) },
    { key: "actor_email", label: "Actor" }, { key: "action", label: "Action" },
    { key: "target_type", label: "Target" }, { key: "target_id", label: "Target ID" },
    { key: "details", label: "Details", render: (r) => <code className="adm-json">{JSON.stringify(r.details || {})}</code> },
  ];
  return <><SectionHead title="Audit log" subtitle="Sensitive owner actions recorded for accountability."/><div className="adm-card"><Table columns={columns} rows={data.events || []} empty="No admin actions recorded yet."/></div></>;
}
