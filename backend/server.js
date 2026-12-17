// ============================================================
// FlowBot Backend — REST API + live WhatsApp provider webhooks.
// Storage: PostgreSQL (see store.js). Sessions: in-memory.
// Every activated bot gets its own provider webhook.
// ============================================================

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// Load backend/.env for local Node 22 development; deployment environment variables take precedence.
if (typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile(path.join(__dirname, ".env")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}
const store = require("./store");
const auth = require("./auth");
const adminPlugin = require("./admin");
const mcpPlugin = require("./plugins/mcp");
const { handleMessage } = require("./engine");
const payments = require("./payments");
const billing = require("./billing");
const { runChaos } = require("./chaos");
const { generateFlow } = require("./assistant");
const { generateStandalone, generateProject } = require("./codegen");
const { buildZip } = require("./zip");
const metaApi = require("./meta");
const { buildVoiceContext } = require("./voice-context");
const { interpretVoiceIntent } = require("./voice-intent");
const greenApi = require("./green");
const whapi = require("./whapi");
const whintaApi = require("./whinta");
const wasenderApi = require("./wasender");
const twilioApi = require("./twilio");
const createAiEmployeeBookingRouter = require("./booking-api");
const learning = require("./ai-employee-learning");
const employeeTypes = require("./ai-employee-types");
const proContext = require("./ai-employee-pro");
const pdfIntelligence = require("./ai-employee-pdf");
const vision = require("./vision");

const PORT = process.env.PORT || 3001;
const app = express();
app.use(cors());

// AI Employee PDFs: upload to Cloudinary as raw assets, extract text once, and persist
// tenant/block-scoped chunks in PostgreSQL. This route is deliberately separate from other AI blocks.
function splitAiEmployeeText(value, maxChars = 2400, overlap = 250) {
  const text = String(value || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maxChars);
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > start + Math.floor(maxChars * 0.65)) end = boundary;
    }
    const part = text.slice(start, end).trim();
    if (part) chunks.push(part);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

app.get("/api/ai-employee/:flowId/:nodeId/pdf", auth.requireAuth, async (req, res, next) => {
  try {
    await store.ready();
    const flow = await store.get(req.params.flowId);
    if (!flow || !owns(flow, req)) return res.status(404).json({ error: "Bot not found." });
    const node = aiEmployeeNode(flow, req.params.nodeId);
    if (!node) return res.status(404).json({ error: "AI Employee block not found." });
    const { rows } = await store.pool.query(
      "SELECT file_name, page_count, word_count, document_manifest, updated_at FROM ai_employee_documents WHERE bot_id=$1 AND node_id=$2",
      [flow.id, node.id]
    );
    res.json({ document: rows[0] || null });
  } catch (error) { next(error); }
});

