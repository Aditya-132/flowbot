const express = require("express");
const auth = require("./auth");
const store = require("./store");
const router = express.Router();
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function configuredOwnerEmails() {
  return String(process.env.FLOWBOT_ADMIN_EMAILS || process.env.FLOWBOT_ADMIN_EMAIL || "")
    .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
}
function isOwnerEmail(email, configured = configuredOwnerEmails()) {
  return configured.includes(String(email || "").trim().toLowerCase());
}
function requireOwner(req, res, next) {
  const owners = configuredOwnerEmails();
  if (!owners.length) return res.status(503).json({
    error: "Admin access is not configured. Set FLOWBOT_ADMIN_EMAILS in the backend environment.",
    code: "ADMIN_NOT_CONFIGURED",
  });
  if (!isOwnerEmail(req.user && req.user.email, owners)) {
    return res.status(403).json({ error: "This account is not authorized to access FlowBot Admin.", code: "ADMIN_FORBIDDEN" });
  }
  next();
}
router.use(auth.requireAuth, requireOwner);

async function audit(req, action, targetType, targetId, details = {}) {
  await store.pool.query(
    `INSERT INTO admin_audit_logs (actor_user_id, actor_email, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [req.user.id, req.user.email, action, targetType, String(targetId || ""), JSON.stringify(details)]
  );
}
const intParam = (value, fallback, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback;
};

router.get("/me", (req, res) => res.json({
  admin: { id: req.user.id, email: req.user.email, name: req.user.name }, role: "owner",
}));

router.get("/overview", asyncRoute(async (_req, res) => {
  const { rows } = await store.pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users_total,
      (SELECT COUNT(*)::int FROM users WHERE created_at >= now() - interval '7 days') AS users_new_7d,
      (SELECT COUNT(*)::int FROM users WHERE status = 'suspended') AS users_suspended,
      (SELECT COUNT(*)::int FROM flows) AS bots_total,
      (SELECT COUNT(*)::int FROM flows WHERE active = true) AS bots_active,
      (SELECT COUNT(DISTINCT user_id)::int FROM flows WHERE user_id IS NOT NULL) AS bot_owners,
      (SELECT COUNT(DISTINCT session_key)::int FROM bot_events WHERE ts >= now() - interval '30 days') AS conversations_30d,
      (SELECT COUNT(DISTINCT session_key)::int FROM bot_events WHERE ts >= now() - interval '30 days') AS visitors_30d,
      (SELECT COALESCE(SUM(request_count), 0)::int FROM ai_usage_daily WHERE usage_date >= current_date) AS ai_requests_today,
      (SELECT COUNT(*)::int FROM payments WHERE status = 'paid' AND is_test = false) AS paid_transactions,
      (SELECT COALESCE(SUM(amount), 0)::numeric / 100 FROM payments WHERE status = 'paid' AND is_test = false AND upper(currency) = 'INR') AS payment_volume_inr,
      (SELECT COUNT(*)::int FROM payments WHERE status = 'paid' AND is_test = false AND upper(currency) = 'INR') AS paid_transactions_inr,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'active' AND ends_at > now()) AS active_subscriptions,
      (SELECT COALESCE(SUM(CASE WHEN billing_cycle = 'yearly' THEN p.yearly_price / 12 ELSE p.monthly_price END), 0)::numeric
         FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.status = 'active' AND s.ends_at > now() AND p.id <> 'free') AS estimated_mrr
  `);
  const r = rows[0];
  res.json({ ...r, estimated_mrr: Number(r.estimated_mrr || 0), payment_volume_inr: Number(r.payment_volume_inr || 0), paid_transactions_inr: Number(r.paid_transactions_inr || 0) });
}));

