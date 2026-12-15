// ============================================================
// Documentation — server-rendered /docs pages.
// Same chrome as the marketing pages (see seo.js) with a docs
// sidebar, prev/next links and TechArticle structured data.
// Content is grounded in the actual engine (engine.js), codegen
// and widget behavior — keep it in sync when those change.
// ============================================================

const seo = require("./seo");
const { CANONICAL } = seo;
const { listBlocks, PORT_RULES } = require("./block-catalog");

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderBlockGuide() {
  const blocks = listBlocks();
  const runtime = {
    welcome: "Starts a new customer session and sends the configured greeting. It is the single entry point and cannot receive an incoming connection.",
    menu: "Sends the configured numbered choices, waits for the customer's selection, stores the selected choice, and follows the output matching that option.",
    clickable_menu: "Attempts to send native WhatsApp reply buttons. When the provider or button limits do not allow them, it falls back to a numbered text menu; the selected option determines the branch.",
    faq: "Checks incoming customer messages against configured keywords and sends the matching answer. The customer can type 0 to leave FAQ handling and continue down the connected path.",
    collect: "Sends the question, waits for a reply, saves that reply under the configured variable name, then continues.",
    goodbye: "Sends the final message, ends the current conversation and clears its session so a later message starts again at Welcome.",
    text: "Sends the configured text, interpolating available session variables, and immediately continues to its next block.",
    quick_reply: "Sends short choices, waits for the reply, stores the selected choice and routes to the corresponding option connection.",
    link: "Sends the configured message and URL, with supported variable placeholders resolved from the customer's session.",
    image: "Sends the caption and media URL as a link. Use the Media block when you need the provider's native media upload behavior.",
    coupon: "Sends the configured offer text and coupon code; it does not validate or redeem the code against a store.",
    product_card: "Formats one configured product's name, price, description and link into a customer-facing product message.",
    catalog: "Formats the configured product or service entries into a compact text catalogue; it does not query a live inventory system.",
    product_search: "Matches the customer's search text against the products configured in the block, then follows found or not-found output.",
    order_status: "Asks for an order ID and sends the configured acknowledgement. For a real order lookup, connect an HTTP Request block to your store or order API.",
    tracking_link: "Collects a tracking ID and builds a tracking URL from the configured base URL and that ID.",
    appointment: "Asks the customer for a preferred appointment date/time and stores the response for later confirmation or API processing.",
    booking_confirm: "Sends the configured booking confirmation, typically using variables collected earlier such as the customer's name and appointment time.",
    lead_qualify: "Presents qualification choices such as budget or intent, stores the answer and routes each choice to its own branch.",
    collect_email: "Waits for an email reply, validates its format, stores it in the email variable and continues.",
    collect_phone: "Waits for a phone reply, checks that it contains a plausible minimum number of digits, stores it and continues.",
    collect_address: "Asks for a delivery/postal address, stores the customer's reply and continues.",
    csat: "Asks for a 1–5 rating, stores the rating and routes to the matching score output. Unwired scores use the documented fallback connection.",
    feedback: "Collects free-text feedback, stores it for later use and continues.",
    language: "Shows the configured language choices, stores the selected language and routes to the matching language branch.",
    business_hours: "Compares the current time in the configured timezone with the opening-hours window, including supported overnight ranges, then selects open or closed output.",
    human_handoff: "Sends the handoff message and marks the session as handed to a human so the surrounding flow can treat it as a human-support conversation.",
    human_handoff_resolver: "Pauses this customer's bot, sends the configured resolver a ticket notification and resumes only when the authorized resolver sends the matching #TICKET_ID command to the bot number.",
    tag_customer: "Adds the configured tag to the customer's session tag list. An empty message can be used when you only want to tag silently.",
    set_variable: "Evaluates the configured fixed or interpolated value, stores it under the selected variable name and continues.",
    global_variables: "Initializes each configured named variable in the customer's session. Text/alphabet values are stored as text; integer values are validated as whole numbers.",
    math_operations: "Reads the two configured numeric operands (literal values or session placeholders), performs addition, subtraction or multiplication, and stores the result in the chosen variable.",
    condition: "Reads the selected session variable and compares it with the configured value using the chosen comparison. It follows true or false output; if the variable is missing, the engine can ask the customer to provide it first.",
    save_note: "Stores the configured internal note in a session variable for later steps; it is not a message shown to the customer unless another block displays it.",
    delay: "Waits for the configured short interval before continuing in live WhatsApp delivery. The simulator and website widget skip this delivery pause.",
    interactive_list: "Attempts to send a native WhatsApp list with the configured options, waits for a selection and routes by option. Providers without native list support use the documented text fallback.",
    media: "Sends the configured image, video, document or audio URL with its caption. Actual native-file delivery depends on provider support; other providers may send the caption and link.",
    send_email: "Sends the configured email using SMTP or the configured email endpoint, then follows success or error output. Keep credentials in the server/provider settings, not in public bot text.",
    http_request: "Makes the configured HTTP request, interpolates session variables in supported request fields, optionally extracts a JSON value by dot path, saves the response and follows success or error output.",
    ai_reply: "Uses FlowBot-managed Groq (GPT-OSS 120B) for customer-facing replies. The provider key is configured server-side; bot owners do not need to supply an AI API key. This optional block runs only when connected into the flow.",
    ai_shopping_assistant: "Uses the plan-managed AI provider (Groq on Free, Sarvam on Starter/Scale) to understand a shopper's request, recommend all relevant matching products from every Store Catalog block in the flow without a global three-product cap, and add selected products to the shared Mini Store cart. Each product is rendered as image (if available), name/price, description, specifications and its own Add to Cart action before the next product. Product names, prices and details come only from configured catalog entries; Find more products remains available and Finish shopping routes directly to the Cart block.",
    payment_gateway: "Creates a payment link using the bot owner's connected Razorpay or Stripe settings, waits for the gateway webhook and routes paid or failed. Gateway secrets stay in Payment settings, not in the block configuration.",
    order_billing: "Shows product categories with each product’s customer-facing Price shown, collects selections and quantities using Price used for bill calculations, returns to category selection when customers choose Add items, and generates one combined itemised bill. Repeated selections of the same product increase its quantity.",
    payment_link: "Sends the configured static payment/checkout URL. It does not verify payment; use Payment Gateway when you need paid/failed webhook branches.",
    return_policy: "Sends the return/exchange policy text configured by the bot owner; it does not process a return request with an external store.",
    shipping_info: "Sends the configured delivery fee and shipping timeline information; it does not calculate live carrier rates.",
    abandoned_cart: "Sends the configured cart-recovery reminder. Scheduling or detecting an abandoned checkout must be handled by the trigger/integration that starts this flow.",
    review_request: "Asks the customer to leave a review and includes the configured review URL.",
    collect_number: "Waits for a numeric reply, validates that it contains digits, stores it in the selected variable and continues.",
    location: "Sends the configured business/location address and optional map directions URL.",
    contact_card: "Shares the configured business contact details such as phone, email and website in a customer-facing message.",
    custom: "Runs the custom steps in order: say sends text, ask collects and stores an answer, set assigns a value, api calls an endpoint, ai runs BYOK AI, and a final choice step waits for a selection and creates one output per option.",
    shopify_trigger: "Starts this flow when the selected connected Shopify store sends the configured order or product webhook event. It has one continuation output and populates shopifyEvent, shopifyShop, shopifyPayload plus event-specific orderId/productId fields.",
    shopify_action: "Legacy Shopify action node. Executes the selected product/order Admin API action on the connected store and follows success or error; prefer the dedicated Shopify action nodes for new workflows.",
    shopify_list_products: "Reads recent products and variants from the connected Shopify store. In Simulator and Claude MCP simulation it reads the account-scoped last-synced product cache and returns structured WhatsApp-style product cards; sync the store first.",
    shopify_search_products: "Searches the connected Shopify catalog. In Simulator and Claude MCP simulation it searches the account-scoped last-synced product cache; provide a search term or map {productSearch}.",
    shopify_get_product: "Fetches one Shopify product and its variants by Shopify GraphQL product ID. Simulator does not perform this live lookup.",
    shopify_get_inventory: "Reads inventory levels for product variants and locations. Inventory is read-only; Simulator does not call Shopify.",
    shopify_create_product: "Creates a Shopify product using supported title, description and status fields. This is a live write and is not executed in Simulator.",
    shopify_update_product: "Updates an existing Shopify product's title, description and status. This is a live write and is not executed in Simulator.",
    shopify_list_orders: "Lists recent Shopify orders with an optional Shopify search filter. Simulator does not call Shopify.",
    shopify_get_order: "Fetches one Shopify order by GraphQL ID, including payment and fulfillment details. Simulator does not call Shopify.",
    shopify_update_order: "Updates the note on a Shopify order. This is a live write and is not executed in Simulator.",
    shopify_add_order_tags: "Adds tags to a Shopify order. This is a live write and is not executed in Simulator.",
    shopify_create_draft_order: "Creates a Shopify draft order from a variant GraphQL ID and quantity. It does not complete checkout and is not executed in Simulator."
  };
  const portText = {
    single: "One output (port 0). Connect it to the next step.",
    options: "One output per configured option, in the same order as the options.",
    two: "Two outputs: port 0 is the success/true/open/found path; port 1 is the error/false/closed/not-found path, as defined by the block.",
    five: "Five outputs for ratings 1 through 5.",
    none: "No output. This block ends the flow.",
    terminal: "No normal output. The block pauses the customer's bot until its resolver completes the handover.",
    custom: "One output by default; if the final custom step is a choice, there is one output per choice."
  };
  return `
<p class="lead">This reference is generated from FlowBot's canonical block catalog. It covers all ${blocks.length} built-in blocks and explains the purpose, setup fields, runtime behavior and connection outputs. Field names below correspond to the settings shown when you select a block in the builder.</p>
<div class="grid">
${blocks.map((block) => `
  <section class="card" id="block-${esc(block.type)}">
    <h3>${esc(block.label)}</h3>
    <p><strong>What it does:</strong> ${esc(block.description)}</p>
    <p><strong>How to configure:</strong> Set the relevant values in the right-side settings panel. Fields used by this block: ${block.configFields.length ? block.configFields.map(esc).join(", ") : "No configurable fields"}.</p>
    <p><strong>How it runs:</strong> ${esc(runtime[block.type] || block.description)}</p>
    <p><strong>Connections:</strong> ${esc(portText[block.outputRule] || "Follow the output rule shown by the block in the builder.")}</p>
    <p><a href="/docs/blocks">See the compact block reference</a></p>
  </section>`).join("")}
</div>
<h2>Flow connection rules</h2>
<ul>${PORT_RULES.map((rule) => `<li>${esc(rule)}</li>`).join("")}</ul>
<p>For provider-specific delivery differences (for example WhatsApp button/list limits), read <a href="/docs/go-live">Going live</a>. A provider may fall back to text when it does not support a native interactive message.</p>`;
}

/* ------------------------------ pages ------------------------------ */

