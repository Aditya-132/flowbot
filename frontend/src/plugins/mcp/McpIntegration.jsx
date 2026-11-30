import React, { useState } from "react";

export default function McpIntegration({ S, getToken, flash }) {
  const [busy, setBusy] = useState(false);

  const connectClaude = () => {
    const connectorUrl = window.location.origin + "/mcp";
    const installUrl = "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=FlowBot&connectorUrl=" + encodeURIComponent(connectorUrl);
    window.open(installUrl, "_blank", "noopener,noreferrer");
  };

  const revokeAccess = async () => {
    setBusy(true);
    try {
      const token = getToken();
      const response = await fetch("/api/mcp/oauth", {
        method: "DELETE",
        headers: { Authorization: "Bearer " + token },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not revoke Claude access");
      flash(data.message || "Claude access revoked");
    } catch (error) {
      flash(error.message || "Could not revoke Claude access", true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ ...S.activateWrap, alignItems: "flex-start" }}>
      <div style={{ ...S.credCard, width: 520, maxWidth: "100%" }}>
        <div style={S.paneTitle}>Connect FlowBot to Claude</div>
        <p style={{ fontSize: 13, color: "#64748b", lineHeight: 1.6 }}>
          Let Claude securely access the bots in your FlowBot account using OAuth. You will sign in and approve access on FlowBot before Claude can use your bots.
        </p>
        <button style={{ ...S.primaryBtn, width: "100%" }} onClick={connectClaude}>
          ⚡ Add FlowBot to Claude ↗
        </button>
        <div style={{ marginTop: 14, fontSize: 12, color: "#64748b", lineHeight: 1.7 }}>
          1. Open the FlowBot connector page in Claude.<br />
          2. Select Connect and sign in to FlowBot if asked.<br />
          3. Review and approve the requested access.<br />
          4. Claude can then list, create, inspect, update and simulate your bots.
        </div>
        <button
          style={{ ...S.ghostBtn, width: "100%", marginTop: 16, opacity: busy ? 0.6 : 1 }}
          disabled={busy}
          onClick={revokeAccess}
        >
          {busy ? "Revoking…" : "Revoke Claude access"}
        </button>
        <div style={{ marginTop: 10, fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
          You can revoke OAuth access at any time. Existing legacy MCP tokens are managed separately.
        </div>
      </div>
    </div>
  );
}
