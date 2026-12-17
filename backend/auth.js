// ============================================================
// Auth: signup/login with scrypt password hashing (no new deps)
// and opaque bearer tokens stored in the sessions table.
// ============================================================

const crypto = require("crypto");
const store = require("./store");

const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------- timezone: device local time minus server UTC time ----------
   offset = deviceLocalMs - serverNowMs. Network delay and small clock drift add
   a few seconds of noise, so the result is rounded to the nearest 15 minutes
   (the granularity real timezones use). Positive = ahead of UTC (IST = +330). */
function tzOffsetFromDevice(deviceLocalMs) {
  const n = Number(deviceLocalMs);
  if (!Number.isFinite(n)) return 0;
  const diffMin = (n - Date.now()) / 60000;
  const rounded = Math.round(diffMin / 15) * 15;
  return Math.max(-720, Math.min(840, rounded)); // valid range UTC-12 to UTC+14
}

/* ---------- password hashing (crypto.scrypt, salt:hash hex) ---------- */
const hashPassword = (password) =>
  new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString("hex")}`);
    });
  });

const verifyPassword = (password, stored) =>
  new Promise((resolve, reject) => {
    const [salt, hash] = String(stored || "").split(":");
    if (!salt || !hash) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      const expected = Buffer.from(hash, "hex");
      resolve(expected.length === derived.length && crypto.timingSafeEqual(expected, derived));
    });
  });

/* ---------- sessions ---------- */
async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await store.pool.query(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)`,
    [token, userId, expiresAt]
  );
  return token;
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, countryCode: u.country_code, phone: u.phone, tzOffsetMinutes: u.tz_offset_minutes });

/* ---------- middleware: attaches req.user or replies 401 ---------- */
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: "login required" });
    const { rows } = await store.pool.query(
      `SELECT u.id, u.email, u.name, u.status FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > now()`,
      [token]
    );
    if (!rows[0]) return res.status(401).json({ error: "session expired, please log in again" });
    if (rows[0].status === "suspended") return res.status(403).json({ error: "This account is suspended. Contact FlowBot support." });
    if (rows[0].status === "deletion_pending") return res.status(403).json({ error: "This account is scheduled for deletion. Log in again within 30 days to restore it." });
    req.user = rows[0];
    req.token = token;
    next();
  } catch (e) {
    next(e);
  }
}

/* ---------- route handlers ---------- */
async function signup(req, res) {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const name = String(req.body.name || "").trim().slice(0, 60);
  const countryCode = String(req.body.countryCode || "").trim();
  const phone = String(req.body.phone || "").replace(/\D/g, "");
  if (!/^\+[1-9]\d{0,3}$/.test(countryCode)) return res.status(400).json({ error: "valid country calling code required" });
  if (phone.length < 5 || phone.length > 15) return res.status(400).json({ error: "valid phone number required" });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "valid email required" });
  if (password.length < 6) return res.status(400).json({ error: "password must be at least 6 characters" });

  const existing = await store.pool.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
  if (existing.rows[0]) return res.status(409).json({ error: "an account with this email already exists" });

  const tzOffsetMinutes = tzOffsetFromDevice(req.body.deviceLocalMs);
  const id = crypto.randomBytes(6).toString("hex");
  const passwordHash = await hashPassword(password);
  const { rows } = await store.pool.query(
    `INSERT INTO users (id, email, name, password_hash, country_code, phone, tz_offset_minutes) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, email, name, country_code, phone, tz_offset_minutes`,
    [id, email, name || email.split("@")[0], passwordHash, countryCode, phone, tzOffsetMinutes]
  );
  const token = await createSession(id);
  res.status(201).json({ token, user: publicUser(rows[0]) });
}

async function login(req, res) {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const { rows } = await store.pool.query(`SELECT * FROM users WHERE email = $1`, [email]);
  const user = rows[0];
  // verify even when the user is missing so response timing doesn't leak which emails exist
  const ok = await verifyPassword(password, user ? user.password_hash : "x:00");
  if (!user || !ok) return res.status(401).json({ error: "invalid email or password" });
  if (user.status === "suspended") return res.status(403).json({ error: "This account is suspended. Contact FlowBot support." });
  let accountRestored = false;
  if (user.status === "deletion_pending") {
    const restored = await store.pool.query(
      `UPDATE users SET status='active', deletion_requested_at=NULL WHERE id=$1 AND status='deletion_pending' AND deletion_requested_at > now() - interval '30 days' RETURNING id`,
      [user.id]
    );
    if (!restored.rows[0]) return res.status(403).json({ error: "The 30-day recovery period has expired. This account is no longer available." });
    await store.pool.query(`UPDATE flows SET active=COALESCE(deletion_was_active,false), deletion_was_active=NULL WHERE user_id=$1`, [user.id]);
    accountRestored = true;
  }
  const token = await createSession(user.id);
  res.json({ token, user: publicUser(user), accountRestored });
}

