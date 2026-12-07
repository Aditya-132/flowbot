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

## MCP tool catalog

Claude can use the following account-scoped tools after OAuth authorization:

- Bot lifecycle: `list_bots`, `get_bot`, `create_bot`, `update_bot`, `simulate_bot`.
- Block Lab: `list_custom_blocks`.
- Live schema discovery: `get_flowbot_knowledge`, `list_blocks`, `search_blocks`, `get_block_details`, `get_block_reference`, `get_workflow_rules`, `get_integration_reference`.
- Documentation: `search_flowbot_docs`, `get_flowbot_doc`.
- Shopify read-only discovery: `list_shopify_stores`, `search_shopify_products`.
- Graph validation: `validate_bot`.

### Mandatory Claude workflow

1. Start with `get_flowbot_knowledge`; read the current built-in block and integration catalogs rather than relying on model memory.
2. Call `get_block_reference` and `get_workflow_rules`; for Shopify or Mini Store work, call `get_integration_reference` with `shopify` or `whatsapp_mini_store`.
3. Search docs with `search_flowbot_docs` and fetch the complete relevant page using `get_flowbot_doc`.
4. For an existing bot, call `get_bot` first and preserve unrelated nodes, settings and valid connections.
5. Build using exact block types, config fields and zero-based output ports. Include the error/fallback branch for integrations.
6. Call `validate_bot` before saving. Fix all errors and review warnings.
7. Save only after validation using `create_bot` or `update_bot`. These operations create/update inactive drafts; they do not activate a bot.
8. Test with `simulate_bot`: reset for the first message, then exercise each menu choice, error path, fallback and terminal path. Report any untested branch honestly.

### Shopify-specific Claude workflow

- Call `list_shopify_stores` first; select only a store connected to the authorized FlowBot account.
- If `cachedProductCount` is zero, ask the owner to sync products in FlowBot Integrations. Never pretend the live Shopify API was queried by the Simulator.
- Use `search_shopify_products` to inspect the last-synced product cache. It returns product and variant details but no credentials.
- For workflow blocks, set `config.shop` to the exact `.myshopify.com` domain. Shopify action nodes have port 0 = success and port 1 = error; Shopify Trigger has one continuation output.
- MCP Simulator supports Shopify List Products and Search Products through the synced cache and returns structured product-card replies. All other Shopify actions are blocked in simulation.
- Treat product creation/update, order note updates, order tagging and draft-order creation as live writes. Do not run them merely to test. A draft order is not a completed checkout.
- Shopify Admin sync does not automatically populate the native Mini Store. Store Catalog and Cart are separate blocks.

### Native WhatsApp Mini Store rules

- Use `store_catalog` followed by `cart`; multiple Store Catalog blocks share one customer cart.
- Each Store Catalog block supports at most 3 products and one image per product.
- Order & Billing is a separate journey; each list supports up to 100 products and has separate customer-facing `priceShown` and billing `priceUsed` values.
- Do not claim native Mini Store products are automatically synced from Shopify.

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
