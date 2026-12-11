import { useState } from "react";
import { api } from "./api.js";

export default function AccountSettings({ onClose, onDeleted }) {
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const scheduleDeletion = async () => {
    if (confirmText !== "DELETE") return;
    setBusy(true);
    setError("");
    try {
      await api.requestAccountDeletion();
      onDeleted();
    } catch (e) {
      setError(e.message || "Could not schedule account deletion.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="presentation" onClick={onClose} style={S.backdrop}>
      <section role="dialog" aria-modal="true" aria-labelledby="account-settings-title" onClick={(e) => e.stopPropagation()} style={S.panel}>
        <div style={S.header}>
          <div>
            <div style={S.eyebrow}>ACCOUNT</div>
            <h2 id="account-settings-title" style={S.title}>Settings</h2>
          </div>
          <button type="button" onClick={onClose} style={S.close} aria-label="Close settings">×</button>
        </div>
        <div style={S.section}>
          <h3 style={S.sectionTitle}>Delete account</h3>
          <p style={S.copy}>Your account will be deactivated immediately. Your bots, flows and chat history will no longer be accessible.</p>
          <div style={S.notice}>
            <strong>30-day recovery period</strong>
            <span>You can cancel deletion by logging in again within 30 days. Logging in restores your account and keeps your flows and chats.</span>
          </div>
          <p style={S.copy}>After 30 days, your account and associated data will be permanently deleted, except information we are legally required to retain.</p>
          <label style={S.label} htmlFor="delete-confirm">Type DELETE to confirm</label>
          <input id="delete-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" style={S.input} autoComplete="off" />
          {error && <p role="alert" style={S.error}>{error}</p>}
          <div style={S.actions}>
            <button type="button" onClick={onClose} style={S.cancel}>Cancel</button>
            <button type="button" onClick={scheduleDeletion} disabled={busy || confirmText !== "DELETE"} style={{ ...S.delete, opacity: busy || confirmText !== "DELETE" ? 0.5 : 1 }}>
              {busy ? "Scheduling…" : "Schedule account deletion"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

const S = {
  backdrop: { position: "fixed", inset: 0, zIndex: 10000, background: "rgba(15,23,42,.48)", display: "grid", placeItems: "center", padding: 16 },
  panel: { width: "min(520px, 100%)", background: "#fff", color: "#172033", borderRadius: 16, boxShadow: "0 24px 80px rgba(15,23,42,.24)", overflow: "hidden", fontFamily: "inherit" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 22px", borderBottom: "1px solid #e5e7eb" },
  eyebrow: { color: "#64748b", fontSize: 10, fontWeight: 800, letterSpacing: 1.2 },
  title: { margin: "4px 0 0", fontSize: 21, fontWeight: 800 },
  close: { border: 0, background: "transparent", fontSize: 26, color: "#64748b", cursor: "pointer" },
  section: { padding: 22 },
  sectionTitle: { margin: "0 0 8px", fontSize: 16 },
  copy: { margin: "8px 0", color: "#475569", fontSize: 13, lineHeight: 1.6 },
  notice: { display: "grid", gap: 5, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: 13, color: "#166534", fontSize: 12, lineHeight: 1.55, margin: "14px 0" },
  label: { display: "block", margin: "18px 0 6px", fontSize: 12, fontWeight: 700 },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 8, padding: "11px 12px", font: "inherit", fontSize: 13 },
  error: { color: "#b91c1c", fontSize: 12 },
  actions: { display: "flex", justifyContent: "flex-end", gap: 9, marginTop: 20, flexWrap: "wrap" },
  cancel: { border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", padding: "10px 14px", fontWeight: 700, cursor: "pointer" },
  delete: { border: 0, borderRadius: 8, background: "#b91c1c", color: "#fff", padding: "10px 14px", fontWeight: 700, cursor: "pointer" },
};
