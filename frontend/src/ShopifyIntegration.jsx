import { useCallback, useEffect, useState } from "react";
import { getToken } from "./api";

const card = { background: "#f8fafc", border: "1px solid #dbe3ee", borderRadius: 11, padding: 11, marginBottom: 10 };
const button = { border: 0, borderRadius: 8, padding: "8px 11px", background: "#128C7E", color: "#fff", fontWeight: 750, cursor: "pointer", fontSize: 12 };
const input = { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "1px solid #cbd5e1", borderRadius: 8, margin: "7px 0", font: "inherit", fontSize: 12 };

export default function ShopifyIntegration({ hasPremiumAccess = false }) {
  const [shop, setShop] = useState("");
  const [stores, setStores] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const token = () => getToken() || "";

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/shopify/status", { headers: { Authorization: "Bearer " + token() } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load Shopify status.");
      setStores(data.stores || []);
    } catch (error) { setMessage(error.message); }
  }, []);

  useEffect(() => {
    load();
    const onAuthChange = () => load();
    window.addEventListener("flowbot-auth-change", onAuthChange);
    if (new URLSearchParams(window.location.search).get("shopify") === "connected") {
      setMessage("Shopify store connected successfully.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    return () => window.removeEventListener("flowbot-auth-change", onAuthChange);
  }, [load]);

  const connect = () => {
    const domain = shop.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) {
      setMessage("Enter your Shopify domain, e.g. your-store.myshopify.com.");
      return;
    }
    setBusy(true); setMessage("");
    fetch("/api/shopify/connect?format=json&shop=" + encodeURIComponent(domain), {
      headers: { Authorization: "Bearer " + token() },
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || "Could not start Shopify authorization.");
      window.location.href = data.url;
    }).catch((error) => { setMessage(error.message); setBusy(false); });
  };

  const register = async (domain) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/shopify/" + encodeURIComponent(domain) + "/webhooks/register", {
        method: "POST", headers: { Authorization: "Bearer " + token() },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not register Shopify webhooks.");
      setMessage("Workflow triggers enabled for " + domain + ": " + (data.webhooks || []).map((w) => w.topic).join(", "));
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  const disconnect = async (domain) => {
    if (!window.confirm("Disconnect " + domain + " from FlowBot?")) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/shopify/" + encodeURIComponent(domain), {
        method: "DELETE", headers: { Authorization: "Bearer " + token() },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Disconnect failed.");
      setStores((items) => items.filter((item) => item.shop_domain !== domain));
      setMessage("Disconnected " + domain + ".");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  const sync = async (domain) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/shopify/" + encodeURIComponent(domain) + "/products/sync", {
        method: "POST", headers: { Authorization: "Bearer " + token() },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Product sync failed.");
      setMessage("Synced " + (data.count ?? data.products?.length ?? 0) + " products from " + domain + ".");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  if (!hasPremiumAccess) return <section style={{ ...card, background: "#fffbeb", borderColor: "#fbbf24" }}>
    <div style={{ fontSize: 14, fontWeight: 850, color: "#92400e" }}>⭐ Shopify integration · Premium</div>
    <p style={{ margin: "7px 0 12px", fontSize: 12, color: "#78350f", lineHeight: 1.55 }}>Connect Shopify and use Shopify workflow blocks with a Starter or Scale plan.</p>
    <button type="button" style={button} onClick={() => window.location.assign("/billing")}>Please upgrade for more usage</button>
  </section>;

  return <section style={{ marginBottom: 16 }}>
    <div style={{ ...card, background: "linear-gradient(135deg,#f0fdf4,#f8fafc)", borderColor: "#a7f3d0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 5 }}>
        <span style={{ fontSize: 25 }}>🛍️</span>
        <div><div style={{ fontSize: 14, fontWeight: 850, color: "#0f172a" }}>Shopify</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>Connect your store and bring commerce events into WhatsApp workflows.</div></div>
      </div>
      <input style={input} value={shop} onChange={(e) => setShop(e.target.value)} placeholder="your-store.myshopify.com" />
      <button style={{ ...button, opacity: busy ? .6 : 1 }} disabled={busy} onClick={connect}>{busy ? "Connecting…" : "Connect Shopify store ↗"}</button>
      {stores.map((store) => <div key={store.shop_domain} style={{ ...card, marginTop: 10, marginBottom: 0, background: "#fff" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div><div style={{ fontWeight: 800, fontSize: 12, color: "#0f172a" }}>{store.shop_domain}</div>
            <div style={{ fontSize: 10, color: "#059669", marginTop: 3 }}>● Connected</div></div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={{ ...button, opacity: busy ? .6 : 1 }} disabled={busy} onClick={() => sync(store.shop_domain)}>↻ Sync products</button>
            <button style={{ ...button, background: "#334155", opacity: busy ? .6 : 1 }} disabled={busy} onClick={() => register(store.shop_domain)}>⚡ Enable workflow triggers</button>
            <button style={{ ...button, background: "#fff", color: "#b91c1c", border: "1px solid #fecaca" }} disabled={busy} onClick={() => disconnect(store.shop_domain)}>Disconnect</button>
          </div>
        </div>
      </div>)}
    </div>
    <div style={card}>
      <div style={{ fontWeight: 800, fontSize: 12, marginBottom: 7 }}>Available workflow events & actions</div>
      <div style={{ fontSize: 11, color: "#475569", lineHeight: 1.7 }}>
        <b>Triggers:</b> New Order · Order Updated · Product Updated<br/>
        <b>Actions:</b> Get Products · Get Order · Create / Update Product · Update Order Note
      </div>
      <div style={{ fontSize: 10, color: "#92400e", background: "#fffbeb", borderRadius: 7, padding: 8, marginTop: 8 }}>
        Register webhooks after connecting your store. Add Shopify Trigger / Shopify Action blocks in the flow builder under Integrations.
      </div>
    </div>
    {message && <div role="status" style={{ fontSize: 11, color: "#0f766e", background: "#ecfdf5", borderRadius: 7, padding: 8, marginBottom: 8 }}>{message}</div>}
  </section>;
}