app.post("/api/ai-employee/:flowId/:nodeId/pdf", auth.requireAuth,
  express.raw({ type: ["application/pdf", "application/octet-stream"], limit: "4mb" }),
  async (req, res) => {
    let uploadedPublicId = "";
    try {
      await store.ready();
      const flow = await store.get(req.params.flowId);
      if (!flow || !owns(flow, req)) return res.status(404).json({ error: "Bot not found." });
      const node = aiEmployeeNode(flow, req.params.nodeId);
      if (!node) return res.status(404).json({ error: "AI Employee block not found." });
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ error: "Choose a PDF to upload." });
      if (req.body.subarray(0, 5).toString("ascii") !== "%PDF-")
        return res.status(415).json({ error: "The selected file is not a valid PDF." });

      const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
      const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
      const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
      if (!cloudName || !apiKey || !apiSecret)
        return res.status(503).json({ error: "PDF uploads are not configured. Contact the FlowBot team." });

      let parsed;
      const extractedPages = [];
      try {
        const pdfParse = require("pdf-parse");
        parsed = await pdfParse(req.body, {
          pagerender: (pageData) => pageData.getTextContent({ normalizeWhitespace: false }).then((content) => {
            const lines = [];
            for (const item of (content.items || [])) {
              const value = String(item.str || "");
              if (!value.trim()) continue;
              const x = Number(item.transform?.[4]) || 0;
              const y = Number(item.transform?.[5]) || 0;
              const width = Number(item.width) || 0;
              let line = lines.find((entry) => Math.abs(entry.y - y) < 2.5);
              if (!line) { line = { y, items: [] }; lines.push(line); }
              line.items.push({ x, width, value });
            }
            const rendered = lines.sort((a, b) => b.y - a.y)
              .map((line) => {
                const items = line.items.sort((a, b) => a.x - b.x);
                let output = "";
                let previous = null;
                for (const item of items) {
                  if (previous) {
                    const gap = item.x - (previous.x + previous.width);
                    // Tabs preserve likely cell boundaries for table reconstruction.
                    output += gap >= 22 ? "\t" : gap >= 4 ? "  " : " ";
                  }
                  output += item.value;
                  previous = item;
                }
                return output;
              })
              .join("\n");
            extractedPages.push(rendered);
            return rendered;
          }),
        });
      } catch (error) {
        console.error("AI Employee PDF parsing failed:", error.message);
        return res.status(422).json({ error: "Could not read this PDF. Please upload a text-based PDF." });
      }
      const pageTexts = extractedPages.length ? extractedPages : [String(parsed.text || "")];
      const pdfIndex = pdfIntelligence.buildPdfIndex(pageTexts);
      const extractedText = pageTexts.join("\n\n").replace(/\u0000/g, "").trim();
      if (!extractedText) return res.status(422).json({ error: "This PDF has no selectable text. Scanned/image-only PDFs need OCR before they can be indexed." });
      if (extractedText.length > 500000)
        return res.status(413).json({ error: "This PDF contains too much text. Please keep it under 500,000 extracted characters." });
      const chunks = pdfIndex.chunks.map((chunk) => chunk.content);
      if (!chunks.length) return res.status(422).json({ error: "No readable text was found in this PDF." });

      let rawName = String(req.headers["x-file-name"] || "business-knowledge.pdf");
      try { rawName = decodeURIComponent(rawName); } catch { /* use the original safe fallback */ }
      const fileName = rawName.replace(/[\r\n"]/g, "").slice(0, 180) || "business-knowledge.pdf";
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `flowbot/ai-employee/${flow.id}`;
      const publicId = `${req.params.nodeId}-${crypto.randomBytes(8).toString("hex")}.pdf`;
      uploadedPublicId = publicId;
      const signatureBase = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}&type=authenticated`;
      const signature = crypto.createHash("sha1").update(signatureBase + apiSecret).digest("hex");
      const form = new FormData();
      form.append("file", new Blob([req.body], { type: "application/pdf" }), fileName);
      form.append("api_key", apiKey);
      form.append("timestamp", String(timestamp));
      form.append("folder", folder);
      form.append("public_id", publicId);
      form.append("type", "authenticated");
      form.append("signature", signature);
      const upload = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`, {
        method: "POST", body: form,
      });
      const asset = await upload.json().catch(() => ({}));
      if (!upload.ok || !asset.secure_url || !asset.public_id) {
        uploadedPublicId = "";
        const providerMessage = String(asset.error?.message || `Cloudinary HTTP ${upload.status}`).replace(/[\r\n]+/g, " ").slice(0, 180);
        console.error("AI Employee Cloudinary upload failed:", providerMessage);
        return res.status(502).json({ error: `PDF upload failed: ${providerMessage}` });
      }
      uploadedPublicId = asset.public_id;

      const previousDocument = await store.pool.query(
        "SELECT cloudinary_public_id FROM ai_employee_documents WHERE bot_id=$1 AND node_id=$2",
        [flow.id, node.id]
      );
      const client = await store.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DELETE FROM ai_employee_knowledge_chunks WHERE bot_id=$1 AND node_id=$2", [flow.id, node.id]);
        await client.query(
          `INSERT INTO ai_employee_documents (bot_id,node_id,file_name,cloudinary_public_id,cloudinary_url,page_count,word_count,document_manifest,updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,now())
           ON CONFLICT (bot_id,node_id) DO UPDATE SET file_name=EXCLUDED.file_name,
             cloudinary_public_id=EXCLUDED.cloudinary_public_id, cloudinary_url=EXCLUDED.cloudinary_url,
             page_count=EXCLUDED.page_count, word_count=EXCLUDED.word_count,
             document_manifest=EXCLUDED.document_manifest, updated_at=now()`,
          [flow.id, node.id, fileName, asset.public_id, asset.secure_url, Number(parsed.numpages) || pageTexts.length, extractedText.split(/\s+/).filter(Boolean).length, JSON.stringify(pdfIndex.manifest)]
        );
        for (let i = 0; i < chunks.length; i++) {
          await client.query(
            "INSERT INTO ai_employee_knowledge_chunks (bot_id,node_id,chunk_index,content) VALUES ($1,$2,$3,$4)",
            [flow.id, node.id, i, chunks[i]]
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      const oldPublicId = previousDocument.rows[0]?.cloudinary_public_id;
      if (oldPublicId && oldPublicId !== asset.public_id) {
        try {
          const deleteTimestamp = Math.floor(Date.now() / 1000);
          const deleteSignature = crypto.createHash("sha1")
            .update(`public_id=${oldPublicId}&timestamp=${deleteTimestamp}&type=authenticated${apiSecret}`).digest("hex");
          const deleteForm = new FormData();
          deleteForm.append("public_id", oldPublicId);
          deleteForm.append("api_key", apiKey);
          deleteForm.append("timestamp", String(deleteTimestamp));
          deleteForm.append("type", "authenticated");
          deleteForm.append("signature", deleteSignature);
          await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/destroy`, {
            method: "POST", body: deleteForm,
          });
        } catch (cleanupError) {
          console.error("Previous AI Employee PDF cleanup failed:", cleanupError.message);
        }
      }
      res.status(201).json({ document: {
        file_name: fileName, page_count: Number(parsed.numpages) || pageTexts.length,
        word_count: extractedText.split(/\s+/).filter(Boolean).length,
        chunk_count: chunks.length,
        indexed_pages: pdfIndex.manifest.readablePages,
        unreadable_pages: pdfIndex.manifest.unreadablePages,
        extraction: pdfIndex.manifest.extraction,
      } });
    } catch (error) {
      if (uploadedPublicId) {
        try {
          const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
          const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
          const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
          if (cloudName && apiKey && apiSecret) {
            const timestamp = Math.floor(Date.now() / 1000);
            const signature = crypto.createHash("sha1").update("public_id=" + uploadedPublicId + "&timestamp=" + timestamp + "&type=authenticated" + apiSecret).digest("hex");
            const form = new FormData();
            form.append("public_id", uploadedPublicId);
            form.append("api_key", apiKey);
            form.append("timestamp", String(timestamp));
            form.append("type", "authenticated");
            form.append("signature", signature);
            await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloudName) + "/raw/destroy", { method: "POST", body: form });
          }
        } catch (cleanupError) {
          console.error("Failed to clean up incomplete AI Employee PDF upload:", cleanupError.message);
        }
      }
      console.error("AI Employee PDF upload failed:", error.message);
      res.status(500).json({ error: "Unable to finish PDF indexing. Your previous PDF has been kept; please retry." });
    }
  });

// Authenticated server-side Cloudinary upload for Mini Store product images.
// The browser sends raw image bytes; Cloudinary credentials never reach the client.
app.post("/api/mini-store/upload", auth.requireAuth,
  express.raw({ type: "application/octet-stream", limit: "4mb" }),
  async (req, res) => {
    try {
      const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
      const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
      const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
      if (!cloudName || !apiKey || !apiSecret)
        return res.status(503).json({ error: "Product image uploads are not configured. Contact the FlowBot team." });
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ error: "Choose an image to upload." });
      const mime = String(req.headers["x-file-type"] || "").toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime))
        return res.status(415).json({ error: "Use a JPG, PNG, WEBP or GIF image." });
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = crypto.createHash("sha1").update(`timestamp=${timestamp}${apiSecret}`).digest("hex");
      const form = new FormData();
      form.append("file", new Blob([req.body], { type: mime }), "product-image");
      form.append("api_key", apiKey);
      form.append("timestamp", String(timestamp));
      form.append("signature", signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
        method: "POST",
        body: form,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.secure_url) {
        console.error("Cloudinary upload failed:", result.error?.message || response.status);
        return res.status(502).json({ error: "Image upload failed. Please try again." });
      }
      res.status(201).json({ url: result.secure_url });
    } catch (error) {
      console.error("Mini Store image upload failed:", error.message);
      res.status(500).json({ error: "Unable to upload this image right now." });
    }
  });
// Payment-gateway webhooks need the untouched raw body to verify the signature, so this route is
// registered BEFORE express.json() consumes the stream. See paymentWebhook() below.
app.post("/payments/webhook/:flowId/:provider", express.raw({ type: "*/*", limit: "1mb" }), (req, res, next) => paymentWebhook(req, res).catch(next));
app.use(express.json({ limit: "1mb", verify: (req, _res, buf) => { req.rawBody = Buffer.from(buf); } }));
app.use(express.urlencoded({ extended: false })); // Twilio posts urlencoded
app.use("/api/ai-employee", createAiEmployeeBookingRouter(store, auth));

// async route wrapper → any thrown/rejected error hits the error middleware
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// On serverless (Vercel) there is no startup phase, so the schema is created
// lazily on the first request. store.ready() is memoized, so this is a cheap
// awaited no-op once the tables exist. Registered before any route so every
// handler is guaranteed a ready database.
app.use((req, res, next) => {
  store.ready().then(() => next()).catch(next);
});

const globalLeadFinder = require("./global-lead-finder");

// On persistent Node hosts (Render/local), drain the research queue continuously.
// Vercel is serverless, so its authenticated cron endpoint remains the fallback.
if (process.env.VERCEL !== "1" && process.env.GLOBAL_LEAD_WORKER_DISABLED !== "1") {
  let globalLeadWorkerBusy = false;
  const scheduleGlobalLeadWorker = (delay) => setTimeout(async () => {
    if (globalLeadWorkerBusy) return scheduleGlobalLeadWorker(1500);
    globalLeadWorkerBusy = true;
    let nextDelay = 10000;
    try {
      const result = await globalLeadFinder.runWorkerOnce();
      nextDelay = result.worked ? 1200 : 10000;
    } catch (error) {
      console.error("[global-leads-worker] tick failed:", error.message);
      nextDelay = 5000;
    } finally {
      globalLeadWorkerBusy = false;
      scheduleGlobalLeadWorker(nextDelay);
    }
  }, delay);
  scheduleGlobalLeadWorker(2500);
}
async function globalLeadsCronHandler(req,res) {
  const secret=String(process.env.CRON_SECRET||"");
  const supplied=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  if(!secret)return res.status(503).json({error:"CRON_SECRET is not configured."});
  const a=Buffer.from(secret),b=Buffer.from(supplied);
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(401).json({error:"Unauthorized."});
  try{
    const result=await globalLeadFinder.runWorkerOnce();
    console.log("[global-leads-cron]",JSON.stringify({timestamp:new Date().toISOString(),...result}));
    res.json(result);
  }catch(error){
    console.error("[global-leads-cron] worker tick failed:",error.message);
    res.status(500).json({error:"Background worker tick failed."});
  }
}
// Vercel Cron invokes scheduled endpoints with GET. Keep POST for manual/internal triggers.
app.get("/api/cron/global-leads", globalLeadsCronHandler);
app.post("/api/cron/global-leads", globalLeadsCronHandler);
app.use("/api/email-tracking", require("./email-tracking"));
app.use("/api/email-tracking/google", require("./email-google"));
app.use("/api/global-leads", globalLeadFinder);

/* ------------------- Collected-data table -------------------
   Every {variable} a conversation stores is mirrored into bot_variables, one row per
   contact, so the owner sees a table of "phone → data". Simulator runs land in one row
   whose phone is "simulator"; website-widget visitors have no phone (null). */
const { contactInfo, cleanVars, isInternalVar, takeFinalVars, displayName, cleanProfileName, orderColumns } = require("./variables");

async function recordVariables(botId, channel, from, vars, profileName) {
  try {
    const { clean, count } = cleanVars(vars);
    if (channel === "widget" && !count) return; // anonymous visitors with nothing stored: no row
    const { contact, phone } = contactInfo(channel, from);
    await store.saveBotVariables(botId, contact, phone, channel, clean, channel === "simulator" || channel === "widget" ? null : cleanProfileName(profileName));
  } catch (e) {
    console.error("saving bot variables failed:", e.message); // never break the conversation
  }
}

// Chat sessions persist in Postgres (key = botId + "|" + sender), so live
// conversations survive restarts and deploys. runBot handles one incoming
// message end-to-end: load session → engine → save session → log analytics
// events, message history and the per-block funnel trace (the simulator is
// excluded from all logging). When the owner has taken a conversation over
// from the inbox (session.agentMode), the bot stays silent.
async function runBot(flow, channel, from, text, profileName, opts = {}) {
  const key = `${flow.id}|${from}`;
  let effectivePlan = null;
  if (flow.userId) {
    effectivePlan = await planForUser(flow.userId);
    const blockedFeature = planFlowError(flow.nodes, effectivePlan);
    if (blockedFeature) return [blockedFeature + " Upgrade your FlowBot plan to resume this bot."];
  }
  const session = (await store.getChatSession(key)) || { state: null, vars: {} };
  // Older persisted sessions may predate the vars object; voice intent extraction
  // must not fail when resuming one of those conversations.
  if (!session.vars || typeof session.vars !== "object" || Array.isArray(session.vars)) session.vars = {};
  if (opts.voiceInput && flow.voiceInputEnabled) {
    const intent = await interpretVoiceIntent(flow, session, text, (["starter", "scale", "test_1rs"].includes(String(effectivePlan?.id || "").toLowerCase())) ? "sarvam" : "groq");
    Object.assign(session.vars, intent.variables || {});
    if (intent.requiresConfirmation) {
      const confirmation = intent.clarification || "This request may change an order or trigger a sensitive action. Please confirm in a text message before I continue.";
      await store.saveChatSession(key, flow.id, session);
      return [confirmation];
    }
    if (intent.clarification) {
      await store.saveChatSession(key, flow.id, session);
      return [intent.clarification];
    }
    text = intent.normalizedText || text;
  }
  const live = channel !== "simulator";
  if (live) session.channel = channel;
  // opts.payOutcome: a gateway webhook resumes a customer who is waiting on a Payment Gateway block.
  // Only honoured when the session really is waiting on that exact payment.
  if (opts.payOutcome) {
    if (session.state !== `pay|${opts.payNodeId}` || session.pay?.id !== opts.payId) return [];
    session.payOutcome = opts.payOutcome;
  }
  if (live && session.agentMode) {
    await store.saveChatSession(key, flow.id, session);
    if (!opts.payOutcome) store.logChatMessages(flow.id, key, channel, [["in", text]]).catch(() => {});
    return [];
  }
  const trace = live ? [] : null;
  const hooks = payments.hooksFor(store, flow, { channel, from, simulated: channel === "simulator" });
  hooks.simulator = !live;
  // The Image Reader block never sees the raw photo: it asks whether one arrived, and
  // asks for it to be read. Downloading and model choice stay on this side.
  hooks.incomingImage = opts.image || null;
  hooks.readImage = async (instructions) => {
    if (!opts.image) throw new vision.VisionError("NO_IMAGE", "No photo arrived with this message.");
    try {
      const { buffer, contentType } = await fetchProviderImage(opts.image, channel, providerCredsFor(flow, channel));
      const text = await vision.readImage(buffer, contentType || opts.image.mimeType, instructions);
      // The simulator is the owner's own surface, so it may see what happened. A real
      // customer only ever gets the block's plain sentence.
      if (opts.imageOutcome) opts.imageOutcome.ok = true;
      return text;
    } catch (error) {
      if (opts.imageOutcome) opts.imageOutcome.error = { code: error?.code || "FAILED", message: String(error?.message || error).slice(0, 300) };
      throw error;
    }
  };
  hooks.shopifyAction = async (config, vars) => {
    if (!live) {
      const action = config.action || "get_products";
      if (action === "get_products" || action === "search_products") {
        const shop = String(config.shop || "").trim().toLowerCase();
        if (!shop) throw new Error("Select your connected Shopify store in the block.");
        const { rows } = await store.pool.query(
          "SELECT products FROM shopify_product_cache WHERE user_id=$1 AND shop_domain=$2",
          [String(flow.userId), shop]
        );
        if (!rows.length) throw new Error("No synced Shopify products found. Sync products from the Shopify integration first.");
        let products = Array.isArray(rows[0].products) ? rows[0].products : [];
        if (action === "search_products") {
          const term = String(config.search || vars.productSearch || "").trim().toLowerCase();
          if (!term) throw new Error("Enter a product search term or map {productSearch}.");
          products = products.filter((p) => [p.title, p.description, p.handle].some((v) => String(v || "").toLowerCase().includes(term)));
        }
        return { products: products.slice(0, 20), simulated: true };
      }
      throw new Error("Simulator is read-only for Shopify. Only product listing and search are available.");
    }
    return shopify.runAction(flow.userId, config, vars);
  };
  // All bots owned by one FlowBot account share the same daily AI allowance.
  hooks.consumeAiQuota = (inputTokens, outputTokens, cachedInputTokens) => {
    const accountId = flow.userId || `legacy-bot:${flow.id}`;
    if (Number(cachedInputTokens) > 0 && ["starter", "test_1rs"].includes(String(effectivePlan?.id || "").toLowerCase())) {
      return store.recordSarvamCachedInput(accountId, cachedInputTokens).then(() => ({ allowed: true }));
    }
    if (Number.isFinite(Number(inputTokens)) && Number.isFinite(Number(outputTokens))
        && ["starter", "test_1rs"].includes(String(effectivePlan?.id || "").toLowerCase())) {
      return store.consumeSarvamTokenBudget(accountId, inputTokens, outputTokens);
    }
    return store.consumeAiRequest(accountId, Number(effectivePlan?.limits?.aiDailyChats || 20));
  };
  // Starter and Scale use Sarvam for AI Takeover, AI Shopping Assistant and voice intent.
  // Free and all AI Reply blocks continue to use Groq.
  hooks.premiumAiProvider = (["starter", "scale", "test_1rs"].includes(String(effectivePlan?.id || "").toLowerCase())) ? "sarvam" : "groq";
  // AI Employee knowledge combines structured facts already present in the bot flow
  // (FAQ, Catalog and Location blocks) with the optional uploaded PDF. No extra API call.
  const { getStructuredAiEmployeeKnowledge, normalizeAiEmployeeSearchTerms } = require("./ai-employee-knowledge");
  const { buildBotStructureJson, scoreDocumentFacts, formatDocumentFacts, formatTableContext } = require("./ai-employee-pdf");
  hooks.getAiEmployeeKnowledge = async (nodeId, question, userText) => {
    const q = String(question || "").slice(0, 500).trim();
    if (!q) return [];
    const askedText = String(userText || question || "").slice(0, 500).trim() || q;
    const structured = getStructuredAiEmployeeKnowledge(flow.nodes || [], nodeId, q);
    const botStructureJson = buildBotStructureJson(flow.nodes || [], nodeId, 5200);
    const terms = normalizeAiEmployeeSearchTerms(q);
    const broadListRequest = /\b(all|every|complete|full|entire|list|catalog|menu)\b/i.test(q) &&
      /\b(treatment|treatments|service|services|procedure|procedures|offer|offers)\b/i.test(q);
    let pdfKnowledge = [];
    let documentFacts = [];
    const documentResult = await store.pool.query(
      "SELECT document_manifest FROM ai_employee_documents WHERE bot_id=$1 AND node_id=$2 LIMIT 1",
      [flow.id, String(nodeId)]
    ).catch(() => ({ rows: [] }));
    const manifest = documentResult.rows[0] && documentResult.rows[0].document_manifest || {};
    if (Array.isArray(manifest.facts)) {
      documentFacts = scoreDocumentFacts(manifest.facts, q, broadListRequest ? 80 : 24);
    }
    if (terms.length) {
      const tsQuery = terms.map((term) => term + ":*").join(" | ");
      if (broadListRequest) {
        const result = await store.pool.query(
          "SELECT content FROM ai_employee_knowledge_chunks WHERE bot_id=$1 AND node_id=$2 ORDER BY chunk_index ASC LIMIT 80",
          [flow.id, String(nodeId)]
        );
        pdfKnowledge = result.rows.map((row) => row.content);
      } else {
        const result = await store.pool.query(
          "SELECT content FROM ai_employee_knowledge_chunks WHERE bot_id=$1 AND node_id=$2 AND search_vector @@ to_tsquery('simple', $3) ORDER BY ts_rank_cd(search_vector, to_tsquery('simple', $3)) DESC, chunk_index ASC LIMIT 12",
          [flow.id, String(nodeId), tsQuery]
        );
        pdfKnowledge = result.rows.map((row) => row.content);
        // Full-text can miss abbreviations, model numbers and punctuation-heavy names.
        if (pdfKnowledge.length < 5) {
          const patterns = terms.slice(0, 8).map((term) => "%" + term + "%");
          const fallback = await store.pool.query(
            "SELECT content FROM ai_employee_knowledge_chunks WHERE bot_id=$1 AND node_id=$2 AND content ILIKE ANY($3::text[]) ORDER BY chunk_index ASC LIMIT 8",
            [flow.id, String(nodeId), patterns]
          );
          const known = new Set(pdfKnowledge);
          for (const row of fallback.rows) {
            if (!known.has(row.content)) { pdfKnowledge.push(row.content); known.add(row.content); }
          }
          pdfKnowledge = pdfKnowledge.slice(0, 8);
        }
      }
    }
    const verified = await store.searchAiEmployeeVerifiedKnowledge(flow.id,nodeId,q).catch(() => []);
    // Bound the actual LLM context, not just the number of chunks. Broad catalogues
    // are intentionally paged by the employee instead of dumping an entire PDF.
    const combined = [];
    let knowledgeBudget = broadListRequest ? 18000 : 16000;
    const factContext = formatDocumentFacts(documentFacts);
    const tableContext = formatTableContext(manifest.tables || [], q, broadListRequest ? 20 : 8);
    const contextItems = [tableContext, factContext, ...pdfKnowledge, ...structured, ...verified, "BOT CANVAS STRUCTURE (JSON):\n" + botStructureJson];
    for (const item of contextItems) {
      if (knowledgeBudget <= 0) break;
      const text = String(item || "").slice(0, knowledgeBudget);
      if (text) combined.push(text);
      knowledgeBudget -= text.length;
    }
    // No second model call: queue only clear business-specific fact/availability questions
    // for staff review when neither configured sources nor approved knowledge matched.
    const businessSpecific = /\b(price|pricing|cost|fee|charge|discount|offer|stock|available|availability|timing|opening|closing|hours|address|location|appointment|booking|book|reschedule|cancel|refund|return|delivery|shipping|warranty|policy|service|treatment|procedure|package|plan|membership|clinic|salon|store|product|menu)\b/i.test(q);
    // A Sales block answers product questions from its catalogue, which never passed
    // through this search — so what it had already answered was being escalated anyway.
    const salesNode = (flow.nodes || []).find((n) => String(n.id) === String(nodeId) && n.type === "ai_sales_employee");
    if (!combined.length && salesNode) {
      const hits = require("./ai-sales").searchCatalog(flow.nodes || [], askedText);
      if (hits.length) combined.push("From your catalogue: " + hits.join("; "));
    }
    if (!combined.length && businessSpecific) {
      // Queueing for the Learning Center is what every AI Employee has always done.
      // Carrying the question out to the owner, and promising the customer a reply, is
      // the Pro block's behaviour alone — an existing block keeps answering as before.
      const isPro = employeeTypes.isProEmployee((flow.nodes || []).find((n) => String(n.id) === String(nodeId))?.type);
      // Pro escalates to a human, so it logs the customer's own words. The original
      // blocks keep logging the retrieval query they always logged, scheduler
      // instructions and all: their Learning Center entries must not change shape
      // underneath a business that has been reading them for months.
      const queued = await store.recordAiEmployeeLearningQuestion(flow.id,nodeId,isPro ? askedText : q).catch(() => null);
      if (queued && isPro) {
        // Close the loop instead of leaving the question in a dashboard nobody opened:
        // remember this customer so the owner's answer reaches them, ping the owner on
        // WhatsApp, and tell the model to promise a follow-up rather than improvise one.
        if (live && from) {
          await store.addAiEmployeeLearningWaiter(queued.id,flow.id,nodeId,from,channel).catch(() => null);
        }
        if (live && Number(queued.occurrences) === 1) {
          alertAiEmployeeOwners(flow,nodeId,queued).catch((e) => console.error("ai employee owner alert failed:",e.message));
        }
        combined.push(
          "NO VERIFIED ANSWER EXISTS for this question, and it has just been escalated to the business owner. " +
          "Tell the customer plainly that you are checking this with the team and will reply here shortly. " +
          "Never invent prices, availability, policies or timings to fill the gap."
        );
      }
    }
    return combined;
  };
  hooks.executeAiEmployeeBookingAction = async (nodeId, action) => {
    const node = (flow.nodes || []).find((item) => String(item.id) === String(nodeId));
    if (!node || !["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(node.type) || node.config?.schedulerEnabled !== true)
      return { status: "rejected" };
    if (!action || !["availability", "create", "cancel", "reschedule"].includes(action.action))
      return { status: "rejected" };
    await store.ready();
    await store.pool.query(`
      CREATE TABLE IF NOT EXISTS ai_employee_bookings (
        id TEXT PRIMARY KEY, bot_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
        node_id TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', customer_name TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '', booking_date DATE NOT NULL, booking_time TEXT,
        slot_key TEXT NOT NULL, starts_at TIMESTAMPTZ, timezone TEXT NOT NULL DEFAULT 'UTC',
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
        notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), reminded_at TIMESTAMPTZ
      )
    `);
    await store.pool.query(`ALTER TABLE ai_employee_bookings ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ`);
    await store.pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ai_employee_bookings_active_slot
      ON ai_employee_bookings (bot_id,node_id,slot_key) WHERE status='confirmed'`);
    const date = String(action.date || "").trim();
    const time = action.time == null || action.time === "" ? null : String(action.time).trim();
    const businessHoursNode = (flow.nodes || []).find((item) => item.type === "business_hours" && item.config?.timezone);
    const timezone = String(businessHoursNode?.config?.timezone || "Asia/Kolkata").trim().slice(0,80);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z")) ||
        (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))
      return { status: "rejected" };
    try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date()); }
    catch { return { status: "rejected" }; }
    const slotKey = time ? `time:${date}T${time}` : `date:${date}`;
    const contact = String(from || key);
    if (action.action === "availability") {
      const found = await store.pool.query(
        "SELECT id FROM ai_employee_bookings WHERE bot_id=$1 AND node_id=$2 AND slot_key=$3 AND status='confirmed' LIMIT 1",
        [flow.id, nodeId, slotKey]);
      return found.rows.length ? { status: "slot_full" } : { status: "available" };
    }
    if (action.action === "create") {
      const id = require("crypto").randomUUID();
      try {
        const inserted = await store.pool.query(
          `INSERT INTO ai_employee_bookings
            (id,bot_id,node_id,contact,customer_name,customer_phone,booking_date,booking_time,slot_key,timezone,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [id,flow.id,nodeId,contact,String(action.customerName || "").slice(0,120),
           String(action.customerPhone || from || "").slice(0,40),date,time,slotKey,timezone,String(action.notes || "").slice(0,1000)]);
        // The owner finds out an appointment was booked when it happens, not when they
        // next open the dashboard. Pro only, and fire-and-forget: a failed alert must
        // never fail a booking.
        if (employeeTypes.isProEmployee(node.type)) notifyAiEmployeeOwners(flow, nodeId,
          `📅 New appointment booked by your AI employee\n\n${date}${time ? ` at ${time}` : ""} (${timezone})\n` +
          `${String(action.customerName || "Customer").slice(0, 120)} · ${String(action.customerPhone || from || "").slice(0, 40)}` +
          (action.notes ? `\n\nNote: ${String(action.notes).slice(0, 200)}` : "")
        ).catch((e) => console.error("booking owner alert failed:", e.message));
        return { status: "created", bookingId: inserted.rows[0].id };
      } catch (error) {
        if (error.code === "23505") return { status: "slot_full" };
        throw error;
      }
    }
    const lookupDate = String(action.currentDate || date || "").trim() || null;
    const lookupTime = action.currentTime === undefined
      ? (action.action === "reschedule" ? null : time)
      : (action.currentTime == null || action.currentTime === "" ? null : String(action.currentTime).trim());
    const current = await store.pool.query(
      `SELECT id FROM ai_employee_bookings WHERE bot_id=$1 AND node_id=$2 AND contact=$3
        AND status='confirmed' AND ($4::date IS NULL OR booking_date=$4::date)
        AND ($5::text IS NULL OR booking_time IS NOT DISTINCT FROM $5::text)
       ORDER BY created_at DESC LIMIT 1`,
      [flow.id,nodeId,contact,lookupDate,lookupTime]);
    if (!current.rows[0]) return { status: "not_found" };
    if (action.action === "cancel") {
      await store.pool.query(
        "UPDATE ai_employee_bookings SET status='cancelled',updated_at=now() WHERE id=$1 AND bot_id=$2 AND node_id=$3",
        [current.rows[0].id,flow.id,nodeId]);
      return { status: "cancelled" };
    }
    const nextKey = time ? `time:${date}T${time}` : `date:${date}`;
    try {
      await store.pool.query(
        `UPDATE ai_employee_bookings SET booking_date=$1,booking_time=$2,slot_key=$3,timezone=$4,updated_at=now()
          WHERE id=$5 AND bot_id=$6 AND node_id=$7`,
        [date,time,nextKey,timezone,current.rows[0].id,flow.id,nodeId]);
      return { status: "rescheduled" };
    } catch (error) {
      if (error.code === "23505") return { status: "slot_full" };
      throw error;
    }
  };
  hooks.aiEmployeeContact = String(from || key);
  hooks.aiEmployeePhone = String(from || "");
  hooks.aiEmployeeChannel = String(channel || "");
  hooks.getAiEmployeeMemory = async (nodeId) => {
    const nodeConfig=(flow.nodes||[]).find(n=>String(n.id)===String(nodeId))?.config||{};
    const savedSettings=await store.getAiEmployeeSettings(flow.id,nodeId);
    const settings={...nodeConfig,...savedSettings,captureInstructions:savedSettings.captureInstructions||nodeConfig.captureInstructions||"",tone:savedSettings.tone||nodeConfig.tone||"friendly",customTone:savedSettings.customTone||nodeConfig.customTone||"",enabled:savedSettings.enabled!==false&&nodeConfig.captureEnabled!==false};
    const records=await store.listAiEmployeeRecords(flow.id,nodeId,20,key);
    const conversationMemory=await store.getAiEmployeeConversationMemory(flow.id,nodeId,key);
    return {settings,records:records.map(r=>({id:r.id,data:r.data,updatedAt:r.updated_at})),conversationMemory};
  };
  // AI Employee Pro only: today's owner updates, who this customer is, and the record
  // shape the employee has taught itself. The original blocks never call this.
  hooks.getAiEmployeeProContext = async (nodeId) => {
    const node = (flow.nodes || []).find((n) => String(n.id) === String(nodeId));
    if (!employeeTypes.isProEmployee(node?.type)) return "";
    const [settings, updates, profile, saved, record] = await Promise.all([
      store.getAiEmployeeSettings(flow.id, nodeId).catch(() => ({})),
      store.listAiEmployeeDailyUpdates(flow.id, nodeId, { liveOnly: true, limit: 6 }).catch(() => []),
      store.getAiEmployeeCustomerProfile(flow.id, nodeId, key, String(from || "")).catch(() => null),
      // Their name and last order live against the contact, not the chat session, so
      // they survive the twelve-hour session cleanup and a month away.
      store.getBotVariablesForContact(flow.id, String(from || key)).catch(() => null),
      // Keyed by contact, so a customer returning weeks later — long after their chat
      // session was cleaned up — still arrives with everything already known about them.
      store.listAiEmployeeRecords(flow.id, nodeId, 5, key).catch(() => []),
    ]);
    const nodeConfig = node?.config || {};
    const capture = settings?.enabled !== false && nodeConfig.captureEnabled !== false &&
      String(settings?.captureInstructions || nodeConfig.captureInstructions || "").trim() !== "";
    // The learned field list is only worth a query when it will actually be used: to
    // teach a stranger the names, or to rank an overfull record down to what matters.
    const crowded = record.some((r) => Object.keys(r?.data || {}).length > 14);
    const fields = (capture && !record.length) || crowded
      ? await store.listAiEmployeeRecordFields(flow.id, nodeId, 12).catch(() => [])
      : [];
    return proContext.buildProContext({ updates, profile, saved, record, vars: session.vars, fields, capture });
  };
  hooks.saveAiEmployeeConversationMemory = async (nodeId, events) => {
    const { normalizeMemoryDelta } = require("./ai-employee-memory");
    return store.appendAiEmployeeMemoryEvents(flow.id,nodeId,key,normalizeMemoryDelta(events));
  };
  hooks.saveAiEmployeeMemory = async (nodeId, action) => {
    const nodeConfig=(flow.nodes||[]).find(n=>String(n.id)===String(nodeId))?.config||{};
    const savedSettings=await store.getAiEmployeeSettings(flow.id,nodeId);
    const settings={...nodeConfig,...savedSettings,captureInstructions:savedSettings.captureInstructions||nodeConfig.captureInstructions||"",tone:savedSettings.tone||nodeConfig.tone||"friendly",customTone:savedSettings.customTone||nodeConfig.customTone||"",enabled:savedSettings.enabled!==false&&nodeConfig.captureEnabled!==false};
    if(!settings.enabled || !String(settings.captureInstructions||"").trim()) return null;
    if(!action || !["create","update"].includes(action.action) || !action.data || typeof action.data!=="object" || Array.isArray(action.data)) return null;
    if(action.action==="update" && !action.recordId) return null;
    const keys=Object.keys(action.data);
    if(!keys.length || keys.length>30) return null;
    const recordId=action.action==="update"?action.recordId:null;
    // Conflict detection and persistence share one transaction/advisory slot lock.
    const saved=await store.saveAiEmployeeRecord({botId:flow.id,nodeId,contact:key,phone:String(from||""),channel,recordId,data:action.data});
    // Pro learns its own storage shape from the records it writes; the original blocks
    // keep writing exactly as before, with nothing derived from them.
    if(employeeTypes.isProEmployee((flow.nodes||[]).find(n=>String(n.id)===String(nodeId))?.type))
      store.registerAiEmployeeRecordFields(flow.id,nodeId,action.data).catch(()=>{});
    return saved;
  };

  // AI Employee is the conversation owner when a bot has exactly one employee
  // block. The canvas remains its business manual: knowledge and configured
  // actions are available to the employee, while Welcome/Menu/Collector blocks
  // are not executed as a customer-facing state machine.
  const employeeNodes = (flow.nodes || []).filter((node) =>
    ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(node.type));
  if (employeeNodes.length === 1) {
    const employee = employeeNodes[0];
    session.aiEmployeeAutonomousNodeId = employee.id;
    session.state = employee.id;
  } else {
    delete session.aiEmployeeAutonomousNodeId;
  }

  const replies = await handleMessage(flow, text, session, trace, false, hooks);
  const finalVars = takeFinalVars(session); // includes values a Goodbye cleared this turn
  await store.saveChatSession(key, flow.id, session);
  await recordVariables(flow.id, channel, from, finalVars, profileName); // simulator included (phone = "simulator")
  if (live) {
    store.logEvent(flow.id, channel, key, replies.length).catch(() => {});
    if (trace.length) store.logNodeEvents(flow.id, key, trace).catch(() => {});
    // a payment-resume has no inbound message; on the website widget the bot's reply is delivered through
    // the widget's poll, which reads "agent" rows
    const outDir = opts.payOutcome && channel === "widget" ? "agent" : "out";
    store.logChatMessages(flow.id, key, channel, [...(opts.payOutcome ? [] : [["in", text]]), ...stripControl(replies).map((r) => [outDir, r])]).catch(() => {});
  }
  return replies;
}

// Delay and Media blocks emit control markers in the reply stream, each prefixed
// with a NUL so no human message can ever collide. deliverReplies() acts on them
// (pause, or send native media); every other surface renders them as plain text so
// a raw marker never reaches a customer.
const isControl = (m) => typeof m === "string" && m.charCodeAt(0) === 0;

function mediaFallbackText(spec) {
  const icon = { image: "🖼️", video: "🎬", document: "📄", audio: "🔊" }[spec.mediaType] || "📎";
  return [`${icon} ${spec.caption || ""}`.trim(), spec.url].filter(Boolean).join("\n");
}

// Parse a control marker into a { kind, ... } object; null for a plain message.
function parseControl(m) {
  if (!isControl(m)) return null;
  const rest = m.slice(1);
  const d = /^DELAY:(\d+)$/.exec(rest);
  if (d) return { kind: "delay", seconds: Math.min(30, Number(d[1])) };
  if (rest.startsWith("MEDIA:")) {
    try { return { kind: "media", spec: JSON.parse(rest.slice(6)) }; }
    catch { return { kind: "media", spec: null }; }
  }
  return { kind: "unknown" };
}

// Render replies for a surface that can't act on markers (simulator, twilio, widget,
// chat log): drop pauses, turn media into a caption + link, pass plain text through.
const stripControl = (replies) => {
  const out = [];
  for (const m of replies) {
    const ctl = parseControl(m);
    if (!ctl) { out.push(m); continue; }
    if (ctl.kind === "media" && ctl.spec) out.push(mediaFallbackText(ctl.spec));
  }
  return out;
};

// Simulator keeps media structured so the UI can render an actual preview instead
// of exposing the Cloudinary URL as ordinary message text.
const simulatorReplies = (replies) => replies.flatMap((m) => {
  if (typeof m === "string" && m.startsWith("__FLOWBOT_SHOPIFY_PRODUCTS__:")) {
    try { return [{ type: "shopify_products", products: JSON.parse(m.slice("__FLOWBOT_SHOPIFY_PRODUCTS__:".length)) }]; } catch { return []; }
  }
  const ctl = parseControl(m);
  if (!ctl) return [m];
  if (ctl.kind === "media" && ctl.spec?.url) return [{
    type: "media",
    mediaType: ctl.spec.mediaType || "image",
    url: ctl.spec.url,
    caption: ctl.spec.caption || "",
  }];
  return [];
});

function parseClickableMenu(text) {
  const raw = String(text || "");
  if (!raw.startsWith("\u2063MENU:")) return null;
  try {
    const menu = JSON.parse(raw.slice("\u2063MENU:".length));
    if (!menu || !Array.isArray(menu.options) || !menu.options.length) return null;
    return {
      prompt: String(menu.prompt || "Choose an option"),
      options: menu.options.map((x) => String(x)),
      twilioContentSid: String(menu.twilioContentSid || ""),
    };
  } catch { return null; }
}

// Deliver replies over a live channel: pause on Delay, send native media when the
// channel supports it, and render Clickable Menu blocks as native buttons when possible.
// failCtx (optional): {botId, sessionKey, channel} — when a message has no further fallback
// left to try, its delivery failure is also written to chat_messages as a "delivery_failed"
// row (same table/session as the rest of the conversation) so it shows up in the Inbox
// instead of only ever reaching the server console.
function logDeliveryFailure(failCtx, error) {
  if (!failCtx) return;
  store.logChatMessages(failCtx.botId, failCtx.sessionKey, failCtx.channel, [["delivery_failed", String(error?.message || error).slice(0, 500)]]).catch(() => {});
}
async function deliverReplies(sendFn, replies, sendMediaFn, sendMenuFn, failCtx) {
  for (const m of replies) {
    const menu = parseClickableMenu(m);
    if (menu) {
      try {
        if (sendMenuFn) await sendMenuFn(menu);
        else await sendFn(`${menu.prompt}\n\n${menu.options.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReply with a number.`);
      } catch (e) {
        console.error("interactive menu send failed, falling back to text:", e.message);
        try { await sendFn(`${menu.prompt}\n\n${menu.options.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReply with a number.`); }
        catch (fallbackError) { console.error("menu fallback send failed:", fallbackError.message); logDeliveryFailure(failCtx, fallbackError); }
      }
      continue;
    }
    const ctl = parseControl(m);
    if (!ctl) { try { await sendFn(m); } catch (e) { console.error("send failed:", e.message); logDeliveryFailure(failCtx, e); } continue; }
    if (ctl.kind === "delay") { await new Promise((r) => setTimeout(r, ctl.seconds * 1000)); continue; }
    if (ctl.kind === "media") {
      if (ctl.spec && sendMediaFn) {
        try { await sendMediaFn(ctl.spec); continue; }
        catch (e) { console.error("media send failed, falling back to link:", e.message); }
      }
      if (ctl.spec) { try { await sendFn(mediaFallbackText(ctl.spec)); } catch (e) { console.error("send failed:", e.message); logDeliveryFailure(failCtx, e); } }
    }
  }
}

// Ack the provider webhook immediately, then run the bot + deliver replies in the
// background. A Delay/HTTP/SMTP block can take many seconds; blocking the webhook
// response that long makes WhatsApp providers time out and RETRY, double-processing
// the message. Fire-and-forget keeps each inbound handled exactly once.
function normalizePhone(value) { return String(value || "").replace(/\D/g, ""); }

// Resolver command: "#<ticket id>" sent to the bot's number. Tolerates stray spaces,
// zero-width characters and a missing country code on the sender (suffix match in store).
async function handleResolverCommand(f, incoming, sendFn) {
  const clean = String(incoming.text || "").replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "").trim();
  const match = /^#\s*(\d{1,15})$/.exec(clean);
  if (!match) return false;
  const phone = normalizePhone(incoming.from);
  // Only configured resolver numbers (with an open ticket) may use ticket commands.
  // A customer's ordinary text such as #123 remains a normal customer message.
  if (!(await store.isHandoffResolver(f.id, phone))) {
    console.warn(`resolver command "${clean}" ignored: no open ticket for sender ${phone} on bot ${f.id}`);
    return false;
  }
  const key = await store.resolveHandoffTicket(f.id, match[1], phone);
  console.log(key ? `handoff ticket #${match[1]} resolved by ${phone}` : `handoff ticket #${match[1]} not found/open for ${phone}`);
  try {
    await sendFn(key
      ? `✅ Ticket #${match[1]} resolved. The bot is active again for this customer.`
      : `⚠️ Ticket #${match[1]} was not found or is already closed for your number.`, incoming.from);
  } catch (e) { console.error("resolver confirmation failed:", e.message); }
  return true; // authorized resolver commands never enter the engine
}

const providerCredsFor = (flow, channel) =>
  ({ meta: flow.meta, green: flow.green, whapi: flow.whapi, whinta: flow.whinta, wasender: flow.wasender, twilio: flow.twilio })[channel] || {};

// Fetch a photo the customer sent. Meta hands out a media id that only its own token
// can resolve; the rest give a URL, which Whapi still gates behind the account token.
async function fetchProviderImage(incoming, provider, creds) {
  // The simulator hands the bytes over directly; nothing to fetch.
  if (incoming.buffer) return { buffer: incoming.buffer, contentType: incoming.mimeType || "" };
  if (provider === "meta" && incoming.imageId) return metaApi.downloadMedia(creds, incoming.imageId);
  let url = String(incoming.imageUrl || "");
  if (!url && provider === "whapi" && incoming.imageId) {
    const base = String(creds?.apiUrl || "https://gate.whapi.cloud").replace(/\/+$/, "");
    url = `${base}/media/${encodeURIComponent(incoming.imageId)}`;
  }
  if (!url) throw new vision.VisionError("NO_MEDIA", "This provider did not send a downloadable photo.");
  const headers = {};
  if (provider === "whapi") headers.Authorization = `Bearer ${creds.token}`;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new vision.VisionError("DOWNLOAD", `Could not download the photo (${response.status}).`);
  return {
    buffer: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") || incoming.mimeType || "",
  };
}

function voiceTranscriptionErrorMessage(error) {
  if (error?.code === "VOICE_DISABLED") return "Voice input is turned off for this bot. Enable it in Activate & Test to use the simulator microphone.";
  if (error?.code === "VOICE_DAILY_LIMIT") {
    return `You've used all ${error.limit || "your"} voice inputs for today (${error.used || error.limit}/${error.limit}). Your limit resets tomorrow.`;
  }
  if (error?.code === "VOICE_LIFETIME_LIMIT") {
    return "You've used your 2 free lifetime voice conversations for this FlowBot account. Upgrade to Starter for 200 voice inputs/day.";
  }
  return "Sorry, I couldn't understand that voice note. Please try again or type your message.";
}

async function transcribeProviderAudio(incoming, provider, creds, flow) {
  if (!flow?.voiceInputEnabled) {
    const error = new Error("Voice input is disabled for this bot.");
    error.code = "VOICE_DISABLED";
    throw error;
  }
  if (flow?.userId) {
    const voicePlan = await planForUser(flow.userId);
    const ownerDailyLimit = voicePlan.id === "test_1rs"
      ? Number(voicePlan.limits?.voiceInputsDaily || 200)
      : 0;
    const allowance = await store.consumeVoiceInput(
      flow.userId, `${flow.id}|${incoming.from}`, 2, ownerDailyLimit
    );
    if (!allowance.allowed) {
      const error = new Error("Voice input allowance exhausted.");
      error.code = allowance.planId === "free" ? "VOICE_LIFETIME_LIMIT" : "VOICE_DAILY_LIMIT";
      error.used = allowance.used;
      error.limit = allowance.limit;
      throw error;
    }
  }
  const session = flow ? await store.getChatSession(`${flow.id}|${incoming.from}`).catch(() => null) : null;
  const voiceContext = buildVoiceContext(flow, session);
  if (provider === "meta" && incoming.audioId) return metaApi.transcribeAudio(creds, incoming.audioId, voiceContext);
  let url = incoming.audioUrl;
  const headers = {};
  if (provider === "twilio") headers.Authorization = "Basic " + Buffer.from(`${creds.sid}:${creds.token}`).toString("base64");
  if (provider === "whapi") headers.Authorization = `Bearer ${creds.token}`;
  if (!url && provider === "whapi" && incoming.audioId) {
    const base = String(creds.apiUrl || "https://gate.whapi.cloud").replace(/\/+$/, "");
    url = `${base}/media/${encodeURIComponent(incoming.audioId)}`;
  }
  if (!url) throw new Error(`${provider} did not provide a downloadable voice-note URL.`);
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${provider} audio download failed (${response.status}).`);
  const contentType = response.headers.get("content-type") || incoming.mimeType || "audio/ogg";
  return metaApi.transcribeBuffer(Buffer.from(await response.arrayBuffer()), contentType, voiceContext);
}

function handleInbound(f, channel, incoming, sendFn, sendMediaFn, sendMenuFn) {
  (async () => {
    if (await handleResolverCommand(f, incoming, sendFn)) return; // resolver command
    // Owner teaching the AI Employee (#a<id>, #learn, #q). Like resolver commands these
    // are checked before the echo guard, because the owner may well be messaging from
    // the business's own device.
    if (await handleAiEmployeeOwnerCommand(f, incoming, sendFn)) return;
    if (incoming.fromMe) return; // own-account echo: only ever valid as a resolver command
    const replies = await runBot(f, channel, incoming.from, incoming.text, incoming.name, {
      voiceInput: incoming.isVoice === true,
      image: incoming.type === "image" ? incoming : null,
    });
    const customerReplies = [];
    for (const reply of replies) {
      if (typeof reply === "string" && reply.startsWith("\u0000HANDOFF:")) {
        let spec;
        try { spec = JSON.parse(reply.slice("\u0000HANDOFF:".length)); } catch { continue; }
        const key = `${f.id}|${incoming.from}`;
        const ticketId = await store.createHandoffTicket(f.id, key, normalizePhone(spec.resolverPhone), spec.resolverName);
        customerReplies.push(spec.message);
        const notice = `New human handover\nTicket: #${ticketId}\nCustomer: ${incoming.from}\nResolver: ${spec.resolverName}\n\nAfter resolving the customer’s query, send #${ticketId} to this bot’s WhatsApp number to resume the bot.`;
        try { await sendFn(notice, spec.resolverPhone); }
        catch (e) { console.error("resolver notification failed:", e.message); }
      } else customerReplies.push(reply);
    }
    await deliverReplies((msg) => sendFn(msg, incoming.from), customerReplies, sendMediaFn, sendMenuFn ? (menu) => sendMenuFn(menu, incoming.from) : null,
      { botId: f.id, sessionKey: `${f.id}|${incoming.from}`, channel });
  })().catch((e) => console.error(`${channel} inbound failed:`, e.message));
}

