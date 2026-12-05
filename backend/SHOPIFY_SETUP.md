# Shopify integration setup (FlowBot)

This branch adds the backend foundation for connecting a merchant's Shopify store and syncing its products.

## Shopify app configuration

Create an app in the Shopify Dev Dashboard and configure:

- App URL: your FlowBot app URL.
- Redirect URL: the exact value of `SHOPIFY_REDIRECT_URI`.
- Scopes: `read_products,read_inventory,read_orders`.
- Distribution: choose the distribution model that allows the merchants you intend to onboard.

The OAuth flow requests expiring offline access tokens. Shopify's current requirements make expiring offline tokens important for new apps.

## Backend environment variables

Set these on the FlowBot backend:

- `SHOPIFY_API_KEY`: Shopify app client ID.
- `SHOPIFY_API_SECRET`: Shopify app client secret.
- `SHOPIFY_TOKEN_ENCRYPTION_KEY`: a dedicated 32-byte key, supplied as 64 hex characters or base64.
- `SHOPIFY_REDIRECT_URI`: absolute public backend URL ending in `/api/shopify/callback`.
- `APP_URL`: public FlowBot frontend URL used after OAuth completes.
- `SHOPIFY_API_VERSION`: optional; defaults to `2026-10`.

Generate an encryption key with `openssl rand -hex 32`. Keep it stable; changing it makes previously stored Shopify tokens unreadable.

## Current backend endpoints

- `GET /api/shopify/connect?shop=your-store.myshopify.com` — authenticated; starts OAuth.
- `GET /api/shopify/callback` — validates Shopify's callback and stores encrypted expiring tokens.
- `GET /api/shopify/status` — authenticated; lists connected stores for the FlowBot user.
- `POST /api/shopify/:shop/products/sync` — authenticated; fetches the first 100 products and caches them.
- `DELETE /api/shopify/:shop` — authenticated; disconnects the store and removes its cached products.

## Not complete yet

The builder UI, incremental/paginated product sync, webhook subscriptions and delivery verification, mapping Shopify products into Store Catalog blocks, and Shopify-hosted checkout/cart creation still need implementation. The current product sync is an initial manual sync, not yet a live synchronization system.
