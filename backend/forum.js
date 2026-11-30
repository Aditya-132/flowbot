// ============================================================
// Community forum: members paste queries, anyone can read,
// logged-in users can post and reply. Reuses FlowBot auth.
// ============================================================

const express = require("express");
const crypto = require("crypto");
const store = require("./store");
const auth = require("./auth");

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const TAGS = ["question", "bug", "idea", "showcase", "other"];
const PAGE_SIZE = 20;
const LIMITS = { title: 150, body: 10000, reply: 5000 };

// tiny in-memory throttle: max N writes per user per window
const hits = new Map();
function throttle(userId, max = 12, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const arr = (hits.get(userId) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now);
  hits.set(userId, arr);
  return true;
}

const newId = () => crypto.randomBytes(6).toString("hex");
const clean = (v, max) => String(v == null ? "" : v).replace(/\r\n/g, "\n").trim().slice(0, max);

// optional auth: attaches req.user if a valid token is sent, never rejects
async function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (token) {
      const { rows } = await store.pool.query(
        `SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > now()`,
        [token]
      );
      if (rows[0]) req.user = rows[0];
    }
  } catch { /* treat as guest */ }
  next();
}

const postOut = (r, me) => ({
  id: r.id, title: r.title, tag: r.tag, solved: r.solved, views: r.views,
  replyCount: r.reply_count, author: r.author_name || "member", createdAt: r.created_at,
  lastActivity: r.last_activity, mine: !!me && me.id === r.user_id,
  ...(r.body !== undefined ? { body: r.body } : {}),
});

// list: GET /api/forum/posts?q=&tag=&filter=open|solved&page=1
router.get("/posts", optionalAuth, wrap(async (req, res) => {
  const q = clean(req.query.q, 100);
  const tag = TAGS.includes(req.query.tag) ? req.query.tag : null;
  const filter = req.query.filter;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const where = [];
  const params = [];
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(title ILIKE $${params.length} OR body ILIKE $${params.length})`);
  }
  if (tag) { params.push(tag); where.push(`tag = $${params.length}`); }
  if (filter === "solved") where.push(`solved = true`);
  if (filter === "open") where.push(`solved = false`);
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (await store.pool.query(`SELECT count(*)::int AS n FROM forum_posts ${w}`, params)).rows[0].n;
  params.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const { rows } = await store.pool.query(
    `SELECT id, user_id, author_name, title, tag, solved, views, reply_count, created_at, last_activity
     FROM forum_posts ${w} ORDER BY last_activity DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json({ posts: rows.map((r) => postOut(r, req.user)), total, page, pageSize: PAGE_SIZE, tags: TAGS });
}));

// one post with replies
router.get("/posts/:id", optionalAuth, wrap(async (req, res) => {
  const { rows } = await store.pool.query(
    `UPDATE forum_posts SET views = views + 1 WHERE id = $1 RETURNING *`, [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "post not found" });
  const replies = (await store.pool.query(
    `SELECT id, user_id, author_name, body, created_at FROM forum_replies WHERE post_id = $1 ORDER BY created_at ASC LIMIT 500`,
    [req.params.id]
  )).rows;
  res.json({
    post: postOut(rows[0], req.user),
    replies: replies.map((r) => ({
      id: r.id, body: r.body, author: r.author_name || "member", createdAt: r.created_at,
      mine: !!req.user && req.user.id === r.user_id,
      byOwner: r.user_id === rows[0].user_id,
    })),
  });
}));

router.post("/posts", auth.requireAuth, wrap(async (req, res) => {
  const title = clean(req.body.title, LIMITS.title);
  const body = clean(req.body.body, LIMITS.body);
  const tag = TAGS.includes(req.body.tag) ? req.body.tag : "question";
  if (title.length < 5) return res.status(400).json({ error: "title must be at least 5 characters" });
  if (body.length < 5) return res.status(400).json({ error: "paste or write your query (at least 5 characters)" });
  if (!throttle(req.user.id)) return res.status(429).json({ error: "slow down, too many posts. Try again in a few minutes." });
  const id = newId();
  await store.pool.query(
    `INSERT INTO forum_posts (id, user_id, author_name, title, body, tag) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, req.user.id, req.user.name || "member", title, body, tag]
  );
  res.status(201).json({ id });
}));

router.post("/posts/:id/replies", auth.requireAuth, wrap(async (req, res) => {
  const body = clean(req.body.body, LIMITS.reply);
  if (body.length < 2) return res.status(400).json({ error: "reply is empty" });
  if (!throttle(req.user.id)) return res.status(429).json({ error: "slow down, too many posts. Try again in a few minutes." });
  const exists = await store.pool.query(`SELECT 1 FROM forum_posts WHERE id = $1`, [req.params.id]);
  if (!exists.rows[0]) return res.status(404).json({ error: "post not found" });
  const id = newId();
  await store.pool.query(
    `INSERT INTO forum_replies (id, post_id, user_id, author_name, body) VALUES ($1,$2,$3,$4,$5)`,
    [id, req.params.id, req.user.id, req.user.name || "member", body]
  );
  await store.pool.query(
    `UPDATE forum_posts SET reply_count = reply_count + 1, last_activity = now() WHERE id = $1`, [req.params.id]
  );
  res.status(201).json({ id });
}));

// author toggles solved
router.put("/posts/:id/solved", auth.requireAuth, wrap(async (req, res) => {
  const { rowCount } = await store.pool.query(
    `UPDATE forum_posts SET solved = $1 WHERE id = $2 AND user_id = $3`,
    [!!req.body.solved, req.params.id, req.user.id]
  );
  if (!rowCount) return res.status(404).json({ error: "post not found or not yours" });
  res.json({ ok: true });
}));

router.delete("/posts/:id", auth.requireAuth, wrap(async (req, res) => {
  const { rowCount } = await store.pool.query(
    `DELETE FROM forum_posts WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]
  );
  if (!rowCount) return res.status(404).json({ error: "post not found or not yours" });
  res.json({ ok: true });
}));

router.delete("/replies/:id", auth.requireAuth, wrap(async (req, res) => {
  const { rows } = await store.pool.query(
    `DELETE FROM forum_replies WHERE id = $1 AND user_id = $2 RETURNING post_id`, [req.params.id, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "reply not found or not yours" });
  await store.pool.query(
    `UPDATE forum_posts SET reply_count = GREATEST(reply_count - 1, 0) WHERE id = $1`, [rows[0].post_id]
  );
  res.json({ ok: true });
}));

module.exports = router;
