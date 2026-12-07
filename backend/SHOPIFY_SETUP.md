# Shopify integration — FlowBot

This guide documents the Shopify Admin API integration currently available in FlowBot. It covers OAuth, permissions, dedicated workflow nodes, event triggers, Simulator product cards, Claude MCP access, testing and known limitations.

## Capability summary

- OAuth connection with encrypted, expiring offline access tokens.
- Product operations: list, search, get, create and update.
- Inventory: read variant inventory levels by location.
- Order operations: list, get, update order note, add tags and create draft orders.
- Store events: order created/updated/paid/cancelled/fulfilled and product created/updated/deleted.
- Action results are saved to a workflow variable and expose success/error branches.

## Shopify app configuration

Create/select an app in the [Shopify Dev Dashboard](https://dev.shopify.com/dashboard).

- App URL: the public FlowBot deployment being tested.
- Allowed redirect URL: exact value of `SHOPIFY_REDIRECT_URI`, ending in `/api/shopify/callback`.
- Admin API scopes: `read_products,write_products,read_inventory,read_orders,write_orders`. Shopify does not define a `write_webhooks` OAuth scope; webhook subscriptions are authorized by the scopes required for each topic.
- Release an app version after changing scopes. Existing connected stores must reconnect to grant newly added permissions.
- Choose a distribution model that permits the merchants you intend to onboard.

## Backend environment variables

Set these on the FlowBot backend / Vercel Preview environment:

| Variable | Description |
|---|---|
| `SHOPIFY_API_KEY` | Shopify app client ID |
| `SHOPIFY_API_SECRET` | Shopify app client secret; keep it in deployment secrets |
| `SHOPIFY_TOKEN_ENCRYPTION_KEY` | Dedicated 32-byte key as 64 hex characters or base64 |
| `SHOPIFY_REDIRECT_URI` | Public HTTPS callback ending in `/api/shopify/callback` |
| `APP_URL` | Public HTTPS FlowBot URL used to construct webhook callback URLs |
| `SHOPIFY_API_VERSION` | Optional Admin API version; defaults to `2026-10` |

Generate the encryption key locally using `openssl rand -hex 32`. Keep it stable: changing it makes stored Shopify tokens unreadable. Never commit secrets or paste them into source code or chat.

For Preview testing, both `APP_URL` and `SHOPIFY_REDIRECT_URI` must use the Preview deployment domain. Add that exact callback URL to Shopify's allowed redirection URLs. Do not use the production domain for a Preview deployment.

## OAuth and management endpoints

- `GET /api/shopify/connect?shop=your-store.myshopify.com` — authenticated OAuth start.
- `GET /api/shopify/callback` — validates Shopify HMAC and signed state, then stores encrypted expiring tokens.
- `GET /api/shopify/status` — authenticated connected-store list.
- `POST /api/shopify/:shop/products/sync` — authenticated manual product sync, up to 1,000 products per request (10 pages of 100).
- `POST /api/shopify/:shop/webhooks/register` — authenticated webhook registration.
- `POST /api/shopify/webhook/:shop` — public webhook receiver; validates raw-body HMAC and deduplicates webhook delivery IDs.
- `DELETE /api/shopify/:shop` — authenticated disconnect and cached-product cleanup.

## Dedicated workflow nodes

Open the FlowBot visual builder and choose **Integrations**. Each operation has its own dedicated node. The generic Shopify Action node remains available for older flows.

### Products

| Node | Behavior |
|---|---|
| List Products | Recent products with variant details |
| Search Products | Shopify product search using Shopify query syntax |
| Get Product | Product details and variants by Shopify GraphQL ID |
| Get Inventory | Read inventory levels and quantities for product variants |
| Create Product | Create a product; draft is the default |
| Update Product | Update title, description and status |

### Orders

| Node | Behavior |
|---|---|
| List Orders | Recent orders, optionally filtered using Shopify query syntax |
| Get Order | Order/customer details, financial status, fulfillment status and total |
| Update Order Note | Change the order note |
| Add Order Tags | Add comma-separated tags |
| Create Draft Order | Create a draft order from a Shopify variant GraphQL ID and quantity; optional email and note |

Action nodes save the response under the configured variable (default `shopifyResult`) and expose **success** and **error** branches. Resource IDs can be mapped from earlier steps with placeholders such as `{productId}` and `{orderId}`.

List/search operations return up to 20 records plus a pagination cursor. They do not automatically loop through all pages.

## Shopify Trigger events

- Orders: Order Created, Order Updated, Order Paid, Order Cancelled, Order Fulfilled.
- Products: Product Created, Product Updated, Product Deleted.

Connect the trigger to the rest of the flow, save and activate the flow, then enable workflow triggers for the connected store. A public HTTPS `APP_URL` is required before webhook registration can succeed.

Webhook variables include `{shopifyEvent}`, `{shopifyShop}`, `{orderId}`, `{productId}`, `{orderName}`, `{customerEmail}` and the complete `{shopifyPayload}`. Order IDs are populated only for order events; product IDs only for product events.

## Example: customer order lookup

1. Ask the customer for an order reference and store it as `orderId`.
2. Connect **Shopify — Get Order** and map the Shopify GraphQL order ID.
3. On success, use the returned order name, financial status, fulfillment status and total in a WhatsApp message.
4. On error, explain that the order could not be found or ask the customer to contact support.

Use Shopify GraphQL IDs (GIDs), for example `gid://shopify/Order/...` and `gid://shopify/Product/...`. A display name or SKU is not a resource ID.

## Test with a development store

1. Create a Shopify development store and add products with variants.
2. Connect it to the FlowBot Preview deployment.
3. Test List Products, Search Products, Get Product and Get Inventory.
4. Create a draft product and draft order; verify them in Shopify Admin.
5. Create test orders and exercise order webhook triggers.
6. Test invalid IDs, missing scopes and both success/error branches.
7. Verify webhook registration and delivery in server logs before production use.

## Simulator product cards and Claude MCP

The FlowBot Simulator does not call Shopify's live Admin API. The **List Products** and **Search Products** nodes read the last synced product cache scoped to the signed-in FlowBot user and selected store domain. This keeps Simulator read-only and allows tests without making Shopify API calls.

1. Connect the store from FlowBot Integrations and approve the requested scopes.
2. Run **Sync products** and confirm the sync returned products.
3. Set the Shopify block's store field to the exact connected `.myshopify.com` domain.
4. Run the Simulator. List/Search results are returned as structured WhatsApp-style product cards (image, title, price and variant details).
5. Wire output port 0 to the success journey and port 1 to a useful error/fallback journey.

The Claude MCP connector has account-scoped read-only tools:
- `list_shopify_stores` — connected store domains, cached product count and last sync time.
- `search_shopify_products` — search the synced catalog without exposing Shopify credentials.
- `get_integration_reference` — retrieve this guide's integration rules and limitations.
- `simulate_bot` — test a saved flow; Shopify List/Search use the same synced cache and return structured product-card data.

Claude must read `get_flowbot_knowledge`, `get_block_reference`, `get_integration_reference(shopify)` and `get_workflow_rules` before building Shopify flows, then call `validate_bot` and simulate each meaningful branch. Other Shopify actions are blocked during MCP simulation. Live product/order writes remain possible only through an activated flow and the connected store's granted scopes.

The Shopify Admin integration is separate from the native WhatsApp Mini Store. Store Catalog and Cart do not automatically mirror Shopify products; each Store Catalog block supports up to three manually configured products, and catalog blocks share one customer cart.

## Troubleshooting

- **Redirect URI mismatch:** exact scheme, hostname and callback path must match Shopify's allowed redirect URL and `SHOPIFY_REDIRECT_URI`.
- **OAuth/HMAC failure:** check the matching app client ID/secret and confirm the deployment is using the current secret.
- **Store not connected:** use the permanent `.myshopify.com` domain, not the Shopify admin URL or storefront password URL.
- **Access denied:** release the app version with the required scopes and reconnect the store.
- **Webhook registration failure:** check that `APP_URL` is public HTTPS and the app has the access scopes required by each webhook topic. Order topics also require the relevant order access and protected customer data configuration.
- **Resource not found:** pass the correct Shopify GraphQL GID.

## Current limitations — important

- Product sync is manual and capped at 1,000 products per request; no automatic/incremental background sync.
- Product create/update supports title, description and status only. Variant editing, images and inventory writes are not supported. Inventory is read-only.
- Order write operations are limited to note updates, tags and draft-order creation. Fulfillment, refunds, payment capture and cancellation actions are not exposed.
- Shopify webhook-triggered workflows execute server-side, but their results are not automatically delivered as outbound WhatsApp messages.
- Shopify Storefront cart and Shopify-hosted checkout redirect are not implemented. Draft Order creation is not a completed checkout.
- Webhook processing is synchronous; a durable queue and production-scale retry architecture are not included.
- Real-store OAuth, permission, webhook and end-to-end testing is required before production rollout.

## Related pages

- [Shopify + WhatsApp integration overview](https://flochatbot.com/shopify-whatsapp-integration)
- [WhatsApp Mini Store](https://flochatbot.com/whatsapp-mini-store)
- [FlowBot documentation](https://flochatbot.com/docs)
