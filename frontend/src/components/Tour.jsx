import { styles } from "../app/styles.js";
import { useEffect, useState } from "react";

const TOUR_STEPS = [
  { target: null, title: "👋 Welcome to FlowBot!", body: "Build a real WhatsApp bot by drawing a flowchart — no code needed. This 60-second tour shows you everything." },
  { target: "palette", title: "🧱 Feature blocks", body: "40 ready-made blocks — menus, FAQs, bookings, payments, API calls, even AI chat. Click any block to drop it on the canvas. You can also invent your own in the Block Lab." },
  { target: "canvas", title: "🎨 The canvas — your bot", body: "This flowchart IS your bot. Drag blocks by their colored header. To connect two blocks, drag from a block's right dot onto the next block. Click a wire to delete it." },
  { target: "inspector", title: "⚙️ Block settings", body: "Click any block on the canvas and edit its texts, options and behavior here. Use {variables} like {name} to personalize messages." },
  { target: "ai-builder", title: "✨ Or just describe it — AI Builder", body: "Type what you want — \"a bot for my restaurant with menu and table booking\" — in any language, and the whole flowchart appears on your canvas. Uses your own AI key." },
  { target: "save", title: "💾 Save your bot", body: "Saving needs a free account and keeps your bot on the server — ready for the simulator and for going live." },
  { target: "tabs", title: "🚀 Code, test & go live", body: "Tab 2 shows your bot's complete source code (download as ZIP — it's yours). Tab 3 has a WhatsApp-style simulator and one-click activation on Meta, Twilio, Green API or Whapi." },
  { target: null, title: "🎉 You're ready!", body: "Pro tip: pick a ready-made bot from \"Start from template…\" and customize it. Reopen this tour anytime with the ❓ button in the header." },
];

function Tour({ step, setStep, onClose }) {
  const s = TOUR_STEPS[step];
  const [rect, setRect] = useState(null);
  useEffect(() => {
    const measure = () => {
      if (!s.target) return setRect(null);
      const el = document.querySelector(`[data-tour="${s.target}"]`);
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step, s.target]);

  const vw = window.innerWidth, vh = window.innerHeight;
  const W = 320, H = 240;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let cardStyle;
  if (!rect) {
    cardStyle = { top: "50%", left: "50%", transform: "translate(-50%,-50%)" };
  } else if (rect.left + rect.width + W + 28 < vw) {
    cardStyle = { top: clamp(rect.top, 12, vh - H), left: rect.left + rect.width + 14 };
  } else if (rect.left - W - 28 > 0) {
    cardStyle = { top: clamp(rect.top, 12, vh - H), left: rect.left - W - 14 };
  } else {
    const below = rect.top + rect.height + 14;
    cardStyle = { top: below + H < vh ? below : Math.max(12, rect.top - H - 14), left: clamp(rect.left, 12, vw - W - 12) };
  }

  return (
    <>
      {rect ? (
        <div style={{
          position: "fixed", zIndex: 94, pointerEvents: "none",
          top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12,
          border: "2.5px solid #25D366", borderRadius: 12,
          boxShadow: "0 0 0 9999px rgba(15,23,42,.55)",
        }} />
      ) : (
        <div style={{ position: "fixed", inset: 0, zIndex: 94, background: "rgba(15,23,42,.55)" }} onClick={onClose} />
      )}
      <div style={{
        position: "fixed", zIndex: 95, width: W, background: "#ffffff", borderRadius: 14,
        padding: 16, boxShadow: "0 20px 50px rgba(15,23,42,.35)", border: "1px solid #e2e8f0", ...cardStyle,
      }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>{s.title}</div>
        <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.6, marginBottom: 12 }}>{s.body}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", gap: 4, marginRight: "auto" }}>
            {TOUR_STEPS.map((_, i) => (
              <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: i === step ? "#25D366" : "#dbe3ee" }} />
            ))}
          </div>
          <button style={styles.miniBtn} onClick={onClose}>Skip</button>
          {step > 0 && <button style={styles.miniBtn} onClick={() => setStep(step - 1)}>← Back</button>}
          <button style={{ ...styles.primaryBtn, padding: "6px 14px", fontSize: 12 }}
            onClick={() => (step + 1 < TOUR_STEPS.length ? setStep(step + 1) : onClose())}>
            {step + 1 < TOUR_STEPS.length ? "Next →" : "Let's build! 🚀"}
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------- small components ---------- */
// key/value pairs for the HTTP Request block + api steps ({vars} allowed in values)

export default Tour;
