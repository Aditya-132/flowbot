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
        booking_date DATE NOT NULL,
        booking_time TEXT,
        slot_key TEXT NOT NULL,
        starts_at TIMESTAMPTZ,
        timezone TEXT NOT NULL DEFAULT 'UTC',
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','completed','cancelled','no_show')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ADD COLUMN IF NOT EXISTS booking_date DATE`);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ADD COLUMN IF NOT EXISTS booking_time TEXT`);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ADD COLUMN IF NOT EXISTS slot_key TEXT`);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ALTER COLUMN starts_at DROP NOT NULL`);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ`);
    await store.pool.query(`DROP INDEX IF EXISTS ai_employee_bookings_active_slot`);
    await store.pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ai_employee_bookings_active_slot
      ON ai_employee_bookings (bot_id,node_id,slot_key) WHERE status='confirmed'`);
    await store.pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_bookings_list
      ON ai_employee_bookings (bot_id,node_id,booking_date,booking_time)`);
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
      ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(item.type));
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

  function businessTimezone(flow) {
    const hours = (flow.nodes || []).find((item) => item.type === "business_hours" && item.config?.timezone);
    const timezone = String(hours?.config?.timezone || "Asia/Kolkata").trim();
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
      return timezone;
    } catch {
      return "Asia/Kolkata";
    }
  }

  function localDateTimeParts(date, timezone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return { date: `${value.year}-${value.month}-${value.day}`, time: `${value.hour}:${value.minute}` };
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
      if (from) { params.push(from.toISOString().slice(0,10)); where += ` AND booking_date >= ${params.length}::date`; }
      if (to) { params.push(to.toISOString().slice(0,10)); where += ` AND booking_date < ${params.length}::date`; }
      const { rows } = await store.pool.query(
        `SELECT * FROM ai_employee_bookings WHERE ${where} ORDER BY booking_date ASC, booking_time ASC NULLS FIRST LIMIT 500`, params);
      res.json({ bookings: rows });
    } catch (error) { next(error); }
  });

  router.post("/:flowId/:nodeId/bookings", async (req, res, next) => {
    try {
      const scoped = await scope(req, res); if (!scoped) return;
      const timezone = businessTimezone(scoped.flow);
      let bookingDate = String(req.body?.date || "").trim();
      let bookingTime = req.body?.time == null || req.body.time === "" ? null : String(req.body.time).trim();
      let startsAt = req.body?.startsAt ? parseStart(req.body.startsAt) : null;
      if (startsAt && (!bookingDate || !bookingTime)) {
        const local = localDateTimeParts(startsAt, timezone);
        if (!bookingDate) bookingDate = local.date;
        if (!bookingTime) bookingTime = local.time;
      }
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(bookingDate) || Number.isNaN(Date.parse(bookingDate + "T00:00:00Z")))
        return res.status(400).json({ error: "date must use YYYY-MM-DD format." });
      if (bookingTime && !/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(bookingTime))
        return res.status(400).json({ error: "time must use HH:mm format." });
      if (req.body?.startsAt && !startsAt) return res.status(400).json({ error: "startsAt must be a valid ISO date-time." });
      if (startsAt && !bookingTime) bookingTime = startsAt.toISOString().slice(11, 16);
      const slotKey = bookingTime ? `time:${bookingDate}T${bookingTime}` : `date:${bookingDate}`;
      const id = crypto.randomUUID();
      const contact = String(req.body?.contact || "").slice(0, 180);
      const customerName = String(req.body?.customerName || "").trim().slice(0, 120);
      const customerPhone = String(req.body?.customerPhone || "").trim().slice(0, 40);
      const notes = String(req.body?.notes || "").trim().slice(0, 1000);
      const { rows } = await store.pool.query(
        `INSERT INTO ai_employee_bookings
          (id,bot_id,node_id,contact,customer_name,customer_phone,booking_date,booking_time,slot_key,starts_at,timezone,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [id, scoped.flow.id, scoped.node.id, contact, customerName, customerPhone, bookingDate, bookingTime, slotKey, startsAt, timezone, notes]);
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
      let bookingDate = req.body?.date === undefined ? undefined : String(req.body.date);
      let bookingTime = req.body?.time === undefined ? undefined : (req.body.time === null || req.body.time === "" ? null : String(req.body.time));
      const timezone = businessTimezone(scoped.flow);
      if (startsAt && (bookingDate === undefined || bookingTime === undefined)) {
        const local = localDateTimeParts(startsAt, timezone);
        if (bookingDate === undefined) bookingDate = local.date;
        if (bookingTime === undefined) bookingTime = local.time;
      }
      if (bookingDate !== undefined && !/^\\d{4}-\\d{2}-\\d{2}$/.test(bookingDate))
        return res.status(400).json({ error: "date must use YYYY-MM-DD format." });
      if (bookingTime && !/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(bookingTime))
        return res.status(400).json({ error: "time must use HH:mm format." });
      const status = req.body?.status;
      if (status !== undefined && !["confirmed","completed","cancelled","no_show"].includes(status))
        return res.status(400).json({ error: "status must be confirmed, completed, cancelled or no_show." });
      await client.query("BEGIN");
      // Serialize edits for this booking and rely on the partial unique index as
      // the final guard against two simultaneous confirmations for the same slot.
      const current = await client.query(
        "SELECT * FROM ai_employee_bookings WHERE id=$1 AND bot_id=$2 AND node_id=$3 FOR UPDATE",
        [req.params.bookingId, scoped.flow.id, scoped.node.id]);
      if (!current.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Booking not found." }); }
      const nextDate = bookingDate === undefined ? String(current.rows[0].booking_date).slice(0,10) : bookingDate;
      const nextTime = bookingTime === undefined ? current.rows[0].booking_time : bookingTime;
      const nextStart = startsAt === undefined ? current.rows[0].starts_at : startsAt;
      const nextKey = `${nextTime ? "time:" + nextDate + "T" + nextTime : "date:" + nextDate}`;
      const nextStatus = status || current.rows[0].status;
      const result = await client.query(
        `UPDATE ai_employee_bookings SET booking_date=$1,booking_time=$2,slot_key=$3,starts_at=$4,status=$5,
           customer_name=COALESCE($6,customer_name),customer_phone=COALESCE($7,customer_phone),
           timezone=COALESCE($8,timezone),notes=COALESCE($9,notes),updated_at=now()
         WHERE id=$10 AND bot_id=$11 AND node_id=$12 RETURNING *`,
        [nextDate,nextTime,nextKey,nextStart,nextStatus,
          req.body?.customerName === undefined ? null : String(req.body.customerName).slice(0,120),
          req.body?.customerPhone === undefined ? null : String(req.body.customerPhone).slice(0,40),
          timezone,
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