// Background timers only run on a persistent process. On Vercel there is no
// long-lived process to host them, so the periodic cleanup runs from the same
// cron request that drives broadcasts (see /api/cron/broadcasts).
if (!process.env.VERCEL) {
  setInterval(() => {
    store.cleanupChatSessions(12).catch(() => {});
    store.cleanupChatMessages(30).catch(() => {});
  }, 10 * 60 * 1000).unref();
}

// Push a message to a customer on whatever channel they used. Widget/share
// conversations have no push channel — the chat page polls for agent replies.
async function sendToCustomer(flow, channel, to, text) {
  if (channel === "twilio" && flow.twilio) return twilioApi.sendText(flow.twilio, to, text);
  if (channel === "meta" && flow.meta) return metaApi.sendText(flow.meta, to, text);
  if (channel === "green" && flow.green) return greenApi.sendText(flow.green, to, text);
  if (channel === "whapi" && flow.whapi) return whapi.sendText(flow.whapi, to, text);
  if (channel === "whinta" && flow.whinta) return whintaApi.sendText(flow.whinta, to, text);
  if (channel === "wasender" && flow.wasender) return wasenderApi.sendText(flow.wasender, to, text);
  if (channel === "widget") return; // delivered by the widget's poll
  throw new Error(`no credentials to send on channel "${channel}"`);
}

