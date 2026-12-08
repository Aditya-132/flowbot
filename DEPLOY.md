# Deploy FlowBot on Vercel

FlowBot is a single Express app that serves the marketing/SEO pages, the React
bot builder (`/app`), the REST API, and every provider's WhatsApp webhook. On
Vercel it runs as one serverless function (`api/index.js` → the Express app),
with the built frontend bundled in and a cron job driving broadcasts.

> **Why the extra pieces?** Vercel is serverless — there is no always-on process.
> The app's background broadcast worker is therefore triggered by a Vercel Cron
> hit to `/api/cron/broadcasts` instead of an in-process timer. Delay blocks wait
> up to 30 s each and the function limit is 60 s (`maxDuration`), so flows that chain
> several delays should run on a persistent host (`render.yaml` is still in the repo).

## 1. Push this folder to GitHub

Vercel deploys from a Git repo.

```bash
cd <your-flowbot-repo>
git add .
git commit -m "Deploy FlowBot on Vercel"
git push
```

## 2. Add a Postgres database (Neon)

The app needs Postgres. Neon is a serverless Postgres that fits Vercel well.

1. In the Vercel dashboard open **Storage → Create Database → Neon** (Marketplace).
2. Connect it to the project. Vercel injects `DATABASE_URL` automatically.
3. Prefer Neon's **pooled** connection string (host contains `-pooler`) so many
   serverless instances don't exhaust connections. The code already enables SSL
   for any non-local database.

The database starts **empty** — you recreate/save your bot from the app UI after
the first deploy (step 5).

## 3. Import the project into Vercel

1. Open `https://vercel.com/new` and import the GitHub repo.
2. **Root Directory:** the folder containing `vercel.json` (this `flowbot` dir).
3. Framework preset: **Other** (leave build settings alone — `vercel.json` already
   defines the build, the function, routing, and the cron).
4. Click **Deploy**.

`vercel.json` does the rest:

- **Build:** installs backend + frontend deps and runs `vite build`.
- **Function:** `api/index.js` (the Express app), with `frontend/dist` bundled in
  and `maxDuration: 60`.
- **Routing:** every path is rewritten to the function, so Express serves the
  homepage, `/app`, `/api/*`, and all `/whapi`, `/meta`, `/green`, `/twilio`,
  `/whinta` webhooks exactly as it does locally.
- **Cron:** `GET /api/cron/broadcasts` once a day at 03:00 UTC (`0 3 * * *`) drains
  queued broadcasts and runs cleanup (sessions idle for 12 hours, chat history older
  than 30 days).

## 4. Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Injected by the Neon integration (step 2). |
| `CRON_SECRET` | recommended | Any random string. Vercel sends it as `Authorization: Bearer <CRON_SECRET>` to the cron endpoint; the app rejects unauthenticated calls when it's set. |
| `GRAPH_API_BASE` | optional | Meta Cloud API base (defaults to `graph.facebook.com/v21.0`). |
| `GREEN_API_BASE` / `WHAPI_API_BASE` / `WHINTA_API_BASE` / `TWILIO_API_BASE` | optional | Provider base-URL overrides. |
| `FLOWBOT_ALLOW_PRIVATE_URLS` | optional | Set to allow HTTP Request / AI blocks to call private or loopback addresses. Blocked by default. |
| `FLOW_CACHE_TTL_MS` | optional | Flow cache lifetime in ms (default 10000 on Vercel). |
| `PAYMENT_ENC_KEY` | required for payments | 32+ random characters (`openssl rand -hex 32`). Encrypts each bot owner's Razorpay/Stripe keys. Without it the Payment settings panel refuses to save keys. |
| `PUBLIC_BASE_URL` | recommended for payments | Your public https URL (e.g. `https://yourapp.vercel.app`) — used in webhook URLs and Stripe's return page. |
| `RAZORPAY_KEY_ID` | required for FlowBot plan checkout | FlowBot platform Razorpay Standard Checkout Key ID. Keep this server-side; the backend returns only the public Key ID needed by Checkout. |
| `RAZORPAY_KEY_SECRET` | required for FlowBot plan checkout | FlowBot platform Razorpay API secret. Server-side only; never add it to Vite/frontend variables or commit it. |

`NODE_ENV=production` and `VERCEL=1` are set by the platform — don't add them
yourself. Per-bot provider credentials are stored in the database via the app UI,
not in env vars. The project targets Node 22 (`engines` in `package.json`).

> **Cron cadence & plan:** `vercel.json` ships a daily schedule (`0 3 * * *`), which works on
> the **Hobby** plan. A new broadcast starts sending immediately (time-boxed to 25 s); anything
> left over waits for the next cron hit. For faster draining, use a **Pro** plan with
> `* * * * *`, or call `/api/cron/broadcasts` from an external scheduler (send
> `Authorization: Bearer <CRON_SECRET>`; keep each run under 30 s, the handler budgets 20 s).

## 5. Recreate and activate your bot

The Neon database starts empty, so open your Vercel URL and:

1. Design or recreate the flow, then **Save** it.
2. Go to **Activate & test**, pick your provider (Meta, Twilio, Green API, Whapi.cloud or
   Whinta), paste the credentials, and **Activate**. You'll get a webhook path such as
   `/whapi/webhook/<botId>`.

## 6. Point the provider webhook at your Vercel URL

In the provider's settings (Whapi.cloud shown), set the webhook to:

```text
https://<your-project>.vercel.app/whapi/webhook/<botId>
```

Webhook paths by provider: `/whatsapp/<botId>` (Twilio), `/meta/webhook/<botId>`,
`/green/webhook/<botId>`, `/whapi/webhook/<botId>`, `/whinta/webhook/<botId>`.

For Whapi: Event `messages.post`, Method `POST`, Mode `body`. Then message the
paired WhatsApp number from another phone to test.

---

### Local development (unchanged)

```bash
docker compose up -d                 # local Postgres on :5432
npm ci --prefix backend && npm ci --prefix frontend
npm run build --prefix frontend      # or run the frontend dev server separately
npm start                            # backend on :3001, builder at http://localhost:3001/app
```
