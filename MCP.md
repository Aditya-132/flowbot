> **Plugin source:** The MCP server, OAuth implementation, and plugin-specific setup guide live in [backend/plugins/mcp/](backend/plugins/mcp/). This file is the user-facing setup and operating guide.

# FlowBot remote MCP integration

FlowBot exposes a remote **Model Context Protocol (MCP)** endpoint at:

`https://flochatbot.com/mcp`

MCP lets an AI client such as Claude inspect the current FlowBot product catalog and docs, then work with the signed-in user's own bots. The MCP server dynamically exposes the current built-in block catalog and documentation from FlowBot source; do not rely on an AI model's stale memory.

## Connect Claude

1. Sign in to FlowBot and open **Integrations → Connect Claude**.
2. Copy the MCP URL shown there.
3. In Claude, open **Settings → Connectors → Add custom connector** and paste the URL.
4. Choose Connect/Authorize.
5. Sign in to FlowBot and explicitly approve access. Claude receives an account-scoped OAuth grant.

The custom connector is added once in Claude's settings. FlowBot cannot silently install it into a user's Claude account.

## What MCP can do

- Discover every currently supported built-in block, its exact config fields, descriptions and output ports.
- Search blocks by name, behavior or config field; retrieve detailed block and workflow rules.
- Search and fetch the complete FlowBot documentation pages.
- List and inspect the authenticated user's bots; create and update bot drafts.
- Validate graph structure and simulate workflows using the deterministic FlowBot engine.
- List the user's saved Block Lab custom blocks.
- Inspect connected Shopify stores and search their last-synced product cache without exposing Shopify credentials.

MCP tool discovery is live. Start with `get_flowbot_knowledge` to receive the current documentation index, block catalog, integration references and generation rules. Then use `get_block_reference`, `get_integration_reference`, `search_flowbot_docs` and `get_flowbot_doc` as required. Use `list_blocks` / `search_blocks` / `get_block_details` for exact schemas.

## Mandatory safe workflow

1. Call `get_flowbot_knowledge` first for every FlowBot-specific build, edit, troubleshooting or feature question.
2. Call `get_block_reference` and `get_workflow_rules`; call `get_integration_reference` for the relevant integration.
3. Search documentation and fetch complete pages before relying on product-specific setup or limits.
4. When editing, call `get_bot` first and preserve unrelated nodes, settings and valid connections.
5. Build using exact block types, config fields and zero-based output ports. Include fallback/error branches.
6. Call `validate_bot`; fix errors and review warnings.
7. Use `create_bot` or `update_bot` only after validation. They save inactive drafts; they do not activate a bot.
8. Use `simulate_bot` to test the initial message, each menu choice, fallback, error path and terminal path. Report untested branches honestly.

## Feature-specific references

### WhatsApp Mini Store and AI Shopping Assistant

- Use `store_catalog` blocks to configure product cards, then connect to `cart`. Multiple catalog blocks share one customer cart.
- Free supports 3 products per Store Catalog block; Starter supports 20 and Scale supports 100, with one image per product. Add more catalog blocks for additional categories.
- AI Shopping Assistant uses FlowBot-managed Sarvam; configure its greeting and business instructions, not a customer API key or model.
- It recommends products grounded in configured Store Catalog data and adds selected products to the shared cart. It does not check live inventory or invent product details.
- There is no global three-product recommendation cap: the assistant can recommend matching products across all configured Store Catalog blocks. Each individual Store Catalog block is limited by the account plan (Free 3, Starter 20, Scale 100).\n- Product cards are rendered one at a time in this order: image (if available), name/price, description, specifications, individual Add to Cart action, then the next product.\n- Customers can use Find more products or Finish shopping. Finish shopping routes directly to Cart.
- Cart supports quantity changes, item removal and checkout continuation. Follow with address/order steps and Payment Gateway or Payment Link.
- Order & Billing is a separate journey: up to 100 items per list, customer-facing `priceShown`, billing `priceUsed`, and a combined itemised bill.
- Native Mini Store data is separate from Shopify Admin product sync.

### AI Takeover and AI Reply

- AI Takeover is an optional AI-controlled navigation block. Read its live block schema before generating it; sensitive actions are disabled by default and must not be enabled casually.
- AI Reply and custom AI steps are optional. Normal FlowBot execution remains deterministic.
- Never invent provider credentials or put secrets into bot configs.

### Shopify

- Call `list_shopify_stores`; choose only a store connected to the authenticated FlowBot account.
- If the product cache is empty, ask the owner to sync products in FlowBot Integrations.
- `search_shopify_products` reads the last-synced cache and returns product/variant details without credentials.
- Simulator supports Shopify List/Search Products only. Other Shopify actions are blocked during simulation.
- Shopify product/order writes can affect a live store when an activated workflow runs. Never use live writes as tests.
- Shopify Admin sync does not automatically populate the native Mini Store.

### Channels and unsupported integrations

FlowBot currently supports WhatsApp providers Meta Cloud API, Twilio, Green API, Whapi.cloud and Whinta. Provider-specific interactive message support can vary. Instagram automation is not currently exposed as a FlowBot channel or MCP tool; do not claim it is supported.

## OAuth, tokens and revocation

OAuth uses Authorization Code + PKCE S256. OAuth token values are stored as SHA-256 hashes. Access tokens expire after one hour; refresh tokens expire after 30 days and rotate on use. The MCP endpoint also accepts legacy `fbm_` tokens.

OAuth endpoints:
- `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-protected-resource/mcp`
- `GET /.well-known/oauth-authorization-server`
- `POST /oauth/register`
- `GET /oauth/authorize`
- `POST /oauth/token`
- `POST /oauth/revoke`
- `DELETE /api/mcp/oauth` revokes Claude OAuth grants for the signed-in account.

Legacy manual token flow:
1. Sign in to FlowBot.
2. Make an authenticated `POST /api/mcp/token` request using the FlowBot session bearer token.
3. Copy the returned `fbm_...` token immediately; it is shown only once.
4. Configure the MCP client with `Authorization: Bearer YOUR_MCP_TOKEN`.
5. Revoke legacy tokens with authenticated `DELETE /api/mcp/token`.

## Security boundaries

- Every MCP request is scoped to the FlowBot user who authorized the token.
- Provider API keys, Shopify access tokens and payment gateway secrets are never returned by MCP tools.
- Bot reads and writes are restricted to the authenticated user's account.
- MCP-created and MCP-updated bots remain inactive drafts.
- Simulation uses an isolated MCP session and does not send live WhatsApp messages or perform live Shopify writes.
- MCP/Sidekick must never activate bots, send live messages or modify credentials.
