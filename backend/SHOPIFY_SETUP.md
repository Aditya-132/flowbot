# Shopify integration setup (FlowBot)

This branch includes Shopify OAuth, encrypted expiring offline tokens, product sync, workflow action blocks, and Shopify webhook-triggered workflows.

## Shopify app configuration

Create an app in the Shopify Dev Dashboard and configure:

- App URL: your FlowBot app URL.
- Allowed redirect URL: the exact value of `SHOPIFY_REDIRECT_URI`.
- Admin API scopes: `read_products,write_products,read_inventory,read_orders,write_orders,write_webhooks`.
- Distribution: choose the distribution model that allows the merchants you intend to onboard.

The app requests expiring offline access tokens. If the scopes are changed after a store has already connected, update the app configuration and reconnect the store so the merchant grants the new permissions.

## Backend environment variables

Set these on the FlowBot backend / Vercel Preview environment:

- `SHOPIFY_API_KEY`: Shopify app client ID.
- `SHOPIFY_API_SECRET`: Shopify app client secret. Rotate any secret previously exposed in chat or logs.
- `SHOPIFY_TOKEN_ENCRYPTION_KEY`: a dedicated 32-byte key, supplied as 64 hex characters or base64.
- `SHOPIFY_REDIRECT_URI`: absolute public URL ending in `/api/shopify/callback`.
- `APP_URL`: public FlowBot URL; Shopify webhook callback URLs are built from this value.
- `SHOPIFY_API_VERSION`: optional; defaults to `2026-10`.

Generate an encryption key with `openssl rand -hex 32`. Keep it stable; changing it makes previously stored Shopify tokens unreadable. Never commit secrets or paste them into source code.

For a Preview deployment, both `APP_URL` and `SHOPIFY_REDIRECT_URI` must use that Preview deployment's HTTPS domain. Add the exact callback URL to the Shopify app's allowed redirection URLs.

## Connection and management

- `GET /api/shopify/connect?shop=your-store.myshopify.com` — authenticated; starts OAuth. The frontend uses `format=json` to obtain the authorization URL without losing the bearer session.
- `GET /api/shopify/callback` — validates Shopify HMAC and signed state, then stores encrypted expiring tokens.
- `GET /api/shopify/status` — authenticated; lists connected stores.
- `POST /api/shopify/:shop/products/sync` — authenticated; fetches and caches up to 1,000 products per request (10 pages of 100).
- `POST /api/shopify/:shop/webhooks/register` — authenticated; registers order created/updated/paid/cancelled/fulfilled and product created/updated/deleted webhook subscriptions.
- `POST /api/shopify/webhook/:shop` — public Shopify webhook receiver; validates the raw-body HMAC and deduplicates webhook delivery IDs.
- `DELETE /api/shopify/:shop` — authenticated; disconnects the store and removes its cached products.

## Workflow builder

Under the builder's Integrations category:

- **Shopify Trigger**: Order Created, Updated, Paid, Cancelled, Fulfilled; Product Created, Updated, Deleted. Connect the block to the next workflow block. The flow must be activated and the store's webhook subscriptions registered.
- **Shopify Action**: List Products, Search Products, Get Product, Get Inventory, Create/Update Product, List Orders, Get Order, Update Order Note, Add Order Tags, and Create Draft Order. The result is saved to the configured variable; the block has success/error output branches. List operations return up to 20 records plus a pagination cursor. Dedicated nodes are available in the Integrations palette, while the generic Shopify Action block remains for existing flows.

Webhook event variables include `{shopifyEvent}`, `{shopifyShop}`, `{orderId}`, `{productId}`, `{orderName}`, and `{customerEmail}`. The full event JSON is stored in `shopifyPayload`. `orderId` is populated only for order events and `productId` only for product events.

## Current limitations

- Product sync is manual and capped at 1,000 products per request; it is not a background/incremental sync.
- Product create/update currently supports title, description, and status; it does not manage variants, inventory quantities, or images. Inventory is read-only.
- Order update currently changes the order note only; it does not capture payment, fulfill, refund, or cancel orders.
- Webhook-triggered workflow replies are logged server-side; they are not sent as outbound WhatsApp messages by this integration yet.
- Shopify Storefront cart/checkout and Shopify-hosted checkout redirect are not implemented in this branch.
- Runtime OAuth, Shopify API permissions, webhook delivery, database, and end-to-end behavior must be tested against a real development store before production.
