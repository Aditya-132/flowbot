// ============================================================
// Postgres persistence layer for bot flows.
// Same interface as before (list/get/upsert/remove) — now async.
// Table is auto-created on startup.
// ============================================================

const { Pool } = require("pg");

const DB_URL =
  process.env.DATABASE_URL || "postgres://flowbot:flowbot@localhost:5432/flowbot";

// Local Postgres runs without TLS; managed clouds require it.
let parsedDbUrl;
try {
  parsedDbUrl = new URL(DB_URL);
} catch {
  throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL");
}
const isLocalDb = ["localhost", "127.0.0.1", "::1"].includes(parsedDbUrl.hostname);
const isAivenDb = parsedDbUrl.hostname.endsWith(".aivencloud.com");

const isVercel = Boolean(process.env.VERCEL);
let poolConnectionString = DB_URL;
let sslOptions;

if (!isLocalDb) {
  // node-postgres lets SSL parameters in the connection string replace the
  // explicit ssl object. For Aiven, remove those parameters so the downloaded
  // Aiven CA certificate is used and certificate verification remains enabled.
  if (isAivenDb) {
    for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) {
      parsedDbUrl.searchParams.delete(key);
    }
    poolConnectionString = parsedDbUrl.toString();

    const caValue = String(process.env.AIVEN_CA_CERT_BASE64 || "").trim();
    if (!caValue) {
      throw new Error(
        "AIVEN_CA_CERT_BASE64 is required for Aiven PostgreSQL. Add the Aiven service CA certificate as PEM or Base64-encoded PEM."
      );
    }

    // Accept both a raw PEM value and Base64-encoded PEM. Normalize escaped
    // newlines because deployment environment variables may contain literal \\n.
    const ca = (
      caValue.includes("-----BEGIN CERTIFICATE-----")
        ? caValue.replace(/\\n/g, "\n")
        : Buffer.from(caValue.replace(/\\s+/g, ""), "base64").toString("utf8")
    ).trim();

    if (!ca.includes("-----BEGIN CERTIFICATE-----") || !ca.includes("-----END CERTIFICATE-----")) {
      throw new Error("AIVEN_CA_CERT_BASE64 must contain a valid PEM certificate, either directly or Base64-encoded");
    }

    sslOptions = { ca, rejectUnauthorized: true };
  } else {
    // Preserve the existing managed-database behavior for non-Aiven providers.
    sslOptions = { rejectUnauthorized: false };
  }
}

const pool = new Pool({
  connectionString: poolConnectionString,
  // Fail fast when the database cannot accept a connection.
  connectionTimeoutMillis: 10000,
  // Serverless instances should keep very few connections and release idle
  // sockets quickly; this limits aggregate connections across warm instances.
  max: isVercel ? 2 : 10,
  min: 0,
  idleTimeoutMillis: isVercel ? 10000 : 30000,
  // TCP keepalive helps detect dead connections behind managed DB proxies.
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  ...(isLocalDb ? {} : { ssl: sslOptions }),
});

// A database restart, proxy timeout, or exhausted connection can invalidate
// an idle client. pg-pool removes that client; log the event without crashing
// the serverless function or exposing credentials.
pool.on("error", (error) => {
  console.error("PostgreSQL idle client error:", error.code || error.message);
});

