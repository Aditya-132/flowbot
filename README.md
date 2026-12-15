# FlowBot — Free WhatsApp Bot Builder (Drag & Drop, No Code, No AI)

**FlowBot is a full-stack, no-code WhatsApp chatbot builder.** Design your bot as a
flowchart in the browser and FlowBot turns it into a working WhatsApp bot —
**deterministically, from pre-embedded code templates. No AI required** — the runtime is
deterministic by default; an optional **AI Reply block** runs only if you bring your own
Anthropic/OpenAI/Gemini API key.

🌐 **Live: [flochatbot.com](https://flochatbot.com)**

✨ Highlights: 50+ ready feature blocks · ✨ **AI Builder** — describe your bot in chat and the
flowchart lands on your canvas, inventing custom blocks for anything not built-in (BYOK,
builder-side only) · 🌐 **HTTP Request block** (full CRUD against any API) · 🛍️ **Shopify integration** (product/order actions, inventory reads, store-event triggers) ·
🧪 **Block Lab** to invent your own blocks from steps ·
🏨 rich templates (Hotel Paradise Hyderabad — 77 blocks, restaurant, bank, chess academy, online
store) · 💬 live chat simulator · 🔐 multi-user accounts with per-user bots · 🚀 one-click
activation on **Meta WhatsApp Cloud API, Twilio, Green API, Whapi.cloud, Whinta or WasenderAPI** · 📦 export your
bot's **complete Node.js code as a ZIP**.

Also built in: live inbox with human takeover, broadcasts, 30-day analytics with a funnel overlay and
session replay, a website chat widget and public share pages, **Time Machine** (replay a draft against
real past conversations) and **Chaos Test** (100 simulated messy customers).

`whatsapp-bot` `chatbot-builder` `no-code` `drag-and-drop` `whatsapp-business-api`
`meta-cloud-api` `twilio` `nodejs` `react` `postgresql`

```
┌──────────────┐   REST API    ┌──────────────────┐  webhooks  ┌──────────────────┐
│ React builder│ ────────────▶ │ Express backend   │ ◀────────▶ │ Meta / QR APIs   │──▶ WhatsApp
│ (Vite, :5173)│  save/simulate│  engine (:3001)   │            │ / Twilio         │
└──────────────┘               └────────┬─────────┘            └──────────────────┘
                                        │ pg
                                 ┌──────▼───────┐
                                 │  PostgreSQL  │  flows, creds, active state
                                 └──────────────┘
```

## The 47 pre-embedded blocks (+ your own via Block Lab)

FlowBot includes core conversation blocks plus practical WhatsApp automation blocks for
ecommerce, booking and support workflows:

| Family | Blocks |
|---|---|
| Core conversation | Welcome, Text, Menu, Clickable Menu, Interactive List, Quick Replies, FAQ, Goodbye |
| Lead capture | Collect Info, Email, Phone, Address, Lead Qualification |
| Ecommerce | Product Card, Mini Catalog, Product Search, Coupon, Payment Link, 💰 **Payment Gateway** (Razorpay / Stripe), Cart Recovery |
| Orders | Order Status, Tracking Link, Shipping Info, Return Policy |
| Booking/support | Appointment, Booking Confirm, Business Hours, Human Handoff, Human Handover (Resolver) |
| Feedback | CSAT Rating, Feedback, Review Request |
| Routing/logic | Language Router, Condition, Set Variable, Tag Customer, Save Note, Delay / Wait (1-30 s) |
| 🌐 Integrations | HTTP Request / API; Shopify nodes for product search/details/create/update, inventory reads, order list/details/notes/tags/draft orders and order/product event triggers; Send Email. Shopify checkout, inventory writes and automatic WhatsApp webhook replies are not yet supported. |
| 🤖 AI (optional) | AI Reply — uses FlowBot-managed Groq (GPT-OSS 120B), no customer key required; type 0 to return to the deterministic flow |
| Info & inputs | Collect Number (validated), Location/Map, Contact Card |
| 🧪 Block Lab | Build your own blocks from steps: say / ask (validated) / set variable / call an API / AI chat (BYOK) / choices |
| Media/utilities | Send Link, Image / Media Link, Media (image/video/document/audio by URL; native on Meta, caption + link elsewhere) |

Each block maps to a fixed handler in `backend/engine.js`. Generating a bot is just:
**your flowchart serialized as JSON + those handlers = server.js**. String assembly, zero AI.

## MCP and AI Sidekick

FlowBot exposes a remote MCP endpoint at `https://flochatbot.com/mcp`. Claude can connect using OAuth 2.1 Authorization Code + PKCE and work with the signed-in user's own bots. MCP provides live block and integration discovery, documentation search, bot list/read/create/update, graph validation, safe simulation, Block Lab custom-block listing and supported Shopify read-only discovery.

FlowBot Sidekick is the multilingual assistant inside the FlowBot app. It discovers the current MCP tool list for the authenticated user, reads live schemas and docs, answers product questions, creates inactive bot drafts, validates graphs and runs safe simulations. Existing-bot edits require explicit confirmation. Sidekick never activates bots, sends live WhatsApp messages, changes credentials or exposes secrets.

- MCP setup and tool guide: [MCP.md](MCP.md)
- Sidekick usage, architecture and sync guide: [docs/SIDEKICK.md](docs/SIDEKICK.md)
- In-app MCP docs: `/docs/mcp`
- In-app Sidekick docs: `/docs/sidekick`

## Run it

**1. Start PostgreSQL** (pick one):

```bash
# easiest — Docker:
docker compose up -d

# or use an existing Postgres and create the db:
#   CREATE USER flowbot WITH PASSWORD 'flowbot';
#   CREATE DATABASE flowbot OWNER flowbot;
```

Default connection is `postgres://flowbot:flowbot@localhost:5432/flowbot`;
override with the `DATABASE_URL` env var (see `backend/.env.example`).
The `flows` table is auto-created on first startup.

**2. Backend + frontend:**

```bash
# terminal 1 — backend (port 3001)
cd backend
npm install
npm start

# terminal 2 — frontend (port 5173, proxies /api → 3001)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and create a free account (saving bots requires one).

To run the production-style setup instead (backend serves the built frontend at `/app`):

```bash
npm run build          # installs deps, builds frontend/dist
npm start              # http://localhost:3001/app
```

## Use it

1. **Design flow** — add blocks from the palette, drag them by their header to arrange.
   To wire blocks: **drag from a block's right dot onto the target block** (or click the
   dot, then click the target). Branching blocks (Menu, Quick Replies, Condition, …) get
   one right dot per option. Click a wire to delete it, **Esc** cancels a pending wire,
   **Delete** removes the selected block. Click a block to edit its texts in the right
   panel. Hit **💾 Save**.
2. **Bot code** — see the standalone `server.js` generated for your flow.
   Copy or download it; it runs anywhere with just `npm install express`.
3. **Activate & test** — the phone simulator works as soon as the flow is saved; it runs
   through the *same backend engine* that serves the real webhook. To go live, pick
   Meta Cloud API, Green API, Whapi.cloud, Whinta, WasenderAPI, or Twilio, paste the provider credentials,
   and hit **🚀 Activate**.

## Go live on real WhatsApp

Five providers are supported. Pick one in the Activate tab.

### Option A: Meta WhatsApp Cloud API (recommended — free, no credit card)

Meta auto-creates a **free test business number** when you set up Cloud API,
with relaxed limits and no payment method required.

1. Go to [developers.facebook.com](https://developers.facebook.com) → create a **Business** app → add the **WhatsApp** product.
2. In **WhatsApp → API Setup**, copy the **temporary Access Token** and the
   **Phone Number ID** of the test number, and add your personal WhatsApp
   number as a recipient (up to 5 allowed).
3. In FlowBot's Activate tab, choose **Meta Cloud API**, paste both values, hit Activate.
   You get a **Callback URL** and a **Verify token**.
4. Expose the backend over https: `ngrok http 3001`.
5. In your Meta app → **WhatsApp → Configuration → Webhook**: paste
   `https://<ngrok-url>/meta/webhook/<botId>` + the verify token, click
   **Verify and save**, then subscribe to the **messages** field.
6. Message the test number from your WhatsApp. Your flowchart answers. 🎉

Notes: the temporary token expires in ~24h (create a System User token for
anything longer), and the free tier includes 1,000 service conversations/month.

### Option B: Green API (QR-paired hosted unofficial API)

Green API gives you a hosted REST API + webhook after you pair your own WhatsApp
number by QR. It has a free developer tier, but because it is not the official
Meta Cloud API, keep the same WhatsApp ban-risk caveat in mind.

1. Create a Green API account and developer instance in `console.green-api.com`.
2. Copy **ID Instance** and **API Token Instance**.
3. Scan the QR from Green API using WhatsApp → Linked devices.
4. In FlowBot's Activate tab, choose **Green API**, paste both values, hit Activate.
5. Expose the backend: `ngrok http 3001`.
6. In Green API instance settings, enable incoming webhooks and set
   `https://<ngrok-url>/green/webhook/<botId>` as the webhook URL.
7. Message the paired WhatsApp number. Your flowchart answers.

### Option C: Whapi.cloud (free sandbox, QR pairing)

Whapi.cloud gives you a free sandbox/channel for testing, QR pairing, REST send,
and webhooks. Like other linked-device APIs, keep WhatsApp account safety in mind.

1. Create a Whapi.cloud account and channel in `panel.whapi.cloud`.
2. Pair your WhatsApp number by QR and copy the channel **API token**.
3. In FlowBot's Activate tab, choose **Whapi.cloud**, paste the token, hit Activate.
4. Expose the backend: `ngrok http 3001`.
5. In Whapi.cloud channel settings → Webhooks, add
   `https://<ngrok-url>/whapi/webhook/<botId>` for `messages.post`.
6. Message the paired WhatsApp number. Your flowchart answers.

### Option D: Twilio Sandbox

1. Expose the backend: `ngrok http 3001`
2. In Twilio Console → Messaging → WhatsApp Sandbox, set
   **"When a message comes in"** to `https://<ngrok-url>/whatsapp/<botId>` (POST).
3. Message your sandbox number on WhatsApp.

### Option E: Whinta (app.whinta.com)

Whinta is a WhatsApp CRM with a REST send API and webhooks. FlowBot replies through its
`/api/send` endpoint using your API token.

1. Copy your API token from Whinta.
2. In FlowBot's Activate tab, choose **Whinta**, paste the token, hit Activate
   (an optional API base URL overrides the default `https://app.whinta.com/api`).
3. Expose the backend: `ngrok http 3001`.
4. In Whinta's webhook settings, send incoming-message events (`Message.Received`) to
   `https://<ngrok-url>/whinta/webhook/<botId>`. Sent/status events are ignored.
5. Message the connected number. Menus of up to 3 short options go out as reply buttons.

Alternatively, download the generated `server.js` (tab 2) and host that single file
anywhere — it embeds your whole flow and needs only Express.

### Option F: WasenderAPI (wasenderapi.com)

WasenderAPI connects a WhatsApp session (scan a QR code in its own dashboard) and gives
you a REST send API plus webhooks for that session. FlowBot replies through its
`POST /api/send-message` endpoint using that session's API key.

1. In the Wasender dashboard, connect a WhatsApp session and copy its session API key
   from **Session Management**.
2. In FlowBot's Activate tab, choose **WasenderAPI**, paste the key, hit Activate
   (an optional API base URL overrides the default `https://www.wasenderapi.com/api`).
3. Expose the backend: `ngrok http 3001`.
4. In that session's settings, set **Webhook URL** to
   `https://<ngrok-url>/wasender/webhook/<botId>` (must be HTTPS). If you also set a
   Webhook Secret there, paste the same value into FlowBot's optional Webhook Secret field.
5. Message the connected number. A Clickable Menu with 2-12 short options goes out as a
   tappable WhatsApp Poll (WasenderAPI has no native button/list message, but it does
   support polls); larger or longer menus fall back to a numbered list ("Reply with a number").

## WhatsApp Mini Store — catalog, cart and order journeys

FlowBot's native WhatsApp Mini Store is built from Store Catalog and Cart blocks in the visual builder. Configure product names, prices, descriptions, specifications and optional images; connect multiple catalog sections to a customer cart; let customers add products, change quantities or remove items; then continue into address collection, order confirmation and a payment step.

- Catalog capacity is plan-based: Free supports 3 products per Store Catalog block, Starter (₹499/month) supports 20, and Scale (₹1,999/month) supports 100.
- **AI Shopping Assistant** understands natural-language product requests, recommends all relevant matching products from the flow's Store Catalog blocks, and adds selected items to the same shared Cart and routes Finish shopping directly to the Cart block. It uses FlowBot-managed AI (Groq on Free, Sarvam on Starter/Scale); no customer API key or model setup is required.
- The Cart block combines selected products for the current customer and exposes the order total and item details to later flow steps.
- Connect Payment Link or Payment Gateway blocks after the cart, or call your own order API with HTTP Request.
- The interactive [WhatsApp Mini Store demo](https://flochatbot.com/whatsapp-mini-store) shows a sample browse/cart journey.

The native Mini Store and Shopify Admin API integration are related but separate: automatic Shopify catalogue mirroring, Shopify Storefront cart and hosted checkout redirect are not yet implemented. See the [Shopify setup guide](backend/SHOPIFY_SETUP.md).

## Shopify integration — connect your store to workflow nodes

FlowBot can connect a Shopify store through OAuth and use Shopify Admin API operations inside visual workflows. The Integrations palette includes dedicated nodes:

- **Products:** List Products, Search Products, Get Product, Get Inventory (read-only), Create Product and Update Product (title, description, status).
- **Orders:** List Orders, Get Order, Update Order Note, Add Order Tags and Create Draft Order.
- **Triggers:** Order Created, Order Updated, Order Paid, Order Cancelled, Order Fulfilled, Product Created, Product Updated and Product Deleted.

Action nodes save their response to a workflow variable and expose success/error branches. Product and order IDs can be mapped from previous blocks. See the complete [Shopify setup guide](backend/SHOPIFY_SETUP.md), the [Shopify SEO overview](https://flochatbot.com/shopify-whatsapp-integration), and the [WhatsApp Mini Store page](https://flochatbot.com/whatsapp-mini-store).

**Important current boundaries:** Shopify catalogue sync is manual (up to 1,000 products per request); there is no automatic/incremental catalogue mirroring into Mini Store. Inventory is read-only. Product updates do not manage variants/images. Order write operations do not cover fulfillment, refunds, payment capture or cancellation. Shopify Storefront cart/hosted checkout are not implemented. Webhook-triggered workflows run server-side but do not automatically send outbound WhatsApp messages. Test with a Shopify development store before production use.

## Payments — bring your own Razorpay / Stripe

The **Payment Gateway** block (`payment_gateway`, ports: **0 = paid, 1 = failed**) creates a real payment
link on the **bot owner's own** Razorpay or Stripe account, waits for it, then continues the chat.
FlowBot is never the merchant: money goes straight to the owner's gateway, KYC / settlement / refunds /
chargebacks are the owner's and the gateway's, and there is no platform commission.

- **Per-bot settings** — keys + webhook secret are saved per bot in `flows.payments` (JSONB). The
  platform holds no gateway key of its own. Secrets are **AES-256-GCM encrypted** with `PAYMENT_ENC_KEY`
  (bound to bot + field), shown back only masked (`rzp_live_****abcd`), and never returned by the API,
  share pages, exports or MCP. Without `PAYMENT_ENC_KEY` keys are refused — never stored in plain text.
- **Per-bot webhook** — `POST /payments/webhook/:flowId/:provider` (`razorpay` | `stripe`). The raw body is
  verified with *that bot's* secret (Razorpay HMAC-SHA256; Stripe signed timestamp, 5-minute tolerance),
  lookups are scoped to the bot, events are idempotent (`payment_events`), the paid amount/currency must
  match the link, and a payment moves `pending → paid|failed|expired|cancelled` exactly once.
- **Builder panel** — select the block → *Payment settings*: provider, keys, copyable webhook URL, a
  step-by-step guide, and **Test connection** (creates a real ₹1 link; pay it and the panel confirms the
  webhook arrived).
- **Simulator** — fake test link with *Simulate paid / failed* buttons; no gateway needed.
- **Variables** — sets `{payment_status}` (`pending|paid|failed|cancelled`), `{payment_amount}`, `{payment_id}`.
  The amount may be a `{variable}`.
- **Resilience** — if a webhook is late, the customer's next message re-checks the gateway; typing `0` cancels.
- **Razorpay** uses Payment Links (events `payment_link.paid|expired|cancelled`); **Stripe** uses hosted
  Checkout Sessions (events `checkout.session.completed|async_payment_succeeded|async_payment_failed|expired`).
- Exported bot code has no gateway connection, so there the block takes its *failed* port.

Full guide: [/docs/payments](backend/docs.js) (served at `/docs/payments`).

## Connect Claude and other AI clients with MCP

FlowBot exposes `https://flochatbot.com/mcp` using OAuth 2.1 Authorization Code + PKCE. After the user connects their own FlowBot account, Claude can discover current block schemas and documentation, list/read/create/update/validate/simulate bots, inspect connected Shopify stores and search synced Shopify products. No Claude API key is stored in FlowBot for MCP access.

Claude's MCP knowledge is source-backed by `backend/docs.js`, `backend/block-catalog.js` and the integration reference in `backend/plugins/mcp/knowledge.js`. The tools expose current docs, exact block config fields and output ports, Shopify Simulator rules, Mini Store constraints and payment safety rules.

Recommended sequence: `get_flowbot_knowledge` → `get_block_reference` / `get_integration_reference` → `search_flowbot_docs` / `get_flowbot_doc` → `get_bot` (when editing) → `validate_bot` → `create_bot` / `update_bot` → `simulate_bot`.

Shopify MCP read tools are account-scoped and read-only: `list_shopify_stores` and `search_shopify_products`. Simulator List/Search Products use the last synced cache and return structured product cards; other Shopify actions are blocked in simulation. Shopify Admin product sync does not automatically populate the native WhatsApp Mini Store.

See [MCP.md](MCP.md) for Claude setup, all tools, workflow rules, security and revocation. Endpoint: `/mcp`.

## API reference (backend)

Endpoints under `/api/flows` and `/api/blocks` require `Authorization: Bearer <token>` (token from
signup/login, valid 30 days). A bot is only visible to the account that owns it.

| Method & path | Purpose |
|---|---|
| `POST /api/auth/signup` | Create an account `{email, password, name?, countryCode, phone}` → `{token, user}` |
| `POST /api/auth/login` | `{email, password}` → `{token, user}` |
| `POST /api/auth/logout`, `GET /api/auth/me` | End the session, get the current user |
| `GET  /api/flows` | List your bots |
| `POST /api/flows` | Create a bot `{name, nodes, edges}` (max 150 blocks) |
| `GET  /api/flows/:id` | Get a bot (provider credentials never returned) |
| `PUT  /api/flows/:id` | Update a bot |
| `DELETE /api/flows/:id` | Delete a bot |
| `POST /api/flows/:id/activate` | Go live. Twilio: `{sid, token, number}` · Meta: `{provider:"meta", accessToken, phoneNumberId}` (returns `verifyToken`) · Green: `{provider:"green", idInstance, apiTokenInstance, apiUrl?}` · Whapi: `{provider:"whapi", token, apiUrl?}` · Whinta: `{provider:"whinta", token, apiUrl?}` · WasenderAPI: `{provider:"wasender", apiKey, apiUrl?, webhookSecret?}` |
| `POST /api/flows/:id/deactivate` | Pause the live bot (flow and credentials stay saved) |
| `POST /api/flows/:id/simulate` | Run a message through the engine `{from, message, reset?}` |
| `GET  /api/flows/:id/code` | Export standalone `server.js` |
| `GET  /api/flows/:id/code.zip` | Export the full project (server.js, package.json, README, .env.example) |
| `GET/POST/PUT/DELETE /api/blocks` | Manage your Block Lab custom blocks |
| `POST /api/assistant` | AI Builder: `{provider, apiKey, message, model?, baseUrl?, history?, currentFlow?}`; your key is used per request and not stored |
| `POST /api/chaos` | Chaos Test a draft `{nodes, edges}` (dry run, no save needed) |
| `POST /api/flows/:id/timemachine` | Replay recent real conversations through the saved flow and a draft `{nodes, edges}`, return what changed |
| `GET  /api/flows/:id/analytics` | Last-30-day totals, daily series, channel breakdown |
| `GET  /api/flows/:id/funnel` | Conversations that reached each block (30 days) |
| `GET  /api/flows/:id/replay?key=` | Ordered block trail of one conversation |
| `GET  /api/flows/:id/inbox`, `GET /api/flows/:id/inbox/thread?key=` | Conversation list and message history |
| `POST /api/flows/:id/inbox/agent` | Human takeover on/off for one conversation `{key, on}` |
| `POST /api/flows/:id/inbox/send` | Reply by hand `{key, message}`; turns takeover on |
| `GET/POST /api/flows/:id/broadcasts` | List broadcasts / queue one `{message}` to everyone who messaged the bot on its current provider |
| `POST /api/flows/:id/publish` | Create the public key and toggle the widget / share page `{widget?, share?}` |
| `GET  /api/cron/broadcasts` | Drain queued broadcasts and run cleanup (Bearer `CRON_SECRET` when set) |
| `POST /api/public/:key/chat`, `GET /api/public/:key/updates` | Public widget / share-page chat (rate limited) |
| `GET  /widget.js`, `/chat/:key`, `/share/:key`, `/api/share/:key/flow` | Embed script, chat page, share page, sanitized flow for cloning |
| `GET  /api/health`, `GET /api/healthz` | Health checks |
| `POST /whatsapp/:id` | **Live Twilio webhook** (urlencoded → TwiML) |
| `GET  /meta/webhook/:id` | **Meta webhook verification** (hub.challenge handshake) |
| `POST /meta/webhook/:id` | **Live Meta webhook** (JSON in → replies sent via Graph API) |
| `POST /green/webhook/:id` | **Live Green API webhook** (JSON in → replies sent via Green API REST) |
| `POST /whapi/webhook/:id` | **Live Whapi.cloud webhook** (JSON in → replies sent via Whapi REST) |
| `POST /whinta/webhook/:id` | **Live Whinta webhook** (JSON in → replies sent via Whinta REST) |
| `POST /wasender/webhook/:id` | **Live WasenderAPI webhook** (JSON in → replies sent via WasenderAPI REST) |
| `POST /payments/webhook/:flowId/:provider` | **Payment gateway webhook** (`razorpay` \| `stripe`; raw body, signature-verified per bot, idempotent) |
| `GET/PUT /api/flows/:id/payments/settings` | Read (masked) / save the bot's gateway keys (encrypted) |
| `DELETE /api/flows/:id/payments/settings/:provider` | Remove saved keys for a provider |
| `POST /api/flows/:id/payments/test` | **Test connection** — creates a real ₹1 link `{provider?, currency?}` |
| `GET /api/flows/:id/payments/:pid` | Status of one payment of this bot |
| `POST /api/flows/:id/payments/simulate` | Simulator only: resolve the pending test payment `{outcome: "paid"\|"failed"}` |

## Environment variables

All optional except `DATABASE_URL` in production. See `backend/.env.example`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (default `postgres://flowbot:flowbot@localhost:5432/flowbot`) |
| `PORT` | Backend port (default 3001) |
| `FLOWBOT_ADMIN_EMAILS` | Comma-separated exact FlowBot login emails allowed to use `/admin` (backend only) |
| `CRON_SECRET` | When set, `/api/cron/broadcasts` requires `Authorization: Bearer <CRON_SECRET>` |
| `GRAPH_API_BASE`, `GREEN_API_BASE`, `WHAPI_API_BASE`, `WHINTA_API_BASE`, `TWILIO_API_BASE` | Provider base-URL overrides (local mocks/tests) |
| `FLOWBOT_ALLOW_PRIVATE_URLS` | Allow HTTP Request / AI blocks to call localhost and private ranges (blocked by default) |
| `FLOW_CACHE_TTL_MS` | In-memory flow cache lifetime (default 30000, 10000 on Vercel) |
| `PAYMENT_ENC_KEY` | **Required to save payment keys.** 32+ random chars or 64 hex (`openssl rand -hex 32`). Changing it invalidates saved keys |
| `PUBLIC_BASE_URL` | Public https URL of the backend, used for payment webhook URLs / Stripe return page (falls back to `PUBLIC_URL`, `APP_URL`) |
| `RAZORPAY_API_BASE`, `STRIPE_API_BASE` | Gateway base-URL overrides (local mocks/tests) |

## Project layout

```
flowbot/
├── api/index.js         # Vercel serverless entry (exports the Express app)
├── backend/
│   ├── server.js        # REST API, provider webhooks, inbox, broadcasts, public widget/share routes
│   ├── engine.js        # deterministic flow interpreter (block handlers, Block Lab steps, HTTP/AI/email)
│   ├── auth.js          # signup/login (scrypt) and bearer sessions
│   ├── store.js         # PostgreSQL persistence (auto-creates and migrates tables)
│   ├── meta.js, twilio.js, green.js, whapi.js, whinta.js   # provider adapters
│   ├── codegen.js, zip.js   # standalone server.js / project ZIP exporter
│   ├── assistant.js     # AI Builder (BYOK, builder-side only)
│   ├── chaos.js         # Chaos Test (simulated messy customers)
│   ├── widget.js        # website widget, /chat/:key and /share/:key pages
│   ├── docs.js          # server-rendered /docs pages (keep in sync with engine.js)
│   ├── seo.js, compare.js, template-pages.js   # marketing, comparison and template pages
│   └── package.json
├── frontend/
│   ├── src/App.jsx      # canvas, inspector, code tab, activation, simulator, inbox, broadcasts
│   ├── src/Auth.jsx     # signup / login UI
│   ├── src/templates.js # ready-made bot templates
│   ├── src/api.js       # REST client
│   └── public/          # icons, OG image, demo video
├── marketing/launch-kit.md
├── DEPLOY.md            # Vercel deployment guide
├── render.yaml          # Render blueprint (persistent host)
├── vercel.json          # Vercel build, function, routing and cron
└── docker-compose.yml   # local Postgres
```

## Prototype notes

- Bot flows, provider creds, active state and chat sessions live in PostgreSQL, so bots,
  live webhooks and in-progress conversations survive server restarts. Sessions idle for 12 hours
  and chat history older than 30 days are cleaned up. Exported standalone bots keep sessions in memory.
- The public chat API rate limit is held in memory per instance (30 messages/min per visitor
  session, 120/min per IP).
- Provider creds are stored server-side and never returned to the browser; in
  production use env vars plus webhook signature validation (Twilio request
  signatures / Meta `X-Hub-Signature-256` / provider webhook tokens where available).
- Code export (tab 2) matches the active provider: Twilio, Meta Cloud API,
  Green API, or Whapi.cloud, all standalone and needing only `express`. Whinta and
  WasenderAPI are not supported by code export yet; those bots export the Twilio variant.
- Twilio replies use TwiML; Meta, Green API, Whapi.cloud, Whinta and WasenderAPI receive JSON
  webhooks and send replies through their REST APIs.

## Owner Admin Panel

FlowBot includes a separate owner-only admin dashboard at `/admin`. Configure `FLOWBOT_ADMIN_EMAILS` in the backend deployment with the exact email used by the owner account (comma-separated values are supported). Admin APIs fail closed when this setting is missing and verify the owner email on every request. The panel covers platform overview, users and suspension, manual plan assignment, plans, subscriptions, gateway payment records, bot inventory, AI/automation usage, integration configuration, system health and audit logs. Subscription records are administrative/manual at this stage; this does not enable customer self-serve checkout or automatic renewals. See [docs/ADMIN.md](docs/ADMIN.md).

## Clickable Menu and Interactive List blocks

The **Interactive List** block sends a native tappable list of up to 10 options on Meta Cloud API
(row titles up to 24 characters); other providers get a numbered text menu.

The **Clickable Menu** block sends native WhatsApp reply buttons on supported providers:

- **Meta Cloud API:** native interactive reply buttons (up to 3 short labels).
- **Whapi.cloud:** `/messages/interactive` quick-reply buttons (up to 3).
- **Green API:** `sendInteractiveButtonsReply` (up to 3; Green API currently documents this endpoint as beta).
- **Whinta:** native reply-button payloads (up to 3 short labels).
- **WasenderAPI:** no native buttons, but a 2-12 option menu goes out as a tappable WhatsApp
  Poll; voting fires a `poll.results` webhook that FlowBot reads back as the chosen option.
- **Twilio:** add a Twilio WhatsApp `twilio/quick-reply` Content Template SID to the Clickable Menu block. The template's button labels/order must match the block options; use `{{1}}` in the template body for the prompt. Without a Content SID, the bot safely falls back to a numbered text menu.

When a provider rejects an interactive menu or its option limits are exceeded, FlowBot falls back to a numbered text menu so the conversation can continue.

<!-- Voice input release notes: README-only refresh to trigger the feature branch deployment. -->