router.get("/users", asyncRoute(async (req, res) => {
  const limit = intParam(req.query.limit, 25, 100) || 25;
  const offset = intParam(req.query.offset, 0, 1000000);
  const search = "%" + String(req.query.q || "").trim().slice(0, 120) + "%";
  const { rows } = await store.pool.query(`
    SELECT u.id, u.email, u.name, u.phone, u.country_code, u.status, u.created_at,
           COUNT(DISTINCT f.id)::int AS bot_count,
           COALESCE(au.request_count, 0)::int AS ai_requests_today,
           COALESCE(p.name, 'Free') AS plan_name,
           COALESCE(s.status, 'none') AS subscription_status
      FROM users u
      LEFT JOIN flows f ON f.user_id = u.id
      LEFT JOIN ai_usage_daily au ON au.user_id = u.id AND au.usage_date >= current_date
      LEFT JOIN LATERAL (
        SELECT plan_id, status FROM subscriptions
         WHERE user_id = u.id AND status = 'active' AND ends_at > now()
         ORDER BY created_at DESC LIMIT 1
      ) s ON true
      LEFT JOIN plans p ON p.id = s.plan_id
     WHERE ($1 = '%%' OR u.email ILIKE $1 OR u.name ILIKE $1 OR u.phone ILIKE $1)
     GROUP BY u.id, au.request_count, p.name, s.status
     ORDER BY u.created_at DESC LIMIT $2 OFFSET $3
  `, [search, limit, offset]);
  const count = await store.pool.query(
    "SELECT COUNT(*)::int AS total FROM users WHERE ($1 = '%%' OR email ILIKE $1 OR name ILIKE $1 OR phone ILIKE $1)",
    [search]
  );
  res.json({ users: rows, total: count.rows[0].total, limit, offset });
}));

router.get("/users/:id", asyncRoute(async (req, res) => {
  const user = await store.pool.query(
    "SELECT id, email, name, phone, country_code, status, created_at, tz_offset_minutes FROM users WHERE id=$1",
    [req.params.id]
  );
  if (!user.rows[0]) return res.status(404).json({ error: "User not found." });
  const [bots, usage, payments, subscription] = await Promise.all([
    store.pool.query("SELECT id, name, active, provider, updated_at FROM flows WHERE user_id=$1 ORDER BY updated_at DESC", [req.params.id]),
    store.pool.query("SELECT usage_date, request_count FROM ai_usage_daily WHERE user_id=$1 ORDER BY usage_date DESC LIMIT 30", [req.params.id]),
    store.pool.query(`SELECT p.id, p.provider, p.amount, p.currency, p.status, p.is_test, p.created_at, p.paid_at, f.name AS bot_name
                        FROM payments p LEFT JOIN flows f ON f.id=p.bot_id
                       WHERE f.user_id=$1 ORDER BY p.created_at DESC LIMIT 20`, [req.params.id]),
    store.pool.query(`SELECT s.id, s.plan_id, p.name AS plan_name, s.status, s.billing_cycle, s.starts_at, s.ends_at
                        FROM subscriptions s JOIN plans p ON p.id=s.plan_id
                       WHERE s.user_id=$1 ORDER BY s.created_at DESC LIMIT 10`, [req.params.id]),
  ]);
  res.json({ user: user.rows[0], bots: bots.rows, usage: usage.rows, payments: payments.rows, subscriptions: subscription.rows });
}));

router.post("/users/:id/status", asyncRoute(async (req, res) => {
  const status = String(req.body && req.body.status || "");
  if (!["active", "suspended"].includes(status)) return res.status(400).json({ error: "Status must be active or suspended." });
  if (req.params.id === req.user.id && status === "suspended") return res.status(400).json({ error: "You cannot suspend your own owner account." });
  const { rows } = await store.pool.query(
    `UPDATE users SET status=$2, suspended_at=CASE WHEN $2='suspended' THEN now() ELSE NULL END,
       suspension_reason=CASE WHEN $2='suspended' THEN $3 ELSE NULL END
     WHERE id=$1 RETURNING id, email, status`,
    [req.params.id, status, String(req.body && req.body.reason || "Suspended by FlowBot owner").slice(0, 300)]
  );
  if (!rows[0]) return res.status(404).json({ error: "User not found." });
  if (status === "suspended") await store.pool.query("DELETE FROM sessions WHERE user_id=$1", [req.params.id]);
  await audit(req, "user." + status, "user", req.params.id, { reason: String(req.body && req.body.reason || "").slice(0, 300) });
  res.json({ user: rows[0] });
}));

router.get("/plans", asyncRoute(async (_req, res) => {
  const { rows } = await store.pool.query("SELECT id, name, monthly_price, yearly_price, limits, features, active, updated_at FROM plans ORDER BY monthly_price ASC");
  res.json({ plans: rows });
}));