// Host:port only — safe to log, and tells deploy logs which DB is being dialed.
function dbTarget() {
  try {
    const u = new URL(DB_URL);
    return `${u.hostname}:${u.port || 5432}`;
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS flows (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL DEFAULT 'Untitled bot',
      nodes      JSONB NOT NULL DEFAULT '[]',
      edges      JSONB NOT NULL DEFAULT '[]',
      twilio     JSONB,
      meta       JSONB,
      green      JSONB,
      whapi      JSONB,
      whinta     JSONB,
      wasender   JSONB,
      provider   TEXT NOT NULL DEFAULT 'twilio',
      active     BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // migrations for databases created before newer provider adapters existed
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS meta JSONB;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS green JSONB;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS whapi JSONB;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS whinta JSONB;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS wasender JSONB;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'twilio';`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS voice_input_enabled BOOLEAN NOT NULL DEFAULT false;`);

  // Numeric tickets for the separate resolver-based human handover block.
  await pool.query(`CREATE TABLE IF NOT EXISTS human_handoff_tickets (
    id BIGSERIAL PRIMARY KEY, bot_id TEXT NOT NULL, session_key TEXT NOT NULL,
    resolver_phone TEXT NOT NULL, resolver_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
  );`);
  await pool.query(`CREATE INDEX IF NOT EXISTS human_handoff_open_idx ON human_handoff_tickets (bot_id, resolver_phone, status, id);`);

  // auth: user accounts + bearer-token sessions; flows are owned per user
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Google Identity Services account linking.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique ON users (google_sub) WHERE google_sub IS NOT NULL;`);
  // Signup phone details (safe for existing databases).
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT '+91';`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';`);
  // Timezone offset from UTC in minutes (e.g. IST = 330), derived at signup from device time vs server time.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tz_offset_minutes INTEGER NOT NULL DEFAULT 0;`);
  // Shared account-wide Sarvam token usage counters (daily and monthly).
  await pool.query(`CREATE TABLE IF NOT EXISTS sarvam_token_usage_daily (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    usage_date DATE NOT NULL, input_tokens BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sarvam_token_usage_monthly (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    month_start DATE NOT NULL, input_tokens BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`ALTER TABLE sarvam_token_usage_daily ADD COLUMN IF NOT EXISTS cached_input_tokens BIGINT NOT NULL DEFAULT 0;`);
  await pool.query(`ALTER TABLE sarvam_token_usage_monthly ADD COLUMN IF NOT EXISTS cached_input_tokens BIGINT NOT NULL DEFAULT 0;`);

  // One daily AI request counter per FlowBot account (shared across all its bots).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_usage_daily (
      user_id       TEXT PRIMARY KEY,
      usage_date    DATE NOT NULL,
      request_count INT NOT NULL DEFAULT 0,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // Free accounts can start two distinct voice conversations across all bots, once per lifetime.
  // The unique (user, bot + sender) key lets those same conversations continue without consuming
  // another slot. Paid plans bypass this lifetime allowance.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_conversations (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_key TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, conversation_key)
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS voice_conversations_user_created ON voice_conversations (user_id, created_at);`);
  // Daily voice transcription allowance shared by WhatsApp webhooks and simulator.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_usage_daily (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      usage_date DATE NOT NULL,
      request_count INT NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL
    );
  `);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE CASCADE;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS deletion_was_active BOOLEAN;`);
  // Owner-only admin, customer account status, plan catalogue and manual subscriptions.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason TEXT;`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      monthly_price NUMERIC(12,2) NOT NULL DEFAULT 0,
      yearly_price NUMERIC(12,2) NOT NULL DEFAULT 0,
      limits JSONB NOT NULL DEFAULT '{}'::jsonb,
      features JSONB NOT NULL DEFAULT '[]'::jsonb,
      active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    INSERT INTO plans (id, name, monthly_price, yearly_price, limits, features) VALUES
      ('free', 'Free', 0, 0,
       '{"bots":-1,"aiCredits":20,"aiDailyChats":20,"catalogProductsPerBlock":3}'::jsonb,
       '["Mini Store","Community support","Data Tab (last 4 records)"]'::jsonb),
      ('starter', 'Starter', 499, 4990,
       '{"bots":-1,"aiCredits":1000,"aiDailyChats":1000,"catalogProductsPerBlock":20}'::jsonb,
       '["AI Takeover","AI Shopping Assistant","Shopify integration","Data Tab","Bot code export","20 products per catalog","No FlowBot branding","Basic analytics"]'::jsonb),
      ('scale', 'Scale', 1999, 19990,
       '{"bots":-1,"aiCredits":5000,"aiDailyChats":5000,"catalogProductsPerBlock":100}'::jsonb,
       '["AI Takeover","AI Shopping Assistant","Shopify integration","Data Tab","Bot code export","100 products per catalog","No FlowBot branding","Basic analytics","Advanced analytics","Team access","Priority support"]'::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      name=EXCLUDED.name, monthly_price=EXCLUDED.monthly_price, yearly_price=EXCLUDED.yearly_price,
      limits=EXCLUDED.limits, features=EXCLUDED.features, active=true, updated_at=now()
    WHERE NOT (plans.limits ? 'aiDailyChats');
    -- Execution quotas are not part of any FlowBot plan. Remove legacy values
    -- as well, so existing accounts immediately receive unlimited executions.
    UPDATE plans SET limits = limits - 'executions', updated_at=now()
      WHERE limits ? 'executions';
    -- Channels and team-member counts are not capped on any plan.
    UPDATE plans SET limits = limits - 'channels' - 'teamMembers', updated_at=now()
      WHERE limits ? 'channels' OR limits ? 'teamMembers';
    -- Existing Free plan rows also receive the limited Data Tab entitlement.
    UPDATE plans SET features = features || '["Data Tab (last 4 records)"]'::jsonb, updated_at=now()
      WHERE id='free' AND NOT features @> '["Data Tab (last 4 records)"]'::jsonb;
    -- AI Employee is a premium block. Its standard add-on value is ₹2,000 per employee/month;
    -- temporarily include it in Starter (and Scale, which includes Starter-level features).
    UPDATE plans
       SET features = features || '["AI Employee (GLM + Sarvam; ₹2,000/employee/month; currently included in Starter)"]'::jsonb,
           updated_at = now()
     WHERE id IN ('starter','scale')
       AND NOT features @> '["AI Employee (GLM + Sarvam; ₹2,000/employee/month; currently included in Starter)"]'::jsonb;

    -- Keep the Scale feature label accurate after removing the member cap.
    UPDATE plans SET features = (
      SELECT COALESCE(jsonb_agg(CASE WHEN item = '"Team access (3 members)"'::jsonb
        THEN '"Team access"'::jsonb ELSE item END), '[]'::jsonb)
      FROM jsonb_array_elements(features) AS expanded(item)
    ), updated_at=now()
      WHERE features @> '["Team access (3 members)"]'::jsonb;
    -- Bot creation is unlimited on every plan.
    UPDATE plans SET limits = jsonb_set(COALESCE(limits, '{}'::jsonb), '{bots}', '-1'::jsonb, true), updated_at=now()
      WHERE COALESCE((limits->>'bots')::int, 0) <> -1;
    UPDATE plans SET active=false, updated_at=now() WHERE id IN ('growth','pro');
  `);
  // Retire the old ₹1 checkout test plan without deleting it, since historical
  // subscriptions may still reference its plan row.
  await pool.query("UPDATE plans SET active=false, updated_at=now() WHERE id='test_1rs' AND active=true");
  await pool.query(`
    UPDATE plans
       SET features = features || '["2 WhatsApp voice conversations (lifetime)"]'::jsonb,
           updated_at = now()
     WHERE id='free' AND NOT features @> '["2 WhatsApp voice conversations (lifetime)"]'::jsonb;
    UPDATE plans
       SET features = (SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) FROM jsonb_array_elements(plans.features) AS expanded(item) WHERE item <> '"Unlimited WhatsApp voice input"'::jsonb) || '["200 WhatsApp voice inputs/day"]'::jsonb,
           limits = jsonb_set(COALESCE(limits, '{}'::jsonb), '{voiceInputsDaily}', '200'::jsonb, true),
           updated_at = now()
     WHERE id='starter'
       AND (features @> '["Unlimited WhatsApp voice input"]'::jsonb OR NOT features @> '["200 WhatsApp voice inputs/day"]'::jsonb);
    UPDATE plans
       SET features = (SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) FROM jsonb_array_elements(plans.features) AS expanded(item) WHERE item <> '"Unlimited WhatsApp voice input"'::jsonb) || '["1,000 WhatsApp voice inputs/day"]'::jsonb,
           limits = jsonb_set(COALESCE(limits, '{}'::jsonb), '{voiceInputsDaily}', '1000'::jsonb, true),
           updated_at = now()
     WHERE id='scale'
       AND (features @> '["Unlimited WhatsApp voice input"]'::jsonb OR NOT features @> '["1,000 WhatsApp voice inputs/day"]'::jsonb);
    UPDATE plans
       SET features = features || '["Voice transcription context: up to 900 characters"]'::jsonb,
           updated_at = now()
     WHERE id IN ('free','starter','scale')
       AND NOT features @> '["Voice transcription context: up to 900 characters"]'::jsonb;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id),
      status TEXT NOT NULL DEFAULT 'active',
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ends_at TIMESTAMPTZ NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS subscriptions_user_created ON subscriptions (user_id, created_at DESC);`);
  // Move any still-active legacy Growth/Pro subscribers onto the new Scale tier
  // without changing their existing paid-through end date.
  await pool.query(`UPDATE subscriptions SET plan_id='scale', updated_at=now()
    WHERE plan_id IN ('growth','pro') AND status='active' AND ends_at>now();`);

  // Platform checkout orders are separate from per-bot customer payments.
  // They link verified Razorpay payments to the existing subscriptions table.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS platform_payment_orders (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id),
      billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly','yearly')),
      amount BIGINT NOT NULL CHECK (amount >= 100),
      currency TEXT NOT NULL DEFAULT 'INR',
      receipt TEXT NOT NULL UNIQUE,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      paid_at TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS platform_payment_orders_user_created ON platform_payment_orders (user_id, created_at DESC);`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      actor_user_id TEXT,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_audit_created ON admin_audit_logs (created_at DESC)`);
  // Admin list screens: support stable, index-backed pagination and date sorting.
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_users_created_id ON users (created_at DESC,id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_flows_updated_id ON flows (updated_at DESC,id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_subscriptions_created_id ON subscriptions (created_at DESC,id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_ai_usage_date_user ON ai_usage_daily (usage_date DESC,user_id)`);


  // Shopify merchant connections use expiring offline tokens encrypted at rest.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_connections (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shop_domain TEXT NOT NULL,
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT NOT NULL,
      access_expires_at TIMESTAMPTZ NOT NULL,
      refresh_expires_at TIMESTAMPTZ NOT NULL,
      scopes TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, shop_domain)
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_product_cache (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shop_domain TEXT NOT NULL,
      products JSONB NOT NULL DEFAULT '[]',
      synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, shop_domain)
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_webhook_events (
      webhook_id TEXT PRIMARY KEY,
      shop_domain TEXT NOT NULL,
      topic TEXT NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS shopify_webhook_events_received ON shopify_webhook_events (received_at);`);

  // user-designed custom feature blocks (Block Lab)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS custom_blocks (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      icon       TEXT NOT NULL DEFAULT '🧩',
      color      TEXT NOT NULL DEFAULT '#9BE8C0',
      descr      TEXT NOT NULL DEFAULT '',
      steps      JSONB NOT NULL DEFAULT '[]',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // public exposure: one key serves both the website widget and the share page
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS public_key TEXT UNIQUE;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS widget_enabled BOOLEAN NOT NULL DEFAULT false;`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS share_enabled BOOLEAN NOT NULL DEFAULT false;`);

  // chat sessions persist across restarts/deploys (were in-memory before)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_sessions (
      key       TEXT PRIMARY KEY,
      bot_id    TEXT NOT NULL,
      data      JSONB NOT NULL DEFAULT '{}',
      last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS chat_sessions_seen ON chat_sessions (last_seen);`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_employee_memory_events (
    id BIGSERIAL PRIMARY KEY, bot_id TEXT NOT NULL, node_id TEXT NOT NULL, contact TEXT NOT NULL,
    event_key TEXT NOT NULL, value TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'discussed',
    kind TEXT NOT NULL DEFAULT 'fact', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_memory_contact_idx ON ai_employee_memory_events (bot_id,node_id,contact,id DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_memory_key_idx ON ai_employee_memory_events (bot_id,node_id,contact,event_key,id DESC);`);

  // one row per handled incoming message — powers per-bot analytics
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_events (
      id          BIGSERIAL PRIMARY KEY,
      bot_id      TEXT NOT NULL,
      channel     TEXT NOT NULL,
      session_key TEXT,
      out_count   INT NOT NULL DEFAULT 0,
      ts          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS bot_events_bot_ts ON bot_events (bot_id, ts);`);

  // one row per block a conversation reached — powers the canvas funnel overlay
  await pool.query(`
    CREATE TABLE IF NOT EXISTS node_events (
      id          BIGSERIAL PRIMARY KEY,
      bot_id      TEXT NOT NULL,
      session_key TEXT NOT NULL,
      node_id     TEXT NOT NULL,
      ts          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS node_events_bot_ts ON node_events (bot_id, ts);`);

  // full message history per conversation — powers the live inbox
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id          BIGSERIAL PRIMARY KEY,
      bot_id      TEXT NOT NULL,
      session_key TEXT NOT NULL,
      channel     TEXT NOT NULL DEFAULT '',
      direction   TEXT NOT NULL,      body        TEXT NOT NULL,
      ts          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS chat_messages_session ON chat_messages (bot_id, session_key, id);`);

  // owner-composed campaigns sent to every past contact on the bot's provider
  await pool.query(`
    CREATE TABLE IF NOT EXISTS broadcasts (
      id         TEXT PRIMARY KEY,
      bot_id     TEXT NOT NULL,
      message    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'queued',
      send_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      total      INT NOT NULL DEFAULT 0,
      sent_count INT NOT NULL DEFAULT 0,
      fail_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Resumable sending: recipient snapshot, progress cursor, heartbeat (for stuck-run recovery), last error.
  await pool.query(`ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS recipients JSONB;`);
  await pool.query(`ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS processed INT NOT NULL DEFAULT 0;`);
  await pool.query(`ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();`);
  await pool.query(`ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS last_error TEXT;`);

  // Collected-data table: one row per (bot, contact) holding every {variable} the bot has
  // stored for that person. Merged (never replaced) so data survives a Goodbye reset.
  // The simulator keeps a single row with phone = 'simulator'.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_variables (
      bot_id     TEXT NOT NULL,
      contact    TEXT NOT NULL,
      phone      TEXT,
      channel    TEXT NOT NULL DEFAULT '',
      vars       JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (bot_id, contact)
    );
  `);
  await pool.query(`ALTER TABLE bot_variables ADD COLUMN IF NOT EXISTS name TEXT;`); // WhatsApp profile name
  await pool.query(`CREATE INDEX IF NOT EXISTS bot_variables_bot_updated ON bot_variables (bot_id, updated_at DESC);`);
  // unguessable key for the login-gated, read-only link to a bot's data table (NULL = sharing off)
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS data_share_key TEXT UNIQUE;`);

  // Bring-your-own-gateway payments. flows.payments holds the owner's gateway settings
  // (secrets AES-GCM encrypted, see payments.js); `payments` is one row per payment link;
  // `payment_events` makes gateway webhook retries idempotent.
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS payments JSONB;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id           TEXT PRIMARY KEY,
      bot_id       TEXT NOT NULL,
      session_key  TEXT,
      contact      TEXT,
      channel      TEXT NOT NULL DEFAULT '',
      node_id      TEXT,
      provider     TEXT NOT NULL,
      provider_ref TEXT,
      amount       BIGINT NOT NULL,
      currency     TEXT NOT NULL,
      description  TEXT NOT NULL DEFAULT '',
      url          TEXT,
      status       TEXT NOT NULL DEFAULT 'pending',
      is_test      BOOLEAN NOT NULL DEFAULT false,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      paid_at      TIMESTAMPTZ,
      expires_at   TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS payments_ref ON payments (bot_id, provider, provider_ref) WHERE provider_ref IS NOT NULL;`);
  await pool.query(`CREATE INDEX IF NOT EXISTS payments_bot_created ON payments (bot_id, created_at DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS admin_payments_created_id ON payments (created_at DESC,id)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_events (
      bot_id     TEXT NOT NULL,
      provider   TEXT NOT NULL,
      event_id   TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (bot_id, provider, event_id)
    );
  `);

  // Dynamic AI Employee customer memory, scoped to bot + employee block + contact.
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_employee_records (
    id BIGSERIAL PRIMARY KEY, bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
    node_id TEXT NOT NULL, contact TEXT NOT NULL, phone TEXT, channel TEXT NOT NULL DEFAULT '',
    data JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_records_lookup ON ai_employee_records (bot_id,node_id,contact,updated_at DESC);`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_employee_record_history (
    id BIGSERIAL PRIMARY KEY, record_id BIGINT NOT NULL REFERENCES ai_employee_records(id) ON DELETE CASCADE,
    bot_id TEXT NOT NULL, node_id TEXT NOT NULL, contact TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('created','updated')), old_data JSONB,
    new_data JSONB NOT NULL, changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_employee_settings (
    bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE, node_id TEXT NOT NULL,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (bot_id,node_id)
  );`);

  // AI Employee knowledge is isolated by bot and block. The PDF itself lives in Cloudinary;
  // PostgreSQL stores its metadata and searchable text chunks only.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_documents (
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      cloudinary_public_id TEXT NOT NULL,
      cloudinary_url TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 0,
      word_count INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (bot_id, node_id)
    );
  `);
  await pool.query(`ALTER TABLE ai_employee_documents
    ADD COLUMN IF NOT EXISTS document_manifest JSONB NOT NULL DEFAULT '{}'::jsonb;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_knowledge_chunks (
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      search_vector TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
      PRIMARY KEY (bot_id, node_id, chunk_index)
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_knowledge_search ON ai_employee_knowledge_chunks USING GIN (search_vector);`);

  // Learning Center: customer questions remain untrusted until an owner approves an answer.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_learning_questions (
      id BIGSERIAL PRIMARY KEY,
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      question TEXT NOT NULL,
      question_hash TEXT NOT NULL,
      occurrences INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','dismissed')),
      first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (bot_id,node_id,id)
    );
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ai_employee_learning_open_dedupe
    ON ai_employee_learning_questions (bot_id,node_id,question_hash) WHERE status='open';`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_verified_knowledge (
      id BIGSERIAL PRIMARY KEY,
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      source_question_id BIGINT REFERENCES ai_employee_learning_questions(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_verified_knowledge_scope
    ON ai_employee_verified_knowledge (bot_id,node_id,status,updated_at DESC);`);

  // Customers who asked something the employee could not answer. The question row is
  // deduplicated across everyone who asked it; this remembers each individual asker so
  // the owner's eventual answer can be delivered back to all of them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_learning_waiters (
      id BIGSERIAL PRIMARY KEY,
      question_id BIGINT NOT NULL REFERENCES ai_employee_learning_questions(id) ON DELETE CASCADE,
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      contact TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','answered')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      answered_at TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ai_employee_learning_waiter_dedupe
    ON ai_employee_learning_waiters (question_id,contact) WHERE status='waiting';`);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_learning_waiter_scope
    ON ai_employee_learning_waiters (bot_id,node_id,status,created_at DESC);`);

  // Appointment reminders are sent once per booking; the timestamp is the sent marker.
  await pool.query(`ALTER TABLE IF EXISTS ai_employee_bookings ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ`);
  // The owner's wording for FlowBot's own sentences — what makes a bot speak one
  // language all the way through instead of switching to English at the error messages.
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS system_messages JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await pool.query(`ALTER TABLE flows ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en'`);
  // A booking outlives its appointment: the owner needs to record what happened, not
  // just whether it was cancelled beforehand. "completed" and "no_show" are the two
  // outcomes a front desk actually marks.
  await pool.query(`ALTER TABLE IF EXISTS ai_employee_bookings DROP CONSTRAINT IF EXISTS ai_employee_bookings_status_check`);
  await pool.query(`DO $$ BEGIN
    IF to_regclass('public.ai_employee_bookings') IS NOT NULL THEN
      ALTER TABLE ai_employee_bookings ADD CONSTRAINT ai_employee_bookings_status_check
        CHECK (status IN ('confirmed','completed','cancelled','no_show'));
    END IF;
  END $$;`);

  // The owner's product library: one list per workspace, imported into whichever
  // Store Catalog blocks need it. Kept at the user level rather than per bot, because
  // a business that runs three bots sells the same things through all of them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS catalog_products (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT '₹',
      stock TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS catalog_products_owner ON catalog_products (user_id, created_at DESC);`);

  // --- AI Employee Pro only -------------------------------------------------
  // What the owner tells the employee today: "closed at 5", "new offer", "Dr. Shah is
  // on leave". A PDF is the manual and changes rarely; this is the day's news, outranks
  // the manual while it is live, and expires on its own so stale notices cannot leak.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_daily_updates (
      id BIGSERIAL PRIMARY KEY,
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      body TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'dashboard',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_employee_daily_updates_live
    ON ai_employee_daily_updates (bot_id,node_id,created_at DESC);`);

  // The shape of what the employee keeps about customers, learned from the records it
  // actually writes rather than declared up front. Every JSONB key it has ever saved
  // shows up here with how often it is used, which is what lets the Data view render
  // columns and lets the employee tell a customer what it already has on file.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_employee_record_fields (
      bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      field TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'text',
      occurrences INTEGER NOT NULL DEFAULT 1,
      sample TEXT NOT NULL DEFAULT '',
      first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (bot_id,node_id,field)
    );
  `);

}

// Serverless-safe schema init: run init() at most once per instance, memoizing
// only on success so a transient DB error doesn't poison every later request.
// Both the long-running server and each Vercel cold start funnel through this.
let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = init().catch((e) => {
      readyPromise = null;
      throw e;
    });
  }
  return readyPromise;
}

// Permanently remove accounts whose transparent 30-day recovery window elapsed.
// Bot-scoped records have no FK to flows, so remove them explicitly before the account row.
async function purgeExpiredAccounts() {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE status='deletion_pending' AND deletion_requested_at <= now() - interval '30 days' ORDER BY deletion_requested_at LIMIT 100`
  );
  let deleted = 0;
  for (const { id } of rows) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const flowResult = await client.query('SELECT id FROM flows WHERE user_id=$1 FOR UPDATE', [id]);
      const botIds = flowResult.rows.map((r) => r.id);
      if (botIds.length) {
        for (const table of ['human_handoff_tickets','chat_sessions','ai_employee_memory_events','bot_events','node_events','chat_messages','broadcasts','bot_variables','payments','payment_events']) {
          await client.query(`DELETE FROM ${table} WHERE bot_id = ANY($1::text[])`, [botIds]);
        }
        await client.query('DELETE FROM flows WHERE user_id=$1', [id]);
      }
      await client.query('DELETE FROM ai_usage_daily WHERE user_id=$1', [id]);
      await client.query(`DELETE FROM users WHERE id=$1 AND status='deletion_pending' AND deletion_requested_at <= now() - interval '30 days'`, [id]);
      await client.query('COMMIT');
      deleted++;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  return { deleted };
}

