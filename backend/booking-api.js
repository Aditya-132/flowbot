"use strict";

const express = require("express");
const crypto = require("crypto");

module.exports = function createAiEmployeeBookingRouter(store, auth) {
  const router = express.Router();
  const ready = async () => {
    await store.ready();
    await store.pool.query(`
      CREATE TABLE IF NOT EXISTS ai_employee_bookings (
        id TEXT PRIMARY KEY,
        bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
        node_id TEXT NOT NULL,
        contact TEXT NOT NULL DEFAULT '',
        customer_name TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        starts_at TIMESTAMPTZ NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'UTC',
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await store.pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ai_employee_bookings_active_slot
      ON ai_employee_bookings (bot_id,node_id,starts_at) WHERE status='confirmed'`);
    await store.pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_bookings_list
      ON ai_employee_bookings (bot_id,node_id,starts_at DESC)`);
  };

  router.use(auth.requireAuth);

  async function scope(req, res) {
    await ready();
    const flow = await store.get(req.params.flowId);
    if (!flow || String(flow.userId || flow.user_id || "") !== String(req.user.id)) {
      res.status(404).json({ error: "Bot not found." });
      return null;
    }
    const node = (flow.nodes || []).find((item) =>
      String(item.id) === String(req.params.nodeId) &&
      ["ai_employee", "ai_employee_sarvam"].includes(item.type));
    if (!node) {
      res.status(404).json({ error: "AI Employee block not found." });
      return null;
    }
    return { flow, node };
  }

  function parseStart(value) {
    const date = new Date(value);
    return value && !Number.isNaN(date.getTime()) ? date : null;
  }

  router.get("/:flowId/:nodeId/bookings", async (req, res, next) => {
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const status = String(req.query.status || "");
      const from = req.query.from ? parseStart(req.query.from) : null;
      const to = req.query.to ? parseStart(req.query.to) : null;
      if ((req.query.from && !from) || (req.query.to && !to))
        return res.status(400).json({ error: "from/to must be valid ISO dates." });
      const params = [scoped.flow.id, scoped.node.id];
      let where = "bot_id=$1 AND node_id=$2";
      if (["confirmed","cancelled"].includes(status)) { params.push(status); where += ` AND status=$${params.length}`; }
      if (from) { params.push(from); where += ` AND starts_at >= $${params.length}`; }
      if (to) { params.push(to); where += ` AND starts_at < $${params.length}`; }
      const { rows } = await store.pool.query(
        `SELECT * FROM ai_employee_bookings WHERE ${where} ORDER BY starts_at ASC LIMIT 500`, params);
      res.json({ bookings: rows });
    } catch (error) { next(error); }
  });

  router.post("/:flowId/:nodeId/bookings", async (req, res, next) => {
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const startsAt = parseStart(req.body?.startsAt);
      if (!startsAt) return res.status(400).json({ error: "startsAt must be a valid ISO date-time." });
      const id = crypto.randomUUID();
      const contact = String(req.body?.contact || "").slice(0, 180);
      const customerName = String(req.body?.customerName || "").trim().slice(0, 120);
      const customerPhone = String(req.body?.customerPhone || "").trim().slice(0, 40);
      const timezone = String(req.body?.timezone || "UTC").slice(0, 80);
      const notes = String(req.body?.notes || "").trim().slice(0, 1000);
      const { rows } = await store.pool.query(
        `INSERT INTO ai_employee_bookings
          (id,bot_id,node_id,contact,customer_name,customer_phone,starts_at,timezone,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [id, scoped.flow.id, scoped.node.id, contact, customerName, customerPhone, startsAt, timezone, notes]);
      res.status(201).json({ booking: rows[0] });
    } catch (error) {
      if (error.code === "23505") return res.status(409).json({ error: "That time is already full. Please choose another time.", code: "SLOT_FULL" });
      next(error);
    }
  });

  router.get("/:flowId/:nodeId/bookings/:bookingId", async (req, res, next) => {
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const { rows } = await store.pool.query(
        "SELECT * FROM ai_employee_bookings WHERE id=$1 AND bot_id=$2 AND node_id=$3",
        [req.params.bookingId, scoped.flow.id, scoped.node.id]);
      if (!rows[0]) return res.status(404).json({ error: "Booking not found." });
      res.json({ booking: rows[0] });
    } catch (error) { next(error); }
  });

  router.patch("/:flowId/:nodeId/bookings/:bookingId", async (req, res, next) => {
    const client = await store.pool.connect();
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const startsAt = req.body?.startsAt === undefined ? undefined : parseStart(req.body.startsAt);
      if (req.body?.startsAt !== undefined && !startsAt)
        return res.status(400).json({ error: "startsAt must be a valid ISO date-time." });
      const status = req.body?.status;
      if (status !== undefined && !["confirmed","cancelled"].includes(status))
        return res.status(400).json({ error: "status must be confirmed or cancelled." });
      await client.query("BEGIN");
      // Serialize edits for this booking and rely on the partial unique index as
      // the final guard against two simultaneous confirmations for the same slot.
      const current = await client.query(
        "SELECT * FROM ai_employee_bookings WHERE id=$1 AND bot_id=$2 AND node_id=$3 FOR UPDATE",
        [req.params.bookingId, scoped.flow.id, scoped.node.id]);
      if (!current.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Booking not found." }); }
      const nextStart = startsAt || current.rows[0].starts_at;
      const nextStatus = status || current.rows[0].status;
      const result = await client.query(
        `UPDATE ai_employee_bookings SET starts_at=$1,status=$2,
           customer_name=COALESCE($3,customer_name),customer_phone=COALESCE($4,customer_phone),
           timezone=COALESCE($5,timezone),notes=COALESCE($6,notes),updated_at=now()
         WHERE id=$7 AND bot_id=$8 AND node_id=$9 RETURNING *`,
        [nextStart,nextStatus,
          req.body?.customerName === undefined ? null : String(req.body.customerName).slice(0,120),
          req.body?.customerPhone === undefined ? null : String(req.body.customerPhone).slice(0,40),
          req.body?.timezone === undefined ? null : String(req.body.timezone).slice(0,80),
          req.body?.notes === undefined ? null : String(req.body.notes).slice(0,1000),
          req.params.bookingId,scoped.flow.id,scoped.node.id]);
      await client.query("COMMIT");
      res.json({ booking: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error.code === "23505") return res.status(409).json({ error: "That time is already full. Please choose another time.", code: "SLOT_FULL" });
      next(error);
    } finally { client.release(); }
  });

  router.delete("/:flowId/:nodeId/bookings/:bookingId", async (req, res, next) => {
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const { rows } = await store.pool.query(
        `UPDATE ai_employee_bookings SET status='cancelled',updated_at=now()
          WHERE id=$1 AND bot_id=$2 AND node_id=$3 RETURNING *`,
        [req.params.bookingId,scoped.flow.id,scoped.node.id]);
      if (!rows[0]) return res.status(404).json({ error: "Booking not found." });
      res.json({ booking: rows[0] });
    } catch (error) { next(error); }
  });

  return router;
};
