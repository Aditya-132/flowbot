// Shopify OAuth + product sync foundation for FlowBot.
const crypto = require("crypto");
const store = require("./store");

const API_VERSION = process.env.SHOPIFY_API_VERSION || "2026-10";
const SCOPES = ["read_products", "write_products", "read_inventory", "read_orders", "write_orders", "write_webhooks"];

function config() {
  const key = String(process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY || "");
  if (!process.env.SHOPIFY_API_KEY || !process.env.SHOPIFY_API_SECRET || !key)
    throw new Error("Shopify integration is not configured. Set SHOPIFY_API_KEY, SHOPIFY_API_SECRET and SHOPIFY_TOKEN_ENCRYPTION_KEY.");
  const encryptionKey = /^[a-f0-9]{64}$/i.test(key) ? Buffer.from(key, "hex") : Buffer.from(key, "base64");
  if (encryptionKey.length !== 32) throw new Error("SHOPIFY_TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64).");
  return { apiKey: process.env.SHOPIFY_API_KEY, apiSecret: process.env.SHOPIFY_API_SECRET, encryptionKey };
}
function validShop(value) {
  const shop = String(value || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) ? shop : "";
}
function encrypt(value, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}
function decrypt(value, key) {
  const [iv, tag, data] = String(value || "").split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function verifyQuery(query, secret) {
  const supplied = String(query.hmac || "");
  if (!/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const params = new URLSearchParams();
  Object.keys(query).filter((k) => k !== "hmac" && k !== "signature").sort().forEach((k) => params.append(k, Array.isArray(query[k]) ? query[k].join(",") : String(query[k])));
  const message = params.toString();
  return safeEqual(crypto.createHmac("sha256", secret).update(message).digest("hex"), supplied);
}
function signedState(userId, secret) {
  const payload = Buffer.from(JSON.stringify({ userId: String(userId), nonce: crypto.randomBytes(16).toString("hex"), exp: Date.now() + 10 * 60 * 1000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + sig;
}
function readState(value, secret) {
  const [payload, signature] = String(value || "").split(".");
  if (!payload || !signature || !safeEqual(crypto.createHmac("sha256", secret).update(payload).digest("base64url"), signature)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.exp > Date.now() && data.userId ? data : null;
  } catch { return null; }
}
async function graphql(shop, token, query, variables = {}) {
  const response = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.errors?.length) throw new Error(body.errors?.[0]?.message || `Shopify API returned HTTP ${response.status}`);
  return body.data;
}
async function begin(req, res) {
  try {
    const cfg = config();
    const shop = validShop(req.query.shop);
    if (!shop) return res.status(400).json({ error: "Enter a valid Shopify domain, e.g. your-store.myshopify.com." });
    const state = signedState(req.user.id, cfg.apiSecret);
    const redirect = new URL(`https://${shop}/admin/oauth/authorize`);
    redirect.searchParams.set("client_id", cfg.apiKey);
    redirect.searchParams.set("scope", SCOPES.join(","));
    redirect.searchParams.set("redirect_uri", process.env.SHOPIFY_REDIRECT_URI || `${process.env.PUBLIC_BACKEND_URL || ""}/api/shopify/callback`);
    redirect.searchParams.set("state", state);
    redirect.searchParams.set("expiring", "1");
    if (req.query.format === "json") return res.json({ url: redirect.toString() });
    res.redirect(302, redirect.toString());
  } catch (error) { res.status(503).json({ error: error.message }); }
}
async function callback(req, res) {
  try {
    const cfg = config();
    const shop = validShop(req.query.shop);
    const state = readState(req.query.state, cfg.apiSecret);
    if (!shop || !state || !verifyQuery(req.query, cfg.apiSecret)) return res.status(400).send("Shopify authorization could not be verified. Please reconnect from FlowBot.");
    const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: cfg.apiKey, client_secret: cfg.apiSecret, code: req.query.code, expiring: 1 }),
    });
    const token = await response.json().catch(() => ({}));
    if (!response.ok || !token.access_token || !token.refresh_token) return res.status(502).send("Shopify token exchange failed. Please reconnect.");
    await store.pool.query(
      `INSERT INTO shopify_connections (user_id, shop_domain, access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at, scopes, updated_at)
       VALUES ($1,$2,$3,$4,now() + ($5::int * interval '1 second'),now() + ($6::int * interval '1 second'),$7,now())
       ON CONFLICT (user_id, shop_domain) DO UPDATE SET access_token_enc=$3, refresh_token_enc=$4,
       access_expires_at=now() + ($5::int * interval '1 second'), refresh_expires_at=now() + ($6::int * interval '1 second'),
       scopes=$7, updated_at=now()`,
      [state.userId, shop, encrypt(token.access_token, cfg.encryptionKey), encrypt(token.refresh_token, cfg.encryptionKey),
       Number(token.expires_in || 3600), Number(token.refresh_token_expires_in || 7776000), token.scope || SCOPES.join(",")]
    );
    res.redirect(302, `${process.env.APP_URL || process.env.PUBLIC_BACKEND_URL || ""}/app?shopify=connected`);
  } catch (error) { console.error("Shopify OAuth callback failed:", error.message); res.status(500).send("Unable to finish Shopify connection. Please try again."); }
}
async function getConnection(userId, shopDomain) {
  const { rows } = await store.pool.query(
    "SELECT * FROM shopify_connections WHERE user_id=$1 AND shop_domain=$2",
    [String(userId), shopDomain]
  );
  return rows[0] || null;
}
async function accessToken(connection) {
  const cfg = config();
  if (new Date(connection.access_expires_at).getTime() > Date.now() + 60000)
    return decrypt(connection.access_token_enc, cfg.encryptionKey);
  if (new Date(connection.refresh_expires_at).getTime() <= Date.now()) throw new Error("Shopify authorization expired. Reconnect your store.");
  const refreshToken = decrypt(connection.refresh_token_enc, cfg.encryptionKey);
  const response = await fetch(`https://${connection.shop_domain}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: cfg.apiKey, client_secret: cfg.apiSecret, grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const next = await response.json().catch(() => ({}));
  if (!response.ok || !next.access_token || !next.refresh_token) throw new Error("Shopify token refresh failed. Reconnect your store.");
  await store.pool.query(
    `UPDATE shopify_connections SET access_token_enc=$2,refresh_token_enc=$3,
     access_expires_at=now()+($4::int * interval '1 second'),refresh_expires_at=now()+($5::int * interval '1 second'),updated_at=now()
     WHERE user_id=$1 AND shop_domain=$6`,
    [connection.user_id, encrypt(next.access_token,cfg.encryptionKey), encrypt(next.refresh_token,cfg.encryptionKey),
     Number(next.expires_in || 3600), Number(next.refresh_token_expires_in || 7776000), connection.shop_domain]
  );
  return next.access_token;
}
async function status(req, res) {
  const { rows } = await store.pool.query(
    "SELECT shop_domain,scopes,updated_at FROM shopify_connections WHERE user_id=$1 ORDER BY updated_at DESC",
    [String(req.user.id)]
  );
  res.json({ connected: rows.length > 0, stores: rows });
}
async function syncProducts(req, res) {
  const shop = validShop(req.params.shop);
  if (!shop) return res.status(400).json({ error: "Invalid Shopify store." });
  const connection = await getConnection(req.user.id, shop);
  if (!connection) return res.status(404).json({ error: "This Shopify store is not connected to your FlowBot account." });
  const token = await accessToken(connection);
  const products = [];
  let after = null;
  let hasMore = false;
  for (let page = 0; page < 10; page++) {
    const data = await graphql(shop, token, `query FlowBotProducts($after: String) {
      products(first: 100, after: $after, sortKey: UPDATED_AT) {
        pageInfo { hasNextPage endCursor }
        nodes { id title handle descriptionHtml status featuredImage { url altText }
          variants(first: 100) { nodes { id title sku price inventoryQuantity } }
        }
      }
    }`, { after });
    products.push(...data.products.nodes.map((p) => ({
      id: p.id, title: p.title, handle: p.handle, description: p.descriptionHtml,
      status: p.status, image: p.featuredImage?.url || "", imageAlt: p.featuredImage?.altText || "",
      variants: p.variants.nodes,
    })));
    if (!data.products.pageInfo.hasNextPage) { hasMore = false; break; }
    hasMore = true;
    after = data.products.pageInfo.endCursor;
  }
  await store.pool.query(
    `INSERT INTO shopify_product_cache (user_id,shop_domain,products,synced_at)
     VALUES ($1,$2,$3::jsonb,now()) ON CONFLICT (user_id,shop_domain)
     DO UPDATE SET products=$3::jsonb,synced_at=now()`,
    [String(req.user.id), shop, JSON.stringify(products)]
  );
  res.json({ shop, count: products.length, hasMore, products });
}

async function runAction(userId, config, vars = {}) {
  const shop = validShop(config.shop);
  if (!shop) throw new Error("Choose a connected Shopify store in this block.");
  const connection = await getConnection(userId, shop);
  if (!connection) throw new Error("The Shopify store configured in this block is not connected.");
  const token = await accessToken(connection);
  const value = (v) => String(v ?? "").replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, key) => String(vars[key] ?? ""));
  const id = value(config.resourceId || config.orderId || config.productId).trim();
  const action = config.action || "get_products";
  if (action === "search_products") {
    const search = value(config.search || vars.productSearch || "").trim();
    if (!search) throw new Error("Enter a product search term or map {productSearch}.");
    const data = await graphql(shop, token, `query FlowBotSearchProducts($query: String!) {
      products(first: 20, query: $query, sortKey: RELEVANCE) {
        nodes { id title handle status descriptionHtml featuredImage { url } variants(first: 20) { nodes { id title sku price inventoryQuantity } } }
        pageInfo { hasNextPage endCursor }
      }
    }`, { query: search });
    return { products: data.products.nodes, hasMore: data.products.pageInfo.hasNextPage, endCursor: data.products.pageInfo.endCursor };
  }
  if (action === "list_orders") {
    const search = value(config.search || "").trim();
    const data = await graphql(shop, token, `query FlowBotListOrders($query: String) {
      orders(first: 20, reverse: true, sortKey: CREATED_AT, query: $query) {
        nodes { id name createdAt displayFinancialStatus displayFulfillmentStatus totalPriceSet { shopMoney { amount currencyCode } } customer { displayName email phone } }
        pageInfo { hasNextPage endCursor }
      }
    }`, { query: search || null });
    return { orders: data.orders.nodes, hasMore: data.orders.pageInfo.hasNextPage, endCursor: data.orders.pageInfo.endCursor };
  }
  if (action === "get_inventory_levels") {
    if (!id) throw new Error("Enter a Shopify product ID or map {productId}.");
    const data = await graphql(shop, token, `query FlowBotInventory($id: ID!) {
      product(id: $id) { id title variants(first: 50) { nodes { id title sku inventoryItem { id inventoryLevels(first: 20) { nodes { location { id name } quantities(names: ["available", "on_hand"]) { name quantity } } } } } } }
    }`, { id });
    if (!data.product) throw new Error("Shopify product not found.");
    return data.product;
  }
  if (action === "create_draft_order") {
    const rawItems = Array.isArray(config.lineItems) ? config.lineItems : (config.variantId ? [{ variantId: config.variantId, quantity: config.quantity }] : []);
    const lineItems = rawItems.map((item) => ({
      variantId: value(item.variantId || "").trim(),
      quantity: Math.max(1, Math.min(999, Number(item.quantity) || 1)),
    })).filter((item) => item.variantId);
    if (!lineItems.length) throw new Error("Add at least one Shopify variant ID and quantity.");
    const input = { lineItems };
    const email = value(config.email || "").trim();
    if (email) input.email = email;
    const note = value(config.note || "").trim();
    if (note) input.note = note;
    const data = await graphql(shop, token, `mutation FlowBotCreateDraftOrder($input: DraftOrderInput!) {
      draftOrderCreate(input: $input) { draftOrder { id name status invoiceUrl totalPriceSet { shopMoney { amount currencyCode } } } userErrors { field message } }
    }`, { input });
    const result = data.draftOrderCreate;
    if (result.userErrors?.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
    return result.draftOrder;
  }
  if (action === "add_order_tags") {
    if (!id) throw new Error("Enter a Shopify order ID or map {orderId}.");
    const tags = value(config.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20);
    if (!tags.length) throw new Error("Enter at least one tag.");
    const data = await graphql(shop, token, `mutation FlowBotAddOrderTags($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) { node { id } userErrors { field message } }
    }`, { id, tags });
    const result = data.tagsAdd;
    if (result.userErrors?.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
    return { id, tags };
  }
  if (action === "get_products") {
    const data = await graphql(shop, token, `query { products(first: 20, sortKey: UPDATED_AT, reverse: true) { nodes { id title handle status featuredImage { url } variants(first: 20) { nodes { id title sku price inventoryQuantity } } } } }`);
    return { products: data.products.nodes };
  }
  if (action === "get_product") {
    if (!id) throw new Error("Enter a Shopify product ID or map {productId}.");
    const data = await graphql(shop, token, `query FlowBotGetProduct($id: ID!) { product(id: $id) { id title handle status descriptionHtml featuredImage { url } variants(first: 50) { nodes { id title sku price inventoryQuantity } } } }`, { id });
    if (!data.product) throw new Error("Shopify product not found.");
    return data.product;
  }
  if (action === "get_order") {
    if (!id) throw new Error("Enter a Shopify order ID or map {orderId}.");
    const data = await graphql(shop, token, `query FlowBotGetOrder($id: ID!) { order(id: $id) { id name displayFinancialStatus displayFulfillmentStatus totalPriceSet { shopMoney { amount currencyCode } } customer { displayName email phone } lineItems(first: 50) { nodes { title quantity } } } }`, { id });
    if (!data.order) throw new Error("Shopify order not found. Check the order ID and app permissions.");
    return data.order;
  }
  if (action === "create_product" || action === "update_product") {
    const input = {
      title: value(config.title || vars.productTitle || "New product").slice(0, 255),
      descriptionHtml: value(config.description || ""),
      status: config.status || "DRAFT",
    };
    if (action === "update_product") {
      if (!id) throw new Error("Enter a Shopify product ID or map {productId}.");
      input.id = id;
    }
    const mutation = action === "create_product"
      ? `mutation FlowBotCreate($input: ProductCreateInput!) { productCreate(product: $input) { product { id title handle status } userErrors { field message } } }`
      : `mutation FlowBotUpdate($input: ProductUpdateInput!) { productUpdate(product: $input) { product { id title handle status } userErrors { field message } } }`;
    const data = await graphql(shop, token, mutation, { input });
    const result = data[action === "create_product" ? "productCreate" : "productUpdate"];
    if (result.userErrors?.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
    return result.product;
  }
  if (action === "update_order") {
    if (!id) throw new Error("Enter a Shopify order ID or map {orderId}.");
    const note = value(config.note || "");
    const data = await graphql(shop, token, `mutation FlowBotUpdateOrder($input: OrderInput!) { orderUpdate(input: $input) { order { id name note } userErrors { field message } } }`, { input: { id, note } });
    const result = data.orderUpdate;
    if (result.userErrors?.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
    return result.order;
  }
  throw new Error("Unsupported Shopify action: " + action);
}

async function registerWebhooks(userId, shop) {
  const connection = await getConnection(userId, shop);
  if (!connection) throw new Error("Shopify store is not connected.");
  const token = await accessToken(connection);
  const callbackUrl = `${String(process.env.APP_URL || "").replace(/\/$/, "")}/api/shopify/webhook/${shop}`;
  if (!/^https:\/\//i.test(callbackUrl)) throw new Error("Set APP_URL to the public HTTPS FlowBot URL before enabling Shopify webhooks.");
  const topics = ["ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_PAID", "ORDERS_CANCELLED", "ORDERS_FULFILLED", "PRODUCTS_CREATE", "PRODUCTS_UPDATE", "PRODUCTS_DELETE"];
  const results = [];
  for (const topic of topics) {
    const data = await graphql(shop, token, `mutation FlowBotWebhook($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
      webhookSubscriptionCreate(topic: $topic, webhookSubscription: {callbackUrl: $callbackUrl, format: JSON}) {
        webhookSubscription { id topic }
        userErrors { field message }
      }
    }`, { topic, callbackUrl });
    const result = data.webhookSubscriptionCreate;
    if (result.userErrors?.length) {
      const message = result.userErrors.map((e) => e.message).join("; ");
      if (!/already exists|taken|duplicate/i.test(message)) throw new Error(topic + ": " + message);
    }
    results.push({ topic, id: result.webhookSubscription?.id || null });
  }
  return results;
}

async function webhook(req, res) {
  const shop = validShop(req.params.shop);
  const cfg = config();
  const raw = req.rawBody;
  const supplied = String(req.headers["x-shopify-hmac-sha256"] || "");
  if (!shop || !Buffer.isBuffer(raw) || !supplied) return res.status(400).send("Invalid webhook.");
  const expected = crypto.createHmac("sha256", cfg.apiSecret).update(raw).digest("base64");
  if (!safeEqual(expected, supplied)) return res.status(401).send("Invalid webhook signature.");
  const topic = String(req.headers["x-shopify-topic"] || "").toUpperCase();
  const webhookId = String(req.headers["x-shopify-webhook-id"] || "");
  if (webhookId) {
    const seen = await store.pool.query(
      "INSERT INTO shopify_webhook_events (webhook_id,shop_domain,topic) VALUES ($1,$2,$3) ON CONFLICT (webhook_id) DO NOTHING RETURNING webhook_id",
      [webhookId, shop, topic]
    );
    if (!seen.rows.length) return res.status(200).json({ ok: true, duplicate: true });
  }
  const payload = req.body && typeof req.body === "object" ? req.body : JSON.parse(raw.toString("utf8"));
  const eventName = ({ ORDERS_CREATE: "order_created", ORDERS_UPDATED: "order_updated", ORDERS_PAID: "order_paid", ORDERS_CANCELLED: "order_cancelled", ORDERS_FULFILLED: "order_fulfilled", PRODUCTS_CREATE: "product_created", PRODUCTS_UPDATE: "product_updated", PRODUCTS_DELETE: "product_deleted" })[topic];
  if (!eventName) return res.status(200).json({ ok: true, ignored: true });
  const { rows } = await store.pool.query("SELECT user_id FROM shopify_connections WHERE shop_domain=$1", [shop]);
  const userIds = rows.map((r) => String(r.user_id));
  const { handleMessage } = require("./engine");
  let triggered = 0;
  for (const userId of userIds) {
    const { rows: flows } = await store.pool.query("SELECT * FROM flows WHERE user_id=$1 AND active=true", [userId]);
    for (const row of flows) {
      const flow = { ...row, userId: String(row.user_id), nodes: Array.isArray(row.nodes) ? row.nodes : JSON.parse(row.nodes || "[]"), edges: Array.isArray(row.edges) ? row.edges : JSON.parse(row.edges || "[]") };
      const matching = flow.nodes.filter((n) => n.type === "shopify_trigger" && n.config?.shop === shop && n.config?.event === eventName);
      for (const node of matching) {
        const session = { state: null, vars: { shopifyEvent: eventName, shopifyTriggerNodeId: node.id, shopifyShop: shop, shopifyPayload: payload, orderId: topic.startsWith("ORDERS_") ? (payload.admin_graphql_api_id || "") : "", productId: topic.startsWith("PRODUCTS_") ? (payload.admin_graphql_api_id || "") : "", orderName: payload.name || "", customerEmail: payload.email || payload.customer?.email || "" }, aiHist: {} };
        const replies = await handleMessage(flow, "", session, null, false, { shopifyAction: (config, vars) => runAction(userId, config, vars) });
        triggered++;
        if (replies.length) console.log("Shopify workflow triggered", flow.id, node.id, replies.length);
      }
    }
  }
  res.status(200).json({ ok: true, triggered });
}
async function disconnect(req, res) {
  const shop = validShop(req.params.shop);
  if (!shop) return res.status(400).json({ error: "Invalid Shopify store." });
  await store.pool.query("DELETE FROM shopify_connections WHERE user_id=$1 AND shop_domain=$2", [String(req.user.id), shop]);
  await store.pool.query("DELETE FROM shopify_product_cache WHERE user_id=$1 AND shop_domain=$2", [String(req.user.id), shop]);
  res.json({ ok: true });
}
module.exports = { begin, callback, status, syncProducts, runAction, registerWebhooks, webhook, disconnect };
