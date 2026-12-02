// Per-bot "Payment settings" — bring-your-own gateway (Razorpay / Stripe).
// Keys are sent to the backend once, stored encrypted per bot, and only ever shown back masked.
// The platform is not the merchant: money goes straight to the owner's own gateway account.
import { useEffect, useRef, useState } from "react";
import { api } from "./api";

const css = {
  box: { marginTop: 14, padding: 12, border: "1px solid #bbf7d0", background: "#f0fdf4", borderRadius: 12 },
  h: { fontSize: 12.5, fontWeight: 800, color: "#065f46", marginBottom: 8, display: "flex", alignItems: "center", gap: 8 },
  label: { fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.6, margin: "10px 0 4px" },
  input: { boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: "1px solid #d6dee9", background: "#fff", color: "#0f172a", fontSize: 12.5, outline: "none", fontFamily: "inherit", width: "100%" },
  mini: { padding: "4px 8px", fontSize: 11, borderRadius: 6, border: "1px solid #dbe3ee", background: "#fff", color: "#475569", cursor: "pointer", fontFamily: "inherit" },
  btn: { padding: "8px 12px", fontSize: 12.5, fontWeight: 800, borderRadius: 9, border: "none", background: "#059669", color: "#fff", cursor: "pointer", fontFamily: "inherit" },
  ghost: { padding: "8px 12px", fontSize: 12.5, fontWeight: 700, borderRadius: 9, border: "1px solid #a7f3d0", background: "#fff", color: "#047857", cursor: "pointer", fontFamily: "inherit" },
  code: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 11, background: "#e8eef7", padding: 8, borderRadius: 6, color: "#0f766e", wordBreak: "break-all", flex: 1 },
  note: { fontSize: 11.5, color: "#475569", lineHeight: 1.55 },
  badge: (live) => ({ fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: live ? "#fee2e2" : "#dbeafe", color: live ? "#b91c1c" : "#1d4ed8" }),
};

const PROVIDER_LABEL = { razorpay: "Razorpay", stripe: "Stripe" };
const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"];

const randomSecret = () => {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
};

function Guide({ provider, webhookUrl }) {
  return provider === "razorpay" ? (
    <ol style={{ ...css.note, margin: "6px 0 0", paddingLeft: 18 }}>
      <li>Razorpay Dashboard → <b>Account &amp; Settings → API Keys → Generate Key</b>. Start in <b>Test Mode</b>. Copy <b>Key ID</b> and <b>Key Secret</b> into the fields above.</li>
      <li>Dashboard → <b>Account &amp; Settings → Webhooks → Add New Webhook</b>.</li>
      <li><b>Webhook URL</b>: paste <code>{webhookUrl}</code> (use the copy button above).</li>
      <li><b>Secret</b>: press “Generate secret” above and paste the <i>same</i> value in Razorpay’s Secret field.</li>
      <li><b>Active Events</b>: tick <code>payment_link.paid</code>, <code>payment_link.expired</code> and <code>payment_link.cancelled</code>. Save the webhook.</li>
      <li>Press <b>Save</b> here, then <b>Test connection</b> and pay ₹1 on the test link.</li>
    </ol>
  ) : (
    <ol style={{ ...css.note, margin: "6px 0 0", paddingLeft: 18 }}>
      <li>Stripe Dashboard → <b>Developers → API keys</b>. Copy the <b>Secret key</b> (<code>sk_test_…</code> in test mode). A restricted key needs “Checkout Sessions: Write”.</li>
      <li><b>Developers → Webhooks → Add endpoint</b>. Endpoint URL: <code>{webhookUrl}</code> (copy button above).</li>
      <li><b>Select events</b>: <code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>, <code>checkout.session.async_payment_failed</code>, <code>checkout.session.expired</code>.</li>
      <li>After creating the endpoint, click <b>Reveal</b> on its <b>Signing secret</b> (<code>whsec_…</code>) and paste it above.</li>
      <li>Press <b>Save</b> here, then <b>Test connection</b>. Stripe must support the currency you choose for your account.</li>
    </ol>
  );
}

