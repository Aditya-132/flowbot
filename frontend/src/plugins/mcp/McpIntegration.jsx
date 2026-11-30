import React from "react";

// Claude/MCP integration UI is isolated from the main FlowBot builder.
export default function McpIntegration({ S, getToken, flash }) {
  return (
      {
        <div style={{ ...S.activateWrap, maxWidth: 760, margin: "24px auto", padding: 20 }}>
          <div style={{ ...S.credCard, padding: 24 }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>🔌</div>
            <h2 style={{ margin: "0 0 8px", color: "#0f172a" }}>Connect Claude to FlowBot</h2>
            <p style={{ color: "#64748b", lineHeight: 1.6, fontSize: 13 }}>
              Give Claude secure access to bots in your FlowBot account. Each person signs in with their own FlowBot account and authorizes access. No API key or DevTools token is needed.
            </p>
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, margin: "18px 0" }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", marginBottom: 6 }}>FLOWBOT MCP SERVER URL</div>
              <code style={{ fontSize: 13, wordBreak: "break-all" }}>{window.location.origin}/mcp</code>
              <button style={{ ...S.primaryBtn, display: "block", marginTop: 12 }} onClick={async () => {
                try { await navigator.clipboard.writeText(window.location.origin + "/mcp"); setMcpCopied(true); setTimeout(() => setMcpCopied(false), 2200); }
                catch { flash("Clipboard access unavailable. Copy the URL above.", true); }
              }}>{mcpCopied ? "✓ Copied" : "Copy server URL"}</button>
            </div>
            <ol style={{ color: "#334155", fontSize: 13, lineHeight: 1.9, paddingLeft: 20 }}>
              <li>Open Claude and go to <b>Settings → Connectors → Add custom connector</b>.</li>
              <li>Paste the FlowBot server URL above and save the connector.</li>
              <li>Choose <b>Connect</b> / <b>Authorize</b>. Sign in to FlowBot on the approval page and approve access.</li>
              <li>Claude receives a short-lived access token and can refresh it. You can revoke access from FlowBot.</li>
            </ol>
            <button style={S.primaryBtn} onClick={() => window.open("https://claude.ai/settings/connectors", "_blank", "noopener,noreferrer")}>Open Claude Connectors ↗</button>
            <button style={{ ...S.ghostBtn, marginLeft: 8, borderColor: "#fecaca", color: "#b91c1c" }} onClick={async () => {
              if (!window.confirm("Revoke all Claude OAuth connections for this FlowBot account? Claude will need to reconnect.")) return;
              try {
                const r = await fetch("/api/mcp/oauth", { method: "DELETE", headers: { Authorization: "Bearer " + getToken() } });
                const d = await r.json();
                if (!r.ok) throw new Error(d.error || "Could not revoke access");
                flash("Claude access revoked for this FlowBot account.");
              } catch (e) { flash(e.message, true); }
            }}>Revoke Claude access</button>
            <p style={{ color: "#94a3b8", fontSize: 11, lineHeight: 1.5, marginTop: 14 }}>
              Note: Claude requires the one-time custom connector setup in its own settings. FlowBot handles account authorization after that; it cannot silently install a connector into a user's Claude account.
            </p>
          </div>
        </div>
      }
  );
}
