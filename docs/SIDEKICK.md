# FlowBot Sidekick integration

The FlowBot application owns the Sidekick launcher and chat panel. The Sidekick Worker remains a separate Cloudflare service.

## Vercel environment variables

Add these variables to the FlowBot Vercel project for Production (and Preview if you want to test previews):

- `SIDEKICK_WORKER_URL`: the base URL of the deployed Cloudflare Worker, without a path. Example format: `https://<worker>.<account-subdomain>.workers.dev`.
- `SIDECAR_SERVICE_SECRET`: the exact same secret configured on the Cloudflare Worker with `wrangler secret put SIDECAR_SERVICE_SECRET`.

Do not put either value in frontend environment variables. The secret must only exist in the Vercel server environment and Cloudflare Worker secrets.

## Request flow

1. The browser sends chat messages to the same-origin `POST /api/sidekick/chat` endpoint with the existing FlowBot session bearer token.
2. The Vercel backend validates the FlowBot session.
3. It creates a random, user-scoped MCP token, stores only its SHA-256 hash, and signs a 60-second Sidekick assertion.
4. The backend calls the Worker at `/v1/chat`. The Worker uses the temporary MCP token to access only that FlowBot user's bots and tools.
5. The Vercel backend revokes the temporary MCP token after the request completes, including error and timeout paths.

The browser never receives the Sidekick service secret, signed assertion, or MCP token.

## Deploy and verify

1. Deploy the FlowBot branch to a Vercel preview.
2. Set `SIDEKICK_WORKER_URL` and `SIDECAR_SERVICE_SECRET` in that Vercel project.
3. Sign in to FlowBot and open the **Ask Sidekick** launcher in the bottom-right corner.
4. Ask a documentation question, then ask it to explain a block.
5. Confirm that the chat responds and that no secrets appear in browser network responses.

The first integration version sends the current page path and bounded chat history. Flow selection and selected-block context can be added as a follow-up without changing the security boundary.

## Safety boundary

Sidekick may explain FlowBot, create inactive bot drafts, validate graphs and run safe simulations. It must not activate a bot, send live WhatsApp messages, alter provider credentials, or expose secrets. Keep all workflow operations behind the Sidekick agent's server-side per-user MCP authorization.

## Block documentation and help community

The user-facing block guide is served at `/docs/block-functionality`. It is generated from `backend/block-catalog.js`, so the guide stays aligned with the canonical list of built-in block types, configuration fields and output rules. When block behavior changes, update the catalog description and the relevant detailed documentation together, then deploy the FlowBot app and allow the Sidekick knowledge index to refresh from the updated docs.

Every documentation page includes the FlowBot WhatsApp help community link: https://chat.whatsapp.com/JBWlJr0uxTvJjZ7hcjqPo8. The docs invite users to share their issue and aim for resolution within one day; do not represent this as a guaranteed SLA.