export default function PaymentSettings({ botId, flash = () => {}, copyText }) {
  const [view, setView] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState("razorpay");
  const [currency, setCurrency] = useState("INR");
  const [form, setForm] = useState({ razorpay: {}, stripe: {} });
  const [test, setTest] = useState(null); // {url, mode, status}
  const poll = useRef(null);

  const apply = (v) => {
    setView(v);
    setProvider(v.provider);
    setCurrency(v.currency);
    setForm({ razorpay: {}, stripe: {} }); // secrets leave the page the moment they are saved
    setErr("");
  };

  useEffect(() => {
    setView(null); setTest(null);
    if (!botId) return undefined;
    let live = true;
    api.paymentSettings(botId).then((v) => live && apply(v)).catch((e) => live && setErr(e.message));
    return () => { live = false; clearInterval(poll.current); };
  }, [botId]);

  if (!botId) return <div style={css.box}><div style={css.h}>💳 Payment settings</div><div style={css.note}>Save the flow first, then connect your Razorpay or Stripe account here.</div></div>;
  if (!view) return <div style={css.box}><div style={css.h}>💳 Payment settings</div><div style={css.note}>{err || "Loading…"}</div></div>;

  const p = view.providers[provider];
  const set = (field, value) => setForm((f) => ({ ...f, [provider]: { ...f[provider], [field]: value } }));
  const copy = (text, label) => (copyText ? copyText(text, label) : navigator.clipboard?.writeText(text).then(() => flash(label + " copied")));

  const save = async () => {
    setBusy(true);
    try {
      apply(await api.savePaymentSettings(botId, { provider, currency, [provider]: form[provider] }));
      flash("💳 Payment settings saved (keys encrypted)");
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Remove the saved ${PROVIDER_LABEL[provider]} keys for this bot?`)) return;
    setBusy(true);
    try { apply(await api.clearPaymentProvider(botId, provider)); flash("Keys removed"); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const runTest = async () => {
    setBusy(true); setTest(null); setErr(""); clearInterval(poll.current);
    try {
      const r = await api.testPayment(botId, { provider, currency });
      setTest({ url: r.url, mode: r.mode, status: "pending", label: r.amountLabel });
      const started = Date.now();
      poll.current = setInterval(async () => {
        try {
          const s = await api.paymentStatus(botId, r.paymentId);
          if (s.status !== "pending") { setTest((t) => ({ ...t, status: s.status })); clearInterval(poll.current); api.paymentSettings(botId).then(setView).catch(() => {}); }
        } catch { /* keep polling */ }
        if (Date.now() - started > 180000) clearInterval(poll.current);
      }, 3000);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const keyField = (field, label, placeholder, secret = true) => (
    <>
      <div style={css.label}>{label}</div>
      <input style={css.input} type={secret ? "password" : "text"} autoComplete="off" spellCheck={false}
        value={form[provider][field] || ""} placeholder={p.masked[field] ? `${p.masked[field]} (saved)` : placeholder}
        onChange={(e) => set(field, e.target.value)} />
    </>
  );

  return (
    <div style={css.box}>
      <div style={css.h}>
        💳 Payment settings
        {p.configured && p.mode && <span style={css.badge(p.mode === "live")}>{p.mode.toUpperCase()}</span>}
      </div>
      <div style={css.note}>
        Connect <b>your own</b> payment account. Customers pay you directly; refunds and settlements are handled by you and your gateway. This platform is not the merchant for any payment.
      </div>
      {!view.encryptionReady && (
        <div style={{ ...css.note, color: "#b91c1c", marginTop: 8 }}>⚠ The server has no <code>PAYMENT_ENC_KEY</code>, so keys can’t be stored safely yet. Ask the server admin to set it.</div>
      )}

      <div style={css.label}>Gateway</div>
      <select style={css.input} value={provider} onChange={(e) => setProvider(e.target.value)}>
        <option value="razorpay">Razorpay</option>
        <option value="stripe">Stripe</option>
      </select>

      <div style={css.label}>Default currency</div>
      <select style={css.input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
        {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
      </select>

      {provider === "razorpay" ? (<>
        {keyField("keyId", "Key ID", "rzp_test_xxxxxxxxxxxx", false)}
        {keyField("keySecret", "Key Secret", "your Razorpay key secret")}
      </>) : keyField("secretKey", "Secret key", "sk_test_… (or restricted rk_…)")}

      <div style={css.label}>Webhook URL — paste in {PROVIDER_LABEL[provider]}</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <div style={css.code}>{p.webhookUrl}</div>
        <button style={css.mini} onClick={() => copy(p.webhookUrl, "Webhook URL")}>Copy</button>
      </div>
      {/^https?:\/\/(localhost|127\.)/.test(p.webhookUrl) && <div style={{ ...css.note, marginTop: 4 }}>⚠ This is a local address — expose the backend over https (e.g. <code>ngrok http 3001</code>) or set <code>PUBLIC_BASE_URL</code>.</div>}

      <div style={css.label}>Webhook secret{provider === "stripe" ? " (Signing secret, whsec_…)" : ""}</div>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={css.input} type="password" autoComplete="off" spellCheck={false} value={form[provider].webhookSecret || ""}
          placeholder={p.masked.webhookSecret ? `${p.masked.webhookSecret} (saved)` : provider === "stripe" ? "whsec_…" : "any secret you choose, 8+ chars"}
          onChange={(e) => set("webhookSecret", e.target.value)} />
        {provider === "razorpay" && <button style={css.mini} onClick={() => { const s = randomSecret(); set("webhookSecret", s); copy(s, "Secret"); }}>Generate</button>}
      </div>
      {provider === "razorpay" && form.razorpay.webhookSecret && <div style={{ ...css.note, marginTop: 4 }}>Copied. Paste this same value in Razorpay’s webhook Secret field, then press Save.</div>}

      {err && <div style={{ ...css.note, color: "#b91c1c", marginTop: 8 }}>⚠ {err}</div>}

      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button style={{ ...css.btn, opacity: busy || !view.encryptionReady ? 0.5 : 1 }} disabled={busy || !view.encryptionReady} onClick={save}>Save keys</button>
        <button style={{ ...css.ghost, opacity: busy || !p.configured ? 0.5 : 1 }} disabled={busy || !p.configured} onClick={runTest}
          title="Creates a real ₹1 payment link on your gateway to prove the keys work">Test connection</button>
        {p.configured && <button style={{ ...css.mini, marginLeft: "auto" }} disabled={busy} onClick={remove}>Remove keys</button>}
      </div>
      {p.configured && <div style={{ ...css.note, marginTop: 6 }}>Saved values stay hidden — leave a field blank to keep it, or type a new value to replace it.</div>}
      {!p.hasWebhookSecret && p.configured && <div style={{ ...css.note, color: "#b45309", marginTop: 6 }}>Keys saved, but no webhook secret yet — payments can be created but customers won’t be moved forward automatically.</div>}

      {test && (
        <div style={{ ...css.note, marginTop: 10, padding: 10, background: "#fff", borderRadius: 8, border: "1px solid #d1fae5" }}>
          ✅ Keys accepted{test.mode ? ` (${test.mode} mode)` : ""}. Test link ({test.label}):
          <div style={{ margin: "4px 0" }}><a href={test.url} target="_blank" rel="noreferrer">{test.url}</a></div>
          {test.status === "pending" && "Pay it to also prove the webhook works — this panel updates by itself…"}
          {test.status === "paid" && <b style={{ color: "#047857" }}>🎉 Payment received through your webhook — everything is wired correctly.</b>}
          {test.status !== "pending" && test.status !== "paid" && `Link ended: ${test.status}.`}
        </div>
      )}

      <details style={{ marginTop: 10 }}>
        <summary style={{ fontSize: 12, fontWeight: 700, color: "#065f46", cursor: "pointer" }}>Step-by-step setup guide ({PROVIDER_LABEL[provider]})</summary>
        <Guide provider={provider} webhookUrl={p.webhookUrl} />
      </details>

      {view.recent?.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ fontSize: 12, fontWeight: 700, color: "#065f46", cursor: "pointer" }}>Recent payments</summary>
          <div style={{ ...css.note, marginTop: 4 }}>
            {view.recent.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "2px 0" }}>
                <span>{r.label}{r.test ? " · test" : ""} · {r.provider}</span>
                <b style={{ color: r.status === "paid" ? "#047857" : r.status === "pending" ? "#b45309" : "#b91c1c" }}>{r.status}</b>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