// ---------------------------------------------------------------------------
// AI Employee: owner-in-the-loop learning.
//
// A question the employee cannot answer used to stop at a database row. These two
// functions carry it the rest of the way: out to the owner's WhatsApp, and back to
// every customer who was left waiting once the owner replies.
// ---------------------------------------------------------------------------

// The owner is reached on the bot's own provider, never on the asking customer's
// channel — a widget visitor's question still has to reach a phone.
const ownerPushChannel = (flow) => String(flow.provider || "");

async function notifyAiEmployeeOwners(flow, nodeId, text) {
  const settings = await store.getAiEmployeeSettings(flow.id, nodeId).catch(() => null);
  if (!learning.alertsEnabled(settings)) return 0;
  const channel = ownerPushChannel(flow);
  let sent = 0;
  for (const owner of learning.ownerNumbers(settings)) {
    try { await sendToCustomer(flow, channel, owner, text); sent += 1; }
    catch (e) { console.error(`ai employee owner alert to ${owner} failed:`, e.message); }
  }
  return sent;
}

async function alertAiEmployeeOwners(flow, nodeId, question) {
  return notifyAiEmployeeOwners(flow, nodeId, learning.ownerAlert(question.question, question.id, 1));
}

// Owner commands sent to the bot's own number: #a<id> <answer>, #learn q | a, #q.
// Returns true when the message was an owner command, so it never enters the engine.
async function handleAiEmployeeOwnerCommand(f, incoming, sendFn) {
  const command = learning.parseOwnerCommand(incoming.text);
  if (!command) return false;
  const employeeNodes = employeeTypes.proEmployeeNodes(f);
  if (!employeeNodes.length) return false;

  // Owner numbers are configured per AI Employee block, so the sender picks the block.
  let node = null;
  for (const candidate of employeeNodes) {
    const settings = await store.getAiEmployeeSettings(f.id, candidate.id).catch(() => null);
    if (settings && learning.isOwnerNumber(settings, incoming.from)) { node = candidate; break; }
  }
  // Not a configured owner: a customer whose message merely starts with "#" must still
  // reach the bot normally.
  if (!node) return false;

  const reply = async (text) => {
    try { await sendFn(text, incoming.from); }
    catch (e) { console.error("ai employee owner reply failed:", e.message); }
  };

  if (command.kind === "list") {
    const rows = await store.listOpenAiEmployeeLearningQuestionsForBot(f.id).catch(() => []);
    await reply(learning.ownerQuestionList(rows));
    return true;
  }
  if (command.kind === "answer_missing_text") {
    await reply(`Add the answer after the id, like:\n#a${command.questionId} We open at 9am on Sundays.`);
    return true;
  }
  if (command.kind === "learn_malformed") {
    await reply(learning.LEARN_USAGE);
    return true;
  }
  if (command.kind === "update_missing_text") {
    await reply(learning.UPDATE_USAGE);
    return true;
  }
  if (command.kind === "update") {
    try {
      // A note sent from a phone is about today; it expires itself a day later so a
      // forgotten "closing early" cannot still be true next week.
      await store.addAiEmployeeDailyUpdate(f.id, node.id, command.body, { source: "whatsapp", hours: 24 });
      await reply(learning.ownerUpdateConfirmation(command.body, 24));
    } catch (e) {
      console.error("ai employee #update failed:", e.message);
      await reply("Could not save that update just now. Please try again.");
    }
    return true;
  }
  if (command.kind === "learn") {
    if (!command.question || !command.answer) { await reply(learning.LEARN_USAGE); return true; }
    try {
      await store.addAiEmployeeVerifiedKnowledge(f.id, node.id, command.question, command.answer);
      await reply(learning.ownerLearnConfirmation(command.question));
    } catch (e) {
      console.error("ai employee #learn failed:", e.message);
      await reply("Could not save that just now. Please try again.");
    }
    return true;
  }

  // command.kind === "answer"
  const question = await store.getAiEmployeeLearningQuestion(f.id, command.questionId).catch(() => null);
  if (!question) { await reply(`No open question #${command.questionId} on this bot. Send #q to see the list.`); return true; }
  if (question.status !== "open") { await reply(`Question #${command.questionId} was already answered.`); return true; }
  try {
    await store.approveAiEmployeeLearningQuestion(f.id, question.node_id, question.id, command.answer);
  } catch (e) {
    console.error("ai employee owner answer failed:", e.message);
    await reply("Could not save that answer just now. Please try again.");
    return true;
  }
  const delivered = await deliverLearningAnswer(f, question, command.answer);
  await reply(learning.ownerAnswerConfirmation(question.question, delivered));
  return true;
}

// Send a freshly approved answer to everyone who asked while it was missing. Both ways
// of answering — the owner's WhatsApp reply and the Learning Center's Approve button —
// come through here, so the waiting customer hears back either way.
//
// Claim-then-send: the waiters are marked answered inside the claiming UPDATE, so a
// double approval cannot message the same customer twice.
async function deliverLearningAnswer(flow, question, answer) {
  const waiters = await store.claimAiEmployeeLearningWaiters(question.id).catch(() => []);
  if (!waiters.length) return 0;
  const followUp = learning.customerFollowUp(question.question, answer);
  let delivered = 0;
  for (const waiter of waiters) {
    const channel = waiter.channel || ownerPushChannel(flow);
    try {
      await deliverToWaiter(flow, channel, waiter.contact, followUp);
      delivered += 1;
    } catch (e) { console.error(`learning follow-up to ${waiter.contact} failed:`, e.message); }
  }
  return delivered;
}

// Send one message to a waiting customer on whatever surface they asked from.
// The widget and the simulator have no push channel — their pages read the
// conversation — so there the message is the log row, and writing it is the delivery.
async function deliverToWaiter(flow, channel, contact, text) {
  const sessionKey = String(contact).includes("|") ? String(contact) : `${flow.id}|${contact}`;
  if (channel !== "widget" && channel !== "simulator") await sendToCustomer(flow, channel, contact, text);
  await store.logChatMessages(flow.id, sessionKey, channel, [["out", text]]);
}

const NODE_LIMIT = 150;
const STEP_KINDS = new Set(["say", "ask", "set", "api", "ai", "choice"]);
const STEP_LIMIT = 30;

// steps power user-made custom blocks — validate their shape wherever they arrive
const validateSteps = (steps) => {
  if (!Array.isArray(steps)) return "steps must be an array";
  if (steps.length > STEP_LIMIT) return `a custom block can have at most ${STEP_LIMIT} steps`;
  for (const s of steps) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return "every step must be an object";
    if (!STEP_KINDS.has(s.kind)) return "step kind must be say, ask, set, api, ai or choice";
    if (s.kind === "choice" && (!Array.isArray(s.options) || !s.options.length || s.options.length > 8))
      return "a choice step needs 1-8 options";
    if (s.kind === "api" && typeof s.url !== "string") return "an api step needs a url";
  }
  return null;
};

const validateFlow = (body, maxCatalogProducts = 3) => {
  if (!Array.isArray(body.nodes) || !Array.isArray(body.edges)) return "nodes and edges arrays required";
  if (body.nodes.length > NODE_LIMIT) return "too many blocks";
  if (body.edges.length > NODE_LIMIT * 8) return "too many connections";
  const ids = new Set();
  for (const n of body.nodes) {
    if (!n || typeof n.id !== "string" || typeof n.type !== "string") return "every block needs an id and a type";
    if (n.config !== undefined && (typeof n.config !== "object" || n.config === null || Array.isArray(n.config))) return "block config must be an object";
    if (n.type === "custom") {
      const err = validateSteps(n.config?.steps ?? []);
      if (err) return err;
    }
    if (n.type === "store_catalog") {
      const products = n.config?.products;
      if (!Array.isArray(products) || products.length < 1 || products.length > maxCatalogProducts)
        return `a Store Catalog needs 1-${maxCatalogProducts} products (maximum ${maxCatalogProducts} per block on your plan)`;
      for (const product of products) {
        if (!product || typeof product.name !== "string" || !product.name.trim())
          return "every Store Catalog product needs a name";
        if (product.price === "" || product.price === null || product.price === undefined || !Number.isFinite(Number(product.price)) || Number(product.price) < 0)
          return "every Store Catalog product needs a valid non-negative price";
        if (product.image && (typeof product.image !== "string" || !/^https:\/\//i.test(product.image)))
          return "product images must use a secure HTTPS URL";
        if (String(product.specifications || "").length > 1000 || String(product.description || "").length > 2000)
          return "product specifications or description is too long";
      }
    }
    if (ids.has(n.id)) return "duplicate block id";
    ids.add(n.id);
  }
  for (const e of body.edges) {
    if (!e || !ids.has(e.from) || !ids.has(e.to)) return "a connection references a missing block";
  }
  return null;
};

/* ------------------- Shopify integration ------------------- */
const shopify = require("./shopify");
app.get("/api/shopify/connect", auth.requireAuth, requirePlanFeature("Shopify integration"), wrap(shopify.begin));
app.get("/api/shopify/callback", wrap(shopify.callback));
app.get("/api/shopify/status", auth.requireAuth, requirePlanFeature("Shopify integration"), wrap(shopify.status));
app.post("/api/shopify/:shop/products/sync", auth.requireAuth, requirePlanFeature("Shopify integration"), wrap(shopify.syncProducts));
app.post("/api/shopify/:shop/webhooks/register", auth.requireAuth, requirePlanFeature("Shopify integration"), wrap(async (req, res) => res.json({ webhooks: await shopify.registerWebhooks(req.user.id, req.params.shop) })));
app.post("/api/shopify/webhook/:shop", wrap(shopify.webhook));
app.delete("/api/shopify/:shop", auth.requireAuth, requirePlanFeature("Shopify integration"), wrap(shopify.disconnect));

/* ------------------- Auth ------------------- */
app.post("/api/auth/signup", wrap(auth.signup));
app.post("/api/auth/login", wrap(auth.login));
app.post("/api/auth/logout", auth.requireAuth, wrap(auth.logout));
app.get("/api/auth/me", auth.requireAuth, wrap(auth.me));
app.post("/api/auth/delete-account", auth.requireAuth, wrap(auth.requestAccountDeletion));

/* ------------------- FlowBot platform billing (Razorpay Standard Checkout) ------------------- */
app.get("/api/billing/plans", auth.requireAuth, wrap(billing.listPlans));
app.get("/api/billing/current", auth.requireAuth, wrap(billing.currentSubscription));
app.post("/api/create-order", auth.requireAuth, wrap(billing.createOrder));
app.post("/api/verify-payment", auth.requireAuth, wrap(billing.verifyPayment));
app.post("/api/global-leads/credits/order", auth.requireAuth, wrap(billing.createLeadCreditOrder));
app.post("/api/global-leads/credits/verify", auth.requireAuth, wrap(billing.verifyLeadCreditPayment));

// Owner-only administration APIs (backend email allowlist, fail-closed).
app.use("/api/admin", adminPlugin.router);

// OAuth discovery + authorization routes, then the remote MCP resource.
app.use("/", mcpPlugin.oauthRouter);

// Legacy dedicated MCP token management remains available for existing users.
app.use("/api/mcp", auth.requireAuth, mcpPlugin.tokenRouter);
app.use("/mcp", mcpPlugin.router);

// everything under /api/flows requires a logged-in user
app.use("/api/flows", auth.requireAuth);

// a user can touch their own flows; pre-auth flows (no owner) stay reachable
// and are claimed by whoever saves them next
const owns = (f, req) => !f.userId || f.userId === req.user.id;

// Resolve active paid entitlements on the server for every protected feature.
async function planForUser(userId) {
  // The configured FlowBot owner gets a private Test Plan entitlement that mirrors
  // Starter. This is an account-scoped override; it does not activate test_1rs
  // globally or modify any customer's subscription.
  const owner = await store.pool.query("SELECT email FROM users WHERE id=$1 LIMIT 1", [userId]);
  if (adminPlugin.isOwnerEmail(owner.rows[0]?.email)) {
    const starter = await store.pool.query("SELECT id,name,limits,features FROM plans WHERE id='starter' LIMIT 1");
    if (starter.rows[0]) return { ...starter.rows[0], id: "test_1rs", name: "Test Plan" };
  }
  const { rows } = await store.pool.query(
    `SELECT p.id,p.name,p.limits,p.features
       FROM subscriptions s JOIN plans p ON p.id=s.plan_id
      WHERE s.user_id=$1 AND s.status='active' AND s.starts_at<=now() AND s.ends_at>now()
      ORDER BY s.created_at DESC LIMIT 1`,
    [userId]
  );
  if (rows[0]) return rows[0];
  const free = await store.pool.query("SELECT id,name,limits,features FROM plans WHERE id='free' LIMIT 1");
  return free.rows[0] || { id: "free", name: "Free", limits: { catalogProductsPerBlock: 3 }, features: [] };
}
// Account-wide Sarvam token balance. Never expose provider credentials or other accounts' usage.
app.get("/api/ai/usage", auth.requireAuth, wrap(async (req, res) => {
  const plan = await planForUser(req.user.id);
  const planId = String(plan?.id || "free").toLowerCase();
  if (!["starter", "test_1rs"].includes(planId)) {
    return res.json({ planId, applicable: false });
  }
  const usage = await store.getSarvamTokenUsage(req.user.id);
  res.json({ planId, applicable: true, ...usage });
}));

const planHas = (plan, feature) => {
  const features = Array.isArray(plan?.features) ? plan.features : [];
  const normalized = features.map((value) => String(value).toLowerCase());
  if (normalized.includes(feature.toLowerCase()) ||
      normalized.some((value) => value.startsWith(feature.toLowerCase() + " ("))) return true;
  if (normalized.includes("everything in starter")) {
    const starter = ["ai takeover", "ai shopping assistant", "shopify integration", "data tab", "bot code export"];
    return starter.includes(feature.toLowerCase());
  }
  return false;
};
function requirePlanFeature(feature) {
  return (req, res, next) => {
  planForUser(req.user.id).then((plan) => {
    if (!planHas(plan, feature)) return res.status(403).json({ error: feature + " is available on a paid FlowBot plan. Upgrade to continue.", code: "PLAN_FEATURE_REQUIRED" });
    req.flowbotPlan = plan;
    next();
  }).catch(next);
  };
}
const planFlowError = (nodes, plan) => {
  const features = [
    ["ai_takeover", "AI Takeover"],
    ["ai_shopping_assistant", "AI Shopping Assistant"],
    ["ai_employee", "AI Employee"],
    ["ai_employee_sarvam", "AI Employee"],
    ["ai_employee_pro", "AI Employee"],
    ["ai_sales_employee", "AI Employee"],
  ];
  for (const node of nodes || []) {
    const required = features.find(([type]) => node.type === type);
    if (required && !planHas(plan, required[1])) return required[1] === "AI Employee" ? "AI Employee is a premium feature (₹2,000 per employee/month), currently included in Starter." : required[1] + " requires a paid plan.";
    if (String(node.type || "").startsWith("shopify_") && !planHas(plan, "Shopify integration"))
      return "Shopify integration requires a paid FlowBot plan.";
  }
  return null;
};

/* ------------------- Custom feature blocks (Block Lab) ------------------- */
app.use("/api/blocks", auth.requireAuth);

const cleanBlock = (body) => ({
  name: String(body.name || "My block").slice(0, 40),
  icon: String(body.icon || "🧩").slice(0, 8),
  color: /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color : "#9BE8C0",
  descr: String(body.descr || "").slice(0, 120),
  steps: body.steps || [],
});

app.get("/api/blocks", wrap(async (req, res) => res.json(await store.listBlocks(req.user.id))));

app.post("/api/blocks", wrap(async (req, res) => {
  const b = cleanBlock(req.body);
  const err = validateSteps(b.steps);
  if (err) return res.status(400).json({ error: err });
  if (!b.steps.length) return res.status(400).json({ error: "add at least one step" });
  const saved = await store.upsertBlock({ id: crypto.randomBytes(6).toString("hex"), userId: req.user.id, ...b });
  res.status(201).json(saved);
}));

app.put("/api/blocks/:id", wrap(async (req, res) => {
  const existing = await store.getBlock(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: "not found" });
  const b = cleanBlock(req.body);
  const err = validateSteps(b.steps);
  if (err) return res.status(400).json({ error: err });
  if (!b.steps.length) return res.status(400).json({ error: "add at least one step" });
  const saved = await store.upsertBlock({ id: existing.id, userId: req.user.id, ...b });
  res.json(saved);
}));

app.delete("/api/blocks/:id", wrap(async (req, res) => {
  await store.removeBlock(req.params.id, req.user.id);
  res.json({ ok: true });
}));

/* ------------------- Flows CRUD ------------------- */
app.get("/api/flows", wrap(async (req, res) => res.json(await store.list(req.user.id))));

app.get("/api/flows/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  // never leak auth tokens back to the client
  const { twilio, meta, green, whapi: whapiCreds, wasender, payments: _payments, ...rest } = f; // payment keys never leave the server
  res.json({
    ...rest,
    twilio: twilio ? { sid: twilio.sid, number: twilio.number, hasToken: !!twilio.token } : null,
    meta: meta ? { phoneNumberId: meta.phoneNumberId, verifyToken: meta.verifyToken, hasToken: !!meta.accessToken } : null,
    green: green
      ? { idInstance: green.idInstance, apiUrl: green.apiUrl, hasToken: !!green.apiTokenInstance }
      : null,
    whapi: whapiCreds
      ? { apiUrl: whapiCreds.apiUrl, hasToken: !!whapiCreds.token }
      : null,
    wasender: wasender
      ? { apiUrl: wasender.apiUrl, hasToken: !!wasender.apiKey, hasWebhookSecret: !!wasender.webhookSecret }
      : null,
  });
}));

