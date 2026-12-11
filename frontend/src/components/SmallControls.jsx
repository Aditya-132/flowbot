import { styles } from "../app/styles.js";
import React from "react";

function Toggle({ on, onChange }) {
  return (
    <button onClick={() => onChange(!on)} aria-pressed={on}
      style={{ width: 46, height: 26, borderRadius: 999, border: "none", cursor: "pointer", background: on ? "#25D366" : "#cbd5e1", position: "relative", transition: "background .15s", flex: "none" }}>
      <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .15s", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
    </button>
  );
}
function Trunc({ text }) {
  return <div style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.4 }}>{text.length > 62 ? text.slice(0, 62) + "…" : text}</div>;
}
function ArrayEditor({ value, onChange }) {
  const isObjectList = value.some((item) => item && typeof item === "object" && !Array.isArray(item));
  const updateItem = (idx, next) => onChange(value.map((item, i) => (i === idx ? next : item)));
  const removeItem = (idx) => onChange(value.filter((_, i) => i !== idx));
  const addItem = () => {
    if (isObjectList) {
      const template = value[0] || { name: "New item", price: "" };
      onChange([...value, Object.fromEntries(Object.keys(template).map((k) => [k, k === "name" ? "New item" : ""]))]);
    } else {
      onChange([...value, "New option"]);
    }
  };
  return (
    <div>
      {value.map((item, idx) => (
        <div key={idx} style={{ marginBottom: 8, padding: 8, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
          {isObjectList ? Object.entries(item).map(([k, v]) => (
            <input key={k} style={{ ...styles.input, marginBottom: 6 }} placeholder={k} value={v}
              onChange={(e) => updateItem(idx, { ...item, [k]: e.target.value })} />
          )) : (
            <input style={styles.input} value={item} onChange={(e) => updateItem(idx, e.target.value)} />
          )}
          {value.length > 1 && <button style={{ ...styles.miniBtn, marginTop: 4 }} onClick={() => removeItem(idx)}>✕ remove</button>}
        </div>
      ))}
      <button style={styles.addBtn} onClick={addItem}>+ Add</button>
    </div>
  );
}

/* ---------- demo flow ---------- */

export { Toggle, Trunc, ArrayEditor };