const DOCS = [
  {
    slug: "",
    navLabel: "Overview",
    title: "FlowBot Docs — Build, Test & Launch WhatsApp Bots",
    desc: "Documentation for FlowBot: WhatsApp bot building, Shopify integration, product and order workflow nodes, Mini Store, variables, payments, providers, website widget and code export.",
    h1: "FlowBot documentation",
    body: `
<p class="lead">Everything you need to go from a blank canvas to a live bot. FlowBot bots are <strong>deterministic flowcharts</strong>: blocks are steps in the conversation, wires decide what happens next, and the same engine runs your bot everywhere — in the simulator, on WhatsApp, in the website widget, and inside exported code.</p>

<div class="grid">
  <div class="card"><h3><a href="/docs/getting-started">🚀 Getting started</a></h3><p>Build and test your first bot, connect Shopify, or create a WhatsApp Mini Store.</p></div>
  <div class="card"><h3><a href="/docs/blocks">🧱 Block reference</a></h3><p>All built-in blocks: what each one does, how it branches, and which variables it sets.</p></div>
  <div class="card"><h3><a href="/docs/block-functionality">⚙️ How every block works</a></h3><p>Configuration fields, runtime behavior and output connections for every built-in block.</p></div>
  <div class="card"><h3><a href="/docs/variables">🔤 Variables</a></h3><p>Collect answers, reuse them with {curly} placeholders, branch on them with conditions.</p></div>
  <div class="card"><h3><a href="/docs/block-lab">🧪 Block Lab</a></h3><p>Invent your own blocks from simple steps — say, ask, set, call an API, AI chat, choices.</p></div>
  <div class="card"><h3><a href="/docs/go-live">📡 Going live</a></h3><p>Connect Meta WhatsApp Cloud API, Twilio, Green API, Whapi.cloud, Whinta or WasenderAPI, step by step.</p></div>
  <div class="card"><h3><a href="/docs/payments">💳 Payments</a></h3><p>Collect payments inside the chat with your own Razorpay or Stripe account — money goes straight to you.</p></div>
  <div class="card"><h3><a href="/docs/widget-and-sharing">🌐 Widget & sharing</a></h3><p>Put the bot on your website with one script tag; share pages and cloning.</p></div>
  <div class="card"><h3><a href="/docs/inbox-and-testing">📥 Inbox &amp; testing</a></h3><p>Take over chats, send broadcasts, read the funnel, and test edits with Time Machine and Chaos Test.</p></div>
  <div class="card"><h3><a href="/docs/ai-features">✨ AI features</a></h3><p>AI Builder and the AI Reply block — optional, with your own API key.</p></div>
  <div class="card"><h3><a href="/docs/mcp">🤖 Claude & MCP integration</a></h3><p>Connect Claude securely, discover current FlowBot blocks and docs, create and validate bots, inspect Shopify products and simulate workflows.</p></div>
    <div class="card"><h3><a href="/docs/shopify">🛍️ Shopify integration</a></h3><p>Connect a Shopify store, configure permissions, use product and order nodes, register event triggers and understand current limitations.</p></div>
  <div class="card"><h3><a href="/docs/code-export">📦 Code export</a></h3><p>Download your bot as a standalone Node.js project and host it anywhere.</p></div>
</div>

<h2>How a FlowBot bot works</h2>
<p>Every conversation starts at the <strong>Welcome Message</strong> block. When a customer sends a message, the engine walks the flowchart from wherever that customer currently is: message blocks send text and continue along their wire; interactive blocks (menus, questions, FAQs) send their prompt and wait for the reply. Each customer has their own session — their position in the flow plus every variable collected so far — stored server-side and kept for 12 hours of inactivity. A <strong>Goodbye</strong> block ends the session, so the next message starts fresh from Welcome.</p>
<p>There is no AI in the runtime unless you explicitly add an AI block with your own key — flows run exactly as drawn, every time.</p>`,
  },

  {
    slug: "getting-started",
    navLabel: "Getting started",
    title: "Getting Started — FlowBot Docs",
    desc: "Build your first WhatsApp bot in FlowBot in ten minutes: drag blocks, wire them, test in the live simulator, then activate on a real number or your website.",
    h1: "Getting started",
    body: `
<p class="lead">You can build and test a complete bot without creating an account. You only need to sign up when you want to save your bot or take it live.</p>

<h2>1. Open the builder</h2>
<p>Go to <a href="/app">the builder</a>. You'll see a canvas with a small demo flow, a block palette on the left, and settings on the right. On a first visit a 60-second tour walks you through everything.</p>

<h2>2. Add and wire blocks</h2>
<ul>
  <li><strong>Add a block:</strong> drag it from the palette onto the canvas (or tap it on mobile).</li>
  <li><strong>Connect blocks:</strong> drag from a block's round <em>output port</em> (right edge) to another block. Blocks like Menu Options have one output port per option.</li>
  <li><strong>Configure:</strong> click a block and edit its text and options in the panel on the right. Plain form fields — no code.</li>
  <li><strong>Delete a wire or block:</strong> click it and use the delete control.</li>
</ul>
<p>Every flow needs exactly one <strong>Welcome Message</strong> block — it's the entry point. A flow can have up to 150 blocks.</p>

<h2>3. Start from a template or the AI Builder (optional)</h2>
<p>The <em>“Start from template…”</em> menu loads a complete working bot — restaurant, hotel, online store, bank or chess academy — that you can edit freely. Or open <strong>✨ AI Builder</strong>, paste your own LLM API key, and describe the bot you want; it drafts the whole flowchart for you (see <a href="/docs/ai-features">AI features</a>).</p>

<h2>4. Test in the simulator</h2>
<p>Switch to the <em>Activate &amp; test</em> tab and chat with your bot. The simulator runs the exact same engine as production — menus, variables, API calls and branches behave identically to WhatsApp. Use the reset button to start the conversation over.</p>

<h2>5. Go live</h2>
<p>Three ways to put your bot in front of people:</p>
<ul>
  <li><strong>WhatsApp:</strong> connect Meta Cloud API, Twilio, Green API, Whapi.cloud, Whinta or WasenderAPI — see <a href="/docs/go-live">Going live</a>.</li>
  <li><strong>Your website:</strong> enable the chat widget and paste one script tag — see <a href="/docs/widget-and-sharing">Widget &amp; sharing</a>.</li>
  <li><strong>Your own server:</strong> export the bot as a Node.js project — see <a href="/docs/code-export">Code export</a>.</li>
</ul>

<h2>Good to know</h2>
<ul>
  <li>Saving requires a free account; the <em>Save</em> button will prompt you to sign up when needed.</li>
  <li>Customers can always answer menus with the option <em>number</em> ("2"), the exact option text, or an unambiguous prefix of it.</li>
  <li>If a branch dead-ends, the bot replies "✅ That's all for now. Send any message to start over." rather than going silent.</li>
</ul>`,
  },

  {
    slug: "blocks",
    navLabel: "Block reference",
    title: "FlowBot Block Reference — WhatsApp, Shopify & Automation Nodes",
    desc: "Reference for FlowBot's WhatsApp conversation, Mini Store, Shopify integration and automation nodes, including configuration, outputs and variables.",
    h1: "Block reference",
    body: `
<p class="lead">Every built-in block, grouped by what it's for. <em>Ports</em> are the outputs you wire to the next block — most blocks have one; branching blocks have several. <em>Sets</em> lists the <a href="/docs/variables">variables</a> a block saves.</p>

<h2>Conversation basics</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Welcome Message</b></td><td>The entry point — greets the customer on their first message. Every flow needs exactly one.</td><td>1 port</td></tr>
<tr><td><b>Text Message</b></td><td>Sends a message and continues immediately.</td><td>1 port</td></tr>
<tr><td><b>Menu Options</b></td><td>Numbered menu. Customers reply with the number, the option text, or a unique prefix.</td><td>1 port per option · sets <code>{choice}</code>, <code>{menu_choice}</code></td></tr>
<tr><td><b>Quick Replies</b></td><td>Same behavior as Menu Options with lighter phrasing — good for yes/no and short choices.</td><td>1 port per option · sets <code>{choice}</code></td></tr>
<tr><td><b>Clickable Menu</b></td><td>A menu sent as tappable WhatsApp reply buttons (up to 3 options with short labels). Falls back to a numbered text menu if the provider rejects buttons or the limits are exceeded. On Twilio, add a quick-reply Content Template SID to the block to get real buttons.</td><td>1 port per option · sets <code>{choice}</code>, <code>{clickable_menu_choice}</code></td></tr>
<tr><td><b>Interactive List</b></td><td>A tappable list with up to 10 options, for menus too long for buttons. Sent as a native list on Meta Cloud API (option text up to 24 characters); other providers get a numbered text menu.</td><td>1 port per option · sets <code>{choice}</code>, <code>{interactive_list_choice}</code></td></tr>
<tr><td><b>FAQ Auto-Reply</b></td><td>Keyword → answer table. Replies whenever the customer's message contains a keyword; customer types <code>0</code> to move on.</td><td>1 port (after "0")</td></tr>
<tr><td><b>Goodbye / Handoff</b></td><td>Ends the conversation and clears the session — the next message starts fresh at Welcome.</td><td>ends flow</td></tr>
</table></div>

<h2>Collecting information</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Collect Info</b></td><td>Asks a question and saves the answer into a variable name you choose.</td><td>1 port · sets your field</td></tr>
<tr><td><b>Collect Number</b></td><td>Asks for a number; re-asks until the reply contains digits.</td><td>1 port · sets your field</td></tr>
<tr><td><b>Collect Email</b></td><td>Asks for an email and validates the format.</td><td>1 port · sets <code>{email}</code></td></tr>
<tr><td><b>Collect Phone</b></td><td>Asks for a phone number (min. 7 digits).</td><td>1 port · sets <code>{phone}</code></td></tr>
<tr><td><b>Collect Address</b></td><td>Asks for a delivery/postal address.</td><td>1 port · sets <code>{address}</code></td></tr>
<tr><td><b>Feedback</b></td><td>Free-text feedback prompt.</td><td>1 port · sets <code>{feedback}</code></td></tr>
<tr><td><b>Lead Qualification</b></td><td>A menu specialized for qualifying leads (budget, timeline, intent…).</td><td>1 port per option · sets <code>{choice}</code></td></tr>
</table></div>

<h2>E-commerce</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Product Card</b></td><td>Sends one product: name, price, description, link.</td><td>1 port</td></tr>
<tr><td><b>Mini Catalog</b></td><td>Sends a numbered list of products with prices.</td><td>1 port</td></tr>
<tr><td><b>Order &amp; Billing</b></td><td>Configure up to 100 products per list. Connect multiple Order &amp; Billing blocks directly in sequence (for example Food → Drinks → Desserts). Each list adds selections and quantities to the same customer cart; choosing continue moves to the next connected list, and the last list generates one combined itemised bill. An optional list name labels each section in the bill.</td><td>1 port · sets <code>{total}</code>, <code>{item_list}</code>, <code>{bill}</code>, <code>{items_count}</code></td></tr>
<tr><td><b>Product Search</b></td><td>Asks what the customer wants, matches keywords against your product list, replies with the hit.</td><td>port 0 found · port 1 not found</td></tr>
<tr><td><b>Order Status</b></td><td>Asks for the order ID and acknowledges — pair with HTTP Request for live status.</td><td>1 port · sets <code>{orderId}</code></td></tr>
<tr><td><b>Tracking Link</b></td><td>Asks for a tracking ID and replies with your base URL + the ID.</td><td>1 port · sets <code>{trackingId}</code></td></tr>
<tr><td><b>Payment Gateway</b></td><td>Creates a real payment link on <em>your own</em> Razorpay or Stripe account, waits for the payment and branches automatically. See <a href="/docs/payments">Payments</a>.</td><td>port 0 paid · port 1 failed · sets <code>{payment_status}</code>, <code>{payment_amount}</code>, <code>{payment_id}</code></td></tr>
<tr><td><b>Payment Link</b></td><td>Sends a payment URL (UPI, Razorpay, Stripe — any link).</td><td>1 port</td></tr>
<tr><td><b>Coupon Code</b></td><td>Sends a coupon code with a message.</td><td>1 port</td></tr>
<tr><td><b>Cart Recovery</b></td><td>A nudge message for unfinished checkouts — pair with a coupon.</td><td>1 port</td></tr>
<tr><td><b>Return Policy</b> / <b>Shipping Info</b></td><td>Pre-worded policy answers you customize.</td><td>1 port each</td></tr>
<tr><td><b>Review Request</b></td><td>Asks the customer to leave a review, with your link.</td><td>1 port</td></tr>
</table></div>

<h2>Bookings</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Appointment Booking</b></td><td>Asks for a date/time and saves it.</td><td>1 port · sets <code>{appointmentTime}</code></td></tr>
<tr><td><b>Booking Confirm</b></td><td>Sends a confirmation message — typically references <code>{appointmentTime}</code> and <code>{name}</code>.</td><td>1 port</td></tr>
</table></div>

<h2>Variables &amp; calculations</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Global Variables</b></td><td>Define multiple named values in one block. Each value has a type: <code>alphabet</code> (text, the default) or <code>integer</code> (whole number). Values are available to later blocks in the same customer's conversation.</td><td>1 port · sets each configured variable</td></tr>
<tr><td><b>Math Operations</b></td><td>Add, subtract or multiply two numbers. Inputs can be literal numbers or variables such as <code>{price}</code> and <code>{quantity}</code>; save the answer under a variable name.</td><td>1 port · sets your result variable</td></tr>
</table></div>

<h2>Routing &amp; logic</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Condition</b></td><td>Compares a variable against a value (<em>equals</em> or <em>contains</em>, case-insensitive). If the variable was never set, the bot asks for it first instead of silently branching.</td><td>port 0 true · port 1 false</td></tr>
<tr><td><b>Language Router</b></td><td>A menu of languages; route each option to a branch written in that language.</td><td>1 port per language · sets <code>{language}</code></td></tr>
<tr><td><b>Business Hours</b></td><td>Checks the current time in your selected business timezone against your open/close hours (overnight ranges supported) and branches.</td><td>port 0 open · port 1 closed</td></tr>
<tr><td><b>Delay / Wait</b></td><td>Pauses 1 to 30 seconds (default 3) before the next message, for natural typing pauses. The pause applies to live WhatsApp delivery; the simulator and the website widget skip it.</td><td>1 port</td></tr>
<tr><td><b>Set Variable</b></td><td>Sets a variable to a fixed (or interpolated) value.</td><td>1 port</td></tr>
<tr><td><b>Save Note</b></td><td>Stores an internal note into a variable — useful for tagging steps of the journey.</td><td>1 port</td></tr>
<tr><td><b>Tag Customer</b></td><td>Appends a tag to the customer's <code>{tags}</code> list. Leave the message empty to tag silently.</td><td>1 port</td></tr>
</table></div>

<h2>Support</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>Human Handoff</b></td><td>Tells the customer a person will take over and sets <code>{handoff}</code> = "true" so later logic can behave differently.</td><td>1 port</td></tr>
<tr><td><b>Human Handover (Resolver)</b></td><td>Separate resolver-based handover. Configure resolver name, country code and WhatsApp number. On execution, pauses only this customer’s bot, sends the resolver a WhatsApp notification containing a numeric ticket, and tells the customer the query was handed over. After solving the query, the resolver sends <code>#TICKET_ID</code> (for example <code>#12345</code>) to the bot’s WhatsApp number. FlowBot verifies the configured resolver, consumes the command before the flow engine (no reply is sent), and resumes that ticket’s customer session. Requires the bot provider webhook to receive <code>Message.Received</code> events. The original Human Handoff block is unchanged.</td><td>1 port · pauses until resolved</td></tr>
<p><strong>Setup:</strong> Add the <em>Human Handover (Resolver)</em> block to your flow. Enter the resolver's display name, international country code (for example <code>+91</code>), and WhatsApp number without the country code. Keep the bot's incoming-message webhook enabled for <code>Message.Received</code>. When a customer reaches this block, the customer receives the configured handover message and the resolver receives a ticket notification. The resolver handles the customer conversation manually, then sends the exact command <code>#12345</code> (replace the digits with the ticket number from the notification) to the business bot number. No spaces or extra text should be included. The command is accepted only from the configured resolver number, is not shown to the customer, and does not trigger a bot response. Only the matching open ticket is resumed. This block is separate from the legacy <em>Human Handoff</em> block; existing flows using the legacy block keep their current behavior.</p>
<tr><td><b>CSAT Rating</b></td><td>Asks for a 1–5 rating. You can wire a different branch per score; unwired scores follow the first wired port.</td><td>up to 5 ports · sets <code>{rating}</code></td></tr>
<tr><td><b>Contact Card</b></td><td>Sends phone / email / website details.</td><td>1 port</td></tr>
<tr><td><b>Location / Map</b></td><td>Sends your address with an optional directions link.</td><td>1 port</td></tr>
<tr><td><b>Send Link</b> / <b>Image / Media Link</b></td><td>Sends a URL or an image/media link with a caption.</td><td>1 port each</td></tr>
<tr><td><b>Media (image/video/doc)</b></td><td>Sends an image, video, document or audio file by URL with a caption (<code>{vars}</code> allowed). Meta Cloud API sends the real file; other providers send the caption plus the link.</td><td>1 port</td></tr>
</table></div>

<h2>Power blocks</h2>
<div class="tablewrap"><table>
<tr><th>Block</th><th>What it does</th><th>Ports / sets</th></tr>
<tr><td><b>HTTP Request / API</b></td><td>Calls any external API mid-flow (GET/POST/PUT/PATCH/DELETE) with <code>{vars}</code> interpolated into the URL, headers and body. Optionally narrows a JSON response with a dot-path (e.g. <code>data.status</code>) and saves it. 10-second timeout; private/localhost addresses are blocked on the hosted service.</td><td>port 0 success · port 1 error · sets <code>{apiResult}</code> (your name) and <code>{apiResult_error}</code> on failure</td></tr>
<tr><td><b>Shopify nodes</b></td><td>Dedicated Integrations nodes: List Products, Search Products, Get Product, Get Inventory, Create Product, Update Product, List Orders, Get Order, Update Order Note, Add Order Tags and Create Draft Order. Connect a Shopify store using OAuth; map Shopify GraphQL IDs from workflow variables. See <a href="/docs/shopify">Shopify integration docs</a> for permissions, setup, outputs and limitations.</td><td>success / error branches · saves result to configured variable</td></tr>
<tr><td><b>Shopify Trigger</b></td><td>Starts a workflow for order created/updated/paid/cancelled/fulfilled and product created/updated/deleted events after webhook registration. Webhook-triggered replies are not automatically sent as outbound WhatsApp messages.</td><td>1 outgoing port · sets <code>{shopifyEvent}</code>, <code>{shopifyShop}</code>, event IDs and <code>{shopifyPayload}</code></td></tr>
<tr><td><b>Send Email</b></td><td>Emails a notification, for example a new booking. Either direct SMTP with an app password, or a POST of <code>{to, subject, body}</code> to an email endpoint. <code>{vars}</code> work in the subject and body. On failure the error text is saved to <code>{email_error}</code>.</td><td>port 0 success · port 1 error</td></tr>
<tr><td><b>AI Reply</b></td><td>Open-ended AI chat using <em>your own</em> Anthropic, OpenAI-compatible or Gemini key. The customer chats freely until they type <code>0</code> (or "exit"/"menu"/"back"), then the flow continues. See <a href="/docs/ai-features">AI features</a>.</td><td>1 port (after exit)</td></tr>
<tr><td><b>Custom blocks</b></td><td>Anything you build in the <a href="/docs/block-lab">Block Lab</a> — chains of say/ask/set/API/AI/choice steps.</td><td>1 port, or 1 per option if it ends in a choice step</td></tr>
</table></div>`,
  },

  {
    slug: "block-functionality",
    navLabel: "How every block works",
    title: "How Every FlowBot Block Works — Complete Block Guide",
    desc: "A practical guide to all built-in FlowBot blocks: what each block does, how to configure it, how it runs, and how its output connections behave.",
    h1: "How every block works",
    body: renderBlockGuide(),
  },

  {
    slug: "variables",
    navLabel: "Variables",
    title: "Variables & Personalization — FlowBot Docs",
    desc: "How FlowBot variables work: {curly} placeholders, which blocks set which variables, automatic collection of missing values, and branching with the Condition block.",
    h1: "Variables",
    body: `
<p class="lead">Variables let your bot remember what the customer said and reuse it: <em>"Thanks {name}, your order {order_id} ships tomorrow."</em> Each customer's variables live in their own session.</p>

<h2>Using a variable</h2>
<p>Write <code>{variable_name}</code> inside any block's text — messages, questions, prompts, links, even HTTP request URLs and bodies. The engine replaces it with the customer's value at send time. If a variable was never set, the placeholder stays visible as <code>{variable_name}</code> so you notice it in testing instead of silently sending an empty gap.</p>

<h2>Setting variables</h2>
<p>Collection blocks save the customer's answer automatically:</p>
<div class="tablewrap"><table>
<tr><th>Block</th><th>Variable</th></tr>
<tr><td>Collect Info / Collect Number / Set Variable / Save Note</td><td>the field name you choose</td></tr>
<tr><td>Collect Email / Phone / Address</td><td><code>{email}</code> / <code>{phone}</code> / <code>{address}</code></td></tr>
<tr><td>Order Status / Tracking Link / Appointment / Feedback</td><td><code>{orderId}</code> / <code>{trackingId}</code> / <code>{appointmentTime}</code> / <code>{feedback}</code></td></tr>
<tr><td>Any menu (Menu, Quick Replies, Language, Lead Qualification)</td><td><code>{choice}</code> — plus <code>{menu_choice}</code>-style per type, and <code>{language}</code> for the Language Router</td></tr>
<tr><td>CSAT Rating</td><td><code>{rating}</code> (1–5)</td></tr>
<tr><td>Tag Customer</td><td>appends to <code>{tags}</code> (comma-separated)</td></tr>
<tr><td>Human Handoff</td><td><code>{handoff}</code> = "true"</td></tr>
<tr><td>HTTP Request / API step</td><td>the field you choose (default <code>{apiResult}</code>); on failure <code>{apiResult_error}</code></td></tr>
<tr><td>Shopify Action nodes</td><td>The configured result variable (default <code>{shopifyResult}</code>) contains the returned product/order/inventory/draft-order object; on error the configured error branch is followed.</td></tr>
<tr><td>Shopify Trigger</td><td><code>{shopifyEvent}</code>, <code>{shopifyShop}</code>, <code>{orderId}</code> or <code>{productId}</code>, <code>{orderName}</code>, <code>{customerEmail}</code> and <code>{shopifyPayload}</code>.</td></tr>
<tr><td>Order &amp; Billing</td><td><code>{total}</code> combined amount across all connected Order &amp; Billing lists, <code>{item_list}</code> combined itemised lines, <code>{bill}</code> complete final bill, and <code>{items_count}</code> number of line items</td></tr>
</table></div>

<h2>Auto-collect: missing variables ask for themselves</h2>
<p>If a block is about to show a <code>{var}</code> nobody collected yet, the bot pauses and asks for it first — <em>"Before we continue — please share your delivery address:"</em> — saves the answer under that name, then runs the block as intended. This means you can reference <code>{name}</code> in a Booking Confirm without wiring a Collect block first; the engine fills the gap. The same applies to a Condition block on an unset variable: it asks instead of silently branching false.</p>
<p>Custom blocks get the same treatment: a <code>{var}</code> used in a <a href="/docs/block-lab">Block Lab</a> step is auto-collected up front <em>unless another step in that same block provides it</em> (an <em>ask</em> or <em>set</em> step, or an API step's saved result). So a "say" step reading <em>"Hey {name}!"</em> asks for the name before greeting, while a variable the block asks for later is left for that step to collect.</p>

<h2>Branching on variables</h2>
<p>The <strong>Condition</strong> block compares a variable to a value with <em>equals</em> or <em>contains</em> (both case-insensitive) and branches: port 0 when true, port 1 when false. Combine with menu choices — e.g. after a menu, <code>{choice}</code> contains "veg" → route to the vegetarian menu.</p>

<h2>Session lifetime</h2>
<p>A customer's position and variables persist across messages (and across server restarts) for 12 hours of inactivity. A <strong>Goodbye</strong> block clears everything immediately; the customer's next message starts a fresh conversation at Welcome.</p>`,
  },

  {
    slug: "block-lab",
    navLabel: "Block Lab",
    title: "Block Lab: Build Custom Blocks — FlowBot Docs",
    desc: "Create your own FlowBot blocks from simple steps — say, ask (with validation), set variable, call an API, AI chat and multi-option choices. Up to 30 steps per block.",
    h1: "Block Lab — build your own blocks",
    body: `
<p class="lead">When no built-in block fits — a quiz, an EMI check, a visitor pass — build your own in the Block Lab. A custom block is a chain of simple <strong>steps</strong> that runs top to bottom; once saved it appears in your palette and works everywhere: simulator, live WhatsApp, the website widget and exported code.</p>

<h2>The six step kinds</h2>
<div class="tablewrap"><table>
<tr><th>Step</th><th>What it does</th></tr>
<tr><td><b>Send message</b></td><td>Sends text (with <code>{vars}</code>) and moves to the next step.</td></tr>
<tr><td><b>Ask &amp; save answer</b></td><td>Asks a question, waits for the reply, saves it into a variable. Optional validation: <em>text</em>, <em>number</em>, <em>email</em> or <em>phone</em> — invalid replies are re-asked with a helpful message. Optional acknowledgement text.</td></tr>
<tr><td><b>Set variable</b></td><td>Sets a variable to a fixed or interpolated value, silently.</td></tr>
<tr><td><b>Call an API (HTTP)</b></td><td>Same engine as the HTTP Request block: method, URL, headers, body, optional JSON dot-path, saves the response into a variable. On failure it sends your error message and continues.</td></tr>
<tr><td><b>AI chat</b></td><td>Hands the conversation to an LLM (your own key) until the customer types <code>0</code>, then continues with the remaining steps. See <a href="/docs/ai-features">AI features</a>.</td></tr>
<tr><td><b>Choices (branches)</b></td><td>Shows 1–8 numbered options. <em>Must be the last step</em> that branches: the chosen option number becomes the block's output port, so a block ending in choices has one port per option.</td></tr>
</table></div>

<h2>Rules and limits</h2>
<ul>
  <li>Up to <strong>30 steps</strong> per custom block; a choice step offers 1–8 options.</li>
  <li>Steps pause automatically where input is needed (ask, AI, choice) and resume exactly there on the customer's next message.</li>
  <li>Custom blocks are saved to your account and reusable across all your bots.</li>
  <li>The AI Builder can also invent custom blocks for you when a feature you describe has no built-in equivalent.</li>
</ul>

<h2>Example: a 2-question quiz</h2>
<ol class="steps">
  <li><em>Send message</em> — "Quick quiz! Get both right for a coupon 🎉"</li>
  <li><em>Ask</em> — "Q1: Which planet is closest to the sun?" → save to <code>q1</code></li>
  <li><em>Ask</em> — "Q2: 7 × 8?" (validate: number) → save to <code>q2</code></li>
  <li><em>Choices</em> — "Want your result?" · options: <em>Yes</em> / <em>No</em> — wire port 1 (Yes) to a Condition block chain that checks <code>{q1}</code>/<code>{q2}</code> and sends a Coupon Code.</li>
</ol>`,
  },

  {
    slug: "go-live",
    navLabel: "Going live",
    title: "Going Live on WhatsApp: Meta, Twilio, Green API, Whapi, Whinta, WasenderAPI — FlowBot Docs",
    desc: "Step-by-step provider setup to put your FlowBot bot on a real WhatsApp number: Meta Cloud API webhooks and verify token, Twilio sandbox, Green API and Whapi.cloud QR pairing, Whinta, and WasenderAPI.",
    h1: "Going live on WhatsApp",
    body: `
<p class="lead">This guide walks through connecting a real WhatsApp provider to FlowBot. You will create or activate a provider account, copy its credentials into FlowBot, configure the provider to send incoming-message webhooks to FlowBot, and test the connection. Keep your access tokens private: paste them only into FlowBot's authenticated activation panel.</p>

<h2>Before you start</h2>
<ol class="steps">
  <li>Create a FlowBot account and open <a href="/app">the builder</a>.</li>
  <li>Open the bot you want to connect, save it, and make sure the flow starts with a <strong>Welcome Message</strong> block.</li>
  <li>Open <strong>3 · Activate &amp; test</strong>. Keep this tab open; after you activate, FlowBot displays the webhook URL that belongs to this bot.</li>
  <li>Use the complete HTTPS webhook URL shown by FlowBot. Do not copy a URL from another bot or type a guessed bot ID.</li>
</ol>

<h2>Choose your provider</h2>
<div class="tablewrap"><table>
<tr><th>Provider</th><th>What you need</th><th>Webhook event / setting</th></tr>
<tr><td><b>Meta WhatsApp Cloud API</b></td><td>Access token and Phone Number ID</td><td>Subscribe to the <code>messages</code> field</td></tr>
<tr><td><b>Twilio</b></td><td>Account SID, Auth Token and WhatsApp sender number</td><td><em>When a message comes in</em> (HTTP POST)</td></tr>
<tr><td><b>Green API</b></td><td>Instance ID and Instance API token</td><td>Enable incoming message webhook notifications</td></tr>
<tr><td><b>Whapi.cloud</b></td><td>Channel API token</td><td>Enable incoming message event, commonly shown as <code>messages.post</code></td></tr>
<tr><td><b>Whinta</b></td><td>Access token</td><td><code>Message.Received</code></td></tr>
<tr><td><b>WasenderAPI</b></td><td>Session API key</td><td>Webhook URL field on the connected session</td></tr>
</table></div>

<h2>1. Meta WhatsApp Cloud API (official)</h2>
<p>Use Meta's official WhatsApp Business Platform. This is the recommended route for a production business number.</p>

<h3>A. Register as a Meta developer and create an app</h3>
<ol class="steps">
  <li>Open <a href="https://developers.facebook.com/" rel="noopener">Meta for Developers</a> and sign in with your Facebook/Meta account.</li>
  <li>Complete the developer registration prompts if this is your first visit. Accept the developer terms and complete any account verification Meta requests.</li>
  <li>Open <strong>My Apps</strong> → <strong>Create App</strong>. Choose the business-related app/use case offered by the current setup wizard. If asked for an app type, choose <strong>Business</strong>.</li>
  <li>Enter an app name and your business contact email, select or create the relevant Meta Business Portfolio when prompted, and finish app creation.</li>
  <li>In the app dashboard, choose <strong>Add products</strong> (or the use-case setup) and add <strong>WhatsApp</strong> / <strong>WhatsApp Business Platform</strong>.</li>
</ol>

<h3>B. Get the Phone Number ID and access token</h3>
<ol class="steps">
  <li>Open <strong>WhatsApp → API Setup</strong> in the Meta app dashboard.</li>
  <li>Under the test setup, select or use Meta's test WhatsApp Business Account and test phone number. Add your own WhatsApp number as a recipient and complete the verification prompt if Meta asks.</li>
  <li>Copy the <strong>Temporary access token</strong> and the <strong>Phone number ID</strong>. The Phone Number ID is an ID shown in API Setup; it is not the visible phone number.</li>
  <li>Keep the temporary token for the first connection test. It expires, so do not rely on it for a long-running production bot.</li>
</ol>

<h3>C. Activate Meta inside FlowBot</h3>
<ol class="steps">
  <li>Return to FlowBot → <strong>3 · Activate &amp; test</strong> and choose <strong>Meta</strong>.</li>
  <li>Paste the Meta <strong>Access Token</strong> and <strong>Phone Number ID</strong> into their matching fields. Do not paste the visible phone number into the Phone Number ID field.</li>
  <li>Click <strong>Activate</strong>. FlowBot saves the credentials and displays a <strong>Webhook URL</strong> and a <strong>Verify Token</strong>. Keep this screen open and copy both values exactly.</li>
</ol>

<h3>D. Add FlowBot's webhook in Meta</h3>
<ol class="steps">
  <li>Go back to the Meta app dashboard and open <strong>WhatsApp → Configuration</strong> (in some dashboard layouts this appears under WhatsApp → API Setup or the Webhooks section).</li>
  <li>Find the <strong>Webhook</strong> section and click <strong>Edit</strong> / <strong>Configure</strong>.</li>
  <li>Paste the exact FlowBot <strong>Webhook URL</strong> into <strong>Callback URL</strong>.</li>
  <li>Paste the FlowBot <strong>Verify Token</strong> into <strong>Verify Token</strong>. This is the token FlowBot generated for webhook verification; it is not your Meta access token.</li>
  <li>Click <strong>Verify and Save</strong>. Meta should verify the callback. If verification fails, re-copy both values, check that the URL is HTTPS and that the bot is still activated in FlowBot.</li>
  <li>In the webhook field list, find <strong>messages</strong> and click <strong>Subscribe</strong> / switch it on. This is essential: without the <code>messages</code> subscription, incoming chats will not reach your bot.</li>
  <li>If Meta shows a separate WhatsApp Business Account subscription step, select the WhatsApp Business Account used by this app and subscribe the app to its webhook events as prompted.</li>
</ol>

<h3>E. Use a long-lived token for production</h3>
<p>The token shown in API Setup is temporary. For a production setup, create a token through Meta Business Settings using a System User that has access to the app and the WhatsApp Business Account/phone number. Generate a token for the app with the WhatsApp permissions Meta requires, typically <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code>, then replace the temporary token in FlowBot. Meta may change the exact Business Settings labels and permission availability; follow the permissions shown for your business assets. Never publish the token in screenshots, source code or public repositories.</p>

<h3>F. Test Meta</h3>
<ol class="steps">
  <li>Make sure the test recipient number is added and verified in Meta API Setup if you are still using Meta's test number.</li>
  <li>From that recipient's WhatsApp, send a simple message such as <strong>Hi</strong> to the Meta test number.</li>
  <li>Your FlowBot Welcome Message should reply. If it does not, confirm that the <code>messages</code> webhook field is subscribed, the webhook URL and verify token match, and the access token has not expired.</li>
</ol>

<h2>2. Twilio WhatsApp</h2>
<p>Twilio is convenient for demos and for businesses already using Twilio. Start with the Sandbox, then connect an approved WhatsApp sender for production.</p>

<h3>A. Create a Twilio account and join the Sandbox</h3>
<ol class="steps">
  <li>Register or sign in at <a href="https://www.twilio.com/try-twilio" rel="noopener">Twilio</a> and verify your email and phone number.</li>
  <li>Open the Twilio Console and go to <strong>Messaging → Try it out → Send a WhatsApp message</strong> (the console may label this <strong>Try WhatsApp</strong>).</li>
  <li>Activate the WhatsApp Sandbox. Scan the QR code with WhatsApp or send the displayed <code>join ...</code> phrase to the Sandbox number from your phone.</li>
  <li>Wait for Twilio's confirmation that your phone has joined the Sandbox. Only joined/allowed recipients can test with the Sandbox.</li>
</ol>

<h3>B. Copy credentials and activate in FlowBot</h3>
<ol class="steps">
  <li>In Twilio Console, open <strong>Account Dashboard</strong> and copy the <strong>Account SID</strong> and <strong>Auth Token</strong>. Reveal the Auth Token only when needed and keep it private.</li>
  <li>Note the WhatsApp-enabled sender number shown in the Sandbox. Use the WhatsApp sender format displayed by Twilio, including the <code>whatsapp:</code> prefix where the FlowBot number field expects it.</li>
  <li>In FlowBot → <strong>3 · Activate &amp; test</strong>, choose <strong>Twilio</strong>.</li>
  <li>Paste the Account SID, Auth Token and WhatsApp number into the corresponding fields, then click <strong>Activate</strong>.</li>
  <li>Copy the webhook URL FlowBot displays.</li>
</ol>

<h3>C. Set the incoming-message webhook in Twilio</h3>
<ol class="steps">
  <li>In Twilio Console, open <strong>Messaging → Try it out → WhatsApp Sandbox</strong> and find <strong>Sandbox settings</strong> / <strong>Sandbox Configuration</strong>.</li>
  <li>Find <strong>When a message comes in</strong> (sometimes displayed as <strong>When a Message Comes In</strong>).</li>
  <li>Paste the FlowBot webhook URL, choose <strong>HTTP POST</strong>, and save the configuration.</li>
  <li>For a production WhatsApp sender, open <strong>Messaging → Senders → WhatsApp Senders</strong> (or <strong>Numbers &amp; Senders → WhatsApp</strong>), open your sender's configuration and set the incoming-message webhook URL there instead of the Sandbox setting.</li>
</ol>

<h3>D. Test Twilio</h3>
<ol class="steps">
  <li>From the phone that joined the Sandbox, send <strong>Hi</strong> to the Twilio Sandbox WhatsApp number.</li>
  <li>FlowBot should receive the inbound message and send the Welcome Message reply.</li>
  <li>If Twilio sends its own automatic Sandbox reply instead, change the Sandbox inbound handling from its default/standard response to the custom webhook URL you saved.</li>
</ol>

<h2>3. Green API</h2>
<p>Green API connects a WhatsApp account by linking a device. It is not the official WhatsApp Cloud API; review the provider's terms and account-risk implications before using it for a business-critical number.</p>
<ol class="steps">
  <li>Register or sign in at <a href="https://green-api.com/" rel="noopener">Green API</a> and open the Green API Console.</li>
  <li>Create a new WhatsApp API instance. Open the instance and copy its <strong>idInstance</strong> and <strong>apiTokenInstance</strong>. These are two separate values.</li>
  <li>Open the instance's <strong>QR code</strong> / authorization page. On your phone, open WhatsApp → <strong>Linked devices</strong> → <strong>Link a device</strong>, then scan the QR code.</li>
  <li>Wait until the Green API instance status shows that it is authorized/connected. Keep the linked phone online as required by the provider.</li>
  <li>In FlowBot → <strong>3 · Activate &amp; test</strong>, choose <strong>Green API</strong>. Paste <code>idInstance</code> into <strong>Instance ID</strong> and <code>apiTokenInstance</code> into <strong>API Token</strong>. Leave the API URL at its default unless your Green API account uses a different official endpoint.</li>
  <li>Click <strong>Activate</strong> and copy the webhook URL displayed by FlowBot.</li>
  <li>Return to the Green API Console, open your instance's <strong>Webhook / Notifications</strong> settings, paste the FlowBot webhook URL as the notification URL, and save.</li>
  <li>Enable the incoming-message notification switch. Green API's setting/API name is <code>incomingWebhook</code>; it must be enabled so events of type <code>incomingMessageReceived</code> are delivered. You do not need to enable outgoing-message notifications for FlowBot to receive customer messages.</li>
</ol>
<h3>Test Green API</h3>
<ol class="steps">
  <li>From a different WhatsApp account, send <strong>Hi</strong> to the linked WhatsApp number.</li>
  <li>FlowBot should reply with the Welcome Message. If not, check the instance is authorized, the notification URL is exact, and incoming-message notifications are enabled.</li>
</ol>

<h2>4. Whapi.cloud</h2>
<p>Whapi.cloud connects a WhatsApp account through a QR-linked channel. It is a third-party provider rather than Meta's official Cloud API.</p>
<ol class="steps">
  <li>Register or sign in at <a href="https://panel.whapi.cloud/" rel="noopener">Whapi.cloud dashboard</a>.</li>
  <li>Create a channel (or open the channel you want to use). Follow the channel setup wizard and scan its QR code using WhatsApp → <strong>Linked devices</strong> → <strong>Link a device</strong>.</li>
  <li>Wait until the channel shows that it is connected/authorized.</li>
  <li>Open the channel's API/token section and copy its <strong>API token</strong>. Treat this token like a password.</li>
  <li>In FlowBot → <strong>3 · Activate &amp; test</strong>, choose <strong>Whapi</strong>, paste the token, and click <strong>Activate</strong>.</li>
  <li>Copy the webhook URL FlowBot displays.</li>
  <li>Return to the Whapi channel page and open <strong>Settings</strong> → <strong>Webhooks</strong>. Paste the FlowBot webhook URL as the webhook endpoint and save. The endpoint must be publicly reachable over HTTPS.</li>
  <li>In the webhook event list, enable incoming message notifications. In Whapi's event/API terminology this is commonly <code>messages.post</code>. Do not select only delivery-status events; FlowBot needs the actual incoming message event.</li>
  <li>If the dashboard offers <strong>Check webhook</strong>, use it and confirm the endpoint check succeeds before testing a real chat.</li>
</ol>
<h3>Test Whapi</h3>
<ol class="steps">
  <li>From another WhatsApp account, send <strong>Hi</strong> to the linked number.</li>
  <li>FlowBot should answer. If it does not, confirm the channel is connected, the token belongs to that channel, the webhook URL is correct, and incoming message events are enabled.</li>
</ol>

<h2>5. Whinta</h2>
<p>Whinta provides a WhatsApp CRM and API. FlowBot uses its access token to send replies and a webhook subscription to receive messages.</p>
<ol class="steps">
  <li>Register or sign in to your <a href="https://whinta.com/" rel="noopener">Whinta</a> account and make sure your WhatsApp channel is connected and ready to send/receive messages.</li>
  <li>Open the Whinta dashboard and go to <strong>Developer Tools → Access Tokens</strong>.</li>
  <li>Click <strong>Create Token</strong> / <strong>Generate API key</strong>, give it a recognizable name if asked, and copy the token. Keep it private.</li>
  <li>In FlowBot → <strong>3 · Activate &amp; test</strong>, choose <strong>Whinta</strong>, paste the access token, and click <strong>Activate</strong>. Leave the API URL at its default unless Whinta has supplied a different API base URL for your account.</li>
  <li>Copy the webhook URL FlowBot displays.</li>
  <li>In Whinta, open its webhook settings / Developer Tools webhook area and create or edit a webhook endpoint. Paste the FlowBot webhook URL as the destination URL.</li>
  <li>Choose the incoming message event <code>Message.Received</code> and enable it. Save the webhook. Do not configure only sent-message or delivery-status events; FlowBot needs the received-message event.</li>
</ol>
<h3>Test Whinta</h3>
<ol class="steps">
  <li>Send <strong>Hi</strong> to the WhatsApp number connected to Whinta from another phone.</li>
  <li>FlowBot should reply with the Welcome Message. If not, check that the token is valid, the WhatsApp channel is connected, and the webhook is subscribed to <code>Message.Received</code>.</li>
</ol>

<h2>6. WasenderAPI</h2>
<p>WasenderAPI connects a WhatsApp session (paired by QR code in its own dashboard) and gives you a REST send API plus webhooks for that session. FlowBot uses the session's API key to send replies and a webhook to receive messages. It has no native button or list message, but a Clickable Menu with 2-12 short options goes out as a tappable WhatsApp Poll instead — voting on it is read back the same way a tapped button would be. Larger or longer menus fall back to a plain numbered list.</p>
<ol class="steps">
  <li>Register or sign in at <a href="https://wasenderapi.com/" rel="noopener">wasenderapi.com</a> and connect a WhatsApp session (scan the QR code).</li>
  <li>Open that session's <strong>Session Management</strong> page and copy its API key.</li>
  <li>In FlowBot → <strong>3 · Activate &amp; test</strong>, choose <strong>WasenderAPI</strong>, paste the session API key, and click <strong>Activate</strong>. Leave the API URL at its default unless Wasender has supplied a different API base URL for your account.</li>
  <li>Copy the webhook URL FlowBot displays.</li>
  <li>In the Wasender dashboard, open the same session's settings and paste the FlowBot webhook URL into its <strong>Webhook URL</strong> field (it must be HTTPS). Save.</li>
  <li>Optional: if you also set a <strong>Webhook Secret</strong> there, paste the same value into FlowBot's Webhook Secret field so incoming webhook calls are verified.</li>
</ol>
<h3>Test WasenderAPI</h3>
<ol class="steps">
  <li>Send <strong>Hi</strong> to the WhatsApp number connected to that Wasender session from another phone.</li>
  <li>FlowBot should reply with the Welcome Message. If not, check that the session is still connected in Wasender, the API key is correct, and the Webhook URL (and Webhook Secret, if set) match what FlowBot shows.</li>
</ol>

<h2>How to find the webhook URL again</h2>
<p>Open the same bot in FlowBot and return to <strong>3 · Activate &amp; test</strong>. The activation panel shows the webhook details for the selected provider. If the bot is deactivated, activate it again before expecting incoming messages. Always use the URL for that specific bot.</p>

<h2>Common problems</h2>
<div class="tablewrap"><table>
<tr><th>What you see</th><th>What to check</th></tr>
<tr><td>Provider says webhook verification failed (Meta)</td><td>Use the exact FlowBot callback URL and FlowBot verify token. Ensure the bot is activated and the URL is HTTPS.</td></tr>
<tr><td>Provider accepts the webhook but the bot never replies</td><td>Enable the incoming <code>messages</code> / <code>incomingWebhook</code> / <code>messages.post</code> / <code>Message.Received</code> event for that provider.</td></tr>
<tr><td>Meta works briefly, then stops</td><td>The API Setup token may have expired. Generate a production System User token and update the Access Token in FlowBot.</td></tr>
<tr><td>Twilio Sandbox does not deliver messages</td><td>Make sure your phone joined the Sandbox and that <em>When a message comes in</em> points to FlowBot using HTTP POST, not the default Twilio auto-reply.</td></tr>
<tr><td>Green API / Whapi stops receiving messages</td><td>Check the QR-linked session is still authorized/connected and re-link the device if the provider reports a disconnected session.</td></tr>
<tr><td>Webhook URL returns an error</td><td>Copy the complete URL shown by FlowBot, do not add an extra path or use another bot's webhook, and ensure the public deployment is reachable.</td></tr>
</table></div>

<h2>After activation</h2>
<ul>
  <li>Send a test message from a phone that is allowed by the provider (especially Meta's test number and Twilio Sandbox).</li>
  <li>When the test works, replace test credentials/numbers with the production credentials and approved business sender where required.</li>
  <li>Keep access tokens private. If one is exposed, revoke or rotate it at the provider and update the value in FlowBot.</li>
  <li>Use <strong>Deactivate</strong> in FlowBot to pause the bot. The flow and saved provider settings remain available.</li>
  <li>Edits you save to the flow take effect on the next incoming message.</li>
</ul>`,
  },

  {
    slug: "payments",
    navLabel: "Payments",
    title: "Collect Payments in WhatsApp with Razorpay or Stripe — FlowBot Docs",
    desc: "Add the Payment Gateway block, connect your own Razorpay or Stripe account (keys encrypted per bot), and let customers pay inside the chat. Setup, webhooks, testing, security and troubleshooting.",
    h1: "Payments (Razorpay & Stripe)",
    body: `
<p class="lead">The <strong>Payment Gateway</strong> block creates a real payment link on <em>your own</em> Razorpay or Stripe account, waits until the customer has paid, and then continues the chat automatically — down the <em>paid</em> or the <em>failed</em> wire. FlowBot is never the merchant: the money goes straight from your customer to your gateway.</p>

<h2>How it works</h2>
<ol class="steps">
  <li>A customer reaches the Payment Gateway block. FlowBot creates a payment link on your gateway for the configured amount and sends it in the chat.</li>
  <li>The customer pays on the gateway's own page (UPI, cards, netbanking, wallets — whatever your account has enabled).</li>
  <li>Your gateway calls this bot's <strong>webhook</strong>. FlowBot verifies the signature with your webhook secret, marks the payment paid exactly once and continues the conversation from the <em>paid</em> port.</li>
  <li>If the link expires, is cancelled, or the customer types <code>0</code>, the chat continues from the <em>failed</em> port.</li>
</ol>
<p>If a webhook is delayed, the customer's next message makes FlowBot re-check the payment with your gateway, so nobody gets stuck.</p>

<h2>Step 1 — Add the block and wire both ports</h2>
<div class="tablewrap"><table>
<tr><th>Setting</th><th>What it does</th></tr>
<tr><td>Amount</td><td>A number (<code>499</code>) or a variable (<code>{total}</code>) collected earlier. If the variable is not known yet, the bot asks for it first.</td></tr>
<tr><td>Currency</td><td>Three-letter code, e.g. <code>INR</code>, <code>USD</code>. Must be enabled on your gateway account.</td></tr>
<tr><td>What it is for</td><td>Shown to the customer on the gateway's payment page.</td></tr>
<tr><td>Messages</td><td>Text above the link, the paid message, the failed message, and a reminder shown if the customer writes while waiting.</td></tr>
<tr><td>Link valid for</td><td>30–600 minutes (default 60). Customers' chat sessions are kept for 12 hours.</td></tr>
</table></div>
<p><strong>Port 0 = paid, port 1 = failed</strong> (declined, expired, cancelled, or gateway not configured). Wire both. The block sets <code>{payment_status}</code> (<code>pending</code>, <code>paid</code>, <code>failed</code> or <code>cancelled</code>), <code>{payment_amount}</code> and <code>{payment_id}</code>, which you can use in later blocks and see in your data table.</p>

<h2>Step 2 — Connect your gateway (Payment settings)</h2>
<p>Select the Payment Gateway block and open <strong>Payment settings</strong> in its panel. Each bot has its own settings, keys and webhook URL. The panel shows the exact steps for your gateway; in short:</p>

<h3>Razorpay</h3>
<ol class="steps">
  <li>Razorpay Dashboard → <strong>Account &amp; Settings → API Keys → Generate Key</strong> (begin in Test Mode). Paste the <strong>Key ID</strong> and <strong>Key Secret</strong> into Payment settings.</li>
  <li>Dashboard → <strong>Webhooks → Add New Webhook</strong>. Paste the <strong>webhook URL</strong> from Payment settings (it ends in <code>/payments/webhook/&lt;bot id&gt;/razorpay</code>).</li>
  <li>Press <em>Generate</em> next to the webhook secret in FlowBot and paste the same value into Razorpay's <strong>Secret</strong> field.</li>
  <li>Tick the events <code>payment_link.paid</code>, <code>payment_link.expired</code> and <code>payment_link.cancelled</code> and save.</li>
</ol>

<h3>Stripe</h3>
<ol class="steps">
  <li>Stripe Dashboard → <strong>Developers → API keys</strong>. Paste the <strong>Secret key</strong> (<code>sk_test_…</code> in test mode). A restricted key must allow <em>Checkout Sessions: Write</em>.</li>
  <li><strong>Developers → Webhooks → Add endpoint</strong> with the webhook URL from Payment settings (ends in <code>/payments/webhook/&lt;bot id&gt;/stripe</code>).</li>
  <li>Select the events <code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>, <code>checkout.session.async_payment_failed</code> and <code>checkout.session.expired</code>.</li>
  <li>Reveal the endpoint's <strong>Signing secret</strong> (<code>whsec_…</code>) and paste it into Payment settings.</li>
</ol>
<p>Stripe payments use hosted Checkout, so the customer sees Stripe's own page. Your Stripe account must support the currency you choose.</p>

<h2>Step 3 — Test it</h2>
<ul>
  <li><strong>Test connection</strong> creates a real <strong>₹1</strong> link on your gateway. A wrong key shows up immediately as "the gateway rejected these keys". Pay that test link (in test mode it costs nothing) and the panel turns green when your webhook delivered the confirmation — proof that keys <em>and</em> webhook are right.</li>
  <li>In the <strong>simulator</strong> the block shows a fake test link and two buttons, <em>Simulate paid</em> and <em>Simulate failed</em>. No gateway is contacted, so you can design the whole flow before you have keys.</li>
  <li><a href="/docs/inbox-and-testing">Time Machine</a> replays assume the payment succeeded and never create real links.</li>
</ul>

<h2>Security &amp; responsibility</h2>
<ul>
  <li><strong>Keys are encrypted.</strong> Secrets are stored per bot with AES-256-GCM using the server's <code>PAYMENT_ENC_KEY</code>, bound to the bot and field, and only ever shown back masked (<code>rzp_live_****abcd</code>). They are never included in bot exports, share pages, the API's flow response or MCP.</li>
  <li><strong>Webhooks are verified.</strong> Razorpay uses an HMAC of the raw body; Stripe uses its signed timestamp with a 5-minute tolerance. Each bot checks with <em>its own</em> secret and can only settle <em>its own</em> payments, so one bot's owner can never see or affect another's payments. Retries are idempotent and a paid amount that doesn't match the link is ignored.</li>
  <li><strong>Customer text can't fake a payment.</strong> Only a verified gateway event (or your gateway's own status API) moves a customer down the paid wire.</li>
  <li><strong>Responsibility.</strong> Payments, settlements, refunds and chargebacks are handled by you and your gateway provider. The platform is not a merchant of any payment and takes no commission. Complete your gateway's KYC before going live.</li>
</ul>

<h2>Self-hosting</h2>
<div class="tablewrap"><table>
<tr><th>Environment variable</th><th>Purpose</th></tr>
<tr><td><code>PAYMENT_ENC_KEY</code></td><td><strong>Required</strong> to save keys. 32+ random characters (or 64 hex chars). Generate with <code>openssl rand -hex 32</code>. Changing it makes saved keys unreadable — owners must re-enter them.</td></tr>
<tr><td><code>PUBLIC_BASE_URL</code></td><td>Public https address of your backend, used for webhook URLs and Stripe's return page (falls back to <code>PUBLIC_URL</code> / <code>APP_URL</code>).</td></tr>
</table></div>
<p>Exported bot code (<a href="/docs/code-export">Code export</a>) has no gateway connection: its Payment Gateway block takes the <em>failed</em> wire. Use the hosted bot for payments, or the plain <strong>Payment Link</strong> block with a static URL.</p>

<h2>Troubleshooting</h2>
<div class="tablewrap"><table>
<tr><th>Symptom</th><th>Fix</th></tr>
<tr><td>Customer gets the failed message right away</td><td>Keys are missing or rejected, the amount is not a positive number, or the currency isn't enabled on your gateway. Run <em>Test connection</em>.</td></tr>
<tr><td>Customer paid but the chat doesn't continue</td><td>Check the webhook URL, the events ticked, and that the secret matches. The customer's next message also re-checks the payment.</td></tr>
<tr><td>"The server has no PAYMENT_ENC_KEY"</td><td>Set <code>PAYMENT_ENC_KEY</code> on the backend and restart.</td></tr>
<tr><td>Webhook shows 400 on your gateway dashboard</td><td>Signature mismatch — re-paste the webhook secret (Razorpay: the same value in both places; Stripe: the endpoint's own <code>whsec_</code>).</td></tr>
</table></div>

<h2>For AI assistants (MCP)</h2>
<p>Through the <a href="/docs/ai-features">MCP connection</a>, a client can add a <code>payment_gateway</code> block (config: <code>amount</code>, <code>currency</code>, <code>description</code>, messages, <code>expiryMinutes</code>) and wire port 0 (paid) and port 1 (failed). Gateway keys are never part of a block config; the owner saves them in the builder's Payment settings. In <code>simulate_bot</code>, send <code>/paid</code> or <code>/fail</code> at the payment link to test each branch.</p>`,
  },

  {
    slug: "widget-and-sharing",
    navLabel: "Widget & sharing",
    title: "Website Chat Widget, Share Pages & Analytics — FlowBot Docs",
    desc: "Embed your FlowBot bot on any website with one script tag, publish a public share page where anyone can try and clone it, and read the built-in 30-day analytics.",
    h1: "Website widget, share pages & analytics",
    body: `
<p class="lead">Every bot can also live outside WhatsApp: as a chat bubble on your own website, and as a public share page anyone can try. Both run the exact same flow through a public, rate-limited API — your provider credentials and AI keys never leave the server. Open <strong>📣 Share</strong> in the builder header to manage all of it.</p>

<h2>Website chat widget</h2>
<ol class="steps">
  <li>Open your bot in the builder → <strong>📣 Share</strong> → toggle on <em>Website chat widget</em>.</li>
  <li>Copy the snippet and paste it just before <code>&lt;/body&gt;</code> on your site:</li>
</ol>
<pre><code>&lt;script src="${CANONICAL}/widget.js" data-flowbot="YOUR_KEY" async&gt;&lt;/script&gt;</code></pre>
<p>A green chat bubble appears bottom-right; clicking it opens the conversation. Each visitor gets their own session (kept in their browser, 12-hour idle timeout server-side). The widget works on any site — WordPress, Shopify, plain HTML — because it's a single script tag with no dependencies.</p>
<ul>
  <li><strong>Flood protection:</strong> the public chat API allows 30 messages per minute per visitor session and 120 per minute per IP address.</li>
  <li><strong>Instant updates:</strong> save the flow in the builder and the widget serves the new version on the next message — no re-embedding.</li>
  <li>Turning the toggle off disables the widget everywhere immediately.</li>
</ul>

<h2>Public share page</h2>
<p>Toggle on <em>Public share page</em> to get a link like <code>${CANONICAL}/share/YOUR_KEY</code>. Anyone who opens it sees your bot's flowchart, chats with it live in the browser, and can <strong>clone it</strong> into their own builder canvas with one click. Great for portfolios, client approvals, and showing off in communities.</p>
<p><strong>Secrets are stripped before cloning:</strong> the clone endpoint blanks AI API keys, removes HTTP header values and drops URL query strings from API blocks — the person cloning gets your flow's structure and copy, never your credentials.</p>

<h2>Analytics</h2>
<p>The Share panel also shows the last 30 days for the open bot:</p>
<ul>
  <li><strong>Conversations</strong> — unique sessions across all channels.</li>
  <li><strong>Messages received / replies sent</strong> — with a per-day bar strip.</li>
  <li><strong>Channel breakdown</strong> — meta, twilio, green, whapi, whinta and widget (share-page chats count as widget). Simulator traffic is excluded.</li>
</ul>`,
  },

  {
    slug: "inbox-and-testing",
    navLabel: "Inbox & testing",
    title: "Inbox, Broadcasts, Time Machine & Chaos Test - FlowBot Docs",
    desc: "Take over live conversations from the bot, send broadcasts, read the funnel and session replay, and test edits with Time Machine and Chaos Test before customers see them.",
    h1: "Inbox, broadcasts & testing",
    body: `
<p class="lead">Once a bot is live you can watch conversations, step in by hand, message past contacts, and check edits against real and simulated customers before saving them.</p>

<h2>Live inbox and human takeover</h2>
<ul>
  <li>The inbox lists the conversations on your bot with their message history. History is kept for 30 days.</li>
  <li>Press <strong>🧑 Take over</strong> and the bot goes quiet for that conversation. Typing a reply switches takeover on automatically, so the bot never talks over you.</li>
  <li>Your replies go out through the bot's WhatsApp provider. Switch takeover off to let the bot resume.</li>
</ul>

<h2>Broadcasts</h2>
<ul>
  <li>The bot must be active on a WhatsApp provider.</li>
  <li>Recipients are everyone who has messaged the bot on its current provider. Website widget and share-page visitors are never included.</li>
  <li>Messages can be up to 1,500 characters. They are sent in small batches with a short pause between them. Progress is saved, and a broadcast that runs out of time continues on the next run.</li>
  <li>Past broadcasts show their status (queued, done or failed) and how many sends succeeded or failed. Your provider's rules about contacting customers outside its service window still apply.</li>
</ul>

<h2>Funnel and session replay</h2>
<ul>
  <li><strong>Funnel:</strong> how many conversations reached each block in the last 30 days, so you can see where customers drop off.</li>
  <li><strong>Replay:</strong> open a conversation in the inbox and press <em>🎬 Replay on canvas</em> to watch it walk through your flowchart block by block.</li>
</ul>

<h2>Time Machine</h2>
<p>Time Machine tests the draft on your canvas against reality before you save it. It takes the customer messages from up to 20 recent real conversations (up to 30 messages each) and runs them through both the saved flow and your draft. It then lists the conversations whose replies would change, showing the first turn that differs: what the customer said, the reply before, and the reply after. Conversations where the draft produces more "Sorry, I didn't catch that" replies than the live flow are flagged.</p>
<p>It is a dry run. No API calls, emails, AI calls or messages are sent. Because the engine is deterministic, the same input always gives the same output, so any difference comes from your edit. Each replay starts at the Welcome block with empty variables.</p>

<h2>Chaos Test</h2>
<p>Press <strong>🌪 Chaos Test</strong> on the Design tab. 100 simulated messy customers send typos, emoji, blank messages, out-of-range choices and wrongly formatted answers to the draft on your canvas, and the report shows where they get stuck. Nothing needs to be saved, but the flow needs a Welcome block. It is a dry run, and the same canvas always produces the same report (Business Hours blocks follow the real clock).</p>`,
  },

  {
    slug: "ai-features",
    navLabel: "AI features",
    title: "AI Builder & AI Reply Block — FlowBot Docs",
    desc: "FlowBot's AI Builder and built-in Z.ai GLM-powered AI Reply block, with optional BYOK providers.",
    h1: "AI features",
    body: `
<p class="lead">FlowBot's runtime is deterministic by default — AI only enters your bot where you explicitly add it. The AI Reply block uses FlowBot's GLM-4.7-Flash API by default, so customers do not need to provide an API key. You can still switch to Anthropic, OpenAI-compatible providers or Google Gemini with your own key.</p>

<h2>AI Builder — describe a bot, get the flowchart</h2>
<p>Open <strong>✨ AI Builder</strong> in the header, choose a provider, paste your key (it's stored only in your browser's localStorage, never on FlowBot's servers), and describe what you want: <em>"A bot for my Italian restaurant in Pune — menu, table booking, opening hours and AI support."</em> The assistant draws the whole flowchart on your canvas, inventing custom blocks where no built-in fits. Keep chatting to refine it; <em>↩ Undo</em> restores the flow from before the last AI edit. Every generated flow is validated before it reaches your canvas.</p>

<h2>AI Reply block — open-ended chat inside a flow</h2>
<p>Drop an <strong>AI Reply</strong> block anywhere (e.g. behind a "Talk to our assistant" menu option) and configure:</p>
<ul>
  <li><strong>Provider</strong> — FlowBot AI (Z.ai GLM-4.7-Flash) is the default and needs no customer key. Optional BYOK providers store the owner's key with the flow and use it server-side only; keys are never sent to visitors and are stripped from share-page clones.</li>
  <li><strong>Business context</strong> — the system prompt: who you are, tone, facts it may use. <code>{vars}</code> work here too.</li>
  <li><strong>Model</strong> — defaults to <code>glm-4.7-flash</code> for FlowBot AI.</li>
</ul>
<p>While the block is active, every customer message goes to the LLM with the last few turns of context (replies are capped at 500 tokens). The customer types <code>0</code> — or "exit", "menu", "back" — to leave AI chat and continue the flow. If the provider errors, the bot sends your fallback message instead of going silent.</p>

<h2>AI step in custom blocks</h2>
<p>The <a href="/docs/block-lab">Block Lab</a> has the same capability as a step — AI chat until <code>0</code>, then the remaining steps run. Use it to build features like "AI answers questions about the menu, then asks for the order".</p>

<h2>Cost &amp; privacy notes</h2>
<ul>
  <li>FlowBot AI usage is billed to FlowBot's Cloudflare account. BYOK usage is billed directly by the provider you choose.</li>
  <li>Deterministic parts of your flow (orders, prices, bookings) are untouched by AI — the LLM only sees the conversation inside its own block.</li>
</ul>`,
  },

  {
    slug: "shopify",
    navLabel: "Shopify integration",
    title: "Shopify Integration — Setup, Workflow Nodes & Webhooks | FlowBot Docs",
    desc: "Connect Shopify to FlowBot: configure OAuth and scopes, use product/order nodes and event triggers, sync products for Simulator and Claude MCP, and understand Mini Store boundaries.",
    h1: "Shopify integration: setup and workflow guide",
    body: `
<p class="lead">Connect a Shopify store to FlowBot using OAuth, then use dedicated Shopify nodes inside your visual workflows. This guide covers app setup, permissions, connection, supported actions, event triggers, variables, testing and the current feature boundaries.</p>

<h2>What the integration provides</h2>
<ul>
<li>OAuth connection with encrypted, expiring offline access tokens.</li>
<li>Product list/search/details, product create/update and read-only inventory lookup.</li>
<li>Order list/details, order note update, order tags and draft order creation.</li>
<li>Webhook triggers for supported order and product events.</li>
<li>Success/error output branches and configurable response variables on action nodes.</li>
</ul>
<p>See the <a href="/shopify-whatsapp-integration">Shopify integration overview</a> for a customer-facing feature summary. Shopify Admin API actions are separate from the native <a href="/whatsapp-mini-store">WhatsApp Mini Store</a> catalog/cart blocks.</p>

<h2>1. Create and configure your Shopify app</h2>
<ol class="steps">
<li>Open the <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noopener noreferrer">Shopify Dev Dashboard</a> and create or select your app.</li>
<li>Set the app URL to the public FlowBot deployment you are testing.</li>
<li>Add the exact allowed redirection URL: <code>https://YOUR-FLOWBOT-DOMAIN/api/shopify/callback</code>.</li>
<li>Enable these Admin API scopes: <code>read_products</code>, <code>write_products</code>, <code>read_inventory</code>, <code>read_orders</code>, <code>write_orders</code>.</li>
<li>Create/release an app version with those permissions. If you change scopes later, reconnect the store to approve the updated permissions.</li>
</ol>

<h2>2. Configure FlowBot environment variables</h2>
<p>Set these on the backend deployment. For initial testing, use the Preview environment and the Preview deployment domain consistently.</p>
<div class="tablewrap"><table>
<tr><th>Variable</th><th>Purpose</th></tr>
<tr><td><code>SHOPIFY_API_KEY</code></td><td>Shopify app client ID.</td></tr>
<tr><td><code>SHOPIFY_API_SECRET</code></td><td>Shopify app client secret. Keep it in the deployment secret store; never commit or paste it into chat.</td></tr>
<tr><td><code>SHOPIFY_TOKEN_ENCRYPTION_KEY</code></td><td>Dedicated 32-byte encryption key, supplied as 64 hexadecimal characters or base64.</td></tr>
<tr><td><code>SHOPIFY_REDIRECT_URI</code></td><td>Exact public callback URL ending in <code>/api/shopify/callback</code>.</td></tr>
<tr><td><code>APP_URL</code></td><td>Public HTTPS FlowBot URL used to construct Shopify webhook callback URLs.</td></tr>
<tr><td><code>SHOPIFY_API_VERSION</code></td><td>Optional Admin API version; code default is <code>2026-10</code>.</td></tr>
</table></div>
<p>Generate a dedicated encryption key locally with <code>openssl rand -hex 32</code>. Keep it stable: changing it makes existing encrypted store tokens unreadable. Never reuse the Shopify client secret as the encryption key.</p>
<p>For a Preview deployment, <code>APP_URL</code> and <code>SHOPIFY_REDIRECT_URI</code> must both point to that Preview deployment. Do not configure production credentials or callback URLs for a Preview test unless that is intentional.</p>

<h2>3. Connect a store</h2>
<ol class="steps">
<li>Open FlowBot and go to the Shopify integration panel.</li>
<li>Enter the store's permanent <code>your-store.myshopify.com</code> domain, not its admin URL or password page.</li>
<li>Choose Connect and approve the requested Shopify permissions.</li>
<li>Confirm the store appears as connected. If you changed scopes, disconnect/reconnect or reconnect through the OAuth flow so the new grants are issued.</li>
</ol>

<h2>4. Add Shopify nodes to a workflow</h2>
<p>Open the visual builder and choose <strong>Integrations</strong>. Dedicated nodes are available for each operation; the generic Shopify Action node remains available for compatibility with older flows.</p>
<div class="tablewrap"><table>
<tr><th>Group</th><th>Node</th><th>What it does</th></tr>
<tr><td>Products</td><td>List Products</td><td>Returns recent products and variant details.</td></tr>
<tr><td>Products</td><td>Search Products</td><td>Searches by Shopify query syntax, such as a product title or vendor.</td></tr>
<tr><td>Products</td><td>Get Product</td><td>Fetches one product by Shopify GraphQL ID.</td></tr>
<tr><td>Products</td><td>Get Inventory</td><td>Reads inventory levels for a product's variants and locations.</td></tr>
<tr><td>Products</td><td>Create Product</td><td>Creates a product; draft is the safe default.</td></tr>
<tr><td>Products</td><td>Update Product</td><td>Updates title, description and status.</td></tr>
<tr><td>Orders</td><td>List Orders</td><td>Returns recent orders; an optional Shopify query filter can narrow results.</td></tr>
<tr><td>Orders</td><td>Get Order</td><td>Fetches order, customer, financial and fulfillment details.</td></tr>
<tr><td>Orders</td><td>Update Order Note</td><td>Changes the note attached to an order.</td></tr>
<tr><td>Orders</td><td>Add Order Tags</td><td>Adds comma-separated tags to an order.</td></tr>
<tr><td>Orders</td><td>Create Draft Order</td><td>Creates a draft order from a Shopify variant GraphQL ID and quantity.</td></tr>
</table></div>
<p>Action nodes save the returned object under the configured variable (default <code>shopifyResult</code>) and expose <strong>success</strong> and <strong>error</strong> branches. Map IDs from earlier steps with placeholders such as <code>{productId}</code> and <code>{orderId}</code>. For product search, use Shopify search syntax in the search field; for order listing, an optional filter such as <code>financial_status:paid</code> can be used.</p>
<p>List and search operations currently return up to 20 records with a pagination cursor in the result. They do not automatically loop through every page.</p>

<h2>5. Shopify event triggers</h2>
<p>The Shopify Trigger node can start a workflow for these events:</p>
<ul>
<li><strong>Orders:</strong> Order Created, Order Updated, Order Paid, Order Cancelled and Order Fulfilled.</li>
<li><strong>Products:</strong> Product Created, Product Updated and Product Deleted.</li>
</ul>
<p>Connect the trigger node to the next workflow step, save and activate the flow, then enable workflow triggers for the connected store. The app must have a public HTTPS <code>APP_URL</code> before webhook registration can succeed.</p>
<p>Webhook variables include <code>{shopifyEvent}</code>, <code>{shopifyShop}</code>, <code>{orderId}</code>, <code>{productId}</code>, <code>{orderName}</code>, <code>{customerEmail}</code> and the full <code>{shopifyPayload}</code>. Order IDs are populated for order events; product IDs are populated for product events.</p>

<h2>6. API endpoints</h2>
<div class="tablewrap"><table>
<tr><th>Endpoint</th><th>Purpose</th></tr>
<tr><td><code>GET /api/shopify/connect?shop=your-store.myshopify.com</code></td><td>Authenticated OAuth start.</td></tr>
<tr><td><code>GET /api/shopify/callback</code></td><td>OAuth callback; validates Shopify HMAC and signed state.</td></tr>
<tr><td><code>GET /api/shopify/status</code></td><td>Lists the authenticated user's connected stores.</td></tr>
<tr><td><code>POST /api/shopify/:shop/products/sync</code></td><td>Manual product sync; capped at 1,000 products per request.</td></tr>
<tr><td><code>POST /api/shopify/:shop/webhooks/register</code></td><td>Registers the supported webhook subscriptions.</td></tr>
<tr><td><code>POST /api/shopify/webhook/:shop</code></td><td>Public webhook receiver; validates raw-body HMAC and deduplicates delivery IDs.</td></tr>
<tr><td><code>DELETE /api/shopify/:shop</code></td><td>Disconnects the store and removes its cached products.</td></tr>
</table></div>

<h2>7. Test safely with a development store</h2>
<ol class="steps">
<li>Create a Shopify development store and add a few test products with variants.</li>
<li>Connect it to the FlowBot Preview deployment and test List Products, Search Products and Get Product.</li>
<li>Test Get Inventory with a product that has tracked inventory and location data.</li>
<li>Create a draft product and draft order first; verify them in Shopify Admin before trying any live customer journey.</li>
<li>Create test orders and update their status to exercise the order webhook triggers. Confirm the webhook registration and server logs.</li>
<li>Test both success and error branches, including invalid IDs and missing permissions.</li>
</ol>

<h2>7A. Test Shopify product cards in Simulator and Claude</h2>
<p>After connecting the store, use the Shopify integration panel to sync products. Simulator does not call the Shopify Admin API: List Products and Search Products read the last synced product cache belonging to the current FlowBot account. The store domain configured on the block must exactly match the connected <code>.myshopify.com</code> domain.</p>
<ol class="steps">
<li>Connect the Shopify store in FlowBot Integrations and approve the required scopes.</li>
<li>Run <strong>Sync products</strong> and confirm the sync count is greater than zero.</li>
<li>In the Shopify List Products block, select the connected store domain and save the flow.</li>
<li>Run the FlowBot Simulator. The product result is rendered as structured product cards with image, title, price and variant information, rather than a generic success string.</li>
<li>For Search Products, provide a search term or map a collected variable such as <code>{productSearch}</code>.</li>
<li>Wire port 0 to the success path and port 1 to a useful fallback/error message.</li>
</ol>
<p>Claude MCP follows the same safe simulation rule. Claude can call <code>list_shopify_stores</code> to see the stores connected to the signed-in FlowBot account, <code>search_shopify_products</code> to inspect synced catalog data, and <code>simulate_bot</code> to test List/Search Products. Other Shopify actions are blocked during MCP simulation. Shopify write actions must never be used as a test.</p>
<p>Claude should call <code>get_flowbot_knowledge</code>, <code>get_integration_reference</code> with <code>shopify</code>, <code>get_block_reference</code> and <code>get_workflow_rules</code> before creating or editing a Shopify workflow. It should call <code>validate_bot</code> before saving and test each meaningful branch with <code>simulate_bot</code>.</p>
<p><strong>Important:</strong> Shopify Admin product sync does not automatically populate the native WhatsApp Mini Store. Use <code>store_catalog</code> and <code>cart</code> for the native Mini Store; Free supports 3 products per catalog, Starter supports 20 and Scale supports 100. Multiple blocks share one customer cart.</p>

<h2>8. Troubleshooting</h2>
<ul>
<li><strong>Redirect URI mismatch:</strong> the URL in Shopify's allowed redirects must exactly match <code>SHOPIFY_REDIRECT_URI</code>, including scheme, host and path.</li>
<li><strong>OAuth or invalid HMAC:</strong> verify the app client ID/secret pair and make sure the deployment has the correct current secret.</li>
<li><strong>Store not connected:</strong> use the <code>.myshopify.com</code> domain and confirm OAuth completed for the same FlowBot account.</li>
<li><strong>Access denied / missing scope:</strong> add the required Admin API scope to the Shopify app version, release it and reconnect the store to grant it.</li>
<li><strong>Webhook registration fails:</strong> set <code>APP_URL</code> to a reachable public HTTPS URL, deploy the webhook route and check that the app has the access scopes required by each webhook topic; order topics also require order access and protected customer data configuration.</li>
<li><strong>Product or order not found:</strong> pass the Shopify GraphQL GID, for example <code>gid://shopify/Product/...</code> or <code>gid://shopify/Order/...</code>, not a display name or SKU.</li>
</ul>

<h2>Current limitations — read before production</h2>
<ul>
<li>Product sync is manual and capped at 1,000 products per request; no automatic or incremental background sync.</li>
<li>Product create/update covers title, description and status only. Variant editing, images and inventory writes are not supported; inventory is read-only.</li>
<li>Order writes are limited to notes, tags and draft-order creation. Fulfillment, refunds, payment capture and order cancellation actions are not exposed.</li>
<li>Shopify webhook-triggered workflows execute server-side, but their replies are not automatically delivered to customers as outbound WhatsApp messages.</li>
<li>Shopify Storefront cart and Shopify-hosted checkout redirect are not implemented. Draft Order creation is not a completed checkout.</li>
<li>Webhook handling currently runs synchronously; a durable queue and production-scale retry architecture are not included.</li>
<li>Complete real-store OAuth, permissions, webhook delivery and end-to-end tests before production rollout.</li>
</ul>
<p>For the customer-facing overview and examples, see <a href="/shopify-whatsapp-integration">Shopify + WhatsApp integration</a>. For a chat-first product browsing experience built with FlowBot's native blocks, see the <a href="/whatsapp-mini-store">WhatsApp Mini Store</a>.</p>
`,
  },

  {
    slug: "mcp",
    navLabel: "Claude & MCP",
    title: "Connect Claude to FlowBot — MCP Setup, Tools & Workflow Guide",
    desc: "Connect Claude to FlowBot with OAuth 2.1 and MCP. Discover current blocks, read docs, create and validate bots, simulate workflows and inspect synced Shopify products.",
    h1: "Connect Claude to FlowBot with MCP",
    body: `
<p class="lead">FlowBot exposes a remote Model Context Protocol (MCP) endpoint so Claude can work with the signed-in user's own FlowBot account. Claude can discover the live block catalog and documentation, create and edit inactive bot drafts, validate graphs, simulate conversations and inspect synced Shopify catalog data. Normal MCP access does not require a Claude API key to be stored in FlowBot.</p>

<h2>1. Connect Claude</h2>
<ol class="steps">
<li>Sign in to FlowBot and open <strong>Integrations → Connect Claude</strong>.</li>
<li>Copy the MCP endpoint: <code>https://flochatbot.com/mcp</code>.</li>
<li>In Claude, open <strong>Settings → Connectors → Add custom connector</strong> and paste the endpoint.</li>
<li>Choose Connect/Authorize. Claude discovers FlowBot's OAuth endpoints and opens the FlowBot authorization page.</li>
<li>Sign in to FlowBot and explicitly approve access. The grant is scoped to your FlowBot account.</li>
</ol>
<p>The custom connector must be added once from Claude's settings. FlowBot cannot silently install a connector into a user's Claude account.</p>

<h2>2. What Claude can do</h2>
<ul>
<li><strong>Bot lifecycle:</strong> list and inspect your bots, create new drafts and update existing bots.</li>
<li><strong>Block discovery:</strong> retrieve exact block types, config fields, descriptions and output-port rules from the canonical catalog.</li>
<li><strong>Documentation:</strong> search all built-in documentation pages and fetch a complete page by slug.</li>
<li><strong>Validation:</strong> check graph structure, valid ports, duplicate wires, reachability and unconnected outputs.</li>
<li><strong>Simulation:</strong> test a saved bot using the deterministic FlowBot engine without sending real WhatsApp messages.</li>
<li><strong>Shopify read access:</strong> list stores connected to your FlowBot account and search the last-synced product cache. Shopify credentials are never returned.</li>
<li><strong>Block Lab:</strong> list your saved custom blocks.</li>
</ul>

<h2>3. The required workflow Claude should follow</h2>
<ol class="steps">
<li>Call <code>get_flowbot_knowledge</code> first. This returns the documentation index, current block catalog, integration references and generation rules.</li>
<li>Call <code>get_block_reference</code> and <code>get_workflow_rules</code>. For Shopify, Mini Store or payments, also call <code>get_integration_reference</code> with the matching integration ID.</li>
<li>Use <code>search_flowbot_docs</code> to find the relevant guide, then <code>get_flowbot_doc</code> to read the complete page.</li>
<li>When changing an existing bot, call <code>get_bot</code> first and preserve unrelated nodes, settings and valid connections.</li>
<li>Build the complete graph using exact block types, config fields and zero-based output ports. Connect success and error branches intentionally.</li>
<li>Call <code>validate_bot</code>. Fix errors and review warnings before saving.</li>
<li>Use <code>create_bot</code> or <code>update_bot</code> only after validation. These tools save inactive drafts; they do not activate a bot.</li>
<li>Call <code>simulate_bot</code> with <code>reset=true</code> for the first test message, then test every menu choice, error branch, fallback and terminal path. Report untested paths clearly.</li>
</ol>

<h2>4. Shopify and Mini Store behavior</h2>
<p>Claude can call <code>list_shopify_stores</code> to see the connected store domains and product-cache readiness. If the cache is empty, sync products in FlowBot Integrations. It can then call <code>search_shopify_products</code> to inspect product and variant details.</p>
<p>In Simulator, Shopify List Products and Search Products read the last synced cache and return structured WhatsApp-style product-card data. All other Shopify actions are blocked in MCP simulation. Product creation/update, order note updates, order tagging and draft-order creation are live writes when used by an activated flow; never use these actions as tests.</p>
<p>The native WhatsApp Mini Store is separate from Shopify Admin sync. Free supports 3 products per Store Catalog block; Starter supports 20 and Scale supports 100. Each product can have one image, and multiple Store Catalog blocks share one customer cart. Shopify products are not automatically mirrored into the native Mini Store.</p>\n<p>The <code>ai_shopping_assistant</code> block uses the plan-managed provider (Groq on Free, Sarvam on Starter/Scale) to understand a shopper request, recommend products grounded in configured Store Catalog entries and add selected items to the same cart. It does not check live inventory or invent product details. The <code>ai_takeover</code> block is optional AI-controlled workflow navigation; read its live schema and keep sensitive actions disabled by default. Use <code>get_integration_reference</code> with <code>ai_shopping_assistant</code> or <code>ai_takeover</code> for current setup and limits.</p>

<h2>5. MCP tool names</h2>
<div class="tablewrap"><table>
<tr><th>Purpose</th><th>Tools</th></tr>
<tr><td>Bot lifecycle</td><td><code>list_bots</code>, <code>get_bot</code>, <code>create_bot</code>, <code>update_bot</code>, <code>simulate_bot</code></td></tr>
<tr><td>Block catalog</td><td><code>list_blocks</code>, <code>search_blocks</code>, <code>get_block_details</code>, <code>get_block_reference</code>, <code>get_workflow_rules</code>, <code>list_custom_blocks</code></td></tr>
<tr><td>Docs and integrations</td><td><code>get_flowbot_knowledge</code>, <code>search_flowbot_docs</code>, <code>get_flowbot_doc</code>, <code>get_integration_reference</code></td></tr>
<tr><td>Shopify read-only</td><td><code>list_shopify_stores</code>, <code>search_shopify_products</code></td></tr>
<tr><td>Graph validation</td><td><code>validate_bot</code></td></tr>
</table></div>

<h2>6. Security and boundaries</h2>
<ul>
<li>OAuth uses Authorization Code + PKCE S256. Every grant is tied to the FlowBot account that explicitly approved it.</li>
<li>Bot reads and writes are restricted to bots owned by that account.</li>
<li>Provider credentials, Shopify access tokens and payment gateway keys are never returned by MCP tools.</li>
<li>Bot creation and editing save inactive drafts. They do not activate WhatsApp delivery or send live messages.</li>
<li>Simulation state is isolated per MCP user and bot. Payment Gateway uses preview mode; Shopify simulation is read-only.</li>
<li>Revoke Claude OAuth grants from FlowBot Integrations. Legacy MCP tokens can be revoked separately.</li>
</ul>
<p>For the full endpoint reference and legacy token details, see <a href="https://github.com/Aditya-132/flowbot/blob/main/MCP.md">MCP.md in the repository</a>.</p>
`,
  },

  {
    slug: "sidekick",
    navLabel: "AI Sidekick",
    title: "FlowBot Sidekick — AI Guide & Workflow Builder",
    desc: "How to use FlowBot Sidekick to understand FlowBot, create bot drafts, validate workflows, simulate conversations and safely edit existing bots.",
    h1: "FlowBot Sidekick — your AI guide and workflow assistant",
    body: `
<p class="lead">FlowBot Sidekick is an AI assistant inside FlowBot. Ask questions in natural language, including Hindi or Hinglish. It can explain features, help plan workflows, create inactive bot drafts, validate graphs and simulate customer journeys using your account's current FlowBot tools.</p>
<h2>1. Open Sidekick</h2>
<ol class="steps">
<li>Sign in to FlowBot and open the builder or a page where the Sidekick launcher is available.</li>
<li>Click <strong>Ask Sidekick</strong> in the chat launcher.</li>
<li>Ask a question or describe the business workflow you want to build. Example: <em>“Build a grocery store WhatsApp bot with categories, product catalog, shared cart and payment.”</em></li>
<li>Share only the business details needed for the flow. Never paste provider passwords, API keys, access tokens or payment secrets into chat.</li>
</ol>
<h2>2. What Sidekick can do</h2>
<ul>
<li><strong>Explain FlowBot:</strong> answer questions about blocks, settings, providers, integrations and setup steps.</li>
<li><strong>Build new bots:</strong> create a complete workflow as an inactive draft in your account.</li>
<li><strong>Validate workflows:</strong> check block types, config, connections, output ports, reachability and missing branches.</li>
<li><strong>Simulate:</strong> test the initial message, menu choices, fallbacks and supported integration preview paths without sending live WhatsApp messages.</li>
<li><strong>Help edit existing bots:</strong> inspect the current flow, explain a proposed change and wait for your confirmation before saving.</li>
<li><strong>Use current product knowledge:</strong> discover the live MCP tool catalog, exact block schemas and documentation rather than relying only on old model knowledge.</li>
</ul>
<h2>3. How it works</h2>
<ol class="steps">
<li>The chat panel sends your message to FlowBot's authenticated backend.</li>
<li>FlowBot verifies your signed-in session and delegates temporary, account-scoped MCP access to Sidekick.</li>
<li>The Sidekick Worker discovers the tools currently exposed by FlowBot MCP for your account.</li>
<li>For FlowBot-specific questions it reads live knowledge, block references, integration rules and relevant documentation.</li>
<li>For a build request it constructs a graph, validates it, saves an inactive draft and runs safe simulations where possible.</li>
<li>It returns a readable explanation. Internal tool calls and credentials are not shown in chat.</li>
</ol>
<p>Sidekick's indexed documentation is supplementary. Live MCP schemas and docs are authoritative for current features; account-specific bots and connected store data are retrieved through your authenticated MCP access.</p>
<h2>4. Recommended workflow</h2>
<ol class="steps">
<li>Describe the business, audience and desired customer journey.</li>
<li>Ask Sidekick to create the bot. It should use current block schemas and integration references.</li>
<li>Review the draft in the FlowBot builder. Ask Sidekick to explain any block or connection you do not understand.</li>
<li>Ask it to validate and simulate important paths. Check errors and warnings before proceeding.</li>
<li>Configure required provider credentials in FlowBot's secure settings, not in chat.</li>
<li>Connect your WhatsApp provider and test using a test number/environment.</li>
<li>Activate or publish the bot manually in FlowBot after reviewing it.</li>
</ol>
<h2>5. Editing an existing bot</h2>
<p>Ask Sidekick for a specific change, such as adding a delivery-address step after Cart. It should inspect the existing bot first, preserve unrelated blocks and connections, show the proposed change and wait for your explicit confirmation before saving the edit.</p>
<h2>6. Example: Mini Store and AI Shopping Assistant</h2>
<p>For a product-selling bot, configure one or more <code>store_catalog</code> blocks and connect them to the shared <code>cart</code>. Each catalog block can hold up to 3 products, but you can add more catalog blocks for more categories. The <code>ai_shopping_assistant</code> block searches the configured catalogs without a global three-product recommendation cap. It shows each product in order: image (if available), name and price, description, specifications, then that product's own Add to Cart action. The next product follows after the current card. Customers can Find more products or Finish shopping; Finish shopping routes directly to Cart.</p>
<p>The assistant uses FlowBot-managed AI (Groq on Free, Sarvam on Starter/Scale) and does not need the merchant to enter an AI key or model. It uses only configured catalog details and does not check live stock. After Cart, connect address/order steps and a Payment Gateway or Payment Link. For Shopify, use the separate Shopify Admin integration; Shopify products do not automatically populate the native Mini Store.</p>
<p><code>ai_takeover</code> is a separate optional AI-controlled navigation feature. Use the current live block reference for its exact settings and keep sensitive actions disabled by default.</p>
<h2>7. Safety and limitations</h2>
<ul>
<li>Sidekick can create inactive drafts; it cannot activate a bot or send real WhatsApp messages.</li>
<li>It must not modify provider credentials, expose secrets or run live Shopify write actions.</li>
<li>Shopify simulation supports cached List/Search Products only; other Shopify actions are blocked during simulation.</li>
<li>Native WhatsApp Mini Store and Shopify Admin sync are separate. Store Catalog products are not automatically imported from Shopify.</li>
<li>Available channels and integrations are defined by the current live FlowBot catalog. Do not assume Instagram automation is supported unless it appears in the live catalog.</li>
<li>Simulation does not prove that a provider webhook, live payment or real-world integration is configured correctly. Complete provider activation and live testing separately.</li>
</ul>
<h2>8. Troubleshooting</h2>
<ul>
<li><strong>Sidekick says MCP is unavailable:</strong> retry. If it continues, the FlowBot backend needs its Sidekick Worker URL and matching service secret configured server-side.</li>
<li><strong>It cannot find a block:</strong> ask it to refresh the current block reference. It must use the live catalog, not invent a block name.</li>
<li><strong>It creates a draft but does not activate:</strong> this is intentional. Review the draft, configure integrations and activate manually.</li>
<li><strong>Documentation seems outdated:</strong> live MCP docs take precedence. The repository knowledge index refreshes after FlowBot changes merge to main and the GitHub webhook sync succeeds.</li>
</ul>
`,
  },

  {
    slug: "code-export",
    navLabel: "Code export",
    title: "Code Export: Self-Host Your Bot (Node.js) — FlowBot Docs",
    desc: "Export any FlowBot bot as a standalone Node.js + Express project: what's in the ZIP, how to run it with npm, deploying to Railway/Render/a VPS, and editing the generated code.",
    h1: "Code export & self-hosting",
    body: `
<p class="lead">The <em>Bot code</em> tab shows your entire bot as a single readable file, and one click downloads a ZIP of a complete project. The export is <strong>standalone</strong> — it contains your flow, the engine and the provider webhook, and never talks to FlowBot again.</p>

<h2>What's in the ZIP</h2>
<div class="tablewrap"><table>
<tr><th>File</th><th>Contents</th></tr>
<tr><td><code>server.js</code></td><td>Everything: your flow as a JSON object at the top, the deterministic engine, and the webhook wiring for the provider your bot was configured with (Meta, Twilio, Green API or Whapi).</td></tr>
<tr><td><code>package.json</code></td><td>One dependency (Express). Requires Node 20+.</td></tr>
<tr><td><code>.env.example</code></td><td>Template for your provider credentials.</td></tr>
<tr><td><code>README.md</code></td><td>Quick start + provider-specific connection steps.</td></tr>
</table></div>

<p>Code export covers Meta, Twilio, Green API and Whapi.cloud. Whinta and WasenderAPI are not supported yet: those bots export the Twilio variant.</p>

<h2>Run it</h2>
<pre><code>npm install
cp .env.example .env    # fill in your provider credentials
npm run start:env       # reads .env; listens on $PORT (default 3000)</code></pre>
<p>For your safety, your <strong>secret token is not written into <code>server.js</code></strong> — downloadable code can't leak it. Put it in <code>.env</code> and start with <code>npm run start:env</code> (plain <code>npm start</code> does not read <code>.env</code>). Non-secret IDs like your phone number ID are kept as defaults, and the port comes from the <code>PORT</code> environment variable. Point your provider's webhook at your server's public URL (the README shows the exact path) and the bot is live.</p>

<h2>Deploying</h2>
<ul>
  <li><strong>Railway / Render / Fly:</strong> push the project to a repo, create a service, set the env vars — done. The server binds <code>:3000</code> (or the platform's <code>PORT</code>).</li>
  <li><strong>VPS:</strong> run under <code>systemd</code> or <code>pm2</code>, put nginx/Caddy in front for HTTPS (providers require an https webhook).</li>
  <li>Exported bots keep sessions in memory — a restart resets in-progress conversations. Add your own store if you need more.</li>
</ul>

<h2>Editing the generated code</h2>
<p>It's plain JavaScript with no framework beyond Express. The conversation lives in the <code>FLOW</code> object (nodes = blocks, edges = wires) — you can tweak copy directly, or add anything Node.js can do around the engine: database writes, notifications, custom integrations. For bigger flow changes it's usually faster to edit visually in FlowBot and download a fresh ZIP.</p>

<h2>Why this matters</h2>
<p>The export is your exit route: no lock-in, no subscription, host in your own country or VPC for compliance, and hand the code to any developer. It's a normal codebase from the moment it's on your disk.</p>`,
  },
];