app.post("/api/flows", wrap(async (req, res) => {
  const plan = await planForUser(req.user.id);
  const err = validateFlow(req.body, Number(plan.limits?.catalogProductsPerBlock || 3));
  if (err) {
    const catalogLimit = String(err).startsWith("a Store Catalog needs ");
    return res.status(catalogLimit ? 403 : 400).json({
      error: err,
      ...(catalogLimit ? { code: "PLAN_LIMIT_REACHED" } : {}),
    });
  }
  const featureError = planFlowError(req.body.nodes, plan);
  if (featureError) return res.status(403).json({ error: featureError, code: "PLAN_FEATURE_REQUIRED" });
  const flow = await store.upsert({
    id: crypto.randomBytes(6).toString("hex"),
    name: (req.body.name || "Untitled bot").slice(0, 60),
    nodes: req.body.nodes,
    edges: req.body.edges,
    voiceInputEnabled: req.body.voiceInputEnabled === true,
    language: require("./system-messages").normalizeLanguage(req.body.language),
    active: false,
    userId: req.user.id,
  });
  res.status(201).json({ id: flow.id, name: flow.name });
}));

app.put("/api/flows/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const plan = await planForUser(req.user.id);
  const err = validateFlow(req.body, Number(plan.limits?.catalogProductsPerBlock || 3));
  if (err) {
    const catalogLimit = String(err).startsWith("a Store Catalog needs ");
    return res.status(catalogLimit ? 403 : 400).json({
      error: err,
      ...(catalogLimit ? { code: "PLAN_LIMIT_REACHED" } : {}),
    });
  }
  const featureError = planFlowError(req.body.nodes, plan);
  if (featureError) return res.status(403).json({ error: featureError, code: "PLAN_FEATURE_REQUIRED" });
  await store.upsert({ id: f.id, name: (req.body.name || f.name).slice(0, 60), nodes: req.body.nodes, edges: req.body.edges, voiceInputEnabled: typeof req.body.voiceInputEnabled === "boolean" ? req.body.voiceInputEnabled : undefined, language: req.body.language === undefined ? undefined : require("./system-messages").normalizeLanguage(req.body.language), userId: req.user.id });
  res.json({ ok: true });
}));

app.delete("/api/flows/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (f && !owns(f, req)) return res.status(404).json({ error: "not found" });
  await store.remove(req.params.id);
  res.json({ ok: true });
}));

/* ------------------- Activation ------------------- */
app.post("/api/flows/:id/activate", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  if (!f.nodes.some((n) => n.type === "welcome"))
    return res.status(400).json({ error: "flow needs a Welcome block before activation" });

  const b = req.body || {};
  if (b.provider === "meta") {
    // Meta WhatsApp Cloud API — free test number, no credit card
    if (!b.accessToken || !b.phoneNumberId)
      return res.status(400).json({ error: "accessToken and phoneNumberId are required" });
    const verifyToken = f.meta?.verifyToken || crypto.randomBytes(12).toString("hex");
    await store.upsert({
      id: f.id,
      provider: "meta",
      // Trim like the other providers do: credentials pasted from Meta's API Setup
      // page often carry surrounding whitespace, which Graph rejects at send time.
      meta: { accessToken: String(b.accessToken).trim(), phoneNumberId: String(b.phoneNumberId).trim(), verifyToken },
      voiceInputEnabled: b.voiceInputEnabled === true,
      active: true,
    });
    return res.json({ ok: true, provider: "meta", webhook: `/meta/webhook/${f.id}`, verifyToken });
  }

  if (b.provider === "green") {
    // Green API — hosted unofficial API, QR device pairing, REST send + webhook receive
    if (!b.idInstance || !b.apiTokenInstance)
      return res.status(400).json({ error: "idInstance and apiTokenInstance are required" });
    await store.upsert({
      id: f.id,
      provider: "green",
      green: {
        idInstance: String(b.idInstance).trim(),
        apiTokenInstance: b.apiTokenInstance,
        apiUrl: (b.apiUrl || greenApi.GREEN_API_BASE).replace(/\/+$/, ""),
      },
      voiceInputEnabled: b.voiceInputEnabled === true,
      active: true,
    });
    return res.json({ ok: true, provider: "green", webhook: `/green/webhook/${f.id}` });
  }

  if (b.provider === "whapi") {
    // Whapi.cloud — free sandbox, QR pairing, REST send + webhook receive
    if (!b.token) return res.status(400).json({ error: "token is required" });
    await store.upsert({
      id: f.id,
      provider: "whapi",
      whapi: {
        token: b.token,
        apiUrl: (b.apiUrl || whapi.WHAPI_API_BASE).replace(/\/+$/, ""),
      },
      voiceInputEnabled: b.voiceInputEnabled === true,
      active: true,
    });
    return res.json({ ok: true, provider: "whapi", webhook: `/whapi/webhook/${f.id}` });
  }

  if (b.provider === "whinta") {
    // Whinta (app.whinta.com) — WhatsApp CRM. REST send via /api/send + webhook receive.
    if (!b.token) return res.status(400).json({ error: "token is required" });
    await store.upsert({
      id: f.id,
      provider: "whinta",
      whinta: {
        token: b.token,
        apiUrl: (b.apiUrl || whintaApi.WHINTA_API_BASE).replace(/\/+$/, ""),
      },
      voiceInputEnabled: b.voiceInputEnabled === true,
      active: true,
    });
    return res.json({ ok: true, provider: "whinta", webhook: `/whinta/webhook/${f.id}` });
  }

  if (b.provider === "wasender") {
    // WasenderAPI (wasenderapi.com) — connect a WhatsApp session in their dashboard, then
    // paste its session API key here and point its Webhook URL at the returned webhook path.
    if (!b.apiKey) return res.status(400).json({ error: "apiKey is required" });
    await store.upsert({
      id: f.id,
      provider: "wasender",
      wasender: {
        apiKey: b.apiKey,
        apiUrl: (b.apiUrl || wasenderApi.WASENDER_API_BASE).replace(/\/+$/, ""),
        webhookSecret: b.webhookSecret || "",
      },
      voiceInputEnabled: b.voiceInputEnabled === true,
      active: true,
    });
    return res.json({ ok: true, provider: "wasender", webhook: `/wasender/webhook/${f.id}` });
  }

  // default: Twilio
  const { sid, token, number } = b;
  if (!sid || !token || !number) return res.status(400).json({ error: "sid, token and number are required" });
  await store.upsert({ id: f.id, provider: "twilio", twilio: { sid, token, number }, voiceInputEnabled: b.voiceInputEnabled === true, active: true });
  res.json({ ok: true, provider: "twilio", webhook: `/whatsapp/${f.id}` });
}));

app.post("/api/flows/:id/deactivate", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  await store.upsert({ id: f.id, active: false });
  res.json({ ok: true });
}));

/* ------------------- AI Builder assistant (BYOK — user's own key) ------------------- */
// Open to guests like the canvas itself: it only proxies the requester's own
// LLM key to their chosen provider and validates the generated flow. Nothing
// is stored; the bot runtime stays deterministic.
app.post("/api/assistant", auth.requireAuth, wrap(async (req, res) => {
  const b = req.body || {};
  if (!String(b.apiKey || "").trim()) return res.status(400).json({ error: "add your AI provider API key in the panel first" });
  if (!String(b.message || "").trim()) return res.status(400).json({ error: "describe the bot you want" });
  try {
    const result = await generateFlow(
      { provider: b.provider, apiKey: String(b.apiKey).trim(), model: b.model, baseUrl: b.baseUrl },
      String(b.message).slice(0, 2000),
      Array.isArray(b.history) ? b.history.slice(-8) : [],
      b.currentFlow
    );
    const err = validateFlow(result.flow);
    if (err) return res.status(422).json({ error: `generated flow was invalid (${err}) — try again` });
    res.json(result);
  } catch (e) {
    res.status(422).json({ error: e.message || "generation failed — try again" });
  }
}));

/* ------------------- Simulator (same engine as webhook) ------------------- */
app.post("/api/flows/:id/simulate", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const from = req.body.from || "simulator";
  if (req.body.reset) {
    await store.deleteChatSession(`${f.id}|${from}`);
    await store.deleteBotVariables(f.id, "simulator"); // fresh simulator run = fresh simulator row
  }
  if (req.body.message === undefined) return res.json({ replies: [] });
  const replies = await runBot(f, "simulator", from, req.body.message);
  res.json({ replies: simulatorReplies(replies) });
}));

// Simulator photos take the same path a WhatsApp photo takes — the Image Reader block
// and every AI Employee see an ordinary inbound image. The one difference is that the
// bytes are already here, so there is no provider media download to do.
app.post("/api/flows/:id/simulate-image",
  express.raw({ type: "image/*", limit: "8mb" }),
  wrap(async (req, res) => {
    const f = await store.get(req.params.id);
    if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
    // Type first: express.raw only parses image/*, so a PDF arrives with no body at all
    // and would otherwise be reported as "no bytes" — true, but not the actual mistake.
    const contentType = vision.normalizeMime(req.get("content-type"));
    if (!vision.SUPPORTED.has(contentType)) return res.status(400).json({ error: "Send a JPG, PNG or WebP image." });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "Send the image bytes as the request body." });
    const from = String(req.query.from || "simulator");
    // A caption is what the customer typed with the photo; empty is normal and fine.
    const caption = String(req.query.caption || "").slice(0, 500);
    const imageOutcome = {};
    const replies = await runBot(f, "simulator", from, caption, undefined, {
      image: { type: "image", buffer: req.body, mimeType: contentType, caption },
      imageOutcome,
    });
    res.json({ replies: simulatorReplies(replies), caption, imageRead: imageOutcome });
  }));

// Simulator voice notes use the same transcription + intent pipeline and account-wide
// quotas as real WhatsApp voice messages. The browser streams audio bytes, never API keys.
app.post("/api/flows/:id/simulate-voice",
  express.raw({ type: "audio/*", limit: "24mb" }),
  wrap(async (req, res) => {
    let stage = "loading flow";
    try {
      const f = await store.get(req.params.id);
      if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
      if (!f.voiceInputEnabled) return res.status(403).json({
        error: voiceTranscriptionErrorMessage({ code: "VOICE_DISABLED" }), code: "VOICE_DISABLED",
      });
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ error: "Record a voice message before sending." });
      const mimeType = String(req.headers["content-type"] || "audio/webm").split(";")[0].trim().toLowerCase();
      if (!/^audio\/(webm|ogg|opus|mp4|mpeg|wav|x-wav|m4a|aac|3gpp|flac)$/.test(mimeType))
        return res.status(415).json({ error: "This browser audio format is not supported. Try Chrome or Firefox." });
      const from = "simulator";
      const key = `${f.id}|${from}`;
      let allowance = { allowed: true, used: 0, limit: null, planId: "free" };
      if (f.userId) {
        stage = "checking voice usage quota";
        allowance = await store.consumeVoiceInput(f.userId, key, 2);
        if (!allowance.allowed) {
          const code = allowance.planId === "free" ? "VOICE_LIFETIME_LIMIT" : "VOICE_DAILY_LIMIT";
          const error = { code, used: allowance.used, limit: allowance.limit };
          return res.status(429).json({ error: voiceTranscriptionErrorMessage(error), code, used: allowance.used, limit: allowance.limit });
        }
      }
      stage = "loading conversation context";
      const session = await store.getChatSession(key).catch(() => null);
      const context = buildVoiceContext(f, session);
      stage = "transcribing audio with Sarvam";
      const transcript = await metaApi.transcribeBuffer(req.body, mimeType, context);
      stage = "processing voice intent and running the bot";
      const replies = await runBot(f, "simulator", from, transcript, "Simulator", { voiceInput: true });
      res.json({
        transcript,
        replies: simulatorReplies(replies),
        usage: { used: allowance.used, limit: allowance.limit, planId: allowance.planId },
      });
    } catch (error) {
      // Catch flow lookup, quota/database, transcription and intent errors so the browser
      // receives a useful safe message instead of the generic Express 500 response.
      console.error(`Simulator voice failed while ${stage}:`, error?.stack || error?.message || error);
      const message = /SARVAM_API_KEY.*missing|not configured/i.test(String(error?.message || ""))
        ? "Voice AI is not configured on the FlowBot server. Please contact support."
        : /Sarvam.*\(403\)|invalid_api_key|authentication/i.test(String(error?.message || ""))
          ? "FlowBot's voice AI authentication failed. Please contact support."
          : /Sarvam.*\(429\)|rate.?limit|quota/i.test(String(error?.message || ""))
            ? "Voice AI is temporarily rate-limited. Please try again later."
            : stage === "transcribing audio with Sarvam"
              ? (() => {
                  const detail = String(error?.message || "")
                    .replace(/^Sarvam transcription failed:\s*/i, "")
                    .replace(/(?:Bearer|token|api[_ -]?key)\s*[:=]?\s*\S+/ig, "[redacted]")
                    .slice(0, 220);
                  return detail
                    ? `Audio transcription failed: ${detail}`
                    : "Audio transcription failed. Please try a shorter recording or type your message.";
                })()
              : stage === "checking voice usage quota" || stage === "loading flow"
                ? "Unable to load this bot or check voice usage right now. Please refresh and try again."
                : "Voice processing failed. Please try again or type your message.";
      return res.status(502).json({ error: message, code: "VOICE_PROCESSING_FAILED", stage });
    }
  })
);

/* ------------------- Payments (bring-your-own gateway) -------------------
   Every owner connects their own Razorpay / Stripe account: keys + webhook secret are saved per bot
   (flows.payments, encrypted with PAYMENT_ENC_KEY) and the money goes straight to the owner's gateway.
   The platform is never the merchant and holds no gateway key of its own. */
const payBase = (req) =>
  (process.env.PUBLIC_BASE_URL || process.env.PUBLIC_URL || process.env.APP_URL ||
    `${String(req.headers["x-forwarded-proto"] || req.protocol).split(",")[0]}://${String(req.headers["x-forwarded-host"] || req.headers.host).split(",")[0]}`
  ).replace(/\/+$/, "");

const paySettingsView = async (f, req) => ({
  ...payments.publicView(f.id, f.payments, payBase(req)),
  recent: (await store.listPayments(f.id, 10)).map((p) => ({
    id: p.id, provider: p.provider, amount: p.amount, currency: p.currency, status: p.status,
    label: payments.amountLabel(p.amount, p.currency), contact: p.contact, test: p.is_test, createdAt: p.created_at, paidAt: p.paid_at,
  })),
});

app.get("/api/flows/:id/payments/settings", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  res.json(await paySettingsView(f, req));
}));

app.put("/api/flows/:id/payments/settings", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  let next;
  try { next = payments.mergeSettings(f.id, f.payments, req.body || {}); }
  catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  await store.setPayments(f.id, next);
  res.json(await paySettingsView({ ...f, payments: next }, req));
}));

app.delete("/api/flows/:id/payments/settings/:provider", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  if (!payments.PROVIDERS.includes(req.params.provider)) return res.status(400).json({ error: "unknown provider" });
  const next = payments.clearProvider(f.payments, req.params.provider);
  await store.setPayments(f.id, next);
  res.json(await paySettingsView({ ...f, payments: next }, req));
}));

// "Test connection": creates a real 1-unit payment link on the owner's gateway so a wrong key shows up now,
// and — once paid — proves the webhook is wired too (poll GET /payments/:pid).
app.post("/api/flows/:id/payments/test", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  if (!bucketAllowed(`paytest|${f.id}`, 10)) return res.status(429).json({ error: "Too many test links — wait a minute." });
  const provider = payments.PROVIDERS.includes(req.body?.provider) ? req.body.provider : f.payments?.provider || "razorpay";
  const r = await payments.createPayment(store, f, {
    provider, amount: "1", currency: req.body?.currency, description: "FlowBot test payment", test: true, expiryMinutes: 30,
  });
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json({ ok: true, paymentId: r.id, url: r.url, mode: r.mode, amountLabel: r.amountLabel });
}));

app.get("/api/flows/:id/payments/:pid", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const row = await store.getPayment(f.id, req.params.pid);
  if (!row) return res.status(404).json({ error: "payment not found" });
  res.json({ id: row.id, status: row.status, amount: row.amount, currency: row.currency, paidAt: row.paid_at });
}));

// Simulator only: the "Simulate paid / failed" buttons resolve the simulator's pending test payment.
app.post("/api/flows/:id/payments/simulate", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const from = req.body?.from || "simulator";
  const outcome = req.body?.outcome === "failed" ? "failed" : "paid";
  const row = await store.latestPendingPayment(f.id, `${f.id}|${from}`, "simulator");
  if (!row || !(await store.transitionPayment(f.id, row.id, outcome))) return res.status(409).json({ error: "No pending test payment in the simulator." });
  const replies = await runBot(f, "simulator", from, "", undefined, { payOutcome: outcome, payNodeId: row.node_id, payId: row.id });
  res.json({ replies: stripControl(replies) });
}));

