import { styles } from "../app/styles.js";
import { ArrayEditor } from "./SmallControls.jsx";

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 5 }}>{label}</div>
      {children}
    </div>
  );
}
function GenericConfig({ node, updateConfig }) {
  const patch = (key, value) => updateConfig(node.id, { [key]: value });
  return (
    <>
      {Object.entries(node.config || {}).map(([key, value]) => (
        <Field key={key} label={key.replace(/([A-Z])/g, " $1")}>
          {Array.isArray(value) ? (
            <ArrayEditor value={value} onChange={(next) => patch(key, next)} />
          ) : typeof value === "number" ? (
            <input style={styles.input} type="number" value={value} onChange={(e) => patch(key, Number(e.target.value))} />
          ) : longField(key, value) ? (
            <textarea style={styles.textarea} rows={3} value={value}
              onChange={(e) => patch(key, e.target.value)} />
          ) : key === "tone" ? (
            <select style={styles.input} value={value || "friendly"} onChange={(e) => patch(key, e.target.value)}>
              <option value="professional">Professional</option>
              <option value="friendly">Friendly</option>
              <option value="casual">Casual</option>
              <option value="empathetic">Empathetic</option>
              <option value="custom">Custom</option>
            </select>
          ) : (
            <input style={styles.input} value={value}
              onChange={(e) => patch(key, e.target.value)} />
          )}
        </Field>
      ))}
    </>
  );
}
function longField(key, value) {
  return /message|question|description|caption|note|policy|ack|notFound|thanks|context|instructions|customTone/i.test(key) || String(value || "").length > 54;
}

export { Field, GenericConfig };