/* ------------------------------ rendering ------------------------------ */

const DOCS_CSS = `
.docwrap{display:grid;grid-template-columns:220px 1fr;gap:34px;align-items:start;padding-top:26px}
@media(max-width:900px){.docwrap{grid-template-columns:1fr;gap:10px}}
aside.docs{position:sticky;top:70px;background:#fff;border:1px solid #e2ede6;border-radius:14px;padding:14px}
@media(max-width:900px){aside.docs{position:static}}
aside.docs h4{margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#5b7466}
aside.docs a{display:block;padding:6px 8px;border-radius:8px;text-decoration:none;color:#33523f;font-size:14px}
aside.docs a:hover{background:#eaf6ee}
aside.docs a.cur{background:#eaf6ee;color:#0b2818;font-weight:700}
article.doc{min-width:0}
article.doc h1{margin-top:0}
article.doc pre{background:#0b2818;color:#c9f3da;padding:14px 16px;border-radius:12px;overflow-x:auto;font-size:13.5px;line-height:1.55}
article.doc code{background:#e7f3ec;border-radius:5px;padding:1px 5px;font-size:.92em}
article.doc pre code{background:none;padding:0}
article.doc .card h3 a{text-decoration:none;color:#0b2818}
.prevnext{display:flex;justify-content:space-between;gap:12px;margin:38px 0 8px;flex-wrap:wrap}
.prevnext a{background:#fff;border:1px solid #e2ede6;border-radius:12px;padding:10px 16px;text-decoration:none;color:#0e7a4b;font-weight:700;font-size:14px}
`;

