import React from "react";
import { styles } from "../app/styles.js";
import { fmtTs } from "../app/flowUtils.js";

function HeadersEditor({ value, onChange }) {
  return (
    <div>
      {value.map((h, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <input style={{ ...styles.input, flex: 1 }} placeholder="Header" value={h.key || ""}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
          <input style={{ ...styles.input, flex: 1 }} placeholder="Value — {vars} ok" value={h.value || ""}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <button style={styles.miniBtn} title="Remove header" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button style={styles.addBtn} onClick={() => onChange([...value, { key: "", value: "" }])}>+ Add header</button>
    </div>
  );
}
// Export the data table as a CSV file (Excel-safe: UTF-8 BOM, quoted cells, formula-injection guard).
function exportDataCsv(columns, rows, name) {
  const esc = (v) => {
    let t = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t) && !/^[+-]?\d+(\.\d+)?$/.test(t) && !/^\+?[\d\s()-]+$/.test(t)) t = "'" + t;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const head = ["Name", "Phone", ...columns, "Channel", "Last updated"];
  const lines = [head, ...rows.map((r) => [
    r.name ?? "", r.phone ?? "",
    ...columns.map((c) => r.vars?.[c] ?? ""),
    r.channel ?? "", r.updatedAt ? new Date(r.updatedAt).toISOString() : "",
  ])].map((l) => l.map(esc).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = String(name || "flowbot").replace(/[^\w\-]+/g, "_").slice(0, 60);
  a.href = url; a.download = `${safe}-data-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Read-only table of collected variables: one row per contact, one column per variable.
function DataTable({ columns, rows }) {
  if (!rows.length) {
    return (
      <div style={{ padding: 28, textAlign: "center", color: "#64748b", fontSize: 13, border: "1px dashed #cbd5e1", borderRadius: 12, marginTop: 10, lineHeight: 1.6 }}>
        No data yet. The fields you set up in your flow (Collect Info and similar blocks) show up here next to the
        customer's name and phone number — your <b>simulator</b> tests appear too, with the phone shown as <b>simulator</b>.
        {columns.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 12 }}>
            Your columns: {columns.map((c) => (
              <span key={c} style={{ display: "inline-block", background: "#e2e8f0", color: "#334155", borderRadius: 999, padding: "1px 9px", margin: "2px 3px", fontWeight: 700 }}>{c}</span>
            ))}
          </div>
        )}
      </div>
    );
  }
  const th = { position: "sticky", top: 0, background: "#f1f5f9", textAlign: "left", padding: "8px 10px", fontSize: 11.5, fontWeight: 800, color: "#334155", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" };
  const td = { padding: "7px 10px", fontSize: 12.5, color: "#0f172a", borderBottom: "1px solid #f1f5f9", verticalAlign: "top", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  return (
    <div style={{ overflow: "auto", maxHeight: "58vh", border: "1px solid #e2e8f0", borderRadius: 10, marginTop: 10 }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={th}>Name</th>
            <th style={th}>Phone</th>
            {columns.map((c) => <th key={c} style={th}>{c}</th>)}
            <th style={th}>Channel</th>
            <th style={th}>Last updated</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td style={{ ...td, fontWeight: 700 }} title={r.name ?? ""}>
                {r.name ?? <span style={{ color: "#cbd5e1", fontWeight: 500 }}>—</span>}
              </td>
              <td style={{ ...td, fontWeight: 700 }}>
                {r.phone === "simulator"
                  ? <span style={{ background: "#ede9fe", color: "#5b21b6", borderRadius: 999, padding: "1px 8px", fontSize: 11.5 }}>simulator</span>
                  : r.phone ?? <span style={{ color: "#94a3b8", fontWeight: 500 }}>null</span>}
              </td>
              {columns.map((c) => (
                <td key={c} style={td} title={r.vars?.[c] ?? ""}>
                  {r.vars?.[c] ?? <span style={{ color: "#cbd5e1" }}>—</span>}
                </td>
              ))}
              <td style={{ ...td, color: "#64748b" }}>{r.channel}</td>
              <td style={{ ...td, color: "#64748b" }}>{fmtTs(r.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


export { HeadersEditor, exportDataCsv, DataTable };
