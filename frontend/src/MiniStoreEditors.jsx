import { useState } from "react";

const inputStyle = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 7, padding: "8px 9px", fontSize: 12, color: "#0f172a", background: "#fff" };
const areaStyle = { ...inputStyle, minHeight: 58, resize: "vertical", fontFamily: "inherit" };
const labelStyle = { display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 5 };
const fieldStyle = { marginBottom: 11 };

function Field({ label, children }) {
  return <div style={fieldStyle}><label style={labelStyle}>{label}</label>{children}</div>;
}

export default function MiniStoreEditors({ type, config, onChange }) {
  const [uploading, setUploading] = useState({});
  const products = Array.isArray(config.products) ? config.products : [];
  const updateProduct = (index, patch) => {
    const next = products.map((product, i) => i === index ? { ...product, ...patch } : product);
    onChange({ products: next });
  };
  const uploadImage = async (index, file) => {
    if (!file) return;
    if (!config.cloudName?.trim() || !config.uploadPreset?.trim()) {
      alert("First enter your Cloudinary Cloud name and unsigned Upload Preset.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      alert("Please choose an image file.");
      return;
    }
    setUploading((current) => ({ ...current, [index]: true }));
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("upload_preset", config.uploadPreset.trim());
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName.trim())}/image/upload`, { method: "POST", body });
      const data = await response.json();
      if (!response.ok || !data.secure_url) throw new Error(data.error?.message || "Cloudinary upload failed.");
      updateProduct(index, { image: data.secure_url });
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
    <Field label="Twilio Quick Reply Content SID (optional)"><input style={inputStyle} value={config.twilioContentSid || ""} placeholder="HXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" onChange={(e) => onChange({ twilioContentSid: e.target.value.trim() })} /></Field>
    <p style={{ fontSize: 10, color: "#64748b", lineHeight: 1.45 }}>Twilio only: add an approved WhatsApp Quick Reply template with buttons named Add to Cart 1, Add to Cart 2 and Add to Cart 3 in the same order. Other providers use their native reply buttons where supported.</p>
    <div style={{ border: "1px solid #e2e8f0", borderRadius: 9, padding: 10, marginBottom: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 7 }}>Cloudinary image hosting</div>
      <Field label="Cloud name"><input style={inputStyle} value={config.cloudName || ""} placeholder="your-cloud-name" onChange={(e) => onChange({ cloudName: e.target.value.trim() })} /></Field>
      <Field label="Unsigned upload preset"><input style={inputStyle} value={config.uploadPreset || ""} placeholder="flowbot-products" onChange={(e) => onChange({ uploadPreset: e.target.value.trim() })} /></Field>
      <p style={{ fontSize: 10, color: "#64748b", lineHeight: 1.45, margin: 0 }}>Create an unsigned image upload preset in Cloudinary. Free-plan credits and bandwidth are shared across your Cloudinary account.</p>
    </div>
    {products.map((product, index) => <div key={index} style={{ border: "1px solid #cbd5e1", borderRadius: 9, padding: 10, marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <strong style={{ fontSize: 12, flex: 1 }}>Product {index + 1}</strong>
        <button type="button" style={{ border: 0, background: "transparent", color: "#dc2626", cursor: "pointer" }} disabled={products.length <= 1} onClick={() => onChange({ products: products.filter((_, i) => i !== index) })}>Remove</button>
      </div>
      <Field label="Product name"><input style={inputStyle} value={product.name || ""} onChange={(e) => updateProduct(index, { name: e.target.value })} placeholder="Product name" /></Field>
      <Field label="Price"><input style={inputStyle} type="number" min="0" step="0.01" value={product.price ?? ""} onChange={(e) => updateProduct(index, { price: e.target.value === "" ? "" : Number(e.target.value) })} placeholder="1999" /></Field>
      <Field label="Specifications"><textarea style={areaStyle} value={product.specifications || ""} onChange={(e) => updateProduct(index, { specifications: e.target.value })} placeholder="Size, material, colour, warranty..." /></Field>
      <Field label="Description"><textarea style={areaStyle} value={product.description || ""} onChange={(e) => updateProduct(index, { description: e.target.value })} placeholder="Short product description" /></Field>
      <Field label="Product image (optional, max 1)">
        <input type="file" accept="image/*" disabled={!!uploading[index]} onChange={(e) => uploadImage(index, e.target.files?.[0])} style={{ ...inputStyle, padding: 6 }} />
        {uploading[index] && <p style={{ fontSize: 11, color: "#0f766e" }}>Uploading to Cloudinary…</p>}
        {product.image && <div style={{ marginTop: 7 }}>
          <img src={product.image} alt={product.name || "Product"} style={{ width: 86, height: 86, objectFit: "cover", borderRadius: 7 }} />
          <button type="button" style={{ display: "block", border: 0, background: "transparent", color: "#dc2626", fontSize: 11, cursor: "pointer", padding: "5px 0" }} onClick={() => updateProduct(index, { image: "" })}>Remove image</button>
        </div>}
      </Field>
    </div>)}
    <button type="button" disabled={products.length >= 3} style={{ width: "100%", padding: 9, border: "1px dashed #0f766e", borderRadius: 7, background: "#f0fdfa", color: "#0f766e", fontWeight: 700, cursor: products.length >= 3 ? "not-allowed" : "pointer" }}
      onClick={() => onChange({ products: [...products, { name: "", price: 0, specifications: "", description: "", image: "" }] })}>+ Add product ({products.length}/3)</button>
    {products.length >= 3 && <p style={{ fontSize: 11, color: "#b45309", lineHeight: 1.45 }}>Maximum limit reached (3). Need more? Contact +91-7385041646.</p>}
    <p style={{ fontSize: 10, color: "#64748b", lineHeight: 1.45 }}>The 3-product limit applies to each Store Catalog block. Add more Store Catalog blocks for other categories; all products go into the same customer cart.</p>
  </>;
}