router.put("/plans/:id", asyncRoute(async (req, res) => {
  const name = String(req.body && req.body.name || "").trim().slice(0, 60);
  const monthly = Number(req.body && req.body.monthlyPrice);
  const yearly = Number(req.body && req.body.yearlyPrice);
  if (!name || !Number.isFinite(monthly) || monthly < 0 || monthly > 10000000 ||
      !Number.isFinite(yearly) || yearly < 0 || yearly > 100000000) {
    return res.status(400).json({ error: "Enter a valid plan name and non-negative monthly/yearly prices." });
  }
  const limits = req.body && req.body.limits && typeof req.body.limits === "object" && !Array.isArray(req.body.limits) ? req.body.limits : {};
  const features = Array.isArray(req.body && req.body.features) ? req.body.features.map((x) => String(x).slice(0, 80)).slice(0, 40) : [];
  const { rows } = await store.pool.query(
    `UPDATE plans SET name=$2, monthly_price=$3, yearly_price=$4, limits=$5::jsonb, features=$6::jsonb,
       active=$7, updated_at=now() WHERE id=$1
     RETURNING id, name, monthly_price, yearly_price, limits, features, active, updated_at`,
    [req.params.id, name, monthly, yearly, JSON.stringify(limits), JSON.stringify(features), !(req.body && req.body.active === false)]
  );
  if (!rows[0]) return res.status(404).json({ error: "Plan not found." });
  await audit(req, "plan.updated", "plan", req.params.id, { name, monthlyPrice: monthly, yearlyPrice: yearly });
  res.json({ plan: rows[0] });
}));

