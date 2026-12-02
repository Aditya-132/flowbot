# FlowBot MCP Plugin

This directory contains the complete backend MCP/OAuth implementation. The root `MCP.md` remains as a compatibility pointer to this guide.



FlowBot exposes a remote **Model Context Protocol (MCP)** endpoint at:

`https://flochatbot.com/mcp`

Compatible clients such as Claude can access the authenticated user's FlowBot bots using OAuth 2.1 Authorization Code + PKCE (S256). Each authorization is tied to the FlowBot account that signs in; no shared service credential or provider API key is required.

## Claude setup

1. In FlowBot, sign in and open **Integrations → Connect Claude**.
2. Copy the MCP URL shown there.
3. In Claude, open **Settings → Connectors → Add custom connector** and paste the URL.
4. Choose Connect/Authorize. Claude discovers FlowBot's OAuth endpoints, then opens the FlowBot sign-in and authorization page.
5. Sign in and explicitly approve access. Claude receives an account-scoped short-lived access token and a rotating refresh token.

The custom connector must be added once in Claude's own settings. A FlowBot webpage cannot silently install a connector into a user's Claude account. After it has been added, the user authorization flow is handled by FlowBot.

## OAuth endpoints

- `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-protected-resource/mcp`
- `GET /.well-known/oauth-authorization-server`
- `POST /oauth/register` — Dynamic Client Registration
- `GET /oauth/authorize` — Authorization Code + PKCE
- `POST /oauth/token` — authorization-code exchange and refresh-token rotation
- `POST /oauth/revoke` — revoke an OAuth token
- `DELETE /api/mcp/oauth` — revoke all Claude OAuth grants for the signed-in FlowBot account

OAuth tokens are stored as SHA-256 hashes. Access tokens expire after one hour; refresh tokens expire after 30 days and rotate on use. The MCP endpoint accepts these OAuth access tokens as well as legacy `fbm_` tokens.

## MCP tools

- `list_bots` — list bots owned by the authenticated account
- `get_bot` — retrieve a bot's flowchart
- `create_bot` — create a saved draft
- `update_bot` — update an existing owned bot
- `simulate_bot` — simulate an incoming message without sending a real WhatsApp message
- `list_custom_blocks` — list the account's saved Block Lab blocks
- `get_flowbot_knowledge` — discover the full documentation index, block catalog and core rules
- `search_flowbot_docs` — search all built-in documentation pages
- `get_flowbot_doc` — retrieve one complete documentation page by slug
- `get_block_reference` — retrieve exact block type catalog, custom step kinds and block reference
- `get_workflow_rules` — retrieve mandatory graph construction and simulation rules
- `validate_bot` — check graph structure, port ranges, duplicate wires, reachability and dangling outputs

Knowledge tools are read-only and source-backed by `backend/docs.js` and the AI Builder's block catalog in `backend/assistant.js`. MCP clients should call `get_flowbot_knowledge` and `get_block_reference` before creating or editing workflows, then use `search_flowbot_docs` / `get_flowbot_doc` for feature-specific details and `validate_bot` before saving. The tools never return provider credentials. Creating or editing a draft does not activate it, send WhatsApp messages, or change provider settings.

## Legacy manual token flow

Existing integrations can continue using the dedicated `fbm_` token:

1. Sign in to FlowBot.
2. Make an authenticated `POST /api/mcp/token` request using the FlowBot session bearer token.
3. Copy the returned `fbm_...` token immediately. It is only shown once.
4. Configure the MCP client with `Authorization: Bearer YOUR_MCP_TOKEN`.

To revoke all legacy MCP tokens for the account, call `DELETE /api/mcp/token` with the FlowBot session token.

## Security notes

- Every MCP request is scoped to the FlowBot user who authorized its bearer token.
- OAuth uses Authorization Code + PKCE S256; client redirect URIs are restricted to supported Claude callback URLs.
- Access and refresh token values are never stored in plaintext.
- MCP-created bots remain inactive drafts.
- Simulation uses an isolated MCP session and never sends a live WhatsApp message.

## Payments

`payment_gateway` (ports: 0 = paid, 1 = failed) collects a payment on the bot owner's own Razorpay or Stripe
account. Block config holds only amount/currency/messages — gateway keys and the webhook secret are saved
by the owner in the builder's *Payment settings* and are never exposed to MCP. `simulate_bot` runs the block
in preview mode with no gateway call: send `/paid` or `/fail` at the payment link to test each branch.
The docs page `payments` is served through `search_flowbot_docs` / `get_flowbot_doc`.
