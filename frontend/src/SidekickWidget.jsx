import { useEffect, useRef, useState } from "react";
import { getToken } from "./api.js";

const starterPrompts = [
  "How do I create a WhatsApp chatbot?",
  "Explain the HTTP Request block",
  "Help me debug my workflow",
];

export default function SidekickWidget() {
  const [authenticated, setAuthenticated] = useState(() => !!getToken());
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hey! I'm FlowBot Sidekick. I know FlowBot's blocks, docs and workflows. What are you building today?" },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const sync = () => setAuthenticated(!!getToken());
    window.addEventListener("flowbot-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("flowbot-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function sendMessage(value = input) {
    const message = value.trim();
    if (!message || busy) return;
    const nextMessages = [...messages, { role: "user", content: message }];
    setMessages(nextMessages);
    setInput("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/sidekick/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(getToken() ? { Authorization: "Bearer " + getToken() } : {}),
        },
        body: JSON.stringify({
          message,
          history: messages.slice(-10).map(({ role, content }) => ({ role, content })),
          page: window.location.pathname,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Sidekick couldn't respond. Please try again.");
      setMessages((current) => [...current, {
        role: "assistant",
        content: data.reply || "I couldn't generate a response. Please try again.",
      }]);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && (
        <section style={styles.panel} aria-label="FlowBot Sidekick chat">
          <header style={styles.header}>
            <div style={styles.avatar}>✦</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={styles.title}>FlowBot Sidekick</div>
              <div style={styles.subtitle}><span style={styles.onlineDot} /> AI workflow assistant</div>
            </div>
            <button type="button" onClick={() => setMessages([{ role: "assistant", content: "Chat cleared. What can I help you build?" }])} style={styles.headerButton} title="New chat" aria-label="New chat">↻</button>
            <button type="button" onClick={() => setOpen(false)} style={styles.headerButton} title="Close" aria-label="Close Sidekick">×</button>
          </header>

          {!authenticated ? (
            <div style={{ ...styles.messages, justifyContent: "center", alignItems: "center", textAlign: "center" }}>
              <div style={{ fontSize: 30, marginBottom: 8 }}>✦</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0f766e" }}>Meet FlowBot Sidekick</div>
              <div style={{ maxWidth: 280, marginTop: 8, color: "#64748b", fontSize: 12, lineHeight: 1.6 }}>
                Your AI guide for building WhatsApp chatbots, understanding blocks and troubleshooting workflows.
              </div>
              <div style={{ marginTop: 14, padding: "9px 12px", borderRadius: 10, background: "#ecfdf5", color: "#087f70", fontSize: 11.5 }}>
                Sign in to FlowBot to start chatting with Sidekick.
              </div>
            </div>
          ) : (
          <>
          <div style={styles.messages}>
            {messages.map((message, index) => (
              <div key={index} style={{ ...styles.row, justifyContent: message.role === "user" ? "flex-end" : "flex-start" }}>
                <div style={{ ...styles.bubble, ...(message.role === "user" ? styles.userBubble : styles.assistantBubble) }}>
                  {message.content}
                </div>
              </div>
            ))}
            {busy && <div style={styles.typing}>Sidekick is thinking<span>…</span></div>}
            {error && <div style={styles.error}>{error}</div>}
            {messages.length === 1 && !busy && (
              <div style={styles.prompts}>
                {starterPrompts.map((prompt) => (
                  <button type="button" key={prompt} onClick={() => sendMessage(prompt)} style={styles.prompt}>{prompt}</button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={(event) => { event.preventDefault(); sendMessage(); }} style={styles.composer}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }}
              placeholder="Ask anything about FlowBot…"
              rows={1}
              maxLength={6000}
              style={styles.input}
              disabled={busy}
            />
            <button type="submit" disabled={!input.trim() || busy} style={{ ...styles.send, opacity: !input.trim() || busy ? 0.5 : 1 }} aria-label="Send message">↑</button>
          </form>
          <div style={styles.footer}>Sidekick can create drafts and test workflows. It won't activate bots or send live messages.</div>
          </>
          )}
        </section>
      )}
      <button type="button" onClick={() => setOpen((value) => !value)} style={styles.launcher} aria-label={open ? "Close Sidekick" : "Open FlowBot Sidekick"} title="Ask FlowBot Sidekick">
        {open ? "×" : <><span style={{ fontSize: 20 }}>✦</span><span>Ask Sidekick</span></>}
      </button>
    </>
  );
}

const styles = {
  launcher: {
    position: "fixed", right: 24, bottom: 22, zIndex: 120,
    display: "flex", alignItems: "center", gap: 9,
    padding: "13px 18px", border: 0, borderRadius: 999,
    background: "linear-gradient(135deg,#0f9f6e,#087f70)", color: "#fff",
    fontFamily: "'Sora','Segoe UI',system-ui,sans-serif", fontSize: 13, fontWeight: 700, cursor: "pointer",
    boxShadow: "0 10px 30px rgba(8,127,112,.32)",
  },
  panel: {
    position: "fixed", right: 24, bottom: 88, zIndex: 120,
    width: "min(390px, calc(100vw - 28px))",
    height: "min(620px, calc(100dvh - 120px))",
    display: "flex", flexDirection: "column", overflow: "hidden",
    background: "#fff", border: "1px solid #dbe7e2", borderRadius: 18,
    boxShadow: "0 24px 70px rgba(15,23,42,.24)",
    fontFamily: "'Sora','Segoe UI',system-ui,sans-serif", color: "#0f172a",
  },
  header: {
    display: "flex", alignItems: "center", gap: 10, padding: "14px 15px",
    color: "#fff", background: "linear-gradient(120deg,#087f70,#0f9f6e)",
  },
  avatar: { width: 36, height: 36, display: "grid", placeItems: "center", borderRadius: 12, background: "rgba(255,255,255,.2)", fontSize: 21 },
  title: { fontSize: 14, fontWeight: 800 },
  subtitle: { display: "flex", alignItems: "center", gap: 6, marginTop: 3, fontSize: 10.5, opacity: 0.9 },
  onlineDot: { width: 7, height: 7, borderRadius: "50%", background: "#86efac" },
  headerButton: { width: 30, height: 30, border: "1px solid rgba(255,255,255,.28)", borderRadius: 8, background: "rgba(255,255,255,.12)", color: "#fff", fontSize: 19, cursor: "pointer" },
  messages: { flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12, background: "#f7faf9" },
  row: { display: "flex", width: "100%" },
  bubble: { maxWidth: "88%", padding: "11px 13px", borderRadius: 14, fontSize: 12.5, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  assistantBubble: { background: "#fff", border: "1px solid #e3ebe7", borderTopLeftRadius: 4, color: "#24352f" },
  userBubble: { background: "#dcfce7", border: "1px solid #bbf7d0", borderTopRightRadius: 4, color: "#14532d" },
  typing: { alignSelf: "flex-start", color: "#64748b", fontSize: 11.5, padding: "4px 8px" },
  error: { padding: 9, borderRadius: 9, background: "#fef2f2", color: "#b91c1c", fontSize: 11.5 },
  prompts: { display: "flex", flexDirection: "column", gap: 7, marginTop: 5 },
  prompt: { textAlign: "left", padding: "9px 11px", borderRadius: 10, border: "1px solid #cfe6dc", background: "#fff", color: "#087f70", fontSize: 11.5, cursor: "pointer" },
  composer: { display: "flex", alignItems: "flex-end", gap: 8, padding: 11, borderTop: "1px solid #e5eee9", background: "#fff" },
  input: { flex: 1, minWidth: 0, resize: "none", border: "1px solid #dce7e1", borderRadius: 11, padding: "10px 12px", outline: "none", fontFamily: "'Sora','Segoe UI',system-ui,sans-serif", fontSize: 12.5, lineHeight: 1.45, maxHeight: 100, color: "#0f172a" },
  send: { width: 38, height: 38, flex: "none", border: 0, borderRadius: 11, background: "#0f9f6e", color: "#fff", fontSize: 21, cursor: "pointer" },
  footer: { padding: "7px 12px", borderTop: "1px solid #eef2f0", color: "#87948e", fontSize: 9.5, lineHeight: 1.4, textAlign: "center" },
};
