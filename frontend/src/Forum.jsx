import { useState, useEffect, useCallback } from "react";
import { api, forumApi, getToken, setToken } from "./api.js";
import AuthPage from "./Auth.jsx";

/* ============================================================
   Community forum. Anyone can read; log in (same FlowBot
   account) to post a query or reply. Code fences (three
   backticks) in a post render as copyable code blocks.
   Routes: /forum (list), /forum/:id (thread).
   ============================================================ */

const TAGS = ["question", "bug", "idea", "showcase", "other"];
const TAG_COLORS = {
  question: ["#e0f2fe", "#075985"], bug: ["#fee2e2", "#991b1b"], idea: ["#fef9c3", "#854d0e"],
  showcase: ["#ede9fe", "#5b21b6"], other: ["#f1f5f9", "#334155"],
};

const idFromPath = () => {
  const m = window.location.pathname.match(/^\/forum\/([^/]+)/);
  return m ? m[1] : null;
};

function ago(iso) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  const t = [[31536000, "y"], [2592000, "mo"], [86400, "d"], [3600, "h"], [60, "m"]];
  for (const [n, u] of t) if (s >= n) return `${Math.floor(s / n)}${u} ago`;
  return "just now";
}

// Splits text on triple-backtick fences into text and code parts.
function parseBody(text) {
  const parts = [];
  const re = /```[^\n`]*\n?([\s\S]*?)```/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ type: "text", value: text.slice(last, m.index) });
    parts.push({ type: "code", value: m[1].replace(/\n$/, "") });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

function CodeBlock({ code }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });
  };
  return (
    <div style={{ position: "relative", margin: "10px 0" }}>
      <button onClick={copy} style={S.copyBtn}>{copied ? "Copied" : "Copy"}</button>
      <pre style={S.code}>{code}</pre>
    </div>
  );
}

function Body({ text }) {
  return (
    <div>
      {parseBody(text).map((p, i) =>
        p.type === "code"
          ? <CodeBlock key={i} code={p.value} />
          : <div key={i} style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.6 }}>{p.value}</div>
      )}
    </div>
  );
}

function TagPill({ tag }) {
  const [bg, fg] = TAG_COLORS[tag] || TAG_COLORS.other;
  return <span style={{ ...S.pill, background: bg, color: fg }}>{tag}</span>;
}

export default function Forum() {
  const [user, setUser] = useState(undefined);
  const [postId, setPostId] = useState(idFromPath());
  const [composing, setComposing] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [afterAuth, setAfterAuth] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!getToken()) return setUser(null);
    api.me().then((d) => setUser(d.user)).catch(() => { setToken(null); setUser(null); });
  }, []);

  useEffect(() => {
    const onPop = () => { setPostId(idFromPath()); setComposing(false); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2500); };
  const go = (path) => {
    window.history.pushState({}, "", path);
    setPostId(idFromPath());
    setComposing(false);
    window.scrollTo(0, 0);
  };
  // run fn now if logged in, otherwise open login then run it
  const needLogin = (fn) => {
    if (user) return fn();
    setAfterAuth(() => fn);
    setAuthOpen(true);
  };
  const onAuth = (u) => {
    setUser(u);
    setAuthOpen(false);
    if (afterAuth) { const f = afterAuth; setAfterAuth(null); setTimeout(f, 0); }
  };
  const logout = async () => {
    try { await api.logout(); } catch { /* ignore */ }
    setToken(null);
    setUser(null);
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={S.headerIn}>
          <a href="/forum" onClick={(e) => { e.preventDefault(); go("/forum"); }} style={S.brand}>
            <span style={S.logo}>⚡</span>
            <span>FlowBot Community</span>
          </a>
          <div style={{ flex: 1 }} />
          <a href="/app" style={S.navLink}>Bot builder</a>
          {user ? (
            <>
              <span style={{ fontSize: 13, color: "#475569" }}>{user.name}</span>
              <button style={S.ghostBtn} onClick={logout}>Log out</button>
            </>
          ) : (
            user === null && <button style={S.ghostBtn} onClick={() => setAuthOpen(true)}>Log in</button>
          )}
        </div>
      </header>

      <main style={S.main}>
        {composing ? (
          <Compose onCancel={() => setComposing(false)} flash={flash}
            onDone={(id) => { flash("Posted"); go(`/forum/${id}`); }} />
        ) : postId ? (
          <Thread id={postId} user={user} needLogin={needLogin} go={go} flash={flash} />
        ) : (
          <List go={go} onNew={() => needLogin(() => setComposing(true))} />
        )}
      </main>

      {authOpen && <AuthPage modal onAuth={onAuth} onClose={() => { setAuthOpen(false); setAfterAuth(null); }} />}
      {toast && <div style={S.toast}>{toast}</div>}
    </div>
  );
}

function List({ go, onNew }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setQuery(q); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setErr(null);
    forumApi.list({ q: query, tag, filter, page }).then(setData).catch((e) => setErr(e.message));
  }, [query, tag, filter, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <div style={S.toolbar}>
        <input style={{ ...S.input, flex: 1, minWidth: 180 }} placeholder="Search queries…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button style={S.primaryBtn} onClick={onNew}>+ Paste a query</button>
      </div>
      <div style={S.chips}>
        {["", ...TAGS].map((t) => (
          <button key={t || "all"} onClick={() => { setTag(t); setPage(1); }}
            style={{ ...S.chip, ...(tag === t ? S.chipOn : {}) }}>{t || "all"}</button>
        ))}
        <span style={{ flex: 1 }} />
        {[["", "all"], ["open", "open"], ["solved", "solved"]].map(([v, l]) => (
          <button key={l} onClick={() => { setFilter(v); setPage(1); }}
            style={{ ...S.chip, ...(filter === v ? S.chipOn : {}) }}>{l}</button>
        ))}
      </div>

      {err && <div style={S.error}>{err}</div>}
      {!data && !err && <div style={S.muted}>Loading…</div>}
      {data && data.posts.length === 0 && (
        <div style={{ ...S.card, textAlign: "center", color: "#64748b" }}>
          No queries yet. Be the first to paste one.
        </div>
      )}
      {data && data.posts.map((p) => (
        <a key={p.id} href={`/forum/${p.id}`} onClick={(e) => { e.preventDefault(); go(`/forum/${p.id}`); }} style={{ ...S.card, ...S.rowCard }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={S.postTitle}>{p.title}</div>
            <div style={S.meta}>
              <TagPill tag={p.tag} />
              {p.solved && <span style={{ ...S.pill, background: "#dcfce7", color: "#166534" }}>solved</span>}
              <span>{p.author}</span><span>·</span><span>{ago(p.lastActivity)}</span>
            </div>
          </div>
          <div style={S.counts}>
            <div><b>{p.replyCount}</b><span> replies</span></div>
            <div><b>{p.views}</b><span> views</span></div>
          </div>
        </a>
      ))}
      {data && pages > 1 && (
        <div style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center", marginTop: 12 }}>
          <button style={S.ghostBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span style={{ fontSize: 13, color: "#475569" }}>{page} / {pages}</span>
          <button style={S.ghostBtn} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

function Compose({ onCancel, onDone, flash }) {
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState("question");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await forumApi.create({ title, tag, body });
      onDone(r.id);
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={S.card}>
      <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Paste your query</h2>
      <label style={S.label}>Title
        <input style={S.input} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder="Short summary, e.g. Webhook not firing after activate" />
      </label>
      <label style={S.label}>Type
        <select style={S.input} value={tag} onChange={(e) => setTag(e.target.value)}>
          {TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label style={S.label}>Your query
        <textarea style={{ ...S.input, minHeight: 220, fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: 13.5, resize: "vertical" }}
          value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)}
          placeholder={"Paste your query, error or logs here.\nWrap code in three backticks to get a copyable code block."} />
      </label>
      <div style={{ fontSize: 12, color: "#64748b" }}>{body.length} / 10000. Do not paste API keys, tokens or passwords.</div>
      {err && <div style={S.error}>{err}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button type="submit" style={S.primaryBtn} disabled={busy}>{busy ? "Posting…" : "Post query"}</button>
        <button type="button" style={S.ghostBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function Thread({ id, user, needLogin, go, flash }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    forumApi.get(id).then(setData).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(() => { setData(null); setErr(null); load(); }, [load]);

  const sendReply = () => needLogin(async () => {
    if (reply.trim().length < 2) return;
    setBusy(true);
    try { await forumApi.reply(id, reply); setReply(""); load(); }
    catch (e) { flash(e.message); }
    setBusy(false);
  });
  const toggleSolved = async () => {
    try { await forumApi.setSolved(id, !data.post.solved); load(); } catch (e) { flash(e.message); }
  };
  const delPost = async () => {
    if (!window.confirm("Delete this query?")) return;
    try { await forumApi.removePost(id); flash("Deleted"); go("/forum"); } catch (e) { flash(e.message); }
  };
  const delReply = async (rid) => {
    if (!window.confirm("Delete this reply?")) return;
    try { await forumApi.removeReply(rid); load(); } catch (e) { flash(e.message); }
  };

  if (err) return <div><a href="/forum" onClick={(e) => { e.preventDefault(); go("/forum"); }} style={S.navLink}>← All queries</a><div style={{ ...S.error, marginTop: 12 }}>{err}</div></div>;
  if (!data) return <div style={S.muted}>Loading…</div>;
  const { post, replies } = data;

  return (
    <>
      <a href="/forum" onClick={(e) => { e.preventDefault(); go("/forum"); }} style={S.navLink}>← All queries</a>
      <div style={{ ...S.card, marginTop: 10 }}>
        <h1 style={{ margin: "0 0 8px", fontSize: 21, lineHeight: 1.3, wordBreak: "break-word" }}>{post.title}</h1>
        <div style={S.meta}>
          <TagPill tag={post.tag} />
          {post.solved && <span style={{ ...S.pill, background: "#dcfce7", color: "#166534" }}>solved</span>}
          <span>{post.author}</span><span>·</span><span>{ago(post.createdAt)}</span><span>·</span><span>{post.views} views</span>
        </div>
        <div style={{ marginTop: 14 }}><Body text={post.body} /></div>
        {post.mine && (
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button style={S.ghostBtn} onClick={toggleSolved}>{post.solved ? "Mark as open" : "Mark as solved"}</button>
            <button style={{ ...S.ghostBtn, color: "#b91c1c" }} onClick={delPost}>Delete</button>
          </div>
        )}
      </div>

      <h3 style={{ margin: "22px 0 8px", fontSize: 15 }}>{replies.length} {replies.length === 1 ? "reply" : "replies"}</h3>
      {replies.map((r) => (
        <div key={r.id} style={S.card}>
          <div style={S.meta}>
            <b style={{ color: "#0f172a" }}>{r.author}</b>
            {r.byOwner && <span style={{ ...S.pill, background: "#e0f2fe", color: "#075985" }}>asker</span>}
            <span>·</span><span>{ago(r.createdAt)}</span>
            <span style={{ flex: 1 }} />
            {r.mine && <button style={S.linkBtn} onClick={() => delReply(r.id)}>delete</button>}
          </div>
          <div style={{ marginTop: 8 }}><Body text={r.body} /></div>
        </div>
      ))}

      <div style={S.card}>
        <textarea style={{ ...S.input, minHeight: 110, resize: "vertical" }} value={reply} maxLength={5000}
          onChange={(e) => setReply(e.target.value)} placeholder="Write a reply. Wrap code in three backticks." />
        <div style={{ marginTop: 10 }}>
          <button style={S.primaryBtn} disabled={busy} onClick={sendReply}>{user ? (busy ? "Posting…" : "Reply") : "Log in to reply"}</button>
        </div>
      </div>
    </>
  );
}

const S = {
  page: { minHeight: "100vh", background: "#f4f8f5", color: "#17301f", fontFamily: "'Sora','Segoe UI',system-ui,sans-serif" },
  header: { background: "#ffffff", borderBottom: "1px solid #e2e8f0", position: "sticky", top: 0, zIndex: 10 },
  headerIn: { maxWidth: 820, margin: "0 auto", padding: "10px 16px", display: "flex", alignItems: "center", gap: 12 },
  brand: { display: "flex", alignItems: "center", gap: 10, fontWeight: 800, fontSize: 16, color: "#17301f", textDecoration: "none" },
  logo: { width: 32, height: 32, borderRadius: 9, background: "linear-gradient(135deg,#25D366,#128C7E)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 16 },
  navLink: { fontSize: 13, fontWeight: 700, color: "#0e7a4b", textDecoration: "none" },
  main: { maxWidth: 820, margin: "0 auto", padding: "18px 16px 60px" },
  toolbar: { display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 },
  chips: { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 },
  chip: { padding: "5px 12px", borderRadius: 999, border: "1px solid #d6dee9", background: "#ffffff", color: "#475569", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" },
  chipOn: { background: "#128C7E", borderColor: "#128C7E", color: "#ffffff" },
  card: { display: "block", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 10, color: "inherit", textDecoration: "none", boxSizing: "border-box" },
  rowCard: { display: "flex", gap: 14, alignItems: "center" },
  postTitle: { fontWeight: 700, fontSize: 15.5, marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  meta: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "#64748b" },
  counts: { display: "flex", flexDirection: "column", gap: 2, fontSize: 12, color: "#64748b", textAlign: "right", flexShrink: 0 },
  pill: { padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700 },
  input: { boxSizing: "border-box", padding: "10px 12px", borderRadius: 8, border: "1px solid #d6dee9", background: "#ffffff", color: "#0f172a", fontSize: 16, outline: "none", fontFamily: "inherit", width: "100%" },
  label: { display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5, fontWeight: 700, color: "#0f766e", marginBottom: 12 },
  primaryBtn: { padding: "10px 18px", fontSize: 14, fontWeight: 800, borderRadius: 9, border: "none", background: "linear-gradient(135deg,#25D366,#128C7E)", color: "#ffffff", cursor: "pointer", fontFamily: "inherit" },
  ghostBtn: { padding: "7px 14px", fontSize: 13, fontWeight: 700, borderRadius: 8, border: "1px solid #d6dee9", background: "#ffffff", color: "#334155", cursor: "pointer", fontFamily: "inherit" },
  linkBtn: { border: "none", background: "transparent", color: "#b91c1c", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: 0 },
  error: { padding: "9px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #ef4444", color: "#b91c1c", fontSize: 13, fontWeight: 700 },
  muted: { color: "#64748b", fontSize: 14, padding: 20, textAlign: "center" },
  code: { margin: 0, padding: "12px 14px", background: "#0f172a", color: "#e2e8f0", borderRadius: 8, overflowX: "auto", fontSize: 13, lineHeight: 1.5, fontFamily: "ui-monospace, Menlo, Consolas, monospace", whiteSpace: "pre" },
  copyBtn: { position: "absolute", top: 6, right: 6, padding: "3px 9px", fontSize: 11, fontWeight: 700, borderRadius: 6, border: "1px solid #334155", background: "#1e293b", color: "#e2e8f0", cursor: "pointer", fontFamily: "inherit" },
  toast: { position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: "#0f172a", color: "#ffffff", padding: "10px 18px", borderRadius: 10, fontSize: 13, fontWeight: 700, zIndex: 100 },
};
