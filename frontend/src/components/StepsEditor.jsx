import { styles } from "../app/styles.js";
import { CHAT_MODEL_DEFAULTS, ModelSelect, STEP_KINDS, stepDefaults } from "../app/config.jsx";
import { HeadersEditor } from "./DataTable.jsx";

function StepsEditor({ steps, onChange }) {
  const S = styles;
  const patch = (i, p) => onChange(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const hasChoice = steps.some((s) => s.kind === "choice");
  return (
    <div>
      {steps.map((s, i) => (
        <div key={i} style={{ marginBottom: 8, padding: 8, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: "#0f766e", flex: 1 }}>
              {i + 1}. {STEP_KINDS[s.kind]?.icon} {STEP_KINDS[s.kind]?.label}
            </span>
            <button style={S.miniBtn} title="Move up" onClick={() => move(i, -1)}>↑</button>
            <button style={S.miniBtn} title="Move down" onClick={() => move(i, 1)}>↓</button>
            <button style={{ ...S.miniBtn, color: "#ef4444" }} title="Remove step" onClick={() => onChange(steps.filter((_, j) => j !== i))}>✕</button>
          </div>
          {s.kind === "say" && (
            <textarea style={S.textarea} rows={2} value={s.message} placeholder="Message to send — {vars} allowed"
              onChange={(e) => patch(i, { message: e.target.value })} />
          )}
          {s.kind === "ask" && (<>
            <textarea style={{ ...S.textarea, marginBottom: 6 }} rows={2} value={s.question} placeholder="Question to ask"
              onChange={(e) => patch(i, { question: e.target.value })} />
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field} placeholder="save as variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <select style={{ ...S.input, width: 110 }} value={s.validate || "text"}
                onChange={(e) => patch(i, { validate: e.target.value })}>
                <option value="text">any text</option>
                <option value="number">number</option>
                <option value="email">email</option>
                <option value="phone">phone</option>
              </select>
            </div>
            <input style={S.input} value={s.ack || ""} placeholder={"reply after saving (optional) — e.g. Got it, {" + (s.field || "value") + "}!"}
              onChange={(e) => patch(i, { ack: e.target.value })} />
          </>)}
          {s.kind === "set" && (
            <div style={{ display: "flex", gap: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field} placeholder="variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <input style={{ ...S.input, flex: 1 }} value={s.value} placeholder="value"
                onChange={(e) => patch(i, { value: e.target.value })} />
            </div>
          )}
          {s.kind === "api" && (<>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <select style={{ ...S.input, width: 92 }} value={s.method || "GET"}
                onChange={(e) => patch(i, { method: e.target.value })}>
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input style={{ ...S.input, flex: 1 }} value={s.url || ""} placeholder="https://api.example.com/{var}"
                onChange={(e) => patch(i, { url: e.target.value })} />
            </div>
            <HeadersEditor value={Array.isArray(s.headers) ? s.headers : []}
              onChange={(headers) => patch(i, { headers })} />
            {(s.method || "GET") !== "GET" && (
              <textarea style={{ ...S.textarea, marginTop: 6 }} rows={2} value={s.body || ""}
                placeholder={'Body (JSON, {vars} ok) — {"name": "{name}"}'}
                onChange={(e) => patch(i, { body: e.target.value })} />
            )}
            <div style={{ display: "flex", gap: 6, marginTop: 6, marginBottom: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field || ""} placeholder="save response as variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <input style={{ ...S.input, flex: 1 }} value={s.jsonPath || ""} placeholder="JSON path (optional)"
                onChange={(e) => patch(i, { jsonPath: e.target.value })} />
            </div>
            <input style={S.input} value={s.errorMessage || ""} placeholder="message if the request fails"
              onChange={(e) => patch(i, { errorMessage: e.target.value })} />
          </>)}
          {s.kind === "ai" && (<>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <select style={{ ...S.input, width: 150 }} value={s.provider || "anthropic"}
                onChange={(e) => {
                  const provider = e.target.value;
                  patch(i, { provider, model: CHAT_MODEL_DEFAULTS[provider] || "" });
                }}>
                <option value="anthropic">Anthropic (Claude)</option>
                <option value="openai">OpenAI / compatible</option>
                <option value="gemini">Google Gemini</option>
              </select>
              <ModelSelect style={{ ...S.input, flex: 1 }} provider={s.provider || "anthropic"}
                value={s.model || ""} onChange={(model) => patch(i, { model })} />
            </div>
            <input style={{ ...S.input, marginBottom: 6 }} type="password" form="flowbot-credential-fields" value={s.apiKey || ""}
              placeholder="your provider API key (used server-side only)"
              onChange={(e) => patch(i, { apiKey: e.target.value.trim() })} />
            {(s.provider || "anthropic") === "openai" && (
              <input style={{ ...S.input, marginBottom: 6 }} value={s.baseUrl || ""}
                placeholder="base URL (optional — OpenAI-compatible provider…)"
                onChange={(e) => patch(i, { baseUrl: e.target.value.trim() })} />
            )}
            <textarea style={{ ...S.textarea, marginBottom: 6 }} rows={3} value={s.context || ""}
              placeholder="Business context — the AI's instructions"
              onChange={(e) => patch(i, { context: e.target.value })} />
            <input style={{ ...S.input, marginBottom: 6 }} value={s.greeting || ""}
              placeholder="greeting when AI chat starts"
              onChange={(e) => patch(i, { greeting: e.target.value })} />
            <input style={S.input} value={s.errorMessage || ""} placeholder="message if the AI can't reply"
              onChange={(e) => patch(i, { errorMessage: e.target.value })} />
            <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 4 }}>
              Customer chats with the AI until they type 0 — then the next step runs.
            </div>
          </>)}
          {s.kind === "choice" && (<>
            <input style={{ ...S.input, marginBottom: 6 }} value={s.prompt} placeholder="Prompt"
              onChange={(e) => patch(i, { prompt: e.target.value })} />
            {(s.options || []).map((o, oi) => (
              <div key={oi} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input style={{ ...S.input, flex: 1 }} value={o}
                  onChange={(e) => patch(i, { options: s.options.map((x, xj) => (xj === oi ? e.target.value : x)) })} />
                {s.options.length > 1 && (
                  <button style={S.miniBtn} onClick={() => patch(i, { options: s.options.filter((_, xj) => xj !== oi) })}>✕</button>
                )}
              </div>
            ))}
            {(s.options || []).length < 8 && (
              <button style={S.addBtn} onClick={() => patch(i, { options: [...(s.options || []), "New option"] })}>+ Add option</button>
            )}
            <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 4 }}>Each option becomes an output dot on the block.</div>
          </>)}
        </div>
      ))}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {Object.entries(STEP_KINDS).map(([kind, meta]) => (
          <button key={kind} style={{ ...styles.miniBtn, opacity: kind === "choice" && hasChoice ? 0.4 : 1 }}
            disabled={kind === "choice" && hasChoice}
            onClick={() => onChange([...steps.filter((s) => s.kind !== "choice"), stepDefaults[kind](), ...steps.filter((s) => s.kind === "choice")])}>
            + {meta.icon} {meta.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- guided tour for first-time visitors ---------- */

export default StepsEditor;
