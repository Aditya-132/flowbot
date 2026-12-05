// Shopify integration landing page — factual capabilities only; hosted checkout and
// outbound WhatsApp delivery from Shopify webhooks are not yet supported.
module.exports = {
  path: "/shopify-whatsapp-integration",
  crumb: "Shopify WhatsApp integration",
  priority: "0.9",
  changefreq: "weekly",
  title: "Shopify WhatsApp Integration & Automation | FlowBot",
  desc: "Connect Shopify to FlowBot's visual WhatsApp automation builder. Search products, read orders and inventory, create products and draft orders, and trigger workflows from store events.",
  h1: "Connect Shopify to WhatsApp workflows with FlowBot",
  body: `
<article class="doc">
<p class="lead">Bring Shopify store operations into your WhatsApp automation workflows. Connect a Shopify store to <a href="/app">FlowBot's visual workflow builder</a>, then use dedicated Shopify nodes to look up products, check inventory, work with orders and react to store events.</p>
<div class="ownbanner"><div class="ownbig">Shopify data + visual WhatsApp automation</div><p>Connect your store once, choose a Shopify node, map workflow variables and route the result through your existing conversation logic.</p></div>
<h2>What the Shopify integration can do</h2>
<div class="grid">
 <div class="card"><h3>📦 Product operations</h3><p>List products, search using Shopify query syntax, fetch a product by ID, create a draft or active product, and update title, description and status.</p></div>
 <div class="card"><h3>📊 Inventory lookup</h3><p>Read variant inventory levels and location quantities for a product. Inventory updates are not currently supported.</p></div>
 <div class="card"><h3>🧾 Order operations</h3><p>List and search recent orders, fetch order details, update an order note, add order tags and create a draft order from a variant ID.</p></div>
 <div class="card"><h3>⚡ Store event triggers</h3><p>Start workflows for order created, updated, paid, cancelled or fulfilled events, and product created, updated or deleted events.</p></div>
</div>
<h2>Dedicated Shopify workflow nodes</h2>
<p>Find Shopify nodes in the Integrations palette. Each operation has its own node and configuration panel; a generic Shopify Action node remains available for existing workflows.</p>
<ul>
<li><strong>Products:</strong> List Products, Search Products, Get Product, Get Inventory, Create Product, Update Product.</li>
<li><strong>Orders:</strong> List Orders, Get Order, Update Order Note, Add Order Tags, Create Draft Order.</li>
<li><strong>Triggers:</strong> Order Created, Order Updated, Order Paid, Order Cancelled, Order Fulfilled, Product Created, Product Updated, Product Deleted.</li>
</ul>
<p>Action nodes save their response to a workflow variable and expose success/error branches. Product and order IDs can be mapped from earlier steps, for example <code>{productId}</code> or <code>{orderId}</code>. List/search operations return a page of records and a cursor in the response.</p>
<h2>Example: look up a customer's order</h2>
<ol class="steps">
<li><strong>Collect an order reference.</strong> Ask the customer for an order ID or capture it from an earlier step.</li>
<li><strong>Add Shopify — Get Order.</strong> Select your connected store and map the ID, for example <code>{orderId}</code>.</li>
<li><strong>Route the result.</strong> Use the success branch to format the returned order name, payment status, fulfillment status and total. Use the error branch for an order-not-found or API issue message.</li>
<li><strong>Reply in the conversation.</strong> Connect a WhatsApp message block after the action to display the result to the customer.</li>
</ol>
<h2>Connect a Shopify store</h2>
<ol class="steps">
<li>Open <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noopener noreferrer">Shopify Dev Dashboard</a> and create/configure your Shopify app.</li>
<li>Set the app URL and the exact FlowBot OAuth callback URL ending in <code>/api/shopify/callback</code>.</li>
<li>Enable Admin API scopes: <code>read_products</code>, <code>write_products</code>, <code>read_inventory</code>, <code>read_orders</code>, <code>write_orders</code> and <code>write_webhooks</code>.</li>
<li>Configure the FlowBot backend environment variables and encryption key as described in the <a href="/docs/shopify">Shopify setup documentation</a>.</li>
<li>Open FlowBot's Shopify integration panel, connect your <code>.myshopify.com</code> domain and approve the requested permissions.</li>
<li>Reconnect after changing scopes so Shopify can grant the new permissions. Enable workflow triggers and register webhook subscriptions when your public HTTPS callback is configured.</li>
</ol>
<h2>Shopify and WhatsApp Mini Store: how they fit together</h2>
<p>FlowBot has two related but distinct commerce capabilities. The <a href="/whatsapp-mini-store">WhatsApp Mini Store</a> uses Store Catalog and Cart blocks to build a chat-based product selection and order-collection journey. The Shopify integration adds Admin API operations and store-event triggers to workflows. Automatic Shopify catalogue mirroring into Mini Store, Shopify Storefront cart creation and Shopify-hosted checkout redirects are not currently included.</p>
<h2>Current limitations</h2>
<ul>
<li>Product sync is a manual operation capped at 1,000 products per request; it is not a continuous background sync.</li>
<li>Product create/update currently covers title, description and status. Variant editing, images and inventory writes are not supported.</li>
<li>Order updates are limited to notes and tags. Fulfillment, refunds, payment capture and cancellations are not exposed as write actions.</li>
<li>Shopify webhook-triggered workflows execute server-side, but their results are not automatically delivered as outbound WhatsApp messages. Use the normal customer conversation flow for customer-facing replies.</li>
<li>Storefront cart and hosted checkout redirect are not implemented. Draft Order creation is an Admin API action, not a completed customer checkout.</li>
<li>Test OAuth, permissions, API operations and webhook delivery against a Shopify development store before production use.</li>
</ul>
<p>For implementation details, see the <a href="/docs/shopify">Shopify integration guide</a> and the <a href="/docs/blocks">FlowBot block reference</a>.</p>
</article>`,
  faqs: [
    { q: "Can FlowBot connect my Shopify store to WhatsApp?", a: "Yes. Connect Shopify through OAuth, then use Shopify workflow nodes alongside your WhatsApp conversation blocks. The integration provides product and order Admin API actions and store-event triggers." },
    { q: "Can I search Shopify products from a WhatsApp conversation?", a: "A workflow can collect a search term, run Shopify Search Products and use the returned product data in subsequent blocks. Automatic catalogue mirroring into the Mini Store is not currently supported." },
    { q: "Can FlowBot check Shopify order status?", a: "Yes. Use Shopify Get Order with a Shopify GraphQL order ID, then format its financial status, fulfillment status, customer and total in a WhatsApp message." },
    { q: "Does FlowBot support Shopify inventory updates?", a: "No. The current integration can read product variant inventory levels, but it does not write inventory quantities." },
    { q: "Can Shopify send an automatic WhatsApp message when an order is paid?", a: "The Order Paid webhook can start a FlowBot workflow, but webhook-triggered workflow replies are not currently sent as outbound WhatsApp messages automatically." },
    { q: "Does Shopify integration include cart and checkout?", a: "Not yet. FlowBot supports its own WhatsApp Mini Store catalog and cart journey, and Shopify Admin API draft order creation. Shopify Storefront cart and hosted checkout redirect are not implemented." }
  ]
};