const payPage = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="robots" content="noindex"><style>body{font-family:system-ui,sans-serif;background:#f4f8f5;color:#17301f;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;padding:24px;max-width:420px}</style></head><body><main>${body}</main></body></html>`;
// Stripe Checkout needs a return URL; the real confirmation arrives on WhatsApp via the webhook.
app.get("/payments/thanks", (req, res) =>
  res.type("html").send(req.query.cancelled
    ? payPage("Payment cancelled", "<h1>Payment cancelled</h1><p>No money was taken. Go back to WhatsApp to try again.</p>")
    : payPage("Thank you", "<h1>✅ Thank you!</h1><p>Your payment is being confirmed. Go back to WhatsApp — the chat continues automatically.</p>")));
app.get("/payments/simulated/:id", (_req, res) =>
  res.type("html").send(payPage("Test payment", "<h1>🧪 Test payment</h1><p>This is a simulator link — no real money moves. Go back to the FlowBot simulator and press <b>Simulate paid</b>.</p>")));

// Gateway webhook (raw body — registered before express.json at the top of this file).
// Verified with THIS bot's webhook secret; only this bot's own payments can be touched.
async function paymentWebhook(req, res) {
  await store.ready();
  const { flowId, provider } = req.params;
  if (!payments.PROVIDERS.includes(provider)) return res.sendStatus(404);
  const f = await store.get(flowId);
  if (!f) return res.sendStatus(404);
  const creds = payments.getCreds(f.id, f.payments, provider);
  if (!creds || !creds.webhookSecret) return res.status(400).json({ error: "webhook secret is not configured for this bot" });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const adapter = payments.adapters[provider];
  if (!adapter.verify(raw, req.headers, creds)) return res.status(400).json({ error: "invalid signature" });
  const evt = adapter.parse(raw, req.headers);
  if (!evt || !evt.ref || !evt.status) return res.sendStatus(200); // an event we don't act on
  // idempotency: gateways retry — a repeated event id is acknowledged and ignored
  if (!(await store.markPaymentEvent(f.id, provider, evt.eventId))) return res.sendStatus(200);
  try {
    const row = await store.getPaymentByRef(f.id, provider, evt.ref); // scoped to this bot
    if (!row) return res.sendStatus(200);
    if (evt.status === "paid") {
      const wrongAmount = evt.amountMinor != null && Number(evt.amountMinor) !== Number(row.amount);
      const wrongCurrency = evt.currency && String(evt.currency).toUpperCase() !== row.currency;
      if (wrongAmount || wrongCurrency) {
        console.error(`payment ${row.id}: webhook amount/currency mismatch — not marked paid`);
        return res.sendStatus(200);
      }
    }
    const moved = await store.transitionPayment(f.id, row.id, evt.status); // only pending → final, once
    if (!moved) return res.sendStatus(200);
    const resume = () => resumeAfterPayment(f, moved, payments.toOutcome(evt.status)).catch((e) => console.error("payment resume failed:", e.message));
    if (process.env.VERCEL) { await resume(); res.sendStatus(200); } // serverless freezes work after the response
    else { res.sendStatus(200); resume(); }
  } catch (e) {
    await store.unmarkPaymentEvent(f.id, provider, evt.eventId).catch(() => {}); // let the gateway retry
    throw e;
  }
}

// Continue the conversation of a customer who was waiting on this payment and push the reply to them.
async function resumeAfterPayment(f, row, outcome) {
  if (!row.session_key || !row.contact) return; // "Test connection" payments have no conversation
  const replies = await runBot(f, row.channel, row.contact, "", undefined, { payOutcome: outcome, payNodeId: row.node_id, payId: row.id });
  if (!replies.length || row.channel === "widget" || row.channel === "simulator") return; // widget polls for its own
  await deliverReplies((m) => sendToCustomer(f, row.channel, row.contact, m), replies, null, null,
    { botId: f.id, sessionKey: row.session_key, channel: row.channel });
}

/* ------------------- Code export ------------------- */
app.get("/api/flows/:id/code", auth.requireAuth, wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const plan = await planForUser(req.user.id);
  const fullCode = generateStandalone(f);
  if (!planHas(plan, "Bot code export")) {
    // Free users can inspect a useful partial preview, but the full source is never sent.
    const previewLength = Math.max(1, Math.floor(fullCode.length * 0.45));
    const preview = fullCode.slice(0, previewLength);
    const lastLineBreak = preview.lastIndexOf("\n");
    res.set("X-FlowBot-Code-Preview", "true");
    return res.type("text/plain").send(
      preview.slice(0, lastLineBreak > 0 ? lastLineBreak : preview.length) +
      "\n\n// Preview ends here. Upgrade to Starter or Scale to unlock the complete bot code."
    );
  }
  res.type("text/plain").send(fullCode);
}));

// full project (server.js + package.json + README + .env.example) as a ZIP
app.get("/api/flows/:id/code.zip", requirePlanFeature("Bot code export"), wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const safe = (f.name || "flowbot").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "flowbot";
  res.set("Content-Type", "application/zip");
  res.set("Content-Disposition", `attachment; filename="${safe}-bot.zip"`);
  res.send(buildZip(generateProject(f)));
}));

/* ------------------- Live Twilio webhook ------------------- */
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const twiml = (msgs) =>
  '<?xml version="1.0" encoding="UTF-8"?><Response>' +
  msgs.map((m) => `<Message>${esc(m)}</Message>`).join("") +
  "</Response>";

app.post("/whatsapp/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "twilio") return res.type("text/xml").send(twiml(["This bot is not active."]));
  const from = req.body.From || "unknown";
  const incomingText = req.body.ButtonText || req.body.Body || req.body.ButtonPayload || "";
  const hasAudio = Number(req.body.NumMedia || 0) > 0 && String(req.body.MediaContentType0 || "").startsWith("audio/");
  res.type("text/xml").send(twiml([]));
  (async () => {
    let text = incomingText;
    let isVoice = false;
    if (hasAudio) {
      try {
        text = await transcribeProviderAudio({
          audioUrl: req.body.MediaUrl0,
          mimeType: req.body.MediaContentType0 || "audio/ogg",
        }, "twilio", f.twilio, f);
        isVoice = true;
      } catch (error) {
        console.error("Twilio voice transcription failed:", error.message);
        await twilioApi.sendText(f.twilio, from, voiceTranscriptionErrorMessage(error));
        return;
      }
    }
    const replies = await runBot(f, "twilio", from, text, req.body.ProfileName, { voiceInput: isVoice });
    await deliverReplies(
      (msg, to = from) => twilioApi.sendText(f.twilio, to, msg),
      replies,
      null,
      (menu, to = from) => twilioApi.sendInteractiveMenu(f.twilio, to, menu),
      { botId: f.id, sessionKey: `${f.id}|${from}`, channel: "twilio" }
    );
  })().catch((e) => console.error("twilio inbound failed:", e.message));
}));

/* ------------------- Meta Cloud API webhook ------------------- */
// Verification handshake: Meta calls GET with hub.* params when you save the webhook URL
app.get("/meta/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && f?.meta?.verifyToken && token === f.meta.verifyToken) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
}));

// Incoming messages: parse payload, run the same engine, reply via Graph API
app.post("/meta/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "meta" || !f.meta) return res.sendStatus(200); // always 200 so Meta doesn't retry forever
  const incoming = metaApi.extractIncoming(req.body);
  if (!incoming) return res.sendStatus(200); // delivery/read status events — nothing to do
  res.sendStatus(200); // ack fast so the provider doesn't retry while we process
  const sendText = (msg, to = incoming.from) => metaApi.sendText(f.meta, to, msg);
  if (incoming.type === "audio") {
    (async () => {
      try {
        incoming.text = await transcribeProviderAudio(incoming, "meta", f.meta, f);
        incoming.isVoice = true;
        handleInbound(f, "meta", incoming,
          sendText,
          (spec) => metaApi.sendMedia(f.meta, incoming.from, spec),
          (menu, to = incoming.from) => metaApi.sendText(f.meta, to, `\u2063MENU:${JSON.stringify(menu)}`));
      } catch (error) {
        console.error("WhatsApp voice transcription failed:", error.message);
        await sendText(voiceTranscriptionErrorMessage(error));
      }
    })().catch((error) => console.error("WhatsApp voice processing failed:", error.message));
    return;
  }
  handleInbound(f, "meta", incoming,
    sendText,
    (spec) => metaApi.sendMedia(f.meta, incoming.from, spec),
    (menu, to = incoming.from) => metaApi.sendText(f.meta, to, `\u2063MENU:${JSON.stringify(menu)}`));
}));

/* ------------------- Green API webhook ------------------- */
// Incoming messages: parse payload, run the same engine, reply via Green API REST
app.post("/green/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "green" || !f.green) return res.sendStatus(200);
  const incoming = greenApi.extractIncoming(req.body);
  if (!incoming) return res.sendStatus(200);
  res.sendStatus(200); // ack fast so the provider doesn't retry while we process
  const sendText = (msg, to = incoming.from) => greenApi.sendText(f.green, to, msg);
  if (incoming.type === "audio") {
    (async () => {
      try {
        incoming.text = await transcribeProviderAudio(incoming, "green", f.green, f);
        incoming.isVoice = true;
        handleInbound(f, "green", incoming, sendText, null, (menu, to = incoming.from) => greenApi.sendInteractiveMenu(f.green, to, menu));
      } catch (error) {
        console.error("Green API voice transcription failed:", error.message);
        await sendText(voiceTranscriptionErrorMessage(error));
      }
    })().catch((error) => console.error("Green API voice processing failed:", error.message));
    return;
  }
  handleInbound(f, "green", incoming, sendText, null, (menu, to = incoming.from) => greenApi.sendInteractiveMenu(f.green, to, menu));
}));

/* ------------------- Whapi.cloud webhook ------------------- */
// Incoming messages: parse payload, run the same engine, reply via Whapi REST
app.post("/whapi/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "whapi" || !f.whapi) return res.sendStatus(200);
  const incoming = whapi.extractIncoming(req.body);
  if (!incoming) return res.sendStatus(200);
  res.sendStatus(200); // ack fast so the provider doesn't retry while we process
  const sendText = (msg, to = incoming.from) => whapi.sendText(f.whapi, to, msg);
  if (incoming.type === "audio") {
    (async () => {
      try {
        incoming.text = await transcribeProviderAudio(incoming, "whapi", f.whapi, f);
        incoming.isVoice = true;
        handleInbound(f, "whapi", incoming, sendText, null, (menu, to = incoming.from) => whapi.sendInteractiveMenu(f.whapi, to, menu));
      } catch (error) {
        console.error("Whapi voice transcription failed:", error.message);
        await sendText(voiceTranscriptionErrorMessage(error));
      }
    })().catch((error) => console.error("Whapi voice processing failed:", error.message));
    return;
  }
  handleInbound(f, "whapi", incoming, sendText, null, (menu, to = incoming.from) => whapi.sendInteractiveMenu(f.whapi, to, menu));
}));

/* ------------------- Whinta (app.whinta.com) webhook ------------------- */
// Demo helper: clear a bot's chat session so a fresh chat starts at Welcome.
// Incoming messages: parse Whinta's payload, run the same engine, reply via
// Whinta's POST /api/send. Whinta also posts Message.Sent/Status events — those
// are ignored by extractIncoming so the bot never talks to itself.
app.post("/whinta/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "whinta" || !f.whinta) return res.sendStatus(200);
  const incoming = whintaApi.extractIncoming(req.body);
  if (!incoming || (!incoming.text && !["audio", "image"].includes(incoming.type))) return res.sendStatus(200);
  res.sendStatus(200); // ack fast so the provider doesn't retry while we process
  if (incoming.type === "audio") {
    (async () => {
      try {
        incoming.text = await transcribeProviderAudio(incoming, "whinta", f.whinta, f);
        incoming.isVoice = true;
        handleInbound(f, "whinta", incoming,
          (msg, to = incoming.from) => whintaApi.sendText(f.whinta, to, msg),
          null,
          (menu, to = incoming.from) => whintaApi.sendText(f.whinta, to, `${menu.prompt}\n\n${menu.options.map((option, i) => `${i + 1}. ${option}`).join("\n")}\n\nReply with the option number.`));
      } catch (error) {
        console.error("Whinta voice transcription failed:", error.message);
        await whintaApi.sendText(f.whinta, incoming.from, voiceTranscriptionErrorMessage(error));
      }
    })().catch((error) => console.error("Whinta voice processing failed:", error.message));
    return;
  }
  handleInbound(f, "whinta", incoming,
    (msg, to = incoming.from) => whintaApi.sendText(f.whinta, to, msg),
    null,
    (menu, to = incoming.from) => whintaApi.sendText(f.whinta, to, `${menu.prompt}\n\n${menu.options.map((option, i) => `${i + 1}. ${option}`).join("\n")}\n\nReply with the option number.`));
}));

// Incoming messages: parse WasenderAPI's webhook payload, run the same engine, reply
// via its POST /api/send-message. Status/ack events are ignored by extractIncoming so
// the bot never talks to itself; a Webhook Secret (if the user set one) is checked here.
app.post("/wasender/webhook/:id", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !f.active || f.provider !== "wasender" || !f.wasender) return res.sendStatus(200);
  if (!wasenderApi.verifySignature(req.get("X-Webhook-Signature"), f.wasender.webhookSecret)) return res.sendStatus(401);
  const incoming = wasenderApi.extractIncoming(req.body);
  // A photo with no caption carries no text and is still a message worth answering.
  if (!incoming || (!incoming.text && !["audio", "image"].includes(incoming.type))) return res.sendStatus(200);
  res.sendStatus(200); // ack fast so the provider doesn't retry while we process
  handleInbound(f, "wasender", incoming,
    (msg, to = incoming.from) => wasenderApi.sendText(f.wasender, to, msg),
    null, null);
}));

/* ------------------- Collected data table: owner view + login-gated share link ------------------- */
const dataPayload = (rows, nodes) => {
  const shown = (vars) => Object.fromEntries(Object.entries(vars || {}).filter(([k]) => !isInternalVar(k)));
  return {
    // only the variables the owner set up in the flow, in canvas order (shown even before anyone answered)
    columns: orderColumns(nodes),
    rows: rows.map((r) => ({
      name: displayName(r.name, r.vars), // typed into the bot, else the WhatsApp profile name
      phone: r.phone, // "simulator" for simulator runs, null for website-widget visitors
      channel: r.channel,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      vars: shown(r.vars),
    })),
  };
};

app.get("/api/flows/:id/data", requirePlanFeature("Data Tab"), wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const plan = await planForUser(req.user.id);
  const rowLimit = plan.id === "free" ? 4 : 500;
  res.json({ ...dataPayload(await store.listBotVariables(f.id, rowLimit), f.nodes), shareKey: f.dataShareKey || null,
    dataLimit: plan.id === "free" ? 4 : null });
}));

// AI Employee dynamic memory: owner-only settings, records and immutable edit history.
function aiEmployeeNode(flow,nodeId) {
  return (flow.nodes || []).find(n => String(n.id)===String(nodeId) && ["ai_employee","ai_employee_sarvam","ai_employee_pro","ai_sales_employee"].includes(n.type));
}
app.get("/api/flows/:id/ai-employee/:nodeId/settings", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  res.json(await store.getAiEmployeeSettings(f.id,req.params.nodeId));
}));
app.put("/api/flows/:id/ai-employee/:nodeId/settings", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  const saved=await store.setAiEmployeeSettings(f.id,req.params.nodeId,req.body||{},
    employeeTypes.isProEmployee(aiEmployeeNode(f,req.params.nodeId)?.type));
  res.json(saved);
}));
app.get("/api/flows/:id/ai-employee/:nodeId/records", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  res.json({records:await store.listAiEmployeeRecords(f.id,req.params.nodeId,200)});
}));
app.get("/api/flows/:id/ai-employee/:nodeId/records/:recordId/history", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  res.json({history:await store.getAiEmployeeRecordHistory(f.id,req.params.nodeId,req.params.recordId)});
}));

// --- AI Employee Pro: daily updates and the learned record shape -------------
// Pro-only by design: an original block has no place to show these and no code that
// reads them, so the route behaves as if the block does not exist.
const proEmployeeNode=(flow,nodeId)=>{
  const node=aiEmployeeNode(flow,nodeId);
  return employeeTypes.isProEmployee(node?.type)?node:null;
};
// --- Product library ---------------------------------------------------------
// One list per workspace, imported into Store Catalog blocks. The cap is on the
// library, not on any one block: a plan is a limit on how much you can sell through
// FlowBot, not on how you arrange it across bots.
// --- What the bot says on its own behalf -------------------------------------
// Editable per bot so a Hindi flow does not switch to English at its error messages.
app.get("/api/flows/:id/system-messages", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const sys = require("./system-messages");
  const language = sys.normalizeLanguage(f.language);
  const base = sys.baseFor(language);
  res.json({
    defaults: sys.DEFAULTS, base, groups: sys.GROUPS, hints: sys.HINTS,
    languages: sys.LANGUAGES, language,
    overrides: sys.sanitize(f.systemMessages, base), maxLength: sys.MAX_LENGTH,
  });
}));

app.put("/api/flows/:id/system-messages", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const sys = require("./system-messages");
  // The language is the bot's base wording; overrides sit on top of it, so changing
  // one never wipes the other.
  const language = req.body?.language === undefined ? sys.normalizeLanguage(f.language) : sys.normalizeLanguage(req.body.language);
  const base = sys.baseFor(language);
  const overrides = req.body?.overrides === undefined
    ? sys.sanitize(f.systemMessages, base)
    : sys.sanitize(req.body.overrides, base);
  const saved = await store.upsert({ id: f.id, language, systemMessages: overrides });
  res.json({ language: sys.normalizeLanguage(saved.language), overrides: sys.sanitize(saved.systemMessages, base) });
}));

app.use("/api/bookings", auth.requireAuth);
const BOOKING_STATUSES = ["confirmed", "completed", "cancelled", "no_show"];

// The bookings calendar: one month at a time, across every bot the owner has.
app.get("/api/bookings", wrap(async (req, res) => {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (!iso.test(from) || !iso.test(to)) return res.status(400).json({ error: "from and to must be YYYY-MM-DD dates." });
  if (to < from) return res.status(400).json({ error: "to must not be before from." });
  const bookings = await store.listBookingsForOwner(req.user.id, from, to);
  res.json({ bookings, statuses: BOOKING_STATUSES });
}));

