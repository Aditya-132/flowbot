import { useEffect, useState } from "react";
import { api } from "./api.js";

const inputStyle = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 7, padding: "8px 9px", fontSize: 12, color: "#0f172a", background: "#fff" };
const areaStyle = { ...inputStyle, minHeight: 58, resize: "vertical", fontFamily: "inherit" };
const labelStyle = { display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 5 };
const fieldStyle = { marginBottom: 11 };

function Field({ label, children }) {
  return <div style={fieldStyle}><label style={labelStyle}>{label}</label>{children}</div>;
}

export default function MiniStoreEditors({ type, config, onChange }) {
  const [uploading, setUploading] = useState({});
  const [catalogLimit, setCatalogLimit] = useState(3);
  const [planName, setPlanName] = useState("Free");
  useEffect(() => {
    let active = true;
    Promise.all([api.billingPlans(), api.currentSubscription()])
      .then(([planResult, currentResult]) => {
        if (!active) return;
        const plans = planResult.plans || [];
        const subscription = currentResult.subscription;
        const currentPlan = plans.find((plan) => plan.id === subscription?.plan_id)
          || plans.find((plan) => Number(plan.monthly_price) === 0)
          || plans.find((plan) => plan.id === "free");
        const limit = Number(currentPlan?.limits?.catalogProductsPerBlock);
        setCatalogLimit(Number.isFinite(limit) && limit > 0 ? limit : 3);
        setPlanName(currentPlan?.name || "Free");
      })
      .catch(() => {
        if (active) {
          setCatalogLimit(3);
          setPlanName("Free");
        }
      });
    return () => { active = false; };
  }, []);
  const products = Array.isArray(config.products) ? config.products : [];
  const updateProduct = (index, patch) => {
    const next = products.map((product, i) => i === index ? { ...product, ...patch } : product);
    onChange({ products: next });
  };
  const uploadImage = async (index, file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Please choose an image file.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert("Image must be 4 MB or smaller.");
      return;
    }
    setUploading((current) => ({ ...current, [index]: true }));
    try {
      const data = await api.uploadMiniStoreImage(file);
      updateProduct(index, { image: data.url });
    } catch (error) {
      alert(error.message || "Image upload failed.");
    } finally {
      setUploading((current) => ({ ...current, [index]: false }));
    }
  };

  if (type === "cart") return <>
    <Field label="Cart heading"><input style={inputStyle} value={config.title || "Your cart"} onChange={(e) => onChange({ title: e.target.value })} /></Field>
    <Field label="Currency symbol"><input style={inputStyle} value={config.currency || "₹"} onChange={(e) => onChange({ currency: e.target.value })} /></Field>
    <Field label="Checkout confirmation message"><textarea style={areaStyle} value={config.checkoutMessage || ""} onChange={(e) => onChange({ checkoutMessage: e.target.value })} /></Field>
    <p style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>One Cart block collects products from every Store Catalog block for the current customer. Customers can update quantities, remove items and checkout. Connect this block to a Payment Gateway or Payment Link block if you want to collect payment.</p>
  </>;

  return <>
    <Field label="Catalog heading"><input style={inputStyle} value={config.title || ""} onChange={(e) => onChange({ title: e.target.value })} /></Field>
    <Field label="Currency symbol"><input style={inputStyle} value={config.currency || "₹"} onChange={(e) => onChange({ currency: e.target.value })} /></Field>
    {products.map((product, index) => <div key={index} style={{ border: "1px solid #cbd5e1", borderRadius: 9, padding: 10, marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <strong style={{ fontSize: 12, flex: 1 }}>Product {index + 1}</strong>
        <button type="button" style={{ border: 0, background: "transparent", color: "#dc2626", cursor: "pointer" }} disabled={products.length <= 1} onClick={() => onChange({ products: products.filter((_, i) => i !== index) })}>Remove</button>
      </div>
      <Field label="Product name"><input style={inputStyle} value={product.name || ""} onChange={(e) => updateProduct(index, { name: e.target.value })} placeholder="Product name" /></Field>
      <Field label="Price"><input style={inputStyle} type="number" min="0" step="0.01" value={product.price ?? ""} onChange={(e) => updateProduct(index, { price: e.target.value === "" ? "" : Number(e.target.value) })} placeholder="1999" /></Field>
      <Field label="Specifications"><textarea style={areaStyle} value={product.specifications || ""} onChange={(e) => updateProduct(index, { specifications: e.target.value })} placeholder="Size, material, colour, warranty..." /></Field>
      <Field label="Description"><textarea style={areaStyle} value={product.description || ""} onChange={(e) => updateProduct(index, { description: e.target.value })} placeholder="Short product description" /></Field>
      <Field label="Product image (optional, max 1 · 4 MB max)">
        <input type="file" accept="image/*" disabled={!!uploading[index]} onChange={(e) => uploadImage(index, e.target.files?.[0])} style={{ ...inputStyle, padding: 6 }} />
        {uploading[index] && <p style={{ fontSize: 11, color: "#0f766e" }}>Uploading image…</p>}
        {product.image && <div style={{ marginTop: 7 }}>
          <img src={product.image} alt={product.name || "Product"} style={{ width: 86, height: 86, objectFit: "cover", borderRadius: 7 }} />
          <button type="button" style={{ display: "block", border: 0, background: "transparent", color: "#dc2626", fontSize: 11, cursor: "pointer", padding: "5px 0" }} onClick={() => updateProduct(index, { image: "" })}>Remove image</button>
        </div>}
      </Field>
    </div>)}
    {products.length < catalogLimit ? (
      <button type="button" style={{ width: "100%", padding: 9, border: "1px dashed #0f766e", borderRadius: 7, background: "#f0fdfa", color: "#0f766e", fontWeight: 700, cursor: "pointer" }}
        onClick={() => onChange({ products: [...products, { name: "", price: 0, specifications: "", description: "", image: "" }] })}>+ Add product ({products.length}/{catalogLimit})</button>
    ) : (
      <div role="alert" style={{ marginTop: 8, padding: 12, border: "1px solid #fbbf24", borderRadius: 8, background: "#fffbeb", color: "#92400e" }}>
        <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.5 }}>
          To add more than {catalogLimit} products, please upgrade your plan.
        </div>
        <div style={{ fontSize: 11, marginTop: 3, lineHeight: 1.45 }}>
          Your {planName} plan supports {catalogLimit} products per Store Catalog block.
        </div>
        <button type="button" onClick={() => window.location.assign("/billing")} style={{ marginTop: 9, padding: "8px 12px", border: 0, borderRadius: 7, background: "#b45309", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
          Please upgrade for more usage
        </button>
      </div>
    )}
    <p style={{ fontSize: 10, color: "#64748b", lineHeight: 1.45 }}>Your {planName} plan allows {catalogLimit} products per Store Catalog block. Add more Store Catalog blocks for other categories; all products go into the same customer cart. Upload images directly—no Cloudinary account details needed here.</p>
    <div style={{ marginTop: 10, padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontSize: 11, color: "#475569" }}>For more usage, upgrade your plan.</span>
      <button type="button" onClick={() => window.location.assign("/billing")} style={{ padding: "7px 11px", border: 0, borderRadius: 7, background: "#0f766e", color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>Upgrade for more usage</button>
    </div>
  </>;
}
