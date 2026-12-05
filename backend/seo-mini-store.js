// Interactive WhatsApp-style storefront demo used by the public SEO landing page.
module.exports = {
  path: "/whatsapp-mini-store",
  crumb: "WhatsApp Mini Store",
  priority: "0.9",
  changefreq: "weekly",
  title: "WhatsApp Mini Store Builder — Catalog, Cart & Orders | FlowBot",
  desc: "Create a WhatsApp Mini Store with product catalogs, multi-item carts, order collection and payment steps. Explore the interactive demo and build your store with FlowBot for free.",
  h1: "Turn WhatsApp into your online store",
  body: `
<article class="doc">
<style>
.store-demo{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(300px,.9fr);gap:24px;align-items:start;margin:24px 0 34px}
.hero{align-items:flex-start}
.hero .ownbanner p{color:#fff}
.hero-store-preview{flex:1 1 420px;min-width:0}
.hero>.ownbanner{flex:1 1 100%}
.hero .store-phone{max-width:520px}
#try-store .store-demo{display:block}
.store-phone{background:#e9f1ec;border:1px solid #cbd9cf;border-radius:24px;padding:12px;max-width:560px;width:100%;margin:0 auto;box-shadow:0 18px 48px rgba(11,40,24,.13)}
.store-chat{background:#efeae2;border-radius:16px;overflow:hidden}
.store-wa-head{display:flex;align-items:center;gap:10px;background:#075e54;color:#fff;padding:13px 15px}
.store-wa-avatar{width:38px;height:38px;border-radius:50%;background:#d8f5df;color:#075e54;display:grid;place-items:center;font-weight:900}
.store-wa-head small{display:block;color:#cce9df;font-size:12px}
.store-chat-body{padding:15px;background-color:#efeae2;background-image:radial-gradient(#d9d2c7 .6px,transparent .6px);background-size:14px 14px}
.store-bubble{background:#fff;border-radius:4px 13px 13px 13px;padding:12px;margin:0 0 12px;max-width:96%;box-shadow:0 1px 2px #00000012;font-size:14px}
.store-bubble p{margin:4px 0 0;font-size:13px;color:#52645a}
.store-products{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:10px}
.store-product{background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e0e8e1;min-width:0}
.store-product img{width:100%;height:118px;object-fit:cover;display:block;background:#e7eee8}
.store-product-info{padding:9px}
.store-product h3{font-size:13px;margin:0 0 3px}
.store-product .store-price{font-weight:800;color:#0e7a4b;font-size:14px}
.store-product button,.store-cart-button{border:0;border-radius:7px;background:#128c7e;color:#fff;font:inherit;font-size:12px;font-weight:700;padding:8px 10px;cursor:pointer;width:100%;margin-top:7px}
.store-product button:hover,.store-cart-button:hover{background:#075e54}
.store-cartbar{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fff;border-top:1px solid #dce5dc;padding:12px 14px}
.store-cartbar strong{font-size:14px}
.store-cartbar span{font-size:12px;color:#52645a}
.store-cart-button{width:auto;margin:0;white-space:nowrap;padding:10px 14px}
.store-side h2{margin-top:0}
.store-side .card{margin:12px 0}
.store-cart-panel{display:none;background:#fff;border-radius:10px;padding:12px;margin-top:10px;border:1px solid #dce5dc}
.store-cart-panel.open{display:block}
.store-cart-row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #edf1ed;font-size:13px}
.store-cart-row button{border:0;background:none;color:#b42318;cursor:pointer;font-size:18px;padding:0 5px}
.store-demo-note{font-size:12px;color:#64766b;margin:10px 2px}
@media(max-width:760px){.store-demo{grid-template-columns:1fr}.store-phone{max-width:100%}.store-product img{height:100px}}
</style>
<section class="hero">
  <div>
    <p class="ownline">🛍️ Your storefront. Inside WhatsApp.</p>
    <h1>Build a WhatsApp Mini Store your customers can shop in</h1>
    <p class="lead">Let customers discover products, check prices, add items to a cart and place an order without jumping between apps. FlowBot helps you build a WhatsApp shopping experience with visual Store Catalog and Cart blocks — no separate e-commerce website required.</p>
    <a class="cta big" href="/app">Build your WhatsApp store free</a>
    <p class="sub">Try the interactive demo below · No signup needed to explore the builder</p>
  </div>
  <div class="hero-store-preview">
    <div class="store-phone">
      <div class="store-chat">
        <div class="store-wa-head">
          <div class="store-wa-avatar">S</div>
          <div><strong>Studio Store</strong><small>Business account · Demo store</small></div>
        </div>
        <div class="store-chat-body">
          <div class="store-bubble"><strong>Hey there! 👋 Welcome to Studio Store.</strong><p>Take a look at our bestsellers. Tap Add to cart to pick your favourites.</p></div>
          <div class="store-bubble">
            <strong>Featured products</strong><p>Handpicked essentials, ready to add to your bag.</p>
            <div class="store-products">
              <article class="store-product"><img src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&amp;fit=crop&amp;w=500&amp;q=80" alt="Red running sneaker" loading="lazy" width="500" height="360"><div class="store-product-info"><h3>Everyday Sneakers</h3><div class="store-price">₹1,499</div><button type="button" data-add="sneakers">Add to cart</button></div></article>
              <article class="store-product"><img src="https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&amp;fit=crop&amp;w=500&amp;q=80" alt="Minimal wrist watch" loading="lazy" width="500" height="360"><div class="store-product-info"><h3>Classic Watch</h3><div class="store-price">₹2,199</div><button type="button" data-add="watch">Add to cart</button></div></article>
              <article class="store-product"><img src="https://images.unsplash.com/photo-1503602642458-232111445657?auto=format&amp;fit=crop&amp;w=500&amp;q=80" alt="Modern home chair" loading="lazy" width="500" height="360"><div class="store-product-info"><h3>Studio Chair</h3><div class="store-price">₹3,499</div><button type="button" data-add="chair">Add to cart</button></div></article>
              <article class="store-product"><img src="https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&amp;fit=crop&amp;w=500&amp;q=80" alt="Wireless headphones" loading="lazy" width="500" height="360"><div class="store-product-info"><h3>Wireless Headphones</h3><div class="store-price">₹1,899</div><button type="button" data-add="headphones">Add to cart</button></div></article>
            </div>
          </div>
          <div class="store-bubble" id="store-feedback" aria-live="polite">Choose a product to start your cart.</div>
        </div>
        <div class="store-cartbar"><div><strong id="store-cart-count">Your cart · 0 items</strong><br><span id="store-cart-total">Total ₹0</span></div><button type="button" class="store-cart-button" id="store-toggle-cart">View cart</button></div>
      </div>
      <div class="store-cart-panel" id="store-cart-panel" aria-live="polite">
        <strong>Your shopping cart</strong><div id="store-cart-items"><p class="store-demo-note">Your cart is empty.</p></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding-top:12px"><strong>Subtotal</strong><strong id="store-cart-subtotal">₹0</strong></div>
        <button type="button" class="store-cart-button" id="store-checkout" style="width:100%;margin-top:12px">Continue to checkout</button>
        <p class="store-demo-note">Demo only — no payment or real order is created.</p>
      </div>
    </div>
  </div>
  <div class="ownbanner">
    <div class="ownbig">A shop that lives in the chat your customers already open.</div>
    <p>Show products, guide shoppers through a catalog, collect cart items and connect the next step of your order journey — all in one WhatsApp conversation.</p>
  </div>
</section>

<section id="try-store">
  <h2>How this WhatsApp Mini Store works</h2>
  <p>Explore the interactive store preview above. Add products, open the cart and try the sample checkout. It does not charge a payment method or send a real order.</p>
  <div class="store-demo">
    <div class="store-side">
      <h2>A shopping flow, not just a product gallery</h2>
      <div class="card"><h3>1. Browse the catalog</h3><p>Customers see product names, photos, descriptions and prices in a familiar chat-led experience.</p></div>
      <div class="card"><h3>2. Add products to cart</h3><p>Every tap adds an item to the cart. Customers can review their picks and adjust quantities before checkout.</p></div>
      <div class="card"><h3>3. Continue the order journey</h3><p>Connect the Cart block to address collection, order confirmation, a payment link or a payment gateway in your flow.</p></div>
      <div class="card"><h3>4. Keep the conversation yours</h3><p>Build the customer journey visually, test it in FlowBot's simulator and connect your WhatsApp provider when ready.</p></div>
      <a class="cta" href="/app">Create your own Mini Store →</a>
    </div>
  </div>
</section>

<section>
  <h2>What you can build with FlowBot Mini Store</h2>
  <div class="grid">
    <div class="card"><h3>📸 Product catalogs</h3><p>Add product names, prices, descriptions, specifications and optional product photos. Each Store Catalog block supports up to three products.</p></div>
    <div class="card"><h3>🛒 One customer cart</h3><p>Collect products from connected Store Catalog blocks into a cart where customers can review items, update quantities and remove products.</p></div>
    <div class="card"><h3>💳 Payment journeys</h3><p>Connect a Payment Link or Payment Gateway block after the cart to continue into your chosen payment flow.</p></div>
    <div class="card"><h3>📦 Order collection</h3><p>Continue from the cart into your own flow for delivery details, order confirmation, support or an external order API.</p></div>
  </div>
</section>

<section>
  <h2>How to create your WhatsApp online store</h2>
  <ol class="steps">
    <li><strong>Open FlowBot.</strong> Start in the <a href="/app">visual builder</a> — you can explore in guest mode.</li>
    <li><strong>Add a Store Catalog block.</strong> Enter your products, prices, descriptions and optional images. Add more catalog blocks for more categories.</li>
    <li><strong>Connect a Cart block.</strong> Link your catalogs to a cart so customers can review selected products and quantities.</li>
    <li><strong>Build checkout.</strong> Connect address collection, order confirmation and your payment step after the cart.</li>
    <li><strong>Test and launch.</strong> Try the full journey in the simulator, then connect your WhatsApp provider and activate your bot.</li>
  </ol>
  <p>Need help with setup? Follow the <a href="/how-to-make-a-whatsapp-bot">WhatsApp bot setup guide</a> or read the <a href="/docs">FlowBot documentation</a>.</p>
</section>

<section>
  <h2>Connect your WhatsApp store workflows with Shopify</h2>
  <p>Already manage products and orders in Shopify? FlowBot also offers a separate <a href="/shopify-whatsapp-integration">Shopify integration</a> with workflow nodes for product search, product details, inventory lookup, order lookup, order tags, draft orders and store-event triggers. Use these actions alongside your WhatsApp conversation blocks to build support and commerce workflows.</p>
  <div class="grid">
    <div class="card"><h3>🔎 Find products in Shopify</h3><p>Search the Shopify catalogue from a workflow and use the returned product information in later steps.</p></div>
    <div class="card"><h3>🧾 Look up orders</h3><p>Fetch an order payment and fulfillment status, then format a customer-facing reply in your conversation flow.</p></div>
    <div class="card"><h3>⚡ React to store events</h3><p>Use order and product webhooks to start workflows for supported Shopify events.</p></div>
  </div>
  <p><strong>Know the difference:</strong> Store Catalog and Cart are FlowBot native WhatsApp Mini Store blocks. Shopify Admin API actions and triggers are a separate integration. Automatic Shopify catalogue sync into the Mini Store, Shopify-hosted checkout and automatic WhatsApp replies from webhook-triggered workflows are not currently supported.</p>
  <a class="cta" href="/shopify-whatsapp-integration">Explore Shopify integration →</a>
</section>
<section>
  <h2>WhatsApp store builder for small businesses and growing brands</h2>
  <p>Whether you sell fashion, accessories, home products, gifts, food or handmade goods, a WhatsApp storefront gives customers a familiar place to ask questions and shop. FlowBot combines the Mini Store with a visual chatbot builder, so the same conversation can answer FAQs, recommend products, collect details and route customers to your team.</p>
  <p>Unlike a static catalog link, your store can be part of a complete automated customer journey. You choose the messages, branches, checkout steps and integrations — and can test the flow before connecting a live number.</p>
</section>
</article>
<script>
(function(){
  var products={sneakers:{name:"Everyday Sneakers",price:1499},watch:{name:"Classic Watch",price:2199},chair:{name:"Studio Chair",price:3499},headphones:{name:"Wireless Headphones",price:1899}};
  var cart={};
  var panel=document.getElementById("store-cart-panel");
  var items=document.getElementById("store-cart-items");
  var count=document.getElementById("store-cart-count");
  var totalLabel=document.getElementById("store-cart-total");
  var subtotal=document.getElementById("store-cart-subtotal");
  var feedback=document.getElementById("store-feedback");
  function money(value){return "₹"+value.toLocaleString("en-IN");}
  function totals(){var quantity=0,amount=0;Object.keys(cart).forEach(function(id){quantity+=cart[id];amount+=cart[id]*products[id].price;});return {quantity:quantity,amount:amount};}
  function render(){
    var t=totals();
    count.textContent="Your cart · "+t.quantity+" item"+(t.quantity===1?"":"s");
    totalLabel.textContent="Total "+money(t.amount);
    subtotal.textContent=money(t.amount);
    if(!t.quantity){items.innerHTML='<p class="store-demo-note">Your cart is empty.</p>';return;}
    items.innerHTML=Object.keys(cart).filter(function(id){return cart[id]>0;}).map(function(id){
      var p=products[id];
      return '<div class="store-cart-row"><div><strong>'+p.name+'</strong><br>'+money(p.price)+' × '+cart[id]+'</div><div><button type="button" data-minus="'+id+'" aria-label="Remove one '+p.name+'">−</button> '+cart[id]+' <button type="button" data-plus="'+id+'" aria-label="Add one '+p.name+'">+</button></div></div>';
    }).join("");
  }
  document.addEventListener("click",function(event){
    var add=event.target.closest("[data-add]"),plus=event.target.closest("[data-plus]"),minus=event.target.closest("[data-minus]");
    if(add){var id=add.getAttribute("data-add");cart[id]=(cart[id]||0)+1;feedback.textContent=products[id].name+" added to your cart.";render();}
    if(plus){var pid=plus.getAttribute("data-plus");cart[pid]=(cart[pid]||0)+1;render();}
    if(minus){var mid=minus.getAttribute("data-minus");cart[mid]=Math.max(0,(cart[mid]||0)-1);if(!cart[mid])delete cart[mid];render();}
  });
  document.getElementById("store-toggle-cart").addEventListener("click",function(){panel.classList.toggle("open");});
  document.getElementById("store-checkout").addEventListener("click",function(){
    var t=totals();
    if(!t.quantity){feedback.textContent="Add a product before checkout.";panel.classList.remove("open");return;}
    feedback.textContent="Sample checkout ready! Your demo cart total is "+money(t.amount)+". In your own store, connect this step to address collection and payment.";
    panel.classList.remove("open");
    feedback.scrollIntoView({behavior:"smooth",block:"nearest"});
  });
  render();
})();
</script>`,
  faqs: [
    { q: "Can I create an online store inside WhatsApp with FlowBot?", a: "Yes. Use Store Catalog blocks to show products and a Cart block to collect selected items. Connect the cart to your own order collection and payment steps to build a WhatsApp shopping journey." },
    { q: "Can customers add multiple products to one cart?", a: "Yes. A Cart block collects products from connected Store Catalog blocks for the current customer. Customers can review items, change quantities and remove products." },
    { q: "How many products can I add to a Store Catalog block?", a: "Each Store Catalog block supports up to three products, with one optional image per product. You can add more Store Catalog blocks for other product categories." },
    { q: "Can I collect payments through my WhatsApp store?", a: "You can connect a Payment Link or Payment Gateway block after the cart. Payment setup depends on the gateway and credentials you configure." },
    { q: "Can I connect Shopify to FlowBot?", a: "Yes. FlowBot has a separate Shopify integration with product and order lookup actions, inventory reads, product create/update, order tags, draft orders and store-event triggers. See the Shopify integration guide for current capabilities and limitations." },
    { q: "Does the Mini Store automatically sync products from Shopify?", a: "Not currently. Mini Store products are configured in Store Catalog blocks. Shopify product search and lookup are available as workflow actions, but automatic catalogue mirroring is not implemented." },
    { q: "Does the Mini Store use Shopify checkout?", a: "Not currently. You can connect your own order collection and payment steps after the cart. Shopify Storefront cart and hosted checkout redirect are not yet implemented." },
    { q: "Do I need a separate e-commerce website?", a: "No separate storefront website is required for the WhatsApp conversation flow. You can build the catalog, cart and checkout journey in FlowBot and connect your WhatsApp provider." }
  ]
};