app.patch("/api/bookings/:bookingId", wrap(async (req, res) => {
  const status = String(req.body?.status || "");
  if (!BOOKING_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${BOOKING_STATUSES.join(", ")}.` });
  }
  const updated = await store.setBookingStatusForOwner(req.user.id, req.params.bookingId, status);
  if (!updated) return res.status(404).json({ error: "Booking not found." });
  res.json({ booking: updated });
}));

app.use("/api/catalog", auth.requireAuth);
const { productLibraryCap } = require("./plan-limits");

app.get("/api/catalog/products", wrap(async (req, res) => {
  const [products, plan] = await Promise.all([
    store.listCatalogProducts(req.user.id),
    planForUser(req.user.id),
  ]);
  res.json({ products, limit: productLibraryCap(plan), planId: plan?.id || "free" });
}));

app.post("/api/catalog/products", wrap(async (req, res) => {
  const plan = await planForUser(req.user.id);
  const cap = productLibraryCap(plan);
  const used = await store.countCatalogProducts(req.user.id);
  if (used >= cap) {
    return res.status(403).json({
      error: `Your plan holds ${cap} products. Upgrade to add more, or remove one you no longer sell.`,
      code: "PRODUCT_LIMIT_REACHED", limit: cap, used,
    });
  }
  try {
    const product = await store.saveCatalogProduct(req.user.id, req.body || {});
    res.status(201).json({ product, limit: cap, used: used + 1 });
  } catch (error) {
    if (error.message === "product_name_required") return res.status(400).json({ error: "Every product needs a name." });
    throw error;
  }
}));

app.put("/api/catalog/products/:productId", wrap(async (req, res) => {
  try {
    const product = await store.saveCatalogProduct(req.user.id, req.body || {}, req.params.productId);
    res.json({ product });
  } catch (error) {
    if (error.message === "product_name_required") return res.status(400).json({ error: "Every product needs a name." });
    if (error.message === "product_not_found") return res.status(404).json({ error: "Product not found." });
    throw error;
  }
}));

app.delete("/api/catalog/products/:productId", wrap(async (req, res) => {
  const removed = await store.deleteCatalogProduct(req.user.id, req.params.productId);
  if (!removed) return res.status(404).json({ error: "Product not found." });
  res.json({ ok: true });
}));

app.get("/api/flows/:id/ai-employee/:nodeId/updates", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !proEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee Pro not found"});
  const [updates,fields]=await Promise.all([
    store.listAiEmployeeDailyUpdates(f.id,req.params.nodeId,{liveOnly:false,limit:30}),
    store.listAiEmployeeRecordFields(f.id,req.params.nodeId,40),
  ]);
  res.json({updates,fields});
}));
app.post("/api/flows/:id/ai-employee/:nodeId/updates", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !proEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee Pro not found"});
  const body=String(req.body?.body||"").trim();
  if(!body) return res.status(400).json({error:"Write the update first."});
  if(body.length>600) return res.status(400).json({error:"Keep an update under 600 characters."});
  // hours 0 pins it until removed; the default expires it a day later.
  const hours=req.body?.hours==null?24:Number(req.body.hours);
  if(!Number.isFinite(hours) || hours<0 || hours>720) return res.status(400).json({error:"Hours must be between 0 and 720."});
  const update=await store.addAiEmployeeDailyUpdate(f.id,req.params.nodeId,body,{source:"dashboard",hours});
  res.status(201).json({update});
}));
app.delete("/api/flows/:id/ai-employee/:nodeId/updates/:updateId", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !proEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee Pro not found"});
  const removed=await store.deleteAiEmployeeDailyUpdate(f.id,req.params.nodeId,req.params.updateId);
  if(!removed) return res.status(404).json({error:"Update not found"});
  res.json({ok:true});
}));

app.get("/api/flows/:id/ai-employee/:nodeId/learning", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  const [questions,knowledge]=await Promise.all([
    store.listAiEmployeeLearningQuestions(f.id,req.params.nodeId),
    store.listAiEmployeeVerifiedKnowledge(f.id,req.params.nodeId),
  ]);
  res.json({questions,knowledge});
}));
app.post("/api/flows/:id/ai-employee/:nodeId/learning/:questionId/approve", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  if(!/^\d+$/.test(String(req.params.questionId))) return res.status(400).json({error:"Invalid question ID"});
  const answer=String(req.body?.answer||"").trim();
  if(!answer || answer.length>6000) return res.status(400).json({error:"Write an approved answer (up to 6,000 characters)."});
  try {
    const knowledge=await store.approveAiEmployeeLearningQuestion(f.id,req.params.nodeId,req.params.questionId,answer);
    // Approving here is the same promise as answering over WhatsApp: the customers who
    // were told "I'm checking with the team" get their answer.
    const delivered=await deliverLearningAnswer(f,{id:req.params.questionId,question:knowledge?.question||""},answer);
    res.json({knowledge,delivered});
  } catch(error) {
    if(["learning_question_not_found","learning_question_not_open"].includes(error.message))
      return res.status(error.message==="learning_question_not_found"?404:409).json({error:error.message});
    throw error;
  }
}));
app.put("/api/flows/:id/ai-employee/:nodeId/learning/knowledge/:knowledgeId", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  if(!/^\d+$/.test(String(req.params.knowledgeId))) return res.status(400).json({error:"Invalid knowledge ID"});
  const answer=String(req.body?.answer||"").trim();
  if(!answer || answer.length>6000) return res.status(400).json({error:"Write an answer (up to 6,000 characters)."});
  try { res.json({knowledge:await store.updateAiEmployeeVerifiedKnowledge(f.id,req.params.nodeId,req.params.knowledgeId,answer)}); }
  catch(error) { if(error.message==="verified_knowledge_not_found") return res.status(404).json({error:error.message}); throw error; }
}));
app.post("/api/flows/:id/ai-employee/:nodeId/learning/knowledge/:knowledgeId/retire", wrap(async (req,res) => {
  const f=await store.get(req.params.id);
  if(!f || !owns(f,req) || !aiEmployeeNode(f,req.params.nodeId)) return res.status(404).json({error:"AI Employee not found"});
  if(!/^\d+$/.test(String(req.params.knowledgeId))) return res.status(400).json({error:"Invalid knowledge ID"});
  const retired=await store.retireAiEmployeeVerifiedKnowledge(f.id,req.params.nodeId,req.params.knowledgeId);
  res.json({retired});
}));



// {enabled:true} turns the link on (keeps the key), {enabled:true, regenerate:true} rotates it
// (old link stops working), {enabled:false} turns it off.
app.post("/api/flows/:id/data/share", requirePlanFeature("Data Tab"), wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const b = req.body || {};
  if (b.enabled === false) return res.json({ shareKey: await store.setDataShareKey(f.id, null) });
  const key = b.regenerate || !f.dataShareKey ? crypto.randomBytes(12).toString("base64url") : f.dataShareKey;
  res.json({ shareKey: await store.setDataShareKey(f.id, key) });
}));

// Anyone with the link can read the table, but only after logging in (any FlowBot account).
app.get("/api/data/:key", auth.requireAuth, wrap(async (req, res) => {
  const key = String(req.params.key || "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return res.status(404).json({ error: "not found" });
  const bot = await store.getByDataShareKey(key);
  if (!bot) return res.status(404).json({ error: "this data link is not available — the owner may have turned it off" });
  const ownerFlow = await store.get(bot.id);
  const ownerPlan = ownerFlow?.userId ? await planForUser(ownerFlow.userId) : null;
  const rowLimit = ownerPlan?.id === "free" ? 4 : 500;
  res.json({ botName: bot.name, readOnly: true, ...dataPayload(await store.listBotVariables(bot.id, rowLimit), bot.nodes),
    dataLimit: ownerPlan?.id === "free" ? 4 : null });
}));

/* ------------------- Public bot surfaces: widget embed, chat page, share page ------------------- */
const widgetPages = require("./widget");
const { CANONICAL } = require("./seo");

// enable/disable the public surfaces; the key is generated once and reused
app.post("/api/flows/:id/publish", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const b = req.body || {};
  const saved = await store.setPublic(f.id, {
    publicKey: f.publicKey || crypto.randomBytes(9).toString("base64url"),
    widgetEnabled: typeof b.widget === "boolean" ? b.widget : undefined,
    shareEnabled: typeof b.share === "boolean" ? b.share : undefined,
  });
  res.json({ publicKey: saved.publicKey, widgetEnabled: saved.widgetEnabled, shareEnabled: saved.shareEnabled });
}));

// owner analytics: last-30-day totals, daily series, channel breakdown
app.get("/api/flows/:id/analytics", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  res.json(await store.analytics(f.id, 30));
}));

// funnel overlay: how many conversations reached each block (last 30 days)
app.get("/api/flows/:id/funnel", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  res.json(await store.funnel(f.id, 30));
}));

// session replay: the ordered trail of blocks one conversation walked through
app.get("/api/flows/:id/replay", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const key = String(req.query.key || "");
  if (!key.startsWith(`${f.id}|`)) return res.status(400).json({ error: "invalid conversation key" });
  res.json({ trail: await store.nodeTrail(f.id, key) });
}));

/* ------------------- Time Machine: test a draft against real past conversations -------------------
   Replays the inbound messages of recent REAL conversations through both the saved
   flow (baseline) and the draft on the canvas — fully dry-run (no HTTP/email/AI side
   effects, nothing is sent to anyone) — then reports which conversations would
   behave differently. Deterministic engine ⇒ identical input always gives identical
   output, so any diff is caused by the draft edit alone. */
async function replayThrough(flow, inbound) {
  const session = { state: null, vars: {} };
  const replies = [];
  for (const text of inbound) {
    const rs = await handleMessage(flow, text, session, null, true); // dryRun
    replies.push(stripControl(rs).join("\n"));
  }
  return replies;
}

app.post("/api/flows/:id/timemachine", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const plan = await planForUser(req.user.id);
  const err = validateFlow(req.body || {}, Number(plan.limits?.catalogProductsPerBlock || 3));
  if (err) {
    const catalogLimit = String(err).startsWith("a Store Catalog needs ");
    return res.status(catalogLimit ? 403 : 400).json({
      error: err,
      ...(catalogLimit ? { code: "PLAN_LIMIT_REACHED" } : {}),
    });
  }
  const featureError = planFlowError(req.body.nodes, plan);
  if (featureError) return res.status(403).json({ error: featureError, code: "PLAN_FEATURE_REQUIRED" });
  const draft = { nodes: req.body.nodes, edges: req.body.edges };
  const baseline = { nodes: f.nodes, edges: f.edges };
  const threads = await store.recentThreads(f.id, 20);
  const results = [];
  for (const [key, msgs] of threads) {
    const inbound = msgs.filter((m) => m.direction === "in").map((m) => m.body).slice(0, 30);
    if (!inbound.length) continue;
    const before = await replayThrough(baseline, inbound);
    const after = await replayThrough(draft, inbound);
    let diffAt = -1;
    for (let i = 0; i < inbound.length; i++) {
      if ((before[i] || "") !== (after[i] || "")) { diffAt = i; break; }
    }
    const fallbacks = (arr) => arr.join("\n").split("Sorry, I didn't catch that").length - 1;
    results.push({
      key,
      turns: inbound.length,
      same: diffAt < 0,
      // the draft trips this customer up more often than the live flow did
      stuckMore: fallbacks(after) > fallbacks(before),
      firstDiff: diffAt < 0 ? null : {
        turn: diffAt + 1,
        customerSaid: inbound[diffAt].slice(0, 200),
        before: (before[diffAt] || "(no reply)").slice(0, 500),
        after: (after[diffAt] || "(no reply)").slice(0, 500),
      },
    });
  }
  res.json({
    total: results.length,
    same: results.filter((r) => r.same).length,
    changed: results.filter((r) => !r.same),
  });
}));

/* ------------------- Chaos Test: 100 simulated messy customers -------------------
   Hammers the DRAFT on the canvas (no save needed) with typos, emoji, blank
   messages, out-of-range numbers and wrong formats, then reports where customers
   get stuck. Dry-run engine ⇒ no HTTP/email/AI ever fires; seeded PRNG ⇒ the
   same canvas always yields the same report. Open to guests like the canvas
   itself — the workload is fixed server-side and validateFlow caps flow size. */
app.post("/api/chaos", auth.requireAuth, wrap(async (req, res) => {
  const err = validateFlow(req.body || {});
  if (err) {
    const catalogLimit = String(err).startsWith("a Store Catalog needs ");
    return res.status(catalogLimit ? 403 : 400).json({
      error: err,
      ...(catalogLimit ? { code: "PLAN_LIMIT_REACHED" } : {}),
    });
  }
  if (!req.body.nodes.some((n) => n.type === "welcome"))
    return res.status(400).json({ error: "Add a Welcome block first — chaos customers need an entry point." });
  res.json(await runChaos({ nodes: req.body.nodes, edges: req.body.edges }));
}));

/* ------------------- Live inbox: history + human takeover ------------------- */
app.get("/api/flows/:id/inbox", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  res.json({ conversations: await store.inboxList(f.id) });
}));

app.get("/api/flows/:id/inbox/thread", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const key = String(req.query.key || "");
  if (!key.startsWith(`${f.id}|`)) return res.status(400).json({ error: "invalid conversation key" });
  res.json(await store.inboxThread(f.id, key));
}));

// toggle takeover: on = bot goes silent for this conversation, off = bot resumes
app.post("/api/flows/:id/inbox/agent", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const key = String(req.body.key || "");
  if (!key.startsWith(`${f.id}|`)) return res.status(400).json({ error: "invalid conversation key" });
  const data = await store.setAgentMode(key, f.id, !!req.body.on);
  res.json({ agentMode: data.agentMode === true });
}));

// owner replies by hand; takeover switches on automatically so the bot
// doesn't talk over the human
app.post("/api/flows/:id/inbox/send", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const key = String(req.body.key || "");
  const message = String(req.body.message || "").trim().slice(0, 1500);
  if (!key.startsWith(`${f.id}|`)) return res.status(400).json({ error: "invalid conversation key" });
  if (!message) return res.status(400).json({ error: "message is required" });
  const thread = await store.inboxThread(f.id, key, 1);
  const channel = thread.channel;
  if (!channel) return res.status(400).json({ error: "conversation has no messages yet" });
  const to = key.slice(f.id.length + 1);
  try {
    await sendToCustomer(f, channel, to, message);
  } catch (e) {
    return res.status(502).json({ error: `send failed: ${e.message}` });
  }
  await store.setAgentMode(key, f.id, true);
  await store.logChatMessages(f.id, key, channel, [["agent", message]]);
  res.json({ ok: true, agentMode: true });
}));

/* ------------------- Broadcasts ------------------- */
// reachable contacts = everyone who messaged on the bot's current provider;
// widget visitors can't be pushed to, so they're never included
app.get("/api/flows/:id/broadcasts", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const channel = f.active ? f.provider : null;
  const contacts = channel ? (await store.broadcastContacts(f.id, channel)).length : 0;
  res.json({ channel, active: !!f.active, contacts, broadcasts: await store.listBroadcasts(f.id) });
}));

app.post("/api/flows/:id/broadcasts", wrap(async (req, res) => {
  const f = await store.get(req.params.id);
  if (!f || !owns(f, req)) return res.status(404).json({ error: "not found" });
  const message = String(req.body.message || "").trim().slice(0, 1500);
  if (!message) return res.status(400).json({ error: "message is required" });
  if (!f.active) return res.status(400).json({ error: "activate your bot on a WhatsApp provider first" });
  const contacts = await store.broadcastContacts(f.id, f.provider);
  if (!contacts.length) return res.status(400).json({ error: "no contacts yet — people who message your bot become reachable" });
  const b = await store.createBroadcast({ id: crypto.randomBytes(6).toString("hex"), botId: f.id, message, total: contacts.length, recipients: contacts });
  // Start sending right away instead of waiting for the next timer/cron tick. On a persistent host
  // this runs in the background; on serverless the work must finish before we respond, so it is
  // time-boxed and the remainder is picked up by the next cron hit.
  if (process.env.VERCEL) await processBroadcasts(25000).catch((e) => console.error("broadcast kick failed:", e.message));
  else processBroadcasts().catch((e) => console.error("broadcast kick failed:", e.message));
  res.status(201).json(b);
}));

// scheduler: pick up queued broadcasts and send with a gentle pace so
// provider rate limits stay comfortable. Resumable: progress is saved as it goes, and if the
// time budget runs out (serverless) the broadcast goes back to 'queued' to continue next run.
let broadcastsRunning = false;
async function processBroadcasts(budgetMs = process.env.VERCEL ? 45000 : Infinity) {
  if (broadcastsRunning) return; // one drain per process at a time
  broadcastsRunning = true;
  const startedAt = Date.now();
  const CHUNK = 5; // send a few in parallel, then pause
  try {
    const due = await store.claimDueBroadcasts();
    for (const b of due) {
      let sent = b.sent_count || 0, failed = b.fail_count || 0, processed = b.processed || 0, lastError = null;
      try {
        const f = await store.get(b.bot_id);
        if (!f || !f.active) throw new Error("bot inactive");
        const contacts = Array.isArray(b.recipients) && b.recipients.length ? b.recipients : await store.broadcastContacts(f.id, f.provider);
        while (processed < contacts.length) {
          if (Date.now() - startedAt > budgetMs) break;
          const chunk = contacts.slice(processed, processed + CHUNK);
          const results = await Promise.allSettled(chunk.map((to) => sendToCustomer(f, f.provider, to, b.message)));
          results.forEach((r, i) => {
            if (r.status === "fulfilled") {
              sent++;
              store.logChatMessages(f.id, `${f.id}|${chunk[i]}`, f.provider, [["agent", b.message]]).catch(() => {});
            } else {
              failed++;
              lastError = String(r.reason?.message || r.reason).slice(0, 300);
              console.error(`broadcast ${b.id} send to ${chunk[i]} failed:`, lastError);
            }
          });
          processed += chunk.length;
          await store.progressBroadcast(b.id, { processed, sent, failed, error: lastError });
          await new Promise((r) => setTimeout(r, 300));
        }
        const finished = processed >= contacts.length;
        await store.finishBroadcast(b.id, {
          status: finished ? (failed && !sent ? "failed" : "done") : "queued",
          sent, failed, processed, error: lastError,
        });
      } catch (e) {
        console.error(`broadcast ${b.id} failed:`, e.message);
        await store.finishBroadcast(b.id, { status: "failed", sent, failed, processed, error: e.message.slice(0, 300) }).catch(() => {});
      }
    }
  } finally {
    broadcastsRunning = false;
  }
}
// A persistent host drains the broadcast queue on a 15s timer. Serverless has
// no background timer, so on Vercel this same work is triggered by a cron hit
// to /api/cron/broadcasts (configured in vercel.json).
if (!process.env.VERCEL) {
  setInterval(() => processBroadcasts().catch((e) => console.error("broadcast tick failed:", e.message)), 15000).unref();
}

// Appointment reminders for AI Employee bookings. This rides the broadcast cron rather
// than adding a schedule of its own, so an existing FlowBot install gains reminders
// without touching whatever scheduler is already hitting /api/cron/broadcasts.
//
// Opt-in per block: bookingReminderMinutes in the block's settings is how far ahead to
// remind. Absent or 0 means the owner has not asked for reminders, and nothing is sent.
// An escalation the owner never answers used to leave the customer waiting forever,
// having been told the team would come back to them. After the block's configured
// window the employee goes back and says plainly that it still has no answer, and the
// owner gets a second ping naming what the silence cost. Set the window to 0 to let a
// question wait indefinitely instead.
let staleEscalationsRunning = false;
async function closeStaleLearningEscalations() {
  if (staleEscalationsRunning) return { timedOut: 0 };
  staleEscalationsRunning = true;
  let timedOut = 0;
  try {
    // Sweep everything older than an hour, then each block's own window decides.
    const stale = await store.listStaleAiEmployeeLearningWaiters(1, 50);
    for (const row of stale) {
      const settings = await store.getAiEmployeeSettings(row.bot_id, row.node_id).catch(() => null);
      const hours = Number(settings?.learningFollowUpHours ?? 24);
      if (!Number.isFinite(hours) || hours <= 0) continue;
      const waitedHours = (Date.now() - new Date(row.oldest_waiting).getTime()) / 3600000;
      if (waitedHours < hours) continue;

      const flow = await store.get(row.bot_id).catch(() => null);
      if (!flow || !flow.active) continue;
      if (!employeeTypes.isProEmployee((flow.nodes || []).find((n) => String(n.id) === String(row.node_id))?.type)) continue;
      // Claim first: these customers get one honest message, never a repeat every minute.
      // The cutoff keeps someone who asked moments ago out of this sweep — their own
      // wait has not run out yet.
      const waiters = await store.claimAiEmployeeLearningWaiters(row.question_id, hours).catch(() => []);
      if (!waiters.length) continue;
      const text = learning.customerNoAnswerYet(row.question);
      for (const waiter of waiters) {
        const channel = waiter.channel || ownerPushChannel(flow);
        try {
          await deliverToWaiter(flow, channel, waiter.contact, text);
          timedOut += 1;
        } catch (e) { console.error(`escalation timeout to ${waiter.contact} failed:`, e.message); }
      }
      await notifyAiEmployeeOwners(flow, row.node_id,
        learning.ownerStaleAlert(row.question, row.question_id, Math.round(hours), waiters.length)
      ).catch((e) => console.error("stale escalation owner alert failed:", e.message));
    }
  } catch (e) {
    console.error("stale escalation sweep failed:", e.message);
  } finally {
    staleEscalationsRunning = false;
  }
  return { timedOut };
}

let bookingRemindersRunning = false;
async function sendDueBookingReminders() {
  if (bookingRemindersRunning) return { reminded: 0 };
  bookingRemindersRunning = true;
  let reminded = 0;
  try {
    // One wide sweep, then each block's own lead time decides — a block set to remind
    // 2 hours ahead must not fire on a booking a different block wants flagged a day out.
    const due = await store.listDueAiEmployeeBookingReminders(1440, 100);
    for (const booking of due) {
      const settings = await store.getAiEmployeeSettings(booking.bot_id, booking.node_id).catch(() => null);
      const lead = Number(settings?.bookingReminderMinutes || 0);
      if (!Number.isFinite(lead) || lead <= 0) continue;
      const minutesAway = (new Date(booking.starts_at_effective).getTime() - Date.now()) / 60000;
      if (minutesAway > lead) continue;

      const flow = await store.get(booking.bot_id).catch(() => null);
      if (!flow || !flow.active) continue;
      // Bookings predating the Pro block, or taken by a plain AI Employee, are left
      // alone: reminders are something the owner opted into by choosing Pro.
      if (!employeeTypes.isProEmployee((flow.nodes || []).find((n) => String(n.id) === String(booking.node_id))?.type)) continue;
      const to = String(booking.customer_phone || booking.contact || "").trim();
      if (!to) continue;
      // Mark first: a reminder that was sent but not marked would repeat every minute,
      // which is far worse for the customer than one that is marked but never arrives.
      if (!(await store.markAiEmployeeBookingReminded(booking.id).catch(() => false))) continue;
      const channel = ownerPushChannel(flow);
      const text = learning.bookingReminder(booking, flow.name || "");
      try {
        await sendToCustomer(flow, channel, to, text);
        reminded += 1;
        store.logChatMessages(flow.id, `${flow.id}|${to}`, channel, [["out", text]]).catch(() => {});
      } catch (e) { console.error(`booking reminder for ${booking.id} failed:`, e.message); }
    }
  } catch (e) {
    // The bookings table is created lazily by the booking router, so an install that has
    // never used the scheduler simply has nothing to remind about.
    if (!/relation .* does not exist/i.test(e.message)) console.error("booking reminders failed:", e.message);
  } finally {
    bookingRemindersRunning = false;
  }
  return { reminded };
}
if (!process.env.VERCEL) {
  setInterval(() => sendDueBookingReminders().catch((e) => console.error("reminder tick failed:", e.message)), 60000).unref();
  setInterval(() => closeStaleLearningEscalations().catch((e) => console.error("escalation tick failed:", e.message)), 300000).unref();
}

// Cron entry point (Vercel Cron / any external scheduler). Drains queued
// broadcasts and runs session/message cleanup — the serverless stand-in for the
// background timers above. Vercel automatically sends "Authorization: Bearer
// <CRON_SECRET>" when a CRON_SECRET env var is set; enforce it when present so
// the endpoint can't be triggered by the public.
app.get("/api/cron/broadcasts", wrap(async (req, res) => {
  // No secret configured means no one may run this, rather than everyone: it sends
  // real broadcasts and reminders to real customers.
  const secret = String(process.env.CRON_SECRET || "");
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!secret) return res.status(503).json({ error: "CRON_SECRET is not configured." });
  const a = Buffer.from(secret), b = Buffer.from(supplied);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  // cron-job.org gives up after 30s, so stay under that; leftovers resume on the next minute's hit
  await processBroadcasts(20000);
  const reminders = await sendDueBookingReminders();
  const escalations = await closeStaleLearningEscalations();
  store.cleanupChatSessions(12).catch(() => {});
  store.cleanupChatMessages(30).catch(() => {});
  const accountPurge = await store.purgeExpiredAccounts();
  res.json({ ok: true, ...reminders, ...escalations, ...accountPurge });
}));

// Two-tier rate limit for the public chat API. Tight enough to stop floods,
// loose enough that a fast human demo (or a few visitors behind one office
// NAT) never trips it: 30 msgs/min per visitor session, 120 msgs/min per IP.
const RATE_WINDOW_MS = 60000;
const chatBuckets = new Map();
const bucketAllowed = (k, limit) => {
  const now = Date.now();
  const recent = (chatBuckets.get(k) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= limit) return false;
  recent.push(now);
  chatBuckets.set(k, recent);
  return true;
};
// In-memory rate-limit buckets are per-instance; on serverless they reset with
// each cold start (acceptable — the DB-backed features are the real guard). The
// sweeper only matters for a long-lived process.
if (!process.env.VERCEL) {
  setInterval(() => {
    const now = Date.now();
    for (const [k, b] of chatBuckets) if (!b.some((t) => now - t < RATE_WINDOW_MS)) chatBuckets.delete(k);
  }, 60000).unref();
}

app.post("/api/public/:key/chat", wrap(async (req, res) => {
  const f = await store.getByPublicKey(req.params.key);
  if (!f || (!f.widgetEnabled && !f.shareEnabled)) return res.status(404).json({ error: "bot not found" });
  const sid = String(req.body.sessionId || "");
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sid)) return res.status(400).json({ error: "invalid session" });
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  if (!bucketAllowed(`s|${req.params.key}|${ip}|${sid}`, 30) || !bucketAllowed(`i|${req.params.key}|${ip}`, 120))
    return res.status(429).json({ error: "Too many messages — please slow down." });
  const from = `web:${sid}`;
  if (req.body.reset) await store.deleteChatSession(`${f.id}|${from}`);
  const replies = await runBot(f, "widget", from, String(req.body.message ?? "").slice(0, 1000));
  res.json({ replies: stripControl(replies) });
}));

// widget poll: agent (human) replies since `after`, plus whether a human has
// taken over. First call omits `after` and just learns the current cursor, so
// old agent messages never replay on page reload.
app.get("/api/public/:key/updates", wrap(async (req, res) => {
  const f = await store.getByPublicKey(req.params.key);
  if (!f || (!f.widgetEnabled && !f.shareEnabled)) return res.status(404).json({ error: "bot not found" });
  const sid = String(req.query.sessionId || "");
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sid)) return res.status(400).json({ error: "invalid session" });
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  if (!bucketAllowed(`u|${req.params.key}|${ip}|${sid}`, 40))
    return res.status(429).json({ error: "too many requests" });
  const key = `${f.id}|web:${sid}`;
  const after = /^\d+$/.test(String(req.query.after ?? "")) ? Number(req.query.after) : null;
  const { last, messages } = await store.agentMessagesAfter(f.id, key, after);
  const session = await store.peekChatSession(key);
  res.json({ last, messages, agent: session?.agentMode === true });
}));

// flow JSON for "clone this bot" — secrets never leave the server:
// BYOK AI keys are blanked, API header values dropped, URL queries stripped
const sanitizeFlowForShare = (f) => {
  const nodes = JSON.parse(JSON.stringify(f.nodes || []));
  const stripUrl = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return u; } };
  const scrubApi = (c) => {
    if (Array.isArray(c.headers)) c.headers = c.headers.map((h) => ({ key: h?.key || "", value: "" }));
    if (c.url) c.url = stripUrl(c.url);
    if (c.body) c.body = "";
  };
  for (const n of nodes) {
    const c = n.config || {};
    if (n.type === "ai_reply") c.apiKey = "";
    if (n.type === "http_request") scrubApi(c);
    if (n.type === "custom" && Array.isArray(c.steps)) {
      for (const s of c.steps) {
        if (s.kind === "ai") s.apiKey = "";
        if (s.kind === "api") scrubApi(s);
      }
    }
  }
  return { name: f.name, nodes, edges: f.edges || [] };
};

app.get("/api/share/:key/flow", wrap(async (req, res) => {
  const f = await store.getByPublicKey(req.params.key);
  if (!f || !f.shareEnabled) return res.status(404).json({ error: "not found" });
  res.json(sanitizeFlowForShare(f));
}));

app.get("/widget.js", (_req, res) => {
  res.type("application/javascript").set("Cache-Control", "public, max-age=3600")
    .send(widgetPages.renderWidgetJs(CANONICAL));
});

const publicGoneHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bot not available — FlowBot</title><meta name="robots" content="noindex"><style>body{font-family:system-ui,sans-serif;background:#f4f8f5;color:#17301f;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;padding:24px}a{color:#0e7a4b}</style></head><body><main><h1>This bot isn't available</h1><p>The owner may have unpublished it. <a href="/">Build your own WhatsApp bot free →</a></p></main></body></html>`;

app.get("/chat/:key", wrap(async (req, res) => {
  const f = await store.getByPublicKey(req.params.key);
  if (!f || (!f.widgetEnabled && !f.shareEnabled)) return res.status(404).type("html").send(publicGoneHtml);
  res.type("html").send(widgetPages.renderChatPage(f, req.params.key, CANONICAL));
}));

app.get("/share/:key", wrap(async (req, res) => {
  const f = await store.getByPublicKey(req.params.key);
  if (!f || !f.shareEnabled) return res.status(404).type("html").send(publicGoneHtml);
  res.type("html").send(widgetPages.renderSharePage(f, req.params.key, CANONICAL));
}));

app.get("/api/health", wrap(async (_req, res) => {
  await store.pool.query("SELECT 1");
  res.json({ ok: true, service: "flowbot-backend", db: "postgres" });
}));

app.get("/api/healthz", (_req, res) => {
  res.json({ ok: true, service: "flowbot-backend" });
});

/* ------------------- Public legal pages (Meta app settings) ------------------- */
const legalPages = require("./legal-pages");
for (const [legalPath, legalHtml] of Object.entries(legalPages)) {
  app.get(legalPath, (_req, res) => {
    res.set("Cache-Control", "public, max-age=300").type("html").send(legalHtml);
  });
}

/* ------------------- SEO: pages, robots.txt, sitemap.xml, llms.txt ------------------- */
const seo = require("./seo");

// Consolidate ranking signals on the canonical domain: platform subdomains
// (e.g. *.up.railway.app) 301 to flochatbot.com for page GETs. Webhook and
// API paths are exempt so provider callbacks configured against the platform
// domain keep working.
const NEVER_REDIRECT = ["/api/", "/meta/", "/green/", "/whapi/", "/whatsapp/"];
app.use((req, res, next) => {
  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    /\.(up\.railway\.app|onrender\.com)$/i.test(host) &&
    !NEVER_REDIRECT.some((p) => req.path === p.slice(0, -1) || req.path.startsWith(p))
  ) {
    return res.redirect(301, seo.CANONICAL + req.originalUrl);
  }
  next();
});

app.get("/robots.txt", (_req, res) => {
  res.type("text/plain").send(
    `# Public website and SEO content
User-agent: *
Allow: /

# Explicitly allow the Global Lead Finder landing pages and research guides
Allow: /global-lead-finder
Allow: /global-b2b-lead-finder
Allow: /b2b-lead-generation-software
Allow: /company-discovery
Allow: /sales-prospecting
Allow: /business-lead-research
Allow: /lead-research-sop-workflow
Allow: /business-contact-research
Allow: /excel-lead-export
Allow: /industry-lead-generation
Allow: /international-market-research
Allow: /b2b-lead-generation-playbook
Allow: /how-to-find-b2b-leads-without-buying-a-database
Allow: /b2b-lead-research-sop-template

# Private APIs and provider webhook endpoints are not for search indexing
Disallow: /api/
Disallow: /meta/
Disallow: /green/
Disallow: /whapi/
Disallow: /whatsapp/

Sitemap: ${seo.CANONICAL}/sitemap.xml
`
  );
});

const docs = require("./docs");
const compare = require("./compare");
const templatePages = require("./template-pages");

// docs + competitor-comparison + template-gallery pages all feed sitemap + llms.txt
const extraEntries = [...docs.entries, ...compare.entries, ...templatePages.entries, { path: "/privacy-policy", title: "Privacy Policy", desc: "FlowBot privacy practices.", changefreq: "yearly", priority: "0.3" }, { path: "/terms-of-service", title: "Terms of Service", desc: "Terms governing FlowBot use.", changefreq: "yearly", priority: "0.3" }, { path: "/data-deletion", title: "Data Deletion Instructions", desc: "How to request FlowBot data deletion.", changefreq: "yearly", priority: "0.3" }];

// Explicit short cache: without a Cache-Control header Railway's edge caches
// these for hours, so crawlers kept getting a pre-deploy sitemap.
app.get("/sitemap.xml", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300").type("application/xml").send(seo.sitemapXml(extraEntries));
});

app.get("/llms.txt", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300").type("text/plain").send(seo.llmsTxt(extraEntries));
});

// Marketing/content pages + competitor-comparison + template-gallery pages are pre-rendered once.
for (const page of [...seo.pages, ...compare.pages, ...templatePages.pages]) {
  const html = seo.renderPage(page);
  app.get(page.path, (_req, res) => {
    res.set("Cache-Control", "public, max-age=300").type("html").send(html);
  });
}

// Documentation pages — same treatment.
for (const doc of docs.DOCS) {
  const html = docs.renderDoc(doc);
  app.get(docs.docPath(doc), (_req, res) => {
    res.set("Cache-Control", "public, max-age=300").type("html").send(html);
  });
}

/* ------------------- Built frontend (production deploys) ------------------- */
// The app itself lives at /app; hashed build assets get long-lived caching.
const frontendDist = path.join(__dirname, "../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(
    express.static(frontendDist, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.set("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    })
  );
  app.get("/app", (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(frontendDist, "index.html"));
  });
  app.get("/admin", (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(frontendDist, "index.html"));
  });
  app.get("/billing", (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(frontendDist, "index.html"));
  });
  app.get("/Emailtracking", (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

// Real 404s (instead of soft-404ing every unknown URL with the app shell).
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "not found" });
  res
    .status(404)
    .type("html")
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found — FlowBot</title><meta name="robots" content="noindex"><style>body{font-family:system-ui,sans-serif;background:#f4f8f5;color:#17301f;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;padding:24px}a{color:#0e7a4b}</style></head><body><main><h1>404 — page not found</h1><p>That page doesn't exist. Try the <a href="/">FlowBot home page</a> or <a href="/app">open the bot builder</a>.</p></main></body></html>`
    );
});

