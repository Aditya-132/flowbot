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
  const [to, setTo] = useState(""), [bulkMode, setBulkMode] = useState(false), [bulkTo, setBulkTo] = useState(""), [subject, setSubject] = useState("A quick update from FlowBot"), [html, setHtml] = useState("<h2>Hello!</h2><p>This email is tracked by Email Tracking.</p><p><a href=\"https://flochatbot.com\">Visit FlowBot</a></p>");
  const [search, setSearch] = useState("");
  const [googleAccount, setGoogleAccount] = useState(null), [googleConfigured, setGoogleConfigured] = useState(false);
  const refresh = async () => { const d = await api("/api/email-tracking"); setRows(d.emails || []); };
  const loadGoogle = async () => { try { const d = await api("/api/email-tracking/google/status"); setGoogleAccount(d.connected ? d.email : null); if (d.connected && d.email) setFrom(d.email); setGoogleConfigured(!!d.configured); } catch {} };
  const connectGoogle = async () => { try { const d = await api("/api/email-tracking/google/start"); if (d.url) window.location.assign(d.url); else setNotice("Google connection is not configured yet."); } catch (e) { setNotice(e.message); } };
  const disconnectGoogle = async () => { try { await api("/api/email-tracking/google", { method: "DELETE" }); setGoogleAccount(null); setNotice("Google account disconnected."); } catch (e) { setNotice(e.message); } };
  useEffect(() => { (async()=>{ try { const d=await api("/api/auth/me"); setUser(d.user); await Promise.all([refresh(), loadGoogle()]); } catch { setUser(null); } finally { setLoading(false); } })(); }, []);
  const stats = useMemo(() => ({ sent: rows.length, opens: rows.reduce((n,r)=>n+Number(r.open_count||0),0), clicks: rows.reduce((n,r)=>n+Number(r.click_count||0),0), unique: rows.filter(r=>Number(r.unique_open||0)>0).length }), [rows]);
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setNotice("");
    const recipients = bulkMode
      ? [...new Set(bulkTo.split(/[\\s,;]+/).map(value => value.trim().toLowerCase()).filter(Boolean))]
      : [to.trim().toLowerCase()];
    const valid = recipients.filter(email => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email));
    const invalidCount = recipients.length - valid.length;
    if (!valid.length) { setNotice("Enter at least one valid recipient email."); setBusy(false); return; }
    if (valid.length > 50) { setNotice("Bulk sending is limited to 50 recipients per batch."); setBusy(false); return; }
    let sent = 0, failed = [];
    try {
      for (const recipient of valid) {
        try {
          await api(googleAccount ? "/api/email-tracking/google/send" : "/api/email-tracking/send", {
            method:"POST", body:JSON.stringify({ apiKey, from, to:recipient, subject, html })
          });
          sent++;
        } catch (error) { failed.push(recipient + ": " + error.message); }
      }
      setNotice(sent + " of " + valid.length + " emails sent" + (invalidCount ? " · " + invalidCount + " invalid skipped" : "") + (failed.length ? " · " + failed.length + " failed (" + failed.slice(0,3).join("; ") + ")" : "") + ".");
      if (sent) { setTab("emails"); await refresh(); }
    } finally { setBusy(false); }
  };
  const filtered = rows.filter(r => [r.to_email,r.subject].join(" ").toLowerCase().includes(search.toLowerCase()));
  if (loading) return <div className="et-loading">Loading Email Tracking…</div>;
  if (!user) return <main className="et-auth"><div className="et-logo">✉</div><h1>Sign in to Email Tracking</h1><p>Use your FlowBot account to access your tracked emails.</p><a href="/app">Open FlowBot and sign in →</a></main>;
  return <div className="et-shell">
    <aside className="et-sidebar"><a className="et-brand" href="/Emailtracking"><span>✉</span><b>Email Tracking</b></a><div className="et-workspace">WORKSPACE</div>{[["overview","◫","Overview"],["compose","＋","Compose email"],["emails","▤","Tracked emails"]].map(([id,icon,label])=><button key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}><span>{icon}</span>{label}</button>)}<div className="et-side-bottom"><a href="/app">← Back to FlowBot</a><small>Private workspace · {user.email}</small></div></aside>
    <main className="et-main"><header className="et-header"><div><div className="et-kicker">EMAIL INTELLIGENCE</div><h1>{tab==="overview"?"Overview":tab==="compose"?"Compose email":"Tracked emails"}</h1><p>{tab==="overview"?"Monitor opens, clicks and recipient engagement.":tab==="compose"?"Send trackable emails from your own verified domain.":"Every tracked recipient and their engagement history."}</p></div><button className="et-primary" onClick={()=>setTab("compose")}>＋ Compose email</button></header>
    {notice && <div className="et-notice">{notice}</div>}
    {tab==="overview" && <><section className="et-stats">{[["Emails sent",stats.sent,"↗"],["Total opens",stats.opens,"◉"],["Unique opens",stats.unique,"◎"],["Link clicks",stats.clicks,"⌁"]].map(([label,value,icon])=><article className="et-stat" key={label}><span>{icon}</span><small>{label}</small><strong>{value}</strong></article>)}</section><section className="et-panel"><div className="et-panel-head"><div><h2>Recent activity</h2><p>Latest emails and engagement performance</p></div><button onClick={refresh}>↻ Refresh</button></div><EmailTable rows={rows.slice(0,6)}/></section><section className="et-tip"><b>How tracking works</b><p>Email Tracking adds a transparent 1×1 tracking pixel and wraps links in secure redirect URLs. Opens can be undercounted or overcounted by privacy features and image proxies, so use clicks as a stronger engagement signal.</p></section></>}
    {tab==="compose" && <form className="et-compose" onSubmit={send}><div className="et-compose-main"><div className="et-recipient-mode"><label className="et-mode-option"><input type="radio" name="recipientMode" checked={!bulkMode} onChange={()=>setBulkMode(false)}/> Single recipient</label><label className="et-mode-option"><input type="radio" name="recipientMode" checked={bulkMode} onChange={()=>setBulkMode(true)}/> Bulk recipients</label></div>
      {bulkMode ? <label>Recipient emails<textarea rows="6" required value={bulkTo} onChange={e=>setBulkTo(e.target.value)} placeholder={"customer1@example.com\\ncustomer2@example.com\\ncustomer3@example.com"}/><small>Paste up to 50 email addresses, separated by commas, spaces or new lines. Duplicates are removed automatically.</small></label> : <label>Recipient email<input type="email" required value={to} onChange={e=>setTo(e.target.value)} placeholder="customer@example.com"/></label>}<label>Subject<input required value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>From address<input required value={from} onChange={e=>setFrom(e.target.value)} placeholder="Your Name <hello@yourdomain.com>"/></label><label>Email content (HTML)<textarea rows="12" value={html} onChange={e=>setHtml(e.target.value)}/></label><button className="et-primary" disabled={busy}>{busy?(bulkMode?"Sending batch…":"Sending…"):(bulkMode?"Send bulk emails →":"Send tracked email →")}</button></div><aside className="et-connect"><h3>Sending provider</h3>{googleAccount ? <><div className="et-security">✓ Gmail connected<br/><b>{googleAccount}</b><br/>Emails will send directly from this Google account.</div><button type="button" onClick={disconnectGoogle}>Disconnect Google</button></> : <><p>Connect Gmail with Google OAuth to send tracked emails directly—no API key required.</p><button type="button" className="et-primary" disabled={!googleConfigured} onClick={connectGoogle}>Continue with Google ↗</button>{!googleConfigured && <small>Google OAuth credentials need to be configured by the FlowBot team.</small>}<div className="et-security">🔒 Google tokens are encrypted and stored server-side.</div><div className="et-divider">OR</div><p>Use Resend as an alternative provider.</p><label>Resend API key<input type="password" required={!googleAccount} value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="re_••••••••••••"/></label><small>Your key is used only for this send request and is not saved by FlowBot.</small><a href="https://resend.com/api-keys" target="_blank" rel="noreferrer">Create a Resend API key ↗</a></>}</aside></form>}
    {tab==="emails" && <section className="et-panel"><div className="et-panel-head"><div><h2>All tracked emails</h2><p>Recipient-level opens and link clicks</p></div><input className="et-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search recipient or subject…"/></div><EmailTable rows={filtered}/></section>}
    </main>
  </div>;
}
function EmailTable({rows}) { return <div className="et-table-wrap"><table className="et-table"><thead><tr><th>Recipient / Subject</th><th>Status</th><th>Opens</th><th>Clicks</th><th>Last activity</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><b>{r.to_email}</b><small>{r.subject}</small></td><td><span className="et-pill">{r.status||"Sent"}</span></td><td>{r.open_count||0}</td><td>{r.click_count||0}</td><td>{fmt(r.last_activity||r.created_at)}</td></tr>)}{!rows.length&&<tr><td colSpan="5" className="et-empty">No tracked emails yet. Compose your first email to get started.</td></tr>}</tbody></table></div>; }