const docPath = (d) => (d.slug ? `/docs/${d.slug}` : "/docs");

function renderDoc(doc) {
  const url = `${CANONICAL}${docPath(doc)}`;
  const i = DOCS.indexOf(doc);
  const prev = DOCS[i - 1], next = DOCS[i + 1];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: doc.h1,
      description: doc.desc,
      url,
      author: { "@type": "Organization", name: "FlowBot", url: `${CANONICAL}/` },
      publisher: { "@type": "Organization", name: "FlowBot", url: `${CANONICAL}/` },
      dateModified: seo.LASTMOD || undefined,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "FlowBot", item: `${CANONICAL}/` },
        { "@type": "ListItem", position: 2, name: "Docs", item: `${CANONICAL}/docs` },
        ...(doc.slug ? [{ "@type": "ListItem", position: 3, name: doc.navLabel, item: url }] : []),
      ],
    },
  ];

  const sidebar = DOCS.map(
    (d) => `<a href="${docPath(d)}"${d === doc ? ' class="cur" aria-current="page"' : ""}>${esc(d.navLabel)}</a>`
  ).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)}</title>
<meta name="description" content="${esc(doc.desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#25D366">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="FlowBot">
<meta property="og:title" content="${esc(doc.title)}">
<meta property="og:description" content="${esc(doc.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${CANONICAL}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(doc.title)}">
<meta name="twitter:description" content="${esc(doc.desc)}">
<meta name="twitter:image" content="${CANONICAL}/og-image.png">
${jsonLd.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n")}
<style>${seo.CSS}${DOCS_CSS}</style>
</head>
<body>
<header class="site"><div class="wrap">
  <a class="logo" href="/">${seo.LOGO_SVG} FlowBot</a>
  ${seo.NAV}
</div></header>
<main class="wrap">
  <div class="docwrap">
    <aside class="docs" aria-label="Docs navigation">
      <h4><a href="/docs" style="padding:0;display:inline;color:inherit">📚 Docs</a></h4>
      ${sidebar}
    </aside>
    <article class="doc">
      <h1>${esc(doc.h1)}</h1>
      ${doc.body}
      <section class="card" style="margin-top:28px;border:1px solid #bfe8ce;background:#f2fbf5">
        <h2>Need help with FlowBot?</h2>
        <p>Join our WhatsApp community and share your question, screenshot or workflow. Our team and community members aim to help you get your issue resolved within 1 day.</p>
        <p><a href="https://chat.whatsapp.com/JBWlJr0uxTvJjZ7hcjqPo8" target="_blank" rel="noopener noreferrer">Join the FlowBot WhatsApp Help Group →</a></p>
      </section>
      <div class="prevnext">
        ${prev ? `<a href="${docPath(prev)}">← ${esc(prev.navLabel)}</a>` : "<span></span>"}
        ${next ? `<a href="${docPath(next)}">${esc(next.navLabel)} →</a>` : "<span></span>"}
      </div>
    </article>
  </div>
</main>
${seo.FOOTER}
</body>
</html>`;
}

/* what sitemap.xml / llms.txt need to know about the docs */
const entries = DOCS.map((d) => ({
  path: docPath(d),
  title: d.title,
  desc: d.desc,
  priority: d.slug ? "0.7" : "0.8",
  changefreq: "monthly",
}));

module.exports = { DOCS, renderDoc, docPath, entries };