/* ------------------- Error middleware ------------------- */
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "internal error" });
});

/* ------------------- Startup ------------------- */
// The Express app is the module's export. On Vercel (api/index.js re-exports it)
// there is no server to start — the platform invokes the app per request and the
// schema is created lazily by the store.ready() gate above.
module.exports = app;

// On a persistent host (local, Render, Fly, Railway…) we own the process, so
// eagerly connect and listen. Retry in-process so a DB that's a few seconds late
// (private networking DNS, container ordering) doesn't turn into a crash-restart
// loop and a failed healthcheck. Each attempt is bounded by the pool's timeout.
if (!process.env.VERCEL) {
  const DB_INIT_ATTEMPTS = 5;
  (async () => {
    console.log(`Connecting to Postgres at ${store.dbTarget()}...`);
    for (let attempt = 1; ; attempt++) {
      try {
        await store.ready();
        break;
      } catch (e) {
        console.error(`Postgres init failed (attempt ${attempt}/${DB_INIT_ATTEMPTS}): ${e.message}`);
        if (attempt >= DB_INIT_ATTEMPTS) {
          console.error("Failed to connect to Postgres. Set DATABASE_URL or start the DB (docker compose up -d).");
          process.exit(1);
        }
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
    app.listen(PORT, () => console.log(`FlowBot backend on http://localhost:${PORT} (Postgres)`));
  })();
}
