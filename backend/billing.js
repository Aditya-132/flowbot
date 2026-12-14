// FlowBot platform billing via Razorpay Standard Checkout.
// This is separate from backend/payments.js, which handles bot owners' gateways.
const crypto = require("crypto");
const store = require("./store");
const adminPlugin = require("./admin");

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

async function listPlans(req, res) {
  const { rows } = await store.pool.query(
    `SELECT id,name,monthly_price,yearly_price,limits,features FROM plans
      WHERE active=true
      ORDER BY monthly_price ASC,id ASC`
  );
  res.json({ plans: rows });
}

async function currentSubscription(req, res) {
  if (adminPlugin.isOwnerEmail(req.user.email)) {
    const starter = await store.pool.query("SELECT limits,features FROM plans WHERE id='starter' LIMIT 1");
    if (starter.rows[0]) {
      return res.json({ subscription: {
        id: null, plan_id: "test_1rs", plan_name: "Test Plan", status: "active",
        billing_cycle: "monthly", starts_at: null, ends_at: null,
        limits: starter.rows[0].limits, features: starter.rows[0].features,
      } });
    }
  }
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


// One-time prepaid Global Lead Finder credit packs. Prices are fixed server-side.
const LEAD_CREDIT_PACKS = {
  leads_200: { id: "leads_200", name: "200 Leads", leads: 200, price: 100 },
  leads_1200: { id: "leads_1200", name: "1,200 Leads", leads: 1200, price: 500 },
};
async function ensureLeadCreditTables() {
  await store.pool.query(\`
    CREATE TABLE IF NOT EXISTS global_lead_credit_wallet (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
      total_purchased INTEGER NOT NULL DEFAULT 0 CHECK (total_purchased >= 0),
      total_used INTEGER NOT NULL DEFAULT 0 CHECK (total_used >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS global_lead_credit_orders (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      package_id TEXT NOT NULL, leads INTEGER NOT NULL, amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR', receipt TEXT NOT NULL,
      razorpay_order_id TEXT NOT NULL UNIQUE, razorpay_payment_id TEXT,
      status TEXT NOT NULL DEFAULT 'created', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), paid_at TIMESTAMPTZ
    );
  \`);
}
async function createLeadCreditOrder(req,res) {
  const keyId=String(process.env.RAZORPAY_KEY_ID||"").trim(),keySecret=String(process.env.RAZORPAY_KEY_SECRET||"").trim();
  if(!keyId||!keySecret)return res.status(503).json({error:"Lead-credit checkout is not configured yet."});
  const pack=LEAD_CREDIT_PACKS[String(req.body?.packageId||"")];
  if(!pack)return res.status(400).json({error:"Choose a valid lead-credit pack."});
  await ensureLeadCreditTables();
  const receipt="lead_"+crypto.randomBytes(12).toString("hex"),controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  let response,payload={};
  try{
    response=await fetch(RAZORPAY_ORDERS_URL,{method:"POST",headers:{Authorization:"Basic "+Buffer.from(keyId+":"+keySecret).toString("base64"),"Content-Type":"application/json"},
      body:JSON.stringify({amount:pack.price*100,currency:"INR",receipt,notes:{flowbot_user_id:req.user.id,flowbot_product:"global_lead_credits",package_id:pack.id,leads:String(pack.leads)}}),signal:controller.signal});
    payload=await response.json().catch(()=>({}));
  }catch(error){console.error("Lead-credit Razorpay order creation failed:",error.name==="AbortError"?"timeout":error.message);return res.status(502).json({error:"Unable to connect to Razorpay. Please try again."});}
  finally{clearTimeout(timeout);}
  if(!response.ok||!payload.id){console.error("Lead-credit Razorpay order rejected:",response.status,String(payload?.error?.description||"").slice(0,160));return res.status(502).json({error:"Razorpay could not create the lead-credit order."});}
  await store.pool.query(\`INSERT INTO global_lead_credit_orders(id,user_id,package_id,leads,amount,currency,receipt,razorpay_order_id,status)
    VALUES($1,$2,$3,$4,$5,'INR',$6,$7,'created')\`,
    [crypto.randomUUID(),req.user.id,pack.id,pack.leads,pack.price*100,receipt,payload.id]);
  res.status(201).json({order_id:payload.id,amount:pack.price*100,currency:"INR",key_id:keyId,name:"FlowBot",
    description:pack.leads.toLocaleString("en-IN")+" Global Lead Finder credits",
    prefill:{name:req.user.name||"",email:req.user.email||""},package:{id:pack.id,leads:pack.leads,price:pack.price}});
}
async function verifyLeadCreditPayment(req,res) {
  const orderId=String(req.body?.razorpay_order_id||"").trim(),paymentId=String(req.body?.razorpay_payment_id||"").trim(),signature=String(req.body?.razorpay_signature||"").trim();
  if(!orderId||!paymentId||!signature)return res.status(400).json({success:false,error:"Razorpay payment details are required."});
  const secret=String(process.env.RAZORPAY_KEY_SECRET||"").trim();
  if(!secret)return res.status(503).json({success:false,error:"Lead-credit checkout is not configured yet."});
  if(!safeEqualHex(paymentSignature(orderId,paymentId,secret),signature))return res.status(400).json({success:false,error:"Payment signature verification failed."});
  await ensureLeadCreditTables();
  const client=await store.pool.connect();
  try{
    await client.query("BEGIN");
    const found=await client.query("SELECT * FROM global_lead_credit_orders WHERE razorpay_order_id=$1 AND user_id=$2 FOR UPDATE",[orderId,req.user.id]);
    const order=found.rows[0];
    if(!order){await client.query("ROLLBACK");return res.status(404).json({success:false,error:"Lead-credit order not found for this account."});}
    if(order.status==="paid"){
      if(order.razorpay_payment_id!==paymentId){await client.query("ROLLBACK");return res.status(409).json({success:false,error:"This order was already verified with another payment."});}
      await client.query("COMMIT");return res.json({success:true,already_verified:true,credits_added:order.leads});
    }
    if(order.status!=="created"){await client.query("ROLLBACK");return res.status(409).json({success:false,error:"This order is no longer payable."});}
    await client.query("UPDATE global_lead_credit_orders SET status='paid',razorpay_payment_id=$2,paid_at=now(),updated_at=now() WHERE id=$1",[order.id,paymentId]);
    await client.query(\`INSERT INTO global_lead_credit_wallet(user_id,balance,total_purchased,total_used)
      VALUES($1,$2,$2,0) ON CONFLICT(user_id) DO UPDATE SET
      balance=global_lead_credit_wallet.balance+EXCLUDED.balance,
      total_purchased=global_lead_credit_wallet.total_purchased+EXCLUDED.total_purchased,updated_at=now()\`,[req.user.id,order.leads]);
    await client.query("COMMIT");return res.json({success:true,credits_added:order.leads});
  }catch(error){await client.query("ROLLBACK").catch(()=>{});console.error("Lead-credit payment verification persistence failed:",error.message);return res.status(500).json({success:false,error:"Payment was verified but credits could not be added. Contact FlowBot support."});}
  finally{client.release();}
}

module.exports = { listPlans, currentSubscription, createOrder, verifyPayment, createLeadCreditOrder, verifyLeadCreditPayment, paymentSignature, safeEqualHex };
