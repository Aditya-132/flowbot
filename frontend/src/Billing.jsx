import { useEffect, useState } from "react";
import { api } from "./api.js";

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(!!window.Razorpay), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT;
    script.async = true;
    script.onload = () => resolve(!!window.Razorpay);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const money = (value) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0,
}).format(Number(value || 0));

const styles = {
  page: { minHeight: "100vh", padding: "36px 20px 60px", background: "#f7faf8", color: "#10251a", fontFamily: "Inter,system-ui,sans-serif" },
  wrap: { maxWidth: 1080, margin: "0 auto" },
  top: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 32, flexWrap: "wrap" },
  link: { color: "#047857", fontWeight: 700, textDecoration: "none", fontSize: 13 },
  heading: { fontSize: "clamp(26px,4vw,38px)", fontWeight: 850, letterSpacing: "-1.2px", margin: "0 0 8px" },
  muted: { color: "#64748b", lineHeight: 1.6, fontSize: 14 },
  toggle: { display: "inline-flex", gap: 4, padding: 4, borderRadius: 12, background: "#e8f1eb", margin: "22px 0 28px" },
  toggleButton: (active) => ({ border: 0, borderRadius: 9, padding: "9px 14px", background: active ? "#fff" : "transparent", color: active ? "#065f46" : "#64748b", fontWeight: 750, cursor: "pointer", boxShadow: active ? "0 1px 4px #0001" : "none" }),
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14, alignItems: "stretch" },
  card: { display: "flex", flexDirection: "column", gap: 12, background: "#fff", border: "1px solid #dce8e0", borderRadius: 16, padding: 20, boxShadow: "0 8px 24px #1231" },
  name: { fontSize: 18, fontWeight: 850, margin: 0 },
  price: { fontSize: 28, fontWeight: 900, letterSpacing: "-1px" },
  button: { width: "100%", border: 0, borderRadius: 10, padding: "12px 14px", background: "#059669", color: "#fff", fontWeight: 800, cursor: "pointer", marginTop: "auto" },
  error: { background: "#fff1f2", border: "1px solid #fecdd3", color: "#9f1239", borderRadius: 10, padding: 12, fontSize: 13, margin: "16px 0" },
  success: { background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", borderRadius: 10, padding: 12, fontSize: 13, margin: "16px 0" },
  feature: { color: "#475569", fontSize: 12.5, lineHeight: 1.6, paddingLeft: 18, margin: 0 },
};

export default function BillingPage() {
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [cycle, setCycle] = useState("monthly");
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = async () => {
    const [planResult, currentResult] = await Promise.all([api.billingPlans(), api.currentSubscription()]);
    setPlans(planResult.plans || []);
    setSubscription(currentResult.subscription || null);
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.billingPlans(), api.currentSubscription()])
      .then(([planResult, currentResult]) => {
        if (!active) return;
        setPlans(planResult.plans || []);
        setSubscription(currentResult.subscription || null);
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const checkout = async (plan) => {
    setError("");
    setNotice("");
    setBusyPlan(plan.id);
    try {
      const loaded = await loadRazorpay();
      if (!loaded) throw new Error("Razorpay Checkout could not load. Check your connection or browser extensions.");
      const order = await api.createOrder({ planId: plan.id, billingCycle: cycle });
      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: order.name || "FlowBot",
        description: order.description,
        order_id: order.order_id,
        prefill: order.prefill || {},
        theme: { color: "#059669" },
        handler: async (response) => {
          try {
            const verified = await api.verifyPayment({
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (!verified.success) throw new Error("Payment could not be verified.");
            setNotice("Payment verified. Your " + plan.name + " plan is now active.");
            await refresh();
          } catch (e) {
            setError(e.message + " If money was debited, contact FlowBot support with your Razorpay payment ID.");
          } finally {
            setBusyPlan("");
          }
        },
        modal: {
          ondismiss: () => {
            setBusyPlan("");
            setNotice("Checkout closed. No plan changes were made.");
          },
        },
      };
      const modal = new window.Razorpay(options);
      modal.on("payment.failed", (event) => {
        setBusyPlan("");
        setError(event?.error?.description || "Payment failed. Please try again.");
      });
      modal.open();
    } catch (e) {
      setBusyPlan("");
      setError(e.message);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.wrap}>
        <div style={styles.top}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 38, height: 38, display: "grid", placeItems: "center", borderRadius: 11, background: "#d1fae5", fontSize: 21 }}>⚡</div>
            <strong style={{ fontSize: 18 }}>FlowBot</strong>
          </div>
          <a style={styles.link} href="/app">← Back to FlowBot</a>
        </div>
        <h1 style={styles.heading}>Choose a plan that scales with you</h1>
        <div style={styles.muted}>Secure checkout powered by Razorpay. Your plan activates only after the server verifies the payment.</div>

        {subscription && (
          <div style={styles.success}>
            Current plan: <b>{subscription.plan_name}</b> · {subscription.billing_cycle} · Active until {new Date(subscription.ends_at).toLocaleDateString("en-IN")}
          </div>
        )}
        {error && <div role="alert" style={styles.error}>{error} {error.toLowerCase().includes("login") || error.toLowerCase().includes("session") ? <a href="/app">Log in</a> : null}</div>}
        {notice && <div role="status" style={styles.success}>{notice}</div>}

        <div style={styles.toggle}>
          <button type="button" style={styles.toggleButton(cycle === "monthly")} onClick={() => setCycle("monthly")}>Monthly</button>
          <button type="button" style={styles.toggleButton(cycle === "yearly")} onClick={() => setCycle("yearly")}>Yearly · Save 2 months</button>
        </div>

        {loading ? <div style={styles.muted}>Loading plans…</div> : (
          <div style={styles.grid}>
            {plans.map((plan) => {
              const price = Number(cycle === "yearly" ? plan.yearly_price : plan.monthly_price);
              const isCurrent = subscription?.plan_id === plan.id;
              return (
                <section key={plan.id} style={{ ...styles.card, borderColor: isCurrent ? "#10b981" : "#dce8e0" }}>
                  <h2 style={styles.name}>{plan.name}</h2>
                  <div>
                    <span style={styles.price}>{money(price)}</span>
                    <span style={styles.muted}> / {cycle === "yearly" ? "year" : "month"}</span>
                  </div>
                  <ul style={styles.feature}>
                    {Object.entries(plan.limits || {}).map(([key, value]) => (
                      <li key={key}>{key.replace(/([A-Z])/g, " $1")}: {Number(value) === -1 ? "Unlimited" : value}</li>
                    ))}
                    {(plan.features || []).map((feature) => <li key={feature}>{feature}</li>)}
                  </ul>
                  {price < 1 ? (
                    <button type="button" style={{ ...styles.button, background: "#64748b" }} disabled>Free plan</button>
                  ) : (
                    <button type="button" style={{ ...styles.button, opacity: busyPlan ? 0.6 : 1 }} disabled={!!busyPlan || isCurrent} onClick={() => checkout(plan)}>
                      {busyPlan === plan.id ? "Opening checkout…" : isCurrent ? "Current plan" : "Continue to pay"}
                    </button>
                  )}
                </section>
              );
            })}
          </div>
        )}
        <p style={{ ...styles.muted, fontSize: 12, marginTop: 24 }}>Payments are processed by Razorpay. This checkout currently charges once for the selected billing period; automatic recurring renewal is not enabled by this Standard Checkout flow.</p>
      </div>
    </div>
  );
}