/* Google Identity Services sign-in */
async function googleLogin(req, res) {
  const clientId = String(process.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!clientId) return res.status(503).json({ error: "Google sign-in is not configured yet." });
  const credential = String(req.body.credential || "").trim();
  if (!credential || credential.length > 10000) return res.status(400).json({ error: "A valid Google credential is required." });
  let claims;
  try { const response = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential)); if (!response.ok) return res.status(401).json({ error: "Google sign-in could not be verified. Please try again." }); claims = await response.json(); }
  catch (error) { console.error("Google token verification unavailable:", error.message); return res.status(503).json({ error: "Google sign-in is temporarily unavailable. Please try again." }); }
  const issuer=String(claims.iss||""), expiresAt=Number(claims.exp||0), email=String(claims.email||"").trim().toLowerCase(), googleSub=String(claims.sub||"").trim();
  const emailVerified=claims.email_verified===true || claims.email_verified==="true";
  if (claims.aud!==clientId || !["accounts.google.com","https://accounts.google.com"].includes(issuer) || !expiresAt || expiresAt<=Math.floor(Date.now()/1000) || !googleSub || !email || !EMAIL_RE.test(email) || !emailVerified) return res.status(401).json({ error: "Google account verification failed. Please try again." });
  const name=String(claims.name||email.split("@")[0]).trim().slice(0,60);
  const client=await store.pool.connect(); let user;
  try {
    await client.query("BEGIN");
    const byGoogle=await client.query("SELECT id,email,name,country_code,phone,tz_offset_minutes,status FROM users WHERE google_sub=$1 FOR UPDATE",[googleSub]);
    if (byGoogle.rows[0]) user=byGoogle.rows[0];
    else {
      const byEmail=await client.query("SELECT id,email,name,country_code,phone,tz_offset_minutes,status,google_sub FROM users WHERE email=$1 FOR UPDATE",[email]);
      if (byEmail.rows[0]) {
        if (byEmail.rows[0].google_sub && byEmail.rows[0].google_sub!==googleSub) { await client.query("ROLLBACK"); return res.status(409).json({error:"This email is already linked to a different Google account."}); }
        const linked=await client.query("UPDATE users SET google_sub=$1,name=CASE WHEN name='' THEN $2 ELSE name END WHERE id=$3 RETURNING id,email,name,country_code,phone,tz_offset_minutes,status",[googleSub,name,byEmail.rows[0].id]); user=linked.rows[0];
      } else {
        const id=crypto.randomBytes(6).toString("hex"), unusableHash=crypto.randomBytes(16).toString("hex")+":"+crypto.randomBytes(64).toString("hex");
        const created=await client.query("INSERT INTO users (id,email,name,password_hash,google_sub) VALUES ($1,$2,$3,$4,$5) RETURNING id,email,name,country_code,phone,tz_offset_minutes,status",[id,email,name,unusableHash,googleSub]); user=created.rows[0];
      }
    }
    await client.query("COMMIT");
  } catch(error) { await client.query("ROLLBACK").catch(()=>{}); if(error.code==="23505") return res.status(409).json({error:"This Google account is already linked. Please log in again."}); throw error; } finally { client.release(); }
  if(user.status==="suspended") return res.status(403).json({error:"This account is suspended. Contact FlowBot support."});
  if(user.status==="deletion_pending") { const restored=await store.pool.query("UPDATE users SET status='active',deletion_requested_at=NULL WHERE id=$1 AND status='deletion_pending' AND deletion_requested_at > now()-interval '30 days' RETURNING id",[user.id]); if(!restored.rows[0]) return res.status(403).json({error:"The 30-day recovery period has expired. This account is no longer available."}); await store.pool.query("UPDATE flows SET active=COALESCE(deletion_was_active,false),deletion_was_active=NULL WHERE user_id=$1",[user.id]); }
  const token=await createSession(user.id); res.json({token,user:publicUser(user)});
}
async function updatePhone(req, res) {
  const countryCode = String(req.body.countryCode || "").trim();
  const phone = String(req.body.phone || "").replace(/\\D/g, "");
  if (!/^\\+[1-9]\\d{0,3}$/.test(countryCode)) return res.status(400).json({ error: "Choose a valid country calling code." });
  if (phone.length < 5 || phone.length > 15) return res.status(400).json({ error: "Please enter a valid phone number." });
  const { rows } = await store.pool.query(
    "UPDATE users SET country_code=$1, phone=$2 WHERE id=$3 RETURNING id,email,name,country_code,phone,tz_offset_minutes",
    [countryCode, phone, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "Account not found." });
  res.json({ user: publicUser(rows[0]) });
}

async function logout(req, res) {
  await store.pool.query(`DELETE FROM sessions WHERE token = $1`, [req.token]);
  res.json({ ok: true });
}

async function requestAccountDeletion(req, res) {
  const result = await store.pool.query(
    `UPDATE users SET status='deletion_pending', deletion_requested_at=now() WHERE id=$1 AND status='active' RETURNING deletion_requested_at`,
    [req.user.id]
  );
  if (!result.rows[0]) return res.status(409).json({ error: "Account deletion is already pending or this account is unavailable." });
  await store.pool.query(`UPDATE flows SET deletion_was_active=active, active=false, widget_enabled=false, share_enabled=false WHERE user_id=$1`, [req.user.id]);
  await store.pool.query(`DELETE FROM sessions WHERE user_id=$1`, [req.user.id]);
  const requestedAt = result.rows[0].deletion_requested_at;
  res.json({ ok: true, deletionRequestedAt: requestedAt, scheduledFor: new Date(new Date(requestedAt).getTime() + 30 * 86400000).toISOString() });
}

async function me(req, res) {
  res.json({ user: req.user });
}

module.exports = { requireAuth, signup, login, googleLogin, updatePhone, logout, me, requestAccountDeletion };