const rowToFlow = (r) =>
  r && {
    id: r.id,
    name: r.name,
    nodes: r.nodes,
    edges: r.edges,
    twilio: r.twilio,
    meta: r.meta,
    green: r.green,
    whapi: r.whapi,
    whinta: r.whinta,
    wasender: r.wasender,
    payments: r.payments,
    provider: r.provider,
    active: r.active,
    voiceInputEnabled: r.voice_input_enabled === true,
    systemMessages: r.system_messages || {},
    language: r.language || "en",
    userId: r.user_id,
    updatedAt: r.updated_at,
    publicKey: r.public_key,
    widgetEnabled: r.widget_enabled,
    shareEnabled: r.share_enabled,
    dataShareKey: r.data_share_key,
  };

// ---------- flow read cache ----------
// get() and getByPublicKey() run on every inbound message and on every widget
// poll, and each used to pull the whole flow row (nodes, edges, provider
// credentials) from the DB. Keep recent rows in memory instead. Writers below
// drop the entry. The cache is per process: on serverless (Vercel) every warm
// instance has its own copy, so the TTL is shorter there.
const FLOW_TTL_MS = Number(process.env.FLOW_CACHE_TTL_MS) || (process.env.VERCEL ? 10000 : 30000);
const FLOW_CACHE_MAX = 500;
const flowCache = new Map(); // id -> { flow, exp }
const keyToId = new Map(); // publicKey -> { id, exp }
const cloneFlow = (f) => (f ? structuredClone(f) : f);

function dropFlow(id) {
  flowCache.delete(id);
  for (const [k, v] of keyToId) if (v.id === id) keyToId.delete(k);
}

async function getFlow(id) {
  const hit = flowCache.get(id);
  if (hit && hit.exp > Date.now()) return cloneFlow(hit.flow);

  // This is a read-only query, so a single retry is safe when a pooled socket
  // is reset between invocations (common after DB/proxy idle timeouts).
  let result;
  try {
    result = await pool.query(`SELECT * FROM flows WHERE id = $1`, [id]);
  } catch (error) {
    const code = error.code || error.cause?.code || "";
    const message = String(error.message || "");
    const transient = /^(ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|57P01|57P02|57P03|08000|08003|08006)$/.test(code)
      || /connection terminated|connection timeout|server closed the connection/i.test(message);
    if (!transient) throw error;
    await new Promise((resolve) => setTimeout(resolve, 150));
    result = await pool.query(`SELECT * FROM flows WHERE id = $1`, [id]);
  }

  const flow = rowToFlow(result.rows[0]);
  if (flow) {
    if (flowCache.size >= FLOW_CACHE_MAX) flowCache.delete(flowCache.keys().next().value);
    flowCache.set(id, { flow, exp: Date.now() + FLOW_TTL_MS });
  }
  return cloneFlow(flow);
}

