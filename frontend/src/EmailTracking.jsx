import React, { useEffect, useMemo, useState } from "react";
import { getToken } from "./api.js";
import "./email-tracking.css";

const api = async (url, options = {}) => {
  const token = getToken();
  const response = await fetch(url, { ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
};
const fmt = (v) => v ? new Date(v).toLocaleString() : "—";

export default function EmailTrackingApp() {
  const [user, setUser] = useState(null), [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("overview"), [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [apiKey, setApiKey] = useState(""), [from, setFrom] = useState("FlowBot <updates@yourdomain.com>");
  const [to, setTo] = useState(""), [subject, setSubject] = useState("A quick update from FlowBot"), [html, setHtml] = useState("<h2>Hello!</h2><p>This email is tracked by Email Tracking.</p><p><a href=\"https://flochatbot.com\">Visit FlowBot</a></p>");
  const [search, setSearch] = useState("");
  const refresh = async () => { const d = await api("/api/email-tracking"); setRows(d.emails || []); };
  useEffect(() => { (async()=>{ try { const d=await api("/api/auth/me"); setUser(d.user); await refresh(); } catch { setUser(null); } finally { setLoading(false); } })(); }, []);
  const stats = useMemo(() => ({ sent: rows.length, opens: rows.reduce((n,r)=>n+Number(r.open_count||0),0), clicks: rows.reduce((n,r)=>n+Number(r.click_count||0),0), unique: rows.filter(r=>Number(r.unique_open||0)>0).length }), [rows]);
  const send = async (e) => { e.preventDefault(); setBusy(true); setNotice(""); try { await api("/api/email-tracking/send", { method:"POST", body:JSON.stringify({ apiKey, from, to, subject, html }) }); setNotice("Email sent. Tracking is now active."); setTab("emails"); await refresh(); } catch(err) { setNotice(err.message); } finally { setBusy(false); } };
  const filtered = rows.filter(r => [r.to_email,r.subject].join(" ").toLowerCase().includes(search.toLowerCase()));
  if (loading) return <div className="et-loading">Loading Email Tracking…</div>;
  if (!user) return <main className="et-auth"><div className="et-logo">✉</div><h1>Sign in to Email Tracking</h1><p>Use your FlowBot account to access your tracked emails.</p><a href="/app">Open FlowBot and sign in →</a></main>;
  return <div className="et-shell">
    <aside className="et-sidebar"><a className="et-brand" href="/Emailtracking"><span>✉</span><b>Email Tracking</b></a><div className="et-workspace">WORKSPACE</div>{[["overview","◫","Overview"],["compose","＋","Compose email"],["emails","▤","Tracked emails"]].map(([id,icon,label])=><button key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}><span>{icon}</span>{label}</button>)}<div className="et-side-bottom"><a href="/app">← Back to FlowBot</a><small>Private workspace · {user.email}</small></div></aside>
    <main className="et-main"><header className="et-header"><div><div className="et-kicker">EMAIL INTELLIGENCE</div><h1>{tab==="overview"?"Overview":tab==="compose"?"Compose email":"Tracked emails"}</h1><p>{tab==="overview"?"Monitor opens, clicks and recipient engagement.":tab==="compose"?"Send trackable emails from your own verified domain.":"Every tracked recipient and their engagement history."}</p></div><button className="et-primary" onClick={()=>setTab("compose")}>＋ Compose email</button></header>
    {notice && <div className="et-notice">{notice}</div>}
    {tab==="overview" && <><section className="et-stats">{[["Emails sent",stats.sent,"↗"],["Total opens",stats.opens,"◉"],["Unique opens",stats.unique,"◎"],["Link clicks",stats.clicks,"⌁"]].map(([label,value,icon])=><article className="et-stat" key={label}><span>{icon}</span><small>{label}</small><strong>{value}</strong></article>)}</section><section className="et-panel"><div className="et-panel-head"><div><h2>Recent activity</h2><p>Latest emails and engagement performance</p></div><button onClick={refresh}>↻ Refresh</button></div><EmailTable rows={rows.slice(0,6)}/></section><section className="et-tip"><b>How tracking works</b><p>Email Tracking adds a transparent 1×1 tracking pixel and wraps links in secure redirect URLs. Opens can be undercounted or overcounted by privacy features and image proxies, so use clicks as a stronger engagement signal.</p></section></>}
    {tab==="compose" && <form className="et-compose" onSubmit={send}><div className="et-compose-main"><label>Recipient email<input type="email" required value={to} onChange={e=>setTo(e.target.value)} placeholder="customer@example.com"/></label><label>Subject<input required value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>From address<input required value={from} onChange={e=>setFrom(e.target.value)} placeholder="Your Name <hello@yourdomain.com>"/></label><label>Email content (HTML)<textarea rows="12" value={html} onChange={e=>setHtml(e.target.value)}/></label><button className="et-primary" disabled={busy}>{busy?"Sending…":"Send tracked email →"}</button></div><aside className="et-connect"><h3>Sending provider</h3><p>Connect Resend using an API key. Verify your sending domain in Resend before sending to recipients.</p><label>Resend API key<input type="password" required value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="re_••••••••••••"/></label><small>Your key is used only for this send request and is not saved by FlowBot.</small><div className="et-security">🔒 Sent server-side. Your API key is never exposed in email links or tracking pixels.</div><a href="https://resend.com/api-keys" target="_blank" rel="noreferrer">Create a Resend API key ↗</a></aside></form>}
    {tab==="emails" && <section className="et-panel"><div className="et-panel-head"><div><h2>All tracked emails</h2><p>Recipient-level opens and link clicks</p></div><input className="et-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search recipient or subject…"/></div><EmailTable rows={filtered}/></section>}
    </main>
  </div>;
}
function EmailTable({rows}) { return <div className="et-table-wrap"><table className="et-table"><thead><tr><th>Recipient / Subject</th><th>Status</th><th>Opens</th><th>Clicks</th><th>Last activity</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><b>{r.to_email}</b><small>{r.subject}</small></td><td><span className="et-pill">{r.status||"Sent"}</span></td><td>{r.open_count||0}</td><td>{r.click_count||0}</td><td>{fmt(r.last_activity||r.created_at)}</td></tr>)}{!rows.length&&<tr><td colSpan="5" className="et-empty">No tracked emails yet. Compose your first email to get started.</td></tr>}</tbody></table></div>; }