router.post("/users/:id/plan", asyncRoute(async (req, res) => {
  const planId = String(req.body && req.body.planId || "");
  const cycle = req.body && req.body.billingCycle === "yearly" ? "yearly" : "monthly";
  const days = intParam(req.body && req.body.durationDays, cycle === "yearly" ? 365 : 30, 3650) || (cycle === "yearly" ? 365 : 30);
  const plan = await store.pool.query("SELECT id FROM plans WHERE id=$1 AND active=true", [planId]);
  if (!plan.rows[0]) return res.status(400).json({ error: "Choose an active plan." });
  const user = await store.pool.query("SELECT id FROM users WHERE id=$1", [req.params.id]);
  if (!user.rows[0]) return res.status(404).json({ error: "User not found." });
  const client = await store.pool.connect();
  let subscription;
  try {
    await client.query("BEGIN");
    await client.query("UPDATE subscriptions SET status='replaced', updated_at=now() WHERE user_id=$1 AND status='active'", [req.params.id]);
    const created = await client.query(
      `INSERT INTO subscriptions (user_id, plan_id, status, billing_cycle, starts_at, ends_at, notes)
       VALUES ($1,$2,'active',$3,now(),now()+($4 || ' days')::interval,$5)
       RETURNING id, plan_id, status, billing_cycle, starts_at, ends_at`,
      [req.params.id, planId, cycle, String(days), String(req.body && req.body.notes || "Assigned by FlowBot owner").slice(0, 300)]
    );
    subscription = created.rows[0];
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
  await audit(req, "subscription.assigned", "user", req.params.id, { planId, billingCycle: cycle, durationDays: days });
  res.status(201).json({ subscription });
}));

router.get("/subscriptions", asyncRoute(async (_req, res) => {
  const { rows } = await store.pool.query(`
    SELECT s.id, s.user_id, u.email, u.name AS user_name, s.plan_id, p.name AS plan_name,
           s.status, s.billing_cycle, s.starts_at, s.ends_at, s.created_at
      FROM subscriptions s JOIN users u ON u.id=s.user_id JOIN plans p ON p.id=s.plan_id
     ORDER BY s.created_at DESC LIMIT 200
  `);
  res.json({ subscriptions: rows });
}));

router.get("/payments", asyncRoute(async (_req, res) => {
  const { rows } = await store.pool.query(`
    SELECT p.id, p.bot_id, f.name AS bot_name, u.email AS owner_email, p.provider, p.amount,
           p.currency, p.status, p.is_test, p.created_at, p.paid_at
      FROM payments p LEFT JOIN flows f ON f.id=p.bot_id
      LEFT JOIN users u ON u.id=f.user_id
     ORDER BY p.created_at DESC LIMIT 200
  `);
  res.json({ payments: rows });
}));

router.get("/usage", asyncRoute(async (_req, res) => {
  const [ai, automation, daily] = await Promise.all([
    store.pool.query(`
      SELECT u.id AS user_id, u.email, u.name, a.usage_date, a.request_count
        FROM ai_usage_daily a JOIN users u ON u.id=a.user_id
       ORDER BY a.usage_date DESC, a.request_count DESC LIMIT 100
    `),
    store.pool.query(`
      SELECT u.id AS user_id, u.email, COUNT(e.id)::int AS executions,
             COUNT(DISTINCT e.session_key)::int AS conversations
        FROM users u LEFT JOIN flows f ON f.user_id=u.id
        LEFT JOIN bot_events e ON e.bot_id=f.id AND e.ts >= now()-interval '30 days'
       GROUP BY u.id ORDER BY executions DESC LIMIT 100
    `),
    store.pool.query(`
      SELECT to_char(date_trunc('day', ts), 'YYYY-MM-DD') AS day, COUNT(*)::int AS executions
        FROM bot_events WHERE ts >= now()-interval '14 days'
       GROUP BY 1 ORDER BY 1
    `),
  ]);
  res.json({ aiUsage: ai.rows, automationUsage: automation.rows, daily: daily.rows });
}));

router.get("/bots", asyncRoute(async (req, res) => {
  const search = "%" + String(req.query.q || "").trim().slice(0, 120) + "%";
  const { rows } = await store.pool.query(`
    SELECT f.id, f.name, f.active, f.provider, f.updated_at, u.email AS owner_email, u.name AS owner_name,
           jsonb_array_length(f.nodes) AS blocks,
           (SELECT COUNT(DISTINCT session_key)::int FROM bot_events WHERE bot_id=f.id) AS conversations
      FROM flows f LEFT JOIN users u ON u.id=f.user_id
     WHERE ($1='%%' OR f.name ILIKE $1 OR u.email ILIKE $1 OR f.id ILIKE $1)
     ORDER BY f.updated_at DESC LIMIT 200
  `, [search]);
  res.json({ bots: rows });
}));

router.get("/integrations", asyncRoute(async (_req, res) => {
  const [providers, shops, mcp] = await Promise.all([
    store.pool.query("SELECT provider, COUNT(*)::int AS bots, COUNT(*) FILTER (WHERE active)::int AS active_bots FROM flows GROUP BY provider ORDER BY bots DESC"),
    store.pool.query("SELECT COUNT(*)::int AS connections, COUNT(DISTINCT user_id)::int AS merchants FROM shopify_connections"),
    store.pool.query("SELECT CASE WHEN to_regclass('public.mcp_tokens') IS NULL THEN 0 ELSE (SELECT COUNT(*)::int FROM mcp_tokens WHERE revoked_at IS NULL) END AS active_tokens"),
  ]);
  res.json({
    providers: providers.rows, shopify: shops.rows[0],
    mcp: { activeTokens: mcp.rows[0].active_tokens, endpoint: "/mcp" },
    sidekick: { configured: Boolean(process.env.SIDEKICK_WORKER_URL && process.env.SIDECAR_SERVICE_SECRET), workerUrl: process.env.SIDEKICK_WORKER_URL ? "configured" : "missing" },
    ai: { groqConfigured: Boolean(process.env.GROQ_API_KEY) },
    instagram: { status: "not_available_in_current_channel_catalog" },
  });
}));

router.get("/system", asyncRoute(async (_req, res) => {
  let database = "healthy";
  try { await store.pool.query("SELECT 1"); } catch { database = "error"; }
  res.json({
    database, uptimeSeconds: Math.floor(process.uptime()), node: process.version,
    environment: process.env.VERCEL ? "vercel" : process.env.NODE_ENV || "self-hosted",
    memory: process.memoryUsage(),
    services: {
      groq: Boolean(process.env.GROQ_API_KEY),
      sidekick: Boolean(process.env.SIDEKICK_WORKER_URL && process.env.SIDECAR_SERVICE_SECRET),
      cloudinary: Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET),
      paymentEncryption: Boolean(process.env.PAYMENT_ENC_KEY),
    },
  });
}));

router.get("/audit", asyncRoute(async (_req, res) => {
  const { rows } = await store.pool.query(
    "SELECT id, actor_email, action, target_type, target_id, details, created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT 200"
  );
  res.json({ events: rows });
}));

module.exports = { router, isOwnerEmail, configuredOwnerEmails, requireOwner };
