// FlowBot platform billing via Razorpay Standard Checkout.
// This is separate from backend/payments.js, which handles bot owners' gateways.
const crypto = require("crypto");
const store = require("./store");

const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";

function safeEqualHex(expected, supplied) {
  if (!/^[a-f0-9]{64}$/i.test(String(supplied || ""))) return false;
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(String(supplied), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function paymentSignature(orderId, paymentId, secret) {
  return crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
}

function isPreviewTestPlanEnabled() {
  // Vercel sets VERCEL_ENV to preview/production independently of NODE_ENV.
  return process.env.VERCEL_ENV !== "production";
}

function isLiveOwnerTestPlanEnabled(user) {
  // Production access is deliberately time-boxed and restricted to configured owner emails.
  const owners = String(process.env.FLOWBOT_ADMIN_EMAILS || process.env.FLOWBOT_ADMIN_EMAIL || "")
    .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  const expiresAt = Date.parse(String(process.env.FLOWBOT_LIVE_TEST_PLAN_UNTIL || ""));
  return Number.isFinite(expiresAt) && Date.now() < expiresAt &&
    owners.includes(String(user?.email || "").trim().toLowerCase());
}

function canUseTestPlan(req) {
  return isPreviewTestPlanEnabled() || isLiveOwnerTestPlanEnabled(req.user);
}

async function listPlans(req, res) {
  const { rows } = await store.pool.query(
    `SELECT id,name,monthly_price,yearly_price,limits,features FROM plans
      WHERE active=true AND ($1::boolean OR id <> 'test_1rs')
      ORDER BY monthly_price ASC,id ASC`,
    [canUseTestPlan(req)]
  );
  res.json({ plans: rows });
}

async function currentSubscription(req, res) {
  const { rows } = await store.pool.query(
    `SELECT s.id,s.plan_id,p.name AS plan_name,s.status,s.billing_cycle,s.starts_at,s.ends_at,
            p.limits,p.features
       FROM subscriptions s JOIN plans p ON p.id=s.plan_id
      WHERE s.user_id=$1 AND s.status='active' AND s.ends_at>now()
      ORDER BY s.created_at DESC LIMIT 1`,
    [req.user.id]
  );
  res.json({ subscription: rows[0] || null });
}

async function createOrder(req, res) {
  const keyId = String(process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret) return res.status(503).json({ error: "FlowBot checkout is not configured yet." });

  const planId = String(req.body?.planId || "").trim().toLowerCase();
  if (planId === "test_1rs" && !canUseTestPlan(req)) {
    return res.status(404).json({ error: "This plan is not available." });
  }
  const billingCycle = req.body?.billingCycle === "yearly" ? "yearly" : "monthly";
  if (!/^[a-z0-9_-]{1,40}$/.test(planId)) return res.status(400).json({ error: "Choose a valid plan." });

  const { rows } = await store.pool.query(
    "SELECT id,name,monthly_price,yearly_price FROM plans WHERE id=$1 AND active=true",
    [planId]
  );
  const plan = rows[0];
  if (!plan) return res.status(404).json({ error: "This plan is not available." });

  const price = Number(billingCycle === "yearly" ? plan.yearly_price : plan.monthly_price);
  const amount = Math.round(price * 100);
  if (!Number.isSafeInteger(amount) || amount < 100) {
    return res.status(400).json({ error: "This plan does not require an online payment." });
  }

  const receipt = `fb_${crypto.randomBytes(12).toString("hex")}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response;
  let payload = {};
  try {
    response = await fetch(RAZORPAY_ORDERS_URL, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt,
        notes: { flowbot_user_id: req.user.id, flowbot_plan_id: plan.id, billing_cycle: billingCycle },
      }),
      signal: controller.signal,
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    console.error("Razorpay order creation failed:", error.name === "AbortError" ? "timeout" : error.message);
    return res.status(502).json({ error: "Unable to connect to Razorpay. Please try again." });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok || !payload.id) {
    const gatewayMessage = String(payload?.error?.description || "");
    console.error("Razorpay rejected order creation:", response.status, gatewayMessage.slice(0, 180));
    return res.status(500).json({
      error: "Razorpay could not create the order. Check the server API credentials and try again.",
    });
  }

  try {
    await store.pool.query(
      `INSERT INTO platform_payment_orders
         (user_id,plan_id,billing_cycle,amount,currency,receipt,razorpay_order_id,status)
       VALUES ($1,$2,$3,$4,'INR',$5,$6,'created')`,
      [req.user.id, plan.id, billingCycle, amount, receipt, payload.id]
    );
  } catch (error) {
    console.error("Unable to persist Razorpay order:", error.message);
    return res.status(500).json({ error: "Order was created but could not be saved. Contact FlowBot support before retrying." });
  }

  res.status(201).json({
    order_id: payload.id,
    amount,
    currency: "INR",
    key_id: keyId,
    name: "FlowBot",
    description: `${plan.name} ${billingCycle} plan`,
    prefill: { name: req.user.name || "", email: req.user.email || "" },
  });
}

async function verifyPayment(req, res) {
  const orderId = String(req.body?.razorpay_order_id || "").trim();
  const paymentId = String(req.body?.razorpay_payment_id || "").trim();
  const signature = String(req.body?.razorpay_signature || "").trim();
  if (!orderId || !paymentId || !signature) {
    return res.status(400).json({ error: "razorpay_order_id, razorpay_payment_id and razorpay_signature are required." });
  }

  const secret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!secret) return res.status(503).json({ error: "FlowBot checkout is not configured yet." });
  const expected = paymentSignature(orderId, paymentId, secret);
  if (!safeEqualHex(expected, signature)) {
    return res.status(400).json({ success: false, error: "Payment signature verification failed." });
  }

  const client = await store.pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT * FROM platform_payment_orders WHERE razorpay_order_id=$1 AND user_id=$2 FOR UPDATE",
      [orderId, req.user.id]
    );
    const order = found.rows[0];
    if (!order) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, error: "Payment order not found for this account." });
    }

    if (order.status === "paid") {
      if (order.razorpay_payment_id !== paymentId) {
        await client.query("ROLLBACK");
        return res.status(409).json({ success: false, error: "This order has already been verified with another payment." });
      }
      await client.query("COMMIT");
      return res.json({ success: true, already_verified: true, plan_id: order.plan_id });
    }
    if (order.status !== "created") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, error: "This payment order is no longer payable." });
    }

    await client.query(
      `UPDATE platform_payment_orders
          SET status='paid',razorpay_payment_id=$2,paid_at=now(),updated_at=now()
        WHERE id=$1`,
      [order.id, paymentId]
    );
    await client.query(
      "UPDATE subscriptions SET status='replaced',updated_at=now() WHERE user_id=$1 AND status='active'",
      [req.user.id]
    );
    const durationDays = order.billing_cycle === "yearly" ? 365 : 30;
    await client.query(
      `INSERT INTO subscriptions (user_id,plan_id,status,billing_cycle,starts_at,ends_at,notes)
       VALUES ($1,$2,'active',$3,now(),now()+($4 || ' days')::interval,$5)`,
      [req.user.id, order.plan_id, order.billing_cycle, String(durationDays), `Razorpay payment ${paymentId}`]
    );
    await client.query("COMMIT");
    return res.json({ success: true, plan_id: order.plan_id, billing_cycle: order.billing_cycle });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Razorpay payment verification persistence failed:", error.message);
    return res.status(500).json({ success: false, error: "Payment was verified but the subscription could not be activated. Contact FlowBot support." });
  } finally {
    client.release();
  }
}

module.exports = { listPlans, currentSubscription, createOrder, verifyPayment, paymentSignature, safeEqualHex };