module.exports = {
  recordAiEmployeeLearningQuestion: async (botId,nodeId,question) => {
    const text=String(question||"").replace(/\s+/g," ").trim().slice(0,1200);
    if(!text) return null;
    const hash=require("crypto").createHash("sha256").update(text.toLowerCase()).digest("hex");
    const {rows}=await pool.query(`
      INSERT INTO ai_employee_learning_questions (bot_id,node_id,question,question_hash)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (bot_id,node_id,question_hash) WHERE status='open'
      DO UPDATE SET occurrences=ai_employee_learning_questions.occurrences+1,last_seen=now()
      RETURNING id,question,occurrences,status,first_seen,last_seen
    `,[String(botId),String(nodeId),text,hash]);
    return rows[0]||null;
  },
  listAiEmployeeLearningQuestions: async (botId,nodeId) => {
    const {rows}=await pool.query(`SELECT q.id,q.question,q.occurrences,q.first_seen,q.last_seen,
        (SELECT COUNT(*)::int FROM ai_employee_learning_waiters w
          WHERE w.question_id=q.id AND w.status='waiting') AS waiting
      FROM ai_employee_learning_questions q WHERE q.bot_id=$1 AND q.node_id=$2 AND q.status='open'
      ORDER BY q.last_seen DESC,q.id DESC LIMIT 200`,[String(botId),String(nodeId)]);
    return rows;
  },
  // Every open question on the bot, across blocks — what the owner sees over WhatsApp,
  // where there is no block to pick from.
  listOpenAiEmployeeLearningQuestionsForBot: async (botId) => {
    const {rows}=await pool.query(`SELECT id,node_id,question,occurrences,last_seen,
        (SELECT COUNT(*)::int FROM ai_employee_learning_waiters w
          WHERE w.question_id=ai_employee_learning_questions.id AND w.status='waiting') AS waiting
      FROM ai_employee_learning_questions WHERE bot_id=$1 AND status='open'
      ORDER BY last_seen DESC,id DESC LIMIT 20`,[String(botId)]);
    return rows;
  },
  getAiEmployeeLearningQuestion: async (botId,questionId) => {
    if(!/^\d+$/.test(String(questionId||""))) return null;
    const {rows}=await pool.query(`SELECT id,node_id,question,status FROM ai_employee_learning_questions
      WHERE bot_id=$1 AND id=$2`,[String(botId),String(questionId)]);
    return rows[0]||null;
  },
  addAiEmployeeLearningWaiter: async (questionId,botId,nodeId,contact,channel) => {
    const who=String(contact||"").trim();
    if(!questionId||!who) return null;
    const {rows}=await pool.query(`INSERT INTO ai_employee_learning_waiters
      (question_id,bot_id,node_id,contact,channel) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT DO NOTHING RETURNING id`,
      [String(questionId),String(botId),String(nodeId),who,String(channel||"")]);
    return rows[0]||null;
  },
  // Claim the people waiting on a question: returns them and marks them answered in one
  // statement, so a retry or a second owner reply cannot message the same customer twice.
  //
  // olderThanHours limits the claim to customers who have waited that long. The timeout
  // sweep needs it: without a cutoff it would also sweep up someone who asked seconds
  // ago and tell them nobody could answer. An actual answer passes no cutoff, because
  // everyone waiting should receive it.
  claimAiEmployeeLearningWaiters: async (questionId,olderThanHours=null) => {
    if(!questionId) return [];
    const cutoff=olderThanHours==null?null:Math.max(0,Math.trunc(Number(olderThanHours)||0));
    const {rows}=await pool.query(`UPDATE ai_employee_learning_waiters
      SET status='answered',answered_at=now()
      WHERE question_id=$1 AND status='waiting'
        AND ($2::int IS NULL OR created_at <= now() - make_interval(hours => $2::int))
      RETURNING contact,channel`,[String(questionId),cutoff]);
    return rows;
  },
  // --- Bookings, across every bot in the workspace --------------------------
  // The calendar is a workspace view: an owner thinks in days, not in which bot took
  // the booking, so the bot's name travels with each row instead of scoping the query.
  listBookingsForOwner: async (userId, from, to) => {
    const { rows } = await pool.query(
      `SELECT b.id, b.bot_id, f.name AS bot_name, b.node_id, b.contact, b.customer_name, b.customer_phone,
              b.booking_date, b.booking_time, b.status, b.notes, b.timezone, b.created_at
         FROM ai_employee_bookings b JOIN flows f ON f.id = b.bot_id
        WHERE f.user_id = $1 AND b.booking_date >= $2::date AND b.booking_date <= $3::date
        ORDER BY b.booking_date ASC, b.booking_time ASC NULLS FIRST
        LIMIT 1000`,
      [String(userId), String(from), String(to)]);
    return rows;
  },
  setBookingStatusForOwner: async (userId, bookingId, status) => {
    const { rows } = await pool.query(
      `UPDATE ai_employee_bookings b SET status = $3, updated_at = now()
         FROM flows f
        WHERE f.id = b.bot_id AND f.user_id = $1 AND b.id = $2
        RETURNING b.id, b.status`,
      [String(userId), String(bookingId), String(status)]);
    return rows[0] || null;
  },

  // --- Product library ------------------------------------------------------
  listCatalogProducts: async (userId, limit = 1000) => {
    const { rows } = await pool.query(
      `SELECT id,name,price,currency,stock,description,image,created_at,updated_at
         FROM catalog_products WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2`,
      [String(userId), Number(limit) || 1000]);
    return rows;
  },
  countCatalogProducts: async (userId) => {
    const { rows } = await pool.query("SELECT COUNT(*)::int AS total FROM catalog_products WHERE user_id=$1", [String(userId)]);
    return rows[0]?.total || 0;
  },
  // Every field is stored as given except for trimming and length caps — a price is
  // text because "₹1,999" and "From 500" are both things businesses actually write.
  saveCatalogProduct: async (userId, product, productId = null) => {
    const value = (field, max) => String(product?.[field] ?? "").trim().slice(0, max);
    const name = value("name", 120);
    if (!name) throw new Error("product_name_required");
    const fields = [name, value("price", 40), value("currency", 8) || "₹", value("stock", 24), value("description", 600), value("image", 600)];
    if (productId) {
      const { rows } = await pool.query(
        `UPDATE catalog_products SET name=$3,price=$4,currency=$5,stock=$6,description=$7,image=$8,updated_at=now()
          WHERE id=$1 AND user_id=$2 RETURNING id,name,price,currency,stock,description,image,created_at,updated_at`,
        [String(productId), String(userId), ...fields]);
      if (!rows[0]) throw new Error("product_not_found");
      return rows[0];
    }
    const { rows } = await pool.query(
      `INSERT INTO catalog_products (user_id,name,price,currency,stock,description,image)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,price,currency,stock,description,image,created_at,updated_at`,
      [String(userId), ...fields]);
    return rows[0];
  },
  deleteCatalogProduct: async (userId, productId) => {
    if (!/^\d+$/.test(String(productId || ""))) return false;
    const { rowCount } = await pool.query("DELETE FROM catalog_products WHERE id=$1 AND user_id=$2", [String(productId), String(userId)]);
    return rowCount > 0;
  },

  // --- AI Employee Pro: daily updates ---------------------------------------
  addAiEmployeeDailyUpdate: async (botId,nodeId,body,{source="dashboard",hours=24}={}) => {
    const text=String(body||"").replace(/\s+/g," ").trim().slice(0,600);
    if(!text) throw new Error("update_body_required");
    // hours <= 0 pins the note until the owner removes it; anything else expires itself.
    const ttl=Number(hours);
    const {rows}=await pool.query(`INSERT INTO ai_employee_daily_updates (bot_id,node_id,body,source,expires_at)
      VALUES ($1,$2,$3,$4,CASE WHEN $5::int > 0 THEN now() + make_interval(hours => $5::int) ELSE NULL END)
      RETURNING id,body,source,created_at,expires_at`,
      [String(botId),String(nodeId),text,String(source).slice(0,32),Number.isFinite(ttl)?Math.trunc(ttl):24]);
    return rows[0];
  },
  listAiEmployeeDailyUpdates: async (botId,nodeId,{liveOnly=true,limit=20}={}) => {
    const {rows}=await pool.query(`SELECT id,body,source,created_at,expires_at
      FROM ai_employee_daily_updates WHERE bot_id=$1 AND node_id=$2
        AND ($3::bool IS NOT TRUE OR expires_at IS NULL OR expires_at > now())
      ORDER BY created_at DESC LIMIT $4`,
      [String(botId),String(nodeId),liveOnly,Number(limit)||20]);
    return rows;
  },
  deleteAiEmployeeDailyUpdate: async (botId,nodeId,updateId) => {
    if(!/^\d+$/.test(String(updateId||""))) return false;
    const {rowCount}=await pool.query(`DELETE FROM ai_employee_daily_updates
      WHERE bot_id=$1 AND node_id=$2 AND id=$3`,[String(botId),String(nodeId),String(updateId)]);
    return rowCount>0;
  },

  // --- AI Employee Pro: dynamic record schema -------------------------------
  // Learned from each record written, so the stored shape describes itself. Values are
  // only sampled to show the owner what a field looks like — a short, redacted example.
  registerAiEmployeeRecordFields: async (botId,nodeId,data) => {
    if(!data||typeof data!=="object"||Array.isArray(data)) return 0;
    const entries=Object.entries(data).slice(0,40);
    if(!entries.length) return 0;
    const SENSITIVE=/(password|passcode|secret|token|api.?key|card.?number|cvv|otp|bank.?account)/i;
    const rows=[];
    for(const [rawKey,value] of entries){
      const field=String(rawKey).trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,64);
      if(!field||SENSITIVE.test(field)) continue;
      const kind=value==null?"text":Array.isArray(value)?"list":typeof value==="number"?"number":typeof value==="boolean"?"boolean":
        /^\d{4}-\d{2}-\d{2}/.test(String(value))?"date":"text";
      const sample=SENSITIVE.test(String(value))?"":String(typeof value==="object"?JSON.stringify(value):value).slice(0,60);
      rows.push([field,kind,sample]);
    }
    if(!rows.length) return 0;
    const values=rows.map((_,i)=>`($1,$2,$${i*3+3},$${i*3+4},$${i*3+5})`).join(",");
    await pool.query(`INSERT INTO ai_employee_record_fields (bot_id,node_id,field,kind,sample) VALUES ${values}
      ON CONFLICT (bot_id,node_id,field) DO UPDATE SET
        occurrences=ai_employee_record_fields.occurrences+1,
        last_seen=now(),
        sample=CASE WHEN EXCLUDED.sample<>'' THEN EXCLUDED.sample ELSE ai_employee_record_fields.sample END`,
      [String(botId),String(nodeId),...rows.flat()]);
    return rows.length;
  },
  listAiEmployeeRecordFields: async (botId,nodeId,limit=40) => {
    const {rows}=await pool.query(`SELECT field,kind,occurrences,sample,first_seen,last_seen
      FROM ai_employee_record_fields WHERE bot_id=$1 AND node_id=$2
      ORDER BY occurrences DESC,field ASC LIMIT $3`,[String(botId),String(nodeId),Number(limit)||40]);
    return rows;
  },

  // --- AI Employee Pro: who this customer is --------------------------------
  // One round trip for the things a human colleague would simply remember: how long
  // they have been a customer, how often they talk to us, and their appointments.
  // sessionKey identifies the conversation; bookingContact is the phone the booking
  // rows were written under — the two differ, and a profile needs both.
  getAiEmployeeCustomerProfile: async (botId,nodeId,sessionKey,bookingContact) => {
    const who=String(sessionKey||"");
    const booked=String(bookingContact||sessionKey||"");
    if(!who) return null;
    const [chat,bookings]=await Promise.all([
      pool.query(`SELECT count(*)::int AS messages,min(ts) AS first_seen,max(ts) AS last_seen
        FROM chat_messages WHERE bot_id=$1 AND session_key=$2 AND direction='in'`,[String(botId),who]),
      pool.query(`SELECT booking_date,booking_time,status,timezone
        FROM ai_employee_bookings WHERE bot_id=$1 AND node_id=$2 AND contact=ANY($3::text[])
        ORDER BY booking_date DESC LIMIT 5`,[String(botId),String(nodeId),[...new Set([who,booked])]]).catch(()=>({rows:[]})),
    ]);
    const stats=chat.rows[0]||{};
    if(!Number(stats.messages) && !bookings.rows.length) return null;
    return {messages:Number(stats.messages||0),firstSeen:stats.first_seen||null,lastSeen:stats.last_seen||null,bookings:bookings.rows};
  },

  // Customers still waiting on a question the owner has not answered, grouped by the
  // question so one timeout message can cover everyone who asked it.
  listStaleAiEmployeeLearningWaiters: async (hours,limit=50) => {
    const {rows}=await pool.query(`
      SELECT w.question_id,w.bot_id,w.node_id,q.question,MIN(w.created_at) AS oldest_waiting,
             json_agg(json_build_object('contact',w.contact,'channel',w.channel)) AS waiters
        FROM ai_employee_learning_waiters w
        JOIN ai_employee_learning_questions q ON q.id=w.question_id
       WHERE w.status='waiting' AND q.status='open'
         AND w.created_at <= now() - make_interval(hours => $1::int)
       GROUP BY w.question_id,w.bot_id,w.node_id,q.question
       ORDER BY w.question_id LIMIT $2`,[Number(hours)||24,Number(limit)||50]);
    return rows;
  },
  // Appointments starting within the lead window that have not been reminded yet.
  // Date-only bookings are skipped: without a time there is no sensible moment to
  // remind at, and guessing one would wake customers at the wrong hour.
  listDueAiEmployeeBookingReminders: async (leadMinutes=120,limit=50) => {
    const start=`COALESCE(b.starts_at,((b.booking_date::text||' '||b.booking_time)::timestamp AT TIME ZONE b.timezone))`;
    const {rows}=await pool.query(`
      SELECT b.id,b.bot_id,b.node_id,b.contact,b.customer_name,b.customer_phone,
             b.booking_date,b.booking_time,b.timezone,${start} AS starts_at_effective
        FROM ai_employee_bookings b
       WHERE b.status='confirmed' AND b.reminded_at IS NULL
         AND (b.starts_at IS NOT NULL OR b.booking_time IS NOT NULL)
         AND ${start} > now()
         AND ${start} <= now() + make_interval(mins => $1::int)
       ORDER BY starts_at_effective ASC LIMIT $2`,[Number(leadMinutes)||120,Number(limit)||50]);
    return rows;
  },
  markAiEmployeeBookingReminded: async (bookingId) => {
    const {rowCount}=await pool.query(`UPDATE ai_employee_bookings SET reminded_at=now()
      WHERE id=$1 AND reminded_at IS NULL`,[String(bookingId)]);
    return rowCount>0;
  },
  addAiEmployeeVerifiedKnowledge: async (botId,nodeId,question,answer) => {
    const q=String(question||"").replace(/\s+/g," ").trim().slice(0,1200);
    const a=String(answer||"").trim().slice(0,6000);
    if(!q||!a) throw new Error("question_and_answer_required");
    const {rows}=await pool.query(`INSERT INTO ai_employee_verified_knowledge
      (bot_id,node_id,question,answer,status) VALUES ($1,$2,$3,$4,'active')
      RETURNING id,question,answer,created_at,updated_at`,[String(botId),String(nodeId),q,a]);
    return rows[0];
  },
  listAiEmployeeVerifiedKnowledge: async (botId,nodeId) => {
    const {rows}=await pool.query(`SELECT id,question,answer,created_at,updated_at
      FROM ai_employee_verified_knowledge WHERE bot_id=$1 AND node_id=$2 AND status='active'
      ORDER BY updated_at DESC,id DESC LIMIT 300`,[String(botId),String(nodeId)]);
    return rows;
  },
  approveAiEmployeeLearningQuestion: async (botId,nodeId,questionId,answer) => {
    const clean=String(answer||"").trim().slice(0,6000);
    if(!clean) throw new Error("answer_required");
    const client=await pool.connect();
    try {
      await client.query("BEGIN");
      const found=await client.query(`SELECT id,question,status FROM ai_employee_learning_questions
        WHERE id=$1 AND bot_id=$2 AND node_id=$3 FOR UPDATE`,[String(questionId),String(botId),String(nodeId)]);
      if(!found.rows[0]) throw new Error("learning_question_not_found");
      if(found.rows[0].status!=="open") throw new Error("learning_question_not_open");
      const saved=await client.query(`INSERT INTO ai_employee_verified_knowledge
        (bot_id,node_id,question,answer,source_question_id,status)
        VALUES ($1,$2,$3,$4,$5,'active')
        ON CONFLICT DO NOTHING RETURNING id,question,answer,created_at,updated_at`,
        [String(botId),String(nodeId),found.rows[0].question,clean,String(questionId)]);
      await client.query("UPDATE ai_employee_learning_questions SET status='approved' WHERE id=$1",[String(questionId)]);
      let knowledge=saved.rows[0];
      if(!knowledge){
        const existing=await client.query("SELECT id,question,answer,created_at,updated_at FROM ai_employee_verified_knowledge WHERE source_question_id=$1",[String(questionId)]);
        knowledge=existing.rows[0];
      }
      await client.query("COMMIT");
      return knowledge;
    } catch(error){await client.query("ROLLBACK");throw error;} finally{client.release();}
  },
  updateAiEmployeeVerifiedKnowledge: async (botId,nodeId,knowledgeId,answer) => {
    const clean=String(answer||"").trim().slice(0,6000);
    if(!clean) throw new Error("answer_required");
    const {rows}=await pool.query(`UPDATE ai_employee_verified_knowledge SET answer=$4,updated_at=now()
      WHERE id=$1 AND bot_id=$2 AND node_id=$3 AND status='active'
      RETURNING id,question,answer,created_at,updated_at`,
      [String(knowledgeId),String(botId),String(nodeId),clean]);
    if(!rows[0]) throw new Error("verified_knowledge_not_found");
    return rows[0];
  },
  retireAiEmployeeVerifiedKnowledge: async (botId,nodeId,knowledgeId) => {
    const {rowCount}=await pool.query(`UPDATE ai_employee_verified_knowledge SET status='retired',updated_at=now()
      WHERE id=$1 AND bot_id=$2 AND node_id=$3 AND status='active'`,
      [String(knowledgeId),String(botId),String(nodeId)]);
    return rowCount>0;
  },
  searchAiEmployeeVerifiedKnowledge: async (botId,nodeId,question) => {
    const q=String(question||"").trim().slice(0,500);
    if(!q) return [];
    const {rows}=await pool.query(`SELECT question,answer FROM ai_employee_verified_knowledge
      WHERE bot_id=$1 AND node_id=$2 AND status='active'
        AND (to_tsvector('simple',question||' '||answer) @@ plainto_tsquery('simple',$3)
          OR question ILIKE '%'||$3||'%')
      ORDER BY ts_rank(to_tsvector('simple',question||' '||answer),plainto_tsquery('simple',$3)) DESC,updated_at DESC
      LIMIT 3`,[String(botId),String(nodeId),q]);
    return rows.map(row=>`Verified business answer to "${row.question}": ${row.answer}`);
  },
  getAiEmployeeSettings: async (botId,nodeId) => {
    const {rows}=await pool.query("SELECT settings FROM ai_employee_settings WHERE bot_id=$1 AND node_id=$2",[String(botId),String(nodeId)]);
    return rows[0]?.settings || {};
  },
  // pro: only an ai_employee_pro node stores the owner-loop settings. An original
  // block writes the exact four-key object it has always written — nothing new appears
  // in its row, even unread.
  setAiEmployeeSettings: async (botId,nodeId,settings,pro=false) => {
    // Whitelist: anything not named here is dropped, so a new setting must be added
    // both to this shape and to whoever reads it.
    const safe={captureInstructions:String(settings?.captureInstructions||"").slice(0,5000),tone:["professional","friendly","casual","empathetic","custom"].includes(settings?.tone)?settings.tone:"friendly",customTone:String(settings?.customTone||"").slice(0,1000),enabled:settings?.enabled!==false};
    if(pro){
      const reminderMinutes=Math.trunc(Number(settings?.bookingReminderMinutes));
      const followUpHours=settings?.learningFollowUpHours==null||settings.learningFollowUpHours===""?24:Math.trunc(Number(settings.learningFollowUpHours));
      // Owner-in-the-loop learning: who gets escalations, and whether they are sent.
      safe.learningOwnerNumbers=require("./ai-employee-learning").ownerNumbers(settings);
      safe.learningOwnerAlerts=settings?.learningOwnerAlerts!==false;
      // Appointment reminder lead time in minutes; 0 (or absent) means no reminders.
      // Capped at a week, below which an out-of-range value is treated as "off".
      safe.bookingReminderMinutes=Number.isFinite(reminderMinutes)&&reminderMinutes>0&&reminderMinutes<=10080?reminderMinutes:0;
      // How long a customer may wait on an unanswered escalation before the employee
      // goes back and says so. Absent means the default (24h); 0 means never.
      safe.learningFollowUpHours=Number.isFinite(followUpHours)&&followUpHours>=0&&followUpHours<=168?followUpHours:24;
    }
    const {rows}=await pool.query(`INSERT INTO ai_employee_settings (bot_id,node_id,settings) VALUES ($1,$2,$3::jsonb)
      ON CONFLICT (bot_id,node_id) DO UPDATE SET settings=EXCLUDED.settings,updated_at=now() RETURNING settings`,
      [String(botId),String(nodeId),JSON.stringify(safe)]);
    return rows[0].settings;
  },
  listAiEmployeeRecords: async (botId,nodeId,limit=200,contact=null) => {
    const {rows}=await pool.query(`SELECT id,contact,phone,channel,data,created_at,updated_at FROM ai_employee_records
      WHERE bot_id=$1 AND node_id=$2 AND ($4::text IS NULL OR contact=$4) ORDER BY updated_at DESC,id DESC LIMIT $3`,
      [String(botId),String(nodeId),Math.max(1,Math.min(500,Number(limit)||200)),contact==null?null:String(contact)]);
    return rows;
  },
  getAiEmployeeRecordHistory: async (botId,nodeId,recordId) => {
    const {rows}=await pool.query(`SELECT id,action,old_data,new_data,changed_at FROM ai_employee_record_history
      WHERE bot_id=$1 AND node_id=$2 AND record_id=$3 ORDER BY id DESC LIMIT 100`,
      [String(botId),String(nodeId),String(recordId)]);
    return rows;
  },
  // Legacy read-only conflict helper. The authoritative check now runs inside saveAiEmployeeRecord's transaction.
  findAiEmployeeScheduleConflict: async ({botId,nodeId,recordId,data}) => {
    const candidate=data&&typeof data==="object"&&!Array.isArray(data)?{...data}:{};
    if(recordId){
      const own=await pool.query("SELECT data FROM ai_employee_records WHERE id=$1 AND bot_id=$2 AND node_id=$3",[String(recordId),String(botId),String(nodeId)]);
      if(own.rows[0]) Object.assign(candidate,{...(own.rows[0].data||{}),...candidate});
    }
    const pick=(obj,re)=>Object.entries(obj||{}).find(([k,v])=>re.test(k)&&v!=null&&String(v).trim()!=="")?.[1];
    const date=pick(candidate,/(date|day)/i), time=pick(candidate,/(time|slot)/i);
    if(!date||!time) return false;
    const {rows}=await pool.query("SELECT id,data FROM ai_employee_records WHERE bot_id=$1 AND node_id=$2",[String(botId),String(nodeId)]);
    return rows.some(row=>{
      if(String(row.id)===String(recordId||"")) return false;
      const status=String(pick(row.data,/(status|state)/i)||"").toLowerCase();
      if(["cancelled","canceled","deleted","no-show","no_show"].includes(status)) return false;
      return String(pick(row.data,/(date|day)/i)||"")===String(date)&&String(pick(row.data,/(time|slot)/i)||"")===String(time);
    });
  },
  saveAiEmployeeRecord: async ({botId,nodeId,contact,phone,channel,recordId,data}) => {
    const clean=data&&typeof data==="object"&&!Array.isArray(data)?data:{};
    const client=await pool.connect();
    try {
      await client.query("BEGIN");
      let old=null,row=null,action="created";
      if(recordId){
        const found=await client.query("SELECT * FROM ai_employee_records WHERE id=$1 AND bot_id=$2 AND node_id=$3 AND contact=$4 FOR UPDATE",[String(recordId),String(botId),String(nodeId),String(contact)]);
        if(!found.rows[0]) throw new Error("record_not_found");
        old=found.rows[0].data||{};
      }
      const candidate={...(old||{}),...clean};
      const pick=(obj,re)=>Object.entries(obj||{}).find(([k,v])=>re.test(k)&&v!=null&&String(v).trim()!=="")?.[1];
      const date=pick(candidate,/(date|day)/i), time=pick(candidate,/(time|slot)/i);
      const candidateStatus=String(pick(candidate,/(status|state)/i)||"").toLowerCase();
      const candidateCancelled=["cancelled","canceled","deleted","no-show","no_show"].includes(candidateStatus);
      if(date&&time&&!candidateCancelled){
        // Serialize all writes to the same bot/employee/date/time slot, including concurrent webhook workers.
        const lockKey=[botId,nodeId,String(date).trim().toLowerCase(),String(time).trim().toLowerCase()].join("|");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[lockKey]);
        const existing=await client.query("SELECT id,data FROM ai_employee_records WHERE bot_id=$1 AND node_id=$2 AND ($3::bigint IS NULL OR id<>$3::bigint)",[String(botId),String(nodeId),recordId?String(recordId):null]);
        const conflict=existing.rows.some(existingRow=>{
          const status=String(pick(existingRow.data,/(status|state)/i)||"").toLowerCase();
          if(["cancelled","canceled","deleted","no-show","no_show"].includes(status)) return false;
          return String(pick(existingRow.data,/(date|day)/i)||"").trim().toLowerCase()===String(date).trim().toLowerCase()
            && String(pick(existingRow.data,/(time|slot)/i)||"").trim().toLowerCase()===String(time).trim().toLowerCase();
        });
        if(conflict){await client.query("ROLLBACK");return {conflict:true};}
      }
      if(recordId){
        const merged=candidate;
        const updated=await client.query(`UPDATE ai_employee_records SET data=$2::jsonb,phone=COALESCE($3,phone),channel=$4,updated_at=now() WHERE id=$1 RETURNING *`,[String(recordId),JSON.stringify(merged),phone||null,String(channel||"")]);
        row=updated.rows[0]; action="updated";
      } else {
        const inserted=await client.query(`INSERT INTO ai_employee_records (bot_id,node_id,contact,phone,channel,data) VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING *`,[String(botId),String(nodeId),String(contact),phone||null,String(channel||""),JSON.stringify(clean)]);
        row=inserted.rows[0];
      }
      await client.query(`INSERT INTO ai_employee_record_history (record_id,bot_id,node_id,contact,action,old_data,new_data) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,[row.id,String(botId),String(nodeId),String(contact),action,old?JSON.stringify(old):null,JSON.stringify(row.data)]);
      await client.query("COMMIT"); return row;
    } catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
  },

  init,
  ready,
  pool,
  dbTarget,
  purgeExpiredAccounts,

  // Allow an existing bot/customer voice conversation forever, while limiting Free accounts
  // to two distinct conversations for the lifetime of the account. A per-user advisory lock
  // serializes first-time conversations across concurrent serverless webhook invocations.
  consumeVoiceConversation: async (userId, conversationKey, freeLimit = 2) => {
    if (!userId) return { allowed: true, premium: true, used: 0, limit: null };
    const { rows } = await pool.query(
      `WITH account_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(hashtext($1))
       ),
       paid_plan AS MATERIALIZED (
         SELECT EXISTS (
           SELECT 1
             FROM subscriptions s JOIN plans p ON p.id=s.plan_id
            WHERE s.user_id=$1 AND s.status='active'
              AND s.starts_at<=now() AND s.ends_at>now() AND p.id<>'free'
         ) AS premium
         FROM account_lock
       ),
       existing_conversation AS MATERIALIZED (
         SELECT EXISTS (
           SELECT 1 FROM voice_conversations
            WHERE user_id=$1 AND conversation_key=$2
         ) AS already_used
         FROM account_lock
       ),
       current_usage AS MATERIALIZED (
         SELECT COUNT(*)::int AS used
           FROM voice_conversations, account_lock
          WHERE user_id=$1
       ),
       decision AS MATERIALIZED (
         SELECT paid_plan.premium, existing_conversation.already_used, current_usage.used
           FROM paid_plan CROSS JOIN existing_conversation CROSS JOIN current_usage
       ),
       inserted AS (
         INSERT INTO voice_conversations (user_id, conversation_key)
         SELECT $1, $2 FROM decision
          WHERE NOT premium AND NOT already_used AND used < $3
         ON CONFLICT (user_id, conversation_key) DO NOTHING
         RETURNING conversation_key
       )
       SELECT
         premium,
         (premium OR already_used OR EXISTS (SELECT 1 FROM inserted)) AS allowed,
         (SELECT used FROM current_usage) +
           CASE WHEN EXISTS (SELECT 1 FROM inserted) THEN 1 ELSE 0 END AS used,
         $3::int AS lifetime_limit
       FROM decision`,
      [String(userId), String(conversationKey), Math.max(0, Number(freeLimit) || 0)]
    );
    const row = rows[0] || {};
    return {
      allowed: row.allowed === true,
      premium: row.premium === true,
      used: Number(row.used || 0),
      limit: Number(row.lifetime_limit ?? freeLimit),
    };
  },

  // Consume one voice input. Free accounts keep the two lifetime conversation allowance.
  // Paid plans have no daily voice-input cap; daily usage is still recorded for analytics.
  consumeVoiceInput: async (userId, conversationKey, freeLimit = 2, dailyLimitOverride = 0) => {
    if (!userId) return { allowed: false, planId: "free", used: 0, limit: freeLimit };
    const { rows } = await pool.query(
      `WITH account_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(hashtext($1))
       ),
       active_plan AS MATERIALIZED (
         SELECT p.id AS plan_id
           FROM subscriptions s JOIN plans p ON p.id=s.plan_id
          WHERE s.user_id=$1 AND s.status='active'
            AND s.starts_at<=now() AND s.ends_at>now()
          ORDER BY s.created_at DESC LIMIT 1
       ),
       selected_plan AS MATERIALIZED (
         SELECT 'test_1rs'::text AS plan_id WHERE $4::int > 0
         UNION ALL SELECT plan_id FROM active_plan WHERE $4::int <= 0
         UNION ALL SELECT 'free' WHERE $4::int <= 0 AND NOT EXISTS (SELECT 1 FROM active_plan)
       ),
       plan_limit AS MATERIALIZED (
         SELECT plan_id, CASE
           WHEN $4::int > 0 THEN $4::int
           WHEN plan_id IN ('starter','test_1rs') THEN 200
           WHEN plan_id='scale' THEN 1000
           ELSE 0
         END::int AS daily_limit
         FROM selected_plan
       ),
       account_day AS MATERIALIZED (
         SELECT ((now() AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(
           (SELECT tz_offset_minutes FROM users WHERE id=$1), 0
         )))::date AS usage_date
       ),
       free_state AS MATERIALIZED (
         SELECT EXISTS (
           SELECT 1 FROM voice_conversations
            WHERE user_id=$1 AND conversation_key=$2
         ) AS already_used,
         COUNT(*)::int AS used
         FROM voice_conversations, account_lock
         WHERE user_id=$1
       ),
       free_inserted AS (
         INSERT INTO voice_conversations (user_id, conversation_key)
         SELECT $1, $2
           FROM plan_limit, free_state
          WHERE plan_id='free' AND NOT already_used AND used < $3
         ON CONFLICT (user_id, conversation_key) DO NOTHING
         RETURNING conversation_key
       ),
       daily_consumed AS (
         INSERT INTO voice_usage_daily (user_id, usage_date, request_count)
         SELECT $1, account_day.usage_date, 1
           FROM account_day, plan_limit, account_lock
          WHERE plan_limit.plan_id<>'free'
         ON CONFLICT (user_id) DO UPDATE SET
           usage_date=EXCLUDED.usage_date,
           request_count=CASE
             WHEN voice_usage_daily.usage_date=EXCLUDED.usage_date
               THEN voice_usage_daily.request_count+1
             ELSE 1
           END,
           updated_at=now()
         RETURNING request_count
       )
       SELECT
         plan_limit.plan_id,
         CASE WHEN plan_limit.plan_id='free' THEN $3::int ELSE plan_limit.daily_limit END AS usage_limit,
         CASE WHEN plan_limit.plan_id='free'
           THEN free_state.used + CASE WHEN EXISTS (SELECT 1 FROM free_inserted) THEN 1 ELSE 0 END
           ELSE COALESCE(
             (SELECT request_count FROM daily_consumed),
             (SELECT request_count FROM voice_usage_daily WHERE user_id=$1 AND usage_date=account_day.usage_date),
             0
           )
         END::int AS used,
         CASE WHEN plan_limit.plan_id='free'
           THEN free_state.already_used OR EXISTS (SELECT 1 FROM free_inserted)
           ELSE EXISTS (SELECT 1 FROM daily_consumed)
         END AS allowed
       FROM plan_limit CROSS JOIN free_state CROSS JOIN account_day`,
      [String(userId), String(conversationKey), Math.max(0, Number(freeLimit) || 0), Math.max(0, Number(dailyLimitOverride) || 0)]
    );
    const row = rows[0] || {};
    return {
      allowed: row.allowed === true,
      planId: row.plan_id || "free",
      used: Number(row.used || 0),
      limit: Number(row.usage_limit ?? freeLimit),
    };
  },

  // Record AI requests for analytics without enforcing a daily request cap.
  consumeAiRequest: async (userId, limit = null) => {
    const { rows } = await pool.query(
      `WITH plan_limit AS (
         SELECT COALESCE(
           $2::int,
           (SELECT NULLIF(p.limits->>'aiDailyChats','')::int
              FROM subscriptions s JOIN plans p ON p.id=s.plan_id
             WHERE s.user_id=$1 AND s.status='active' AND s.starts_at<=now() AND s.ends_at>now()
             ORDER BY s.created_at DESC LIMIT 1),
           20
         )::int AS max_chats
       ),
       account_day AS (
         SELECT ((now() AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(
           (SELECT tz_offset_minutes FROM users WHERE id = $1), 0
         )))::date AS usage_date
       ),
       consumed AS (
         INSERT INTO ai_usage_daily (user_id, usage_date, request_count)
         SELECT $1, usage_date, 1 FROM account_day
         ON CONFLICT (user_id) DO UPDATE SET
           usage_date = EXCLUDED.usage_date,
           request_count = CASE
             WHEN ai_usage_daily.usage_date = EXCLUDED.usage_date
               THEN ai_usage_daily.request_count + 1
             ELSE 1
           END,
           updated_at = now()
         RETURNING request_count
       )
       SELECT
         EXISTS (SELECT 1 FROM consumed) AS allowed,
         COALESCE(
           (SELECT request_count FROM consumed),
           (SELECT request_count FROM ai_usage_daily WHERE user_id = $1),
           0
         )::int AS used,
         (SELECT max_chats FROM plan_limit)::int AS daily_limit`,
      [String(userId), limit]
    );
    return { allowed: true, used: Number(rows[0]?.used || 0), limit: 0 };
  },

  // Read-only account-wide Sarvam usage for the signed-in dashboard.
  getSarvamTokenUsage: async (userId) => {
    const { rows } = await pool.query(
      `WITH account_period AS (
         SELECT ((now() AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(
           (SELECT tz_offset_minutes FROM users WHERE id=$1), 0
         )))::date AS usage_date,
         date_trunc('month', now() AT TIME ZONE 'UTC')::date AS month_start
       )
       SELECT
         COALESCE(d.input_tokens, 0)::bigint AS daily_input,
         COALESCE(d.output_tokens, 0)::bigint AS daily_output,
         COALESCE(d.cached_input_tokens, 0)::bigint AS daily_cached_input,
         COALESCE(m.input_tokens, 0)::bigint AS monthly_input,
         COALESCE(m.output_tokens, 0)::bigint AS monthly_output,
         COALESCE(m.cached_input_tokens, 0)::bigint AS monthly_cached_input
       FROM account_period p
       LEFT JOIN sarvam_token_usage_daily d ON d.user_id=$1 AND d.usage_date=p.usage_date
       LEFT JOIN sarvam_token_usage_monthly m ON m.user_id=$1 AND m.month_start=p.month_start`,
      [String(userId)]
    );
    const row = rows[0] || {};
    return {
      daily: { input: Number(row.daily_input || 0), output: Number(row.daily_output || 0), cachedInput: Number(row.daily_cached_input || 0), cachedInputLimit: null, inputLimit: null, outputLimit: null },
      monthly: { input: Number(row.monthly_input || 0), output: Number(row.monthly_output || 0), cachedInput: Number(row.monthly_cached_input || 0), cachedInputLimit: null, inputLimit: null, outputLimit: null },
    };
  },

  // Track provider-reported cached input separately from quota consumption.
  recordSarvamCachedInput: async (userId, cachedTokens) => {
    const cached = Math.max(0, Math.floor(Number(cachedTokens) || 0));
    if (!cached) return;
    await pool.query(
      `WITH account_period AS (
         SELECT ((now() AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(
           (SELECT tz_offset_minutes FROM users WHERE id=$1), 0
         )))::date AS usage_date,
         date_trunc('month', now() AT TIME ZONE 'UTC')::date AS month_start
       ), daily_write AS (
         INSERT INTO sarvam_token_usage_daily (user_id, usage_date, input_tokens, cached_input_tokens)
         SELECT $1, usage_date, 0, $2 FROM account_period
         ON CONFLICT (user_id) DO UPDATE SET
           usage_date=EXCLUDED.usage_date,
           input_tokens=CASE WHEN sarvam_token_usage_daily.usage_date=EXCLUDED.usage_date
             THEN GREATEST(0, sarvam_token_usage_daily.input_tokens - EXCLUDED.cached_input_tokens)
             ELSE 0 END,
           cached_input_tokens=CASE WHEN sarvam_token_usage_daily.usage_date=EXCLUDED.usage_date
             THEN sarvam_token_usage_daily.cached_input_tokens + EXCLUDED.cached_input_tokens
             ELSE EXCLUDED.cached_input_tokens END,
           updated_at=now()
       )
       INSERT INTO sarvam_token_usage_monthly (user_id, month_start, input_tokens, cached_input_tokens)
       SELECT $1, month_start, 0, $2 FROM account_period
       ON CONFLICT (user_id) DO UPDATE SET
         month_start=EXCLUDED.month_start,
         input_tokens=CASE WHEN sarvam_token_usage_monthly.month_start=EXCLUDED.month_start
           THEN GREATEST(0, sarvam_token_usage_monthly.input_tokens - EXCLUDED.cached_input_tokens)
           ELSE 0 END,
         cached_input_tokens=CASE WHEN sarvam_token_usage_monthly.month_start=EXCLUDED.month_start
           THEN sarvam_token_usage_monthly.cached_input_tokens + EXCLUDED.cached_input_tokens
           ELSE EXCLUDED.cached_input_tokens END,
         updated_at=now()`,
      [String(userId), cached]
    );
  },

  // Sarvam token usage is analytics-only. No daily/monthly input, cached-input,
  // or output token quota is enforced; all token counts are still recorded.
  consumeSarvamTokenBudget: async (userId, inputTokens, outputTokens) => {
    const input = Math.max(0, Math.ceil(Number(inputTokens) || 0));
    const output = Math.max(0, Math.ceil(Number(outputTokens) || 0));
    const { rows } = await pool.query(
      `WITH account_day AS (
         SELECT ((now() AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(
           (SELECT tz_offset_minutes FROM users WHERE id=$1), 0
         )))::date AS usage_date,
         date_trunc('month', now() AT TIME ZONE 'UTC')::date AS month_start
       ), daily_write AS (
         INSERT INTO sarvam_token_usage_daily (user_id, usage_date, input_tokens, output_tokens)
         SELECT $1, usage_date, $2, $3 FROM account_day
         ON CONFLICT (user_id) DO UPDATE SET
           usage_date=EXCLUDED.usage_date,
           input_tokens=CASE WHEN sarvam_token_usage_daily.usage_date=EXCLUDED.usage_date THEN sarvam_token_usage_daily.input_tokens + EXCLUDED.input_tokens ELSE EXCLUDED.input_tokens END,
           output_tokens=CASE WHEN sarvam_token_usage_daily.usage_date=EXCLUDED.usage_date THEN sarvam_token_usage_daily.output_tokens + EXCLUDED.output_tokens ELSE EXCLUDED.output_tokens END,
           updated_at=now()
         RETURNING input_tokens, output_tokens
       ), monthly_write AS (
         INSERT INTO sarvam_token_usage_monthly (user_id, month_start, input_tokens, output_tokens)
         SELECT $1, month_start, $2, $3 FROM account_day
         ON CONFLICT (user_id) DO UPDATE SET
           month_start=EXCLUDED.month_start,
           input_tokens=CASE WHEN sarvam_token_usage_monthly.month_start=EXCLUDED.month_start THEN sarvam_token_usage_monthly.input_tokens + EXCLUDED.input_tokens ELSE EXCLUDED.input_tokens END,
           output_tokens=CASE WHEN sarvam_token_usage_monthly.month_start=EXCLUDED.month_start THEN sarvam_token_usage_monthly.output_tokens + EXCLUDED.output_tokens ELSE EXCLUDED.output_tokens END,
           updated_at=now()
         RETURNING input_tokens, output_tokens
       )
       SELECT TRUE AS allowed,
         (SELECT input_tokens FROM daily_write) AS daily_input,
         (SELECT output_tokens FROM daily_write) AS daily_output,
         (SELECT input_tokens FROM monthly_write) AS monthly_input,
         (SELECT output_tokens FROM monthly_write) AS monthly_output`,
      [String(userId), input, output]
    );
    return rows[0] || { allowed: true };
  },

  list: async (userId) => {
    const { rows } = await pool.query(
      `SELECT id, name, active, updated_at, jsonb_array_length(nodes) AS blocks
       FROM flows WHERE user_id = $1 OR user_id IS NULL ORDER BY updated_at DESC`,
      [userId]
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      active: r.active,
      updatedAt: r.updated_at,
      blocks: Number(r.blocks),
    }));
  },

  get: getFlow,

  upsert: async (flow) => {
    const { rows } = await pool.query(
      `INSERT INTO flows (id, name, nodes, edges, twilio, meta, green, whapi, whinta, provider, active, user_id, voice_input_enabled, wasender, system_messages, language, updated_at)
       VALUES ($1, COALESCE($2, 'Untitled bot'), COALESCE($3, '[]'::jsonb),
               COALESCE($4, '[]'::jsonb), $5, $6, $7, $8, $12, COALESCE($9, 'twilio'), COALESCE($10, false), $11, COALESCE($13, false), $14, COALESCE($15, '{}'::jsonb), COALESCE($16, 'en'), now())
       ON CONFLICT (id) DO UPDATE SET
         name       = COALESCE($2, flows.name),
         nodes      = COALESCE($3, flows.nodes),
         edges      = COALESCE($4, flows.edges),
         twilio     = COALESCE($5, flows.twilio),
         meta       = COALESCE($6, flows.meta),
         green      = COALESCE($7, flows.green),
         whapi      = COALESCE($8, flows.whapi),
         whinta     = COALESCE($12, flows.whinta),
         provider   = COALESCE($9, flows.provider),
         active     = COALESCE($10, flows.active),
         user_id    = COALESCE($11, flows.user_id),
         voice_input_enabled = COALESCE($13, flows.voice_input_enabled),
         wasender   = COALESCE($14, flows.wasender),
         system_messages = COALESCE($15, flows.system_messages),
         language   = COALESCE($16, flows.language),
         updated_at = now()
       RETURNING *`,
      [
        flow.id,
        flow.name ?? null,
        flow.nodes ? JSON.stringify(flow.nodes) : null,
        flow.edges ? JSON.stringify(flow.edges) : null,
        flow.twilio ? JSON.stringify(flow.twilio) : null,
        flow.meta ? JSON.stringify(flow.meta) : null,
        flow.green ? JSON.stringify(flow.green) : null,
        flow.whapi ? JSON.stringify(flow.whapi) : null,
        flow.provider ?? null,
        typeof flow.active === "boolean" ? flow.active : null,
        flow.userId ?? null,
        flow.whinta ? JSON.stringify(flow.whinta) : null,
        typeof flow.voiceInputEnabled === "boolean" ? flow.voiceInputEnabled : null,
        flow.wasender ? JSON.stringify(flow.wasender) : null,
        flow.systemMessages ? JSON.stringify(require("./system-messages").sanitize(flow.systemMessages)) : null,
        flow.language ? require("./wording-packs").normalizeLanguage(flow.language) : null,
      ]
    );
    dropFlow(flow.id);
    return rowToFlow(rows[0]);
  },

  remove: async (id) => {
    await pool.query(`DELETE FROM flows WHERE id = $1`, [id]);
    dropFlow(id);
    await pool.query(`DELETE FROM chat_sessions WHERE bot_id = $1`, [id]);
    await pool.query(`DELETE FROM ai_employee_memory_events WHERE bot_id = $1`, [id]);
    await pool.query(`DELETE FROM bot_events WHERE bot_id = $1`, [id]);
    await pool.query(`DELETE FROM bot_variables WHERE bot_id = $1`, [id]);
    await pool.query(`DELETE FROM payments WHERE bot_id = $1`, [id]);
    await pool.query(`DELETE FROM payment_events WHERE bot_id = $1`, [id]);
  },

  /* ---------- public exposure (widget embed + share page) ---------- */
  getByPublicKey: async (key) => {
    const hit = keyToId.get(key);
    if (hit && hit.exp > Date.now()) return getFlow(hit.id);
    const { rows } = await pool.query(`SELECT id FROM flows WHERE public_key = $1`, [key]);
    if (!rows[0]) return null;
    keyToId.set(key, { id: rows[0].id, exp: Date.now() + FLOW_TTL_MS });
    return getFlow(rows[0].id);  },

  setPublic: async (id, { publicKey, widgetEnabled, shareEnabled }) => {
    const { rows } = await pool.query(
      `UPDATE flows SET
         public_key     = COALESCE($2, public_key),
         widget_enabled = COALESCE($3, widget_enabled),
         share_enabled  = COALESCE($4, share_enabled)
       WHERE id = $1 RETURNING *`,
      [id, publicKey ?? null, widgetEnabled ?? null, shareEnabled ?? null]
    );
    dropFlow(id);
    return rowToFlow(rows[0]);
  },

  /* ---------- AI Employee conversation memory ---------- */
  appendAiEmployeeMemoryEvents: async (botId,nodeId,contact,events) => {
    const allowed=new Set(["discussed","selected","requested","confirmed","completed","cancelled","rejected"]);
    const list=Array.isArray(events)?events.slice(0,12):[]; if(!botId||!nodeId||!contact||!list.length)return 0;
    const client=await pool.connect();let inserted=0;
    try{await client.query("BEGIN");for(const event of list){
      const key=String(event?.key||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,64);
      const value=String(event?.value==null?"":event.value).trim().slice(0,240);
      const status=allowed.has(String(event?.status||"").toLowerCase())?String(event.status).toLowerCase():"discussed";
      const kind=String(event?.kind||"fact").slice(0,32);
      if(!key||!value||/(password|passcode|secret|token|api.?key|card.?number|cvv|otp|bank.?account|medical.?record)/i.test(key))continue;
      await client.query(`INSERT INTO ai_employee_memory_events (bot_id,node_id,contact,event_key,value,status,kind) VALUES ($1,$2,$3,$4,$5,$6,$7)`,[String(botId),String(nodeId),String(contact),key,value,status,kind]);inserted++;
    }await client.query("COMMIT");return inserted;}catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  },
  getAiEmployeeConversationMemory: async (botId,nodeId,contact) => {
    const params=[String(botId),String(nodeId),String(contact)];
    const [current,recent]=await Promise.all([
      pool.query(`SELECT event_key,value,status,kind,created_at FROM (SELECT DISTINCT ON (event_key) id,event_key,value,status,kind,created_at FROM ai_employee_memory_events WHERE bot_id=$1 AND node_id=$2 AND contact=$3 ORDER BY event_key,id DESC) state ORDER BY id DESC LIMIT 14`,params),
      pool.query(`SELECT event_key,value,status,kind,created_at FROM ai_employee_memory_events WHERE bot_id=$1 AND node_id=$2 AND contact=$3 ORDER BY id DESC LIMIT 8`,params)
    ]);return{current:current.rows,recent:recent.rows.reverse()};
  },
  deleteAiEmployeeConversationMemory: async (botId,nodeId,contact) => {
    const {rowCount}=await pool.query(`DELETE FROM ai_employee_memory_events WHERE bot_id=$1 AND node_id=$2 AND contact=$3`,[String(botId),String(nodeId),String(contact)]);return rowCount;
  },

  /* ---------- chat sessions (persist across restarts) ---------- */
  getChatSession: async (key) => {
    const { rows } = await pool.query(
      `UPDATE chat_sessions SET last_seen = now() WHERE key = $1 RETURNING data`,
      [key]
    );
    return rows[0] ? rows[0].data : null;
  },

  saveChatSession: async (key, botId, data) => {
    await pool.query(
      `INSERT INTO chat_sessions (key, bot_id, data, last_seen) VALUES ($1, $2, $3, now())
       ON CONFLICT (key) DO UPDATE SET data = $3, last_seen = now()`,
      [key, botId, JSON.stringify(data)]
    );
  },

  deleteChatSession: async (key) => {
    await pool.query(`DELETE FROM chat_sessions WHERE key = $1`, [key]);
  },

  cleanupChatSessions: async (ttlHours = 12) => {
    await pool.query(`DELETE FROM chat_sessions WHERE last_seen < now() - ($1 || ' hours')::interval`, [ttlHours]);
  },

  /* ---------- analytics events ---------- */
  logEvent: async (botId, channel, sessionKey, outCount) => {
    await pool.query(
      `INSERT INTO bot_events (bot_id, channel, session_key, out_count) VALUES ($1, $2, $3, $4)`,
      [botId, channel, sessionKey, outCount]
    );
  },

  analytics: async (botId, days = 30) => {
    const params = [botId, String(days)];
    const totals = await pool.query(
      `SELECT COUNT(*)::int AS messages_in, COALESCE(SUM(out_count),0)::int AS messages_out,
              COUNT(DISTINCT session_key)::int AS conversations
       FROM bot_events WHERE bot_id = $1 AND ts > now() - ($2 || ' days')::interval`,
      params
    );
    const daily = await pool.query(
      `SELECT to_char(date_trunc('day', ts), 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS messages, COUNT(DISTINCT session_key)::int AS conversations
       FROM bot_events WHERE bot_id = $1 AND ts > now() - ($2 || ' days')::interval
       GROUP BY 1 ORDER BY 1`,
      params
    );
    const channels = await pool.query(
      `SELECT channel, COUNT(*)::int AS messages
       FROM bot_events WHERE bot_id = $1 AND ts > now() - ($2 || ' days')::interval
       GROUP BY channel ORDER BY messages DESC`,
      params
    );
    return { totals: totals.rows[0], daily: daily.rows, channels: channels.rows };
  },

  /* ---------- funnel: which blocks conversations actually reach ---------- */
  logNodeEvents: async (botId, sessionKey, nodeIds) => {
    await pool.query(
      `INSERT INTO node_events (bot_id, session_key, node_id)
       SELECT $1, $2, unnest($3::text[])`,
      [botId, sessionKey, nodeIds]
    );
  },

  // ordered block trail of one conversation — powers canvas session replay
  nodeTrail: async (botId, sessionKey) => {
    const r = await pool.query(
      `SELECT node_id, ts FROM node_events WHERE bot_id = $1 AND session_key = $2 ORDER BY id`,
      [botId, sessionKey]
    );
    return r.rows.map((row) => ({ node: row.node_id, ts: row.ts }));
  },

  funnel: async (botId, days = 30) => {
    const params = [botId, String(days)];
    const perNode = await pool.query(
      `SELECT node_id, COUNT(*)::int AS visits, COUNT(DISTINCT session_key)::int AS sessions
       FROM node_events WHERE bot_id = $1 AND ts > now() - ($2 || ' days')::interval
       GROUP BY node_id`,
      params
    );
    const total = await pool.query(
      `SELECT COUNT(DISTINCT session_key)::int AS sessions
       FROM node_events WHERE bot_id = $1 AND ts > now() - ($2 || ' days')::interval`,
      params
    );
    return {
      totalSessions: total.rows[0].sessions,
      nodes: Object.fromEntries(perNode.rows.map((r) => [r.node_id, { sessions: r.sessions, visits: r.visits }])),
    };
  },

  createHandoffTicket: async (botId, sessionKey, resolverPhone, resolverName) => {
    const { rows } = await pool.query(
      `INSERT INTO human_handoff_tickets (bot_id, session_key, resolver_phone, resolver_name) VALUES ($1,$2,$3,$4) RETURNING id`,
      [botId, sessionKey, resolverPhone, resolverName]
    );
    return String(rows[0].id);
  },

  isHandoffResolver: async (botId, resolverPhone) => {
    const { rows } = await pool.query(
      `SELECT 1 FROM human_handoff_tickets WHERE bot_id=$1 AND (resolver_phone=$2::text OR (LENGTH($2::text)>=7 AND resolver_phone LIKE '%'||$2::text) OR (LENGTH(resolver_phone)>=7 AND $2::text LIKE '%'||resolver_phone)) AND status='open' LIMIT 1`,
      [botId, resolverPhone]
    );
    return !!rows.length;
  },

  resolveHandoffTicket: async (botId, ticketId, resolverPhone) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `UPDATE human_handoff_tickets SET status='resolved', resolved_at=now() WHERE id=$1 AND bot_id=$2 AND (resolver_phone=$3::text OR (LENGTH($3::text)>=7 AND resolver_phone LIKE '%'||$3::text) OR (LENGTH(resolver_phone)>=7 AND $3::text LIKE '%'||resolver_phone)) AND status='open' RETURNING session_key`,
        [ticketId, botId, resolverPhone]
      );
      if (!rows[0]) { await client.query("ROLLBACK"); return null; }
      const key = rows[0].session_key;
      const session = await client.query(`SELECT data FROM chat_sessions WHERE key=$1 AND bot_id=$2 FOR UPDATE`, [key, botId]);
      if (session.rows[0]) {
        const data = session.rows[0].data || {};
        data.agentMode = false;
        await client.query(`UPDATE chat_sessions SET data=$2, last_seen=now() WHERE key=$1`, [key, JSON.stringify(data)]);
      }
      await client.query("COMMIT");
      return key;
    } catch (e) { await client.query("ROLLBACK"); throw e; }
    finally { client.release(); }
  },

  /* ---------- inbox: message history + human takeover ---------- */
  // rows = [[direction, body], ...] — one INSERT so ids preserve message order
  logChatMessages: async (botId, sessionKey, channel, rows) => {
    if (!rows.length) return;
    await pool.query(
      `INSERT INTO chat_messages (bot_id, session_key, channel, direction, body)
       SELECT $1, $2, $3, unnest($4::text[]), unnest($5::text[])`,
      [botId, sessionKey, channel, rows.map((r) => r[0]), rows.map((r) => String(r[1]).slice(0, 4000))]
    );
  },

  inboxList: async (botId, limit = 50) => {
    const { rows } = await pool.query(
      `SELECT c.session_key, c.messages, m.channel, m.direction AS last_direction,
              left(m.body, 120) AS last_body, m.ts AS last_ts,
              COALESCE((s.data->>'agentMode')::boolean, false) AS agent_mode
       FROM (
         SELECT session_key, MAX(id) AS last_id, COUNT(*)::int AS messages
         FROM chat_messages WHERE bot_id = $1
         GROUP BY session_key ORDER BY MAX(id) DESC LIMIT $2
       ) c
       JOIN chat_messages m ON m.id = c.last_id
       LEFT JOIN chat_sessions s ON s.key = c.session_key`,
      [botId, limit]
    );
    return rows.map((r) => ({
      key: r.session_key,
      channel: r.channel,
      messages: r.messages,
      lastDirection: r.last_direction,
      lastBody: r.last_body,
      lastTs: r.last_ts,
      agentMode: r.agent_mode,
    }));
  },

  // full message history of the N most recent conversations, oldest-first —
  // powers Time Machine replay (draft flow vs what really happened)
  recentThreads: async (botId, sessions = 20) => {
    const { rows } = await pool.query(
      `SELECT session_key, direction, body FROM chat_messages
       WHERE bot_id = $1 AND session_key IN (
         SELECT session_key FROM chat_messages WHERE bot_id = $1
         GROUP BY session_key ORDER BY MAX(id) DESC LIMIT $2
       ) ORDER BY id`,
      [botId, sessions]
    );
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.session_key)) map.set(r.session_key, []);
      map.get(r.session_key).push({ direction: r.direction, body: r.body });
    }
    return map;
  },

  inboxThread: async (botId, sessionKey, limit = 200) => {
    const { rows } = await pool.query(
      `SELECT id, channel, direction, body, ts FROM chat_messages
       WHERE bot_id = $1 AND session_key = $2 ORDER BY id DESC LIMIT $3`,
      [botId, sessionKey, limit]
    );
    const session = await pool.query(`SELECT data FROM chat_sessions WHERE key = $1`, [sessionKey]);
    const data = session.rows[0]?.data || {};
    return {
      messages: rows.reverse(),
      agentMode: data.agentMode === true,
      channel: rows.length ? rows[rows.length - 1].channel : data.channel || "",
    };
  },

  // read without bumping last_seen — widget polling must not keep sessions alive
  peekChatSession: async (key) => {
    const { rows } = await pool.query(`SELECT data FROM chat_sessions WHERE key = $1`, [key]);
    return rows[0] ? rows[0].data : null;
  },

  setAgentMode: async (key, botId, on) => {
    const existing = await pool.query(`SELECT data FROM chat_sessions WHERE key = $1`, [key]);
    const data = existing.rows[0]?.data || { state: null, vars: {} };
    data.agentMode = !!on;
    await pool.query(
      `INSERT INTO chat_sessions (key, bot_id, data, last_seen) VALUES ($1, $2, $3, now())
       ON CONFLICT (key) DO UPDATE SET data = $3, last_seen = now()`,
      [key, botId, JSON.stringify(data)]
    );
    return data;
  },

  agentMessagesAfter: async (botId, sessionKey, afterId) => {
    if (afterId == null) {
      const { rows } = await pool.query(
        `SELECT COALESCE(MAX(id), 0)::bigint AS last FROM chat_messages
         WHERE bot_id = $1 AND session_key = $2 AND direction = 'agent'`,
        [botId, sessionKey]
      );
      return { last: Number(rows[0].last), messages: [] };
    }
    const { rows } = await pool.query(
      `SELECT id, body FROM chat_messages
       WHERE bot_id = $1 AND session_key = $2 AND direction = 'agent' AND id > $3
       ORDER BY id LIMIT 50`,
      [botId, sessionKey, afterId]
    );
    const last = rows.length ? Number(rows[rows.length - 1].id) : Number(afterId);
    return { last, messages: rows.map((r) => ({ id: Number(r.id), body: r.body })) };
  },

  cleanupChatMessages: async (days = 30) => {
    await pool.query(`DELETE FROM chat_messages WHERE ts < now() - ($1 || ' days')::interval`, [String(days)]);
    await pool.query(`DELETE FROM node_events WHERE ts < now() - ($1 || ' days')::interval`, [String(days)]);
  },

  /* ---------- broadcasts ---------- */
  // everyone who ever messaged this bot on the given channel; the session_key
  // suffix after "botId|" is the provider address we can push back to
  broadcastContacts: async (botId, channel, cap = 500) => {
    const { rows } = await pool.query(
      `SELECT DISTINCT session_key FROM bot_events
       WHERE bot_id = $1 AND channel = $2 AND session_key IS NOT NULL
       ORDER BY session_key LIMIT $3`,
      [botId, channel, cap]
    );
    return rows.map((r) => r.session_key.slice(botId.length + 1)).filter(Boolean);
  },

  createBroadcast: async (b) => {
    const { rows } = await pool.query(
      `INSERT INTO broadcasts (id, bot_id, message, total, recipients) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [b.id, b.botId, b.message, b.total, JSON.stringify(b.recipients || [])]
    );
    return rows[0];
  },
  listBroadcasts: async (botId, limit = 20) => {
    const { rows } = await pool.query(
      `SELECT id, message, status, total, sent_count, fail_count, last_error, created_at
       FROM broadcasts WHERE bot_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [botId, limit]
    );
    return rows;
  },

  // Claim due broadcasts atomically so overlapping ticks never double-send. Also re-claims
  // broadcasts stuck in 'sending' whose heartbeat went stale (process killed/timed out mid-send).
  claimDueBroadcasts: async () => {
    const { rows } = await pool.query(
      `UPDATE broadcasts SET status = 'sending', updated_at = now() WHERE id IN (
         SELECT id FROM broadcasts
         WHERE (status = 'queued' AND send_at <= now())
            OR (status = 'sending' AND updated_at < now() - interval '2 minutes')
         ORDER BY created_at LIMIT 3
         FOR UPDATE SKIP LOCKED
       ) RETURNING *`
    );
    return rows;
  },

  // heartbeat + progress; saved often so a killed run can resume from "processed"
  progressBroadcast: async (id, { processed, sent, failed, error }) => {
    await pool.query(
      `UPDATE broadcasts SET processed = $2, sent_count = $3, fail_count = $4,
         last_error = COALESCE($5, last_error), updated_at = now() WHERE id = $1`,
      [id, processed, sent, failed, error || null]
    );
  },

  // status: done | failed | queued (queued = out of time budget, resume on next run)
  finishBroadcast: async (id, { status, sent, failed, processed, error }) => {
    await pool.query(
      `UPDATE broadcasts SET status = $2, sent_count = $3, fail_count = $4,
         processed = COALESCE($5, processed), last_error = COALESCE($6, last_error), updated_at = now()
       WHERE id = $1`,
      [id, status, sent, failed, processed ?? null, error || null]
    );
  },

  /* ---------- collected data table (variables per contact) ---------- */
  // MERGE into the stored object (jsonb ||): new values win, but keys the session no
  // longer holds (e.g. after Goodbye clears vars) stay in the table.
  // profileName = the customer's WhatsApp profile name when the provider sends one; an older
  // known name is kept when a later message carries none.
  saveBotVariables: async (botId, contact, phone, channel, vars, profileName = null) => {
    await pool.query(
      `INSERT INTO bot_variables (bot_id, contact, phone, channel, vars, name)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       ON CONFLICT (bot_id, contact) DO UPDATE SET
         phone = $3, channel = $4, vars = bot_variables.vars || $5::jsonb,
         name = COALESCE($6, bot_variables.name), updated_at = now()`,
      [botId, contact, phone, channel, JSON.stringify(vars || {}), profileName]
    );
  },

  // One contact's saved variables, which outlive the chat session they were collected
  // in — a cart checkout writes the order here, and the session is cleaned after 12
  // hours. This is how a returning customer's name and last order are still known.
  getBotVariablesForContact: async (botId, contact) => {
    const { rows } = await pool.query(
      `SELECT name, vars, updated_at FROM bot_variables WHERE bot_id = $1 AND contact = $2 LIMIT 1`,
      [String(botId), String(contact)]);
    return rows[0] || null;
  },
  listBotVariables: async (botId, limit = 500) => {
    const { rows } = await pool.query(
      `SELECT phone, name, channel, vars, created_at, updated_at FROM bot_variables
       WHERE bot_id = $1 ORDER BY updated_at DESC LIMIT $2`,
      [botId, limit]
    );
    return rows;
  },

  deleteBotVariables: async (botId, contact) => {
    await pool.query(`DELETE FROM bot_variables WHERE bot_id = $1 AND contact = $2`, [botId, contact]);
  },

  // key = string to turn sharing on / rotate the link, null to turn it off
  setDataShareKey: async (id, key) => {
    const { rows } = await pool.query(
      `UPDATE flows SET data_share_key = $2 WHERE id = $1 RETURNING data_share_key`,
      [id, key]
    );
    dropFlow(id);
    return rows[0] ? rows[0].data_share_key : null;
  },

  getByDataShareKey: async (key) => {
    const { rows } = await pool.query(`SELECT id, name, nodes FROM flows WHERE data_share_key = $1`, [key]);
    return rows[0] || null;
  },

  /* ---------- custom feature blocks (Block Lab) ---------- */
  listBlocks: async (userId) => {
    const { rows } = await pool.query(
      `SELECT id, name, icon, color, descr, steps FROM custom_blocks WHERE user_id = $1 ORDER BY updated_at DESC`,
      [userId]
    );
    return rows;
  },

  getBlock: async (id, userId) => {
    const { rows } = await pool.query(
      `SELECT id, name, icon, color, descr, steps FROM custom_blocks WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return rows[0] || null;
  },

  upsertBlock: async (b) => {
    const { rows } = await pool.query(
      `INSERT INTO custom_blocks (id, user_id, name, icon, color, descr, steps, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (id) DO UPDATE SET
         name = $3, icon = $4, color = $5, descr = $6, steps = $7, updated_at = now()
       WHERE custom_blocks.user_id = $2
       RETURNING id, name, icon, color, descr, steps`,
      [b.id, b.userId, b.name, b.icon, b.color, b.descr, JSON.stringify(b.steps)]
    );
    return rows[0] || null;
  },

  removeBlock: async (id, userId) => {
    await pool.query(`DELETE FROM custom_blocks WHERE id = $1 AND user_id = $2`, [id, userId]);
  },

  /* ---------- payments (bring-your-own gateway) ---------- */
  // Settings are written on their own (upsert() never touches them), so saving the flowchart can't wipe keys.
  setPayments: async (id, payments) => {
    await pool.query(`UPDATE flows SET payments = $2 WHERE id = $1`, [id, payments ? JSON.stringify(payments) : null]);
    dropFlow(id);
  },

  createPayment: async (p) => {
    await pool.query(
      `INSERT INTO payments (id, bot_id, session_key, contact, channel, node_id, provider, provider_ref,
                             amount, currency, description, url, is_test, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [p.id, p.botId, p.sessionKey, p.contact, p.channel || "", p.nodeId, p.provider, p.providerRef,
       p.amount, p.currency, p.description || "", p.url, !!p.isTest, p.expiresAt || null]
    );
  },

  // Every payment read is scoped by bot_id — one bot can never reach another bot's payments.
  getPayment: async (botId, id) => {
    const { rows } = await pool.query(`SELECT * FROM payments WHERE bot_id = $1 AND id = $2`, [botId, String(id || "")]);
    return rows[0] || null;
  },

  getPaymentByRef: async (botId, provider, ref) => {
    const { rows } = await pool.query(
      `SELECT * FROM payments WHERE bot_id = $1 AND provider = $2 AND provider_ref = $3`,
      [botId, provider, String(ref || "")]
    );
    return rows[0] || null;
  },

  // pending → paid|failed|expired|cancelled, exactly once. Returns the row, or null if it already left "pending".
  transitionPayment: async (botId, id, status) => {
    const { rows } = await pool.query(
      `UPDATE payments SET status = $3::text, updated_at = now(), paid_at = CASE WHEN $3::text = 'paid' THEN now() ELSE paid_at END
       WHERE bot_id = $1 AND id = $2 AND status = 'pending' RETURNING *`,
      [botId, String(id || ""), status]
    );
    return rows[0] || null;
  },

  // true the first time an event id is seen, false for gateway retries
  markPaymentEvent: async (botId, provider, eventId) => {
    const { rowCount } = await pool.query(
      `INSERT INTO payment_events (bot_id, provider, event_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
      [botId, provider, String(eventId).slice(0, 200)]
    );
    return rowCount === 1;
  },

  unmarkPaymentEvent: async (botId, provider, eventId) => {
    await pool.query(`DELETE FROM payment_events WHERE bot_id = $1 AND provider = $2 AND event_id = $3`, [botId, provider, String(eventId).slice(0, 200)]);
  },

  latestPendingPayment: async (botId, sessionKey, provider) => {
    const { rows } = await pool.query(
      `SELECT * FROM payments WHERE bot_id = $1 AND session_key = $2 AND provider = $3 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 1`,
      [botId, sessionKey, provider]
    );
    return rows[0] || null;
  },

  listPayments: async (botId, limit = 20) => {
    const { rows } = await pool.query(
      `SELECT id, provider, amount, currency, status, contact, is_test, created_at, paid_at
       FROM payments WHERE bot_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [botId, limit]
    );
    return rows;
  },
};