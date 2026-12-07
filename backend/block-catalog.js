// Canonical MCP/AI block metadata. Type names and behavior are aligned with
// frontend/src/App.jsx NODE_TYPES, backend/engine.js and backend/docs.js.
const BLOCKS = [
  ["welcome","Welcome Message","Entry point; one per flow; cannot receive an edge.",["message"],"single"],
  ["menu","Menu Options","Numbered choices; each option is a branch.",["prompt","options"],"options"],
  ["clickable_menu","Clickable Menu","WhatsApp tappable reply buttons; maximum three options.",["prompt","options"],"options"],
  ["faq","FAQ Auto-Reply","Keyword-to-answer pairs; customer can type 0 to continue.",["pairs"],"single"],
  ["collect","Collect Info","Ask a question and save the answer in a variable.",["question","field"],"single"],
  ["goodbye","Goodbye / Handoff","Send final message and end the flow.",["message"],"none"],
  ["text","Text Message","Send a plain text message.",["message"],"single"],
  ["quick_reply","Quick Replies","Short choices; each option creates a branch.",["prompt","options"],"options"],
  ["link","Send Link","Send a message and URL.",["message","url"],"single"],
  ["image","Image / Media Link","Send a caption and media URL as a link.",["caption","url"],"single"],
  ["coupon","Coupon Code","Send an offer and discount code.",["message","code"],"single"],
  ["product_card","Product Card","Show product name, price, description and link.",["name","price","description","link"],"single"],
  ["catalog","Mini Catalog","List products or services in a message.",["title","items"],"single"],
  ["store_catalog","Store Catalog","WhatsApp mini-store product cards; up to 3 products per block, shared customer cart across catalog blocks.",["title","currency","products"],"single"],
  ["cart","Cart","Shared Mini Store cart with quantity updates, item removal and checkout.",["title","currency","checkoutMessage"],"single"],
  ["product_search","Product Search","Search products; branches found/not found.",["question","notFound","items"],"two"],
  ["order_status","Order Status","Collect an order ID and respond with order context.",["question","ack"],"single"],
  ["tracking_link","Tracking Link","Collect tracking ID and return a tracking URL.",["question","baseUrl","ack"],"single"],
  ["appointment","Appointment Booking","Collect preferred appointment date/time.",["question","ack"],"single"],
  ["booking_confirm","Booking Confirm","Confirm booking using collected variables.",["message"],"single"],
  ["lead_qualify","Lead Qualification","Collect intent/budget/need choice; one branch per option.",["prompt","options"],"options"],
  ["collect_email","Collect Email","Collect and store an email address.",["question","ack"],"single"],
  ["collect_phone","Collect Phone","Collect and store a phone number.",["question","ack"],"single"],
  ["collect_address","Collect Address","Collect and store a delivery address.",["question","ack"],"single"],
  ["csat","CSAT Rating","Collect 1-5 rating; one branch per rating.",["question","field","thanks"],"five"],
  ["feedback","Feedback","Collect free-text feedback.",["question","ack"],"single"],
  ["language","Language Router","Let customer choose language; one branch per option.",["prompt","options"],"options"],
  ["business_hours","Business Hours","Branch by configured timezone and opening hours.",["timezone","startTime","endTime","openMessage","closedMessage"],"two"],
  ["human_handoff","Human Handoff","Mark conversation as handed to a human; general inbox handoff.",["message"],"single"],
  ["human_handoff_resolver","Human Handover (Resolver)","Pause this customer's bot, send resolver a numeric WhatsApp ticket, resume on resolver #TICKET_ID reply to bot number. Keep incoming Message.Received webhook enabled.",["resolverName","countryCode","phone","message"],"terminal"],
  ["tag_customer","Tag Customer","Add a tag to customer session variables.",["tag","message"],"single"],
  ["set_variable","Set Variable","Set a fixed or interpolated session variable.",["field","value","message"],"single"],
  ["global_variables","Global Variables","Set multiple typed conversation variables; alphabet is the default text type and integer accepts whole numbers.",["variables","message"],"single"],
  ["math_operations","Math Operations","Add, subtract or multiply numeric values (including {variables}) and save the result to a variable.",["operation","left","right","saveAs","message"],"single"],
  ["condition","Condition","Branch true/false based on a variable comparison.",["field","operator","value","trueMessage","falseMessage"],"two"],
  ["save_note","Save Note","Store an internal note in session variables.",["field","note","message"],"single"],
  ["delay","Delay / Wait","Pause briefly before continuing.",["seconds"],"single"],
  ["interactive_list","Interactive List","WhatsApp tappable list; up to ten options; one branch per option.",["prompt","options"],"options"],
  ["media","Media (image/video/doc)","Send image, video, document or audio by URL with caption.",["mediaType","url","caption"],"single"],
  ["send_email","Send Email","Send email through SMTP or configured endpoint; success/error branches.",["mode","host","port","username","appPassword","from","url","to","subject","body","successMessage","errorMessage"],"two"],
  ["http_request","HTTP Request / API","Call external API and save response; success/error branches.",["method","url","headers","body","saveAs","jsonPath","successMessage","errorMessage"],"two"],
  ["ai_reply","AI Reply (your API key)","Optional BYOK AI chat; user types 0 to return. Never include owner's API key in generated config.",["greeting","context","provider","apiKey","model","baseUrl","errorMessage"],"single"],
  ["ai_takeover","AI Takeover","AI-controlled flow navigation: choose and execute any allowed block, then re-route on the next customer message. Sensitive actions are disabled by default and guarded by an explicit setting.",["greeting","context","provider","apiKey","model","baseUrl","allowSensitiveActions","maxSteps","limitMessage","errorMessage"],"single"],
  ["ai_shopping_assistant","AI Shopping Assistant","Groq-powered shopping assistant that recommends products from Store Catalog blocks and adds selected items to the shared customer cart.",["greeting","context"],"single"],
  ["payment_gateway","Payment Gateway (Razorpay / Stripe)","Creates a real payment link on the bot owner's OWN Razorpay or Stripe account, waits for the gateway webhook, then branches paid / failed. Needs per-bot Payment settings (keys + webhook secret) saved in the builder; never put gateway keys in block config. amount may use {variables}. Sets payment_status, payment_amount, payment_id.",["amount","currency","description","message","paidMessage","failedMessage","waitMessage","expiryMinutes"],"two"],
  ["order_billing","Order & Billing","Create multiple product lists with up to 100 items each. Each product supports a customer-facing priceShown and a billing priceUsed. Customers can add items by choosing a category again, repeat products to increase quantity, and generate one combined itemised bill. An external branch can open a specific list using order_list. Sets total, item_list, bill and items_count.",["lists","entryListVariable","prompt","quantityPrompt","continuePrompt","billTitle","currency"],"single"],
  ["payment_link","Payment Link","Share checkout/payment URL.",["message","url"],"single"],
  ["return_policy","Return Policy","Answer return/exchange questions.",["message"],"single"],
  ["shipping_info","Shipping Info","Answer delivery fee/timeline questions.",["message"],"single"],
  ["abandoned_cart","Cart Recovery","Send cart recovery reminder.",["message"],"single"],
  ["review_request","Review Request","Ask customer for a review.",["message"],"single"],
  ["collect_number","Collect Number","Ask for and validate a numeric answer.",["question","field","ack"],"single"],
  ["location","Location / Map","Send address and optional map link.",["title","address","mapsUrl"],"single"],
  ["contact_card","Contact Card","Share phone, email and website details.",["title","phone","email","website"],"single"],
  ["shopify_trigger","Shopify Trigger","Starts a workflow when a connected Shopify store emits a supported order or product event. Requires store webhook registration and an active flow.",["shop","event"],"single"],
  ["shopify_action","Shopify Action (legacy)","Compatibility node for Shopify product and order read/write actions; use the dedicated action nodes for new flows.",["shop","action","resourceId","title","description","status","note","saveAs","successMessage","errorMessage"],"two"],
  ["shopify_list_products","Shopify · List Products","Read recent products and variants from the connected store; Simulator reads the last synced product cache.",["shop","action","saveAs","errorMessage"],"two"],
  ["shopify_search_products","Shopify · Search Products","Search the connected Shopify catalog; Simulator searches the last synced product cache.",["shop","action","search","saveAs","errorMessage"],"two"],
  ["shopify_get_product","Shopify · Get Product","Fetch one product and its variants by Shopify GraphQL product ID.",["shop","action","resourceId","saveAs","errorMessage"],"two"],
  ["shopify_get_inventory","Shopify · Get Inventory","Read variant inventory quantities and levels; inventory writes are not supported.",["shop","action","resourceId","saveAs","errorMessage"],"two"],
  ["shopify_create_product","Shopify · Create Product","Create a Shopify product; draft is the safe default. Does not create variants or upload images.",["shop","action","title","description","status","saveAs","errorMessage"],"two"],
  ["shopify_update_product","Shopify · Update Product","Update an existing product title, description and status.",["shop","action","resourceId","title","description","status","saveAs","errorMessage"],"two"],
  ["shopify_list_orders","Shopify · List Orders","Read recent Shopify orders with an optional Shopify search query.",["shop","action","search","saveAs","errorMessage"],"two"],
  ["shopify_get_order","Shopify · Get Order","Fetch one Shopify order by GraphQL order ID, including payment and fulfillment status.",["shop","action","resourceId","saveAs","errorMessage"],"two"],
  ["shopify_update_order","Shopify · Update Order Note","Update the note attached to a Shopify order.",["shop","action","resourceId","note","saveAs","errorMessage"],"two"],
  ["shopify_add_order_tags","Shopify · Add Order Tags","Add tags to a Shopify order.",["shop","action","resourceId","tags","saveAs","errorMessage"],"two"],
  ["shopify_create_draft_order","Shopify · Create Draft Order","Create a Shopify draft order from a variant GraphQL ID and quantity; this is not a completed checkout.",["shop","action","variantId","quantity","email","note","saveAs","errorMessage"],"two"],
  ["custom","Custom Block (Block Lab)","Run ordered custom steps; choice must be last and adds one output per option.",["label","icon","color","steps"],"custom"]
];
const STEP_KINDS = [
  {kind:"say",fields:["message"],description:"Send a message."},
  {kind:"ask",fields:["question","field","validate","ack"],description:"Ask and save an answer; optional text/number/email/phone validation."},
  {kind:"set",fields:["field","value"],description:"Set a variable."},
  {kind:"api",fields:["method","url","headers","body","field","jsonPath","errorMessage"],description:"Call an API and save a response."},
  {kind:"ai",fields:["provider","apiKey","model","baseUrl","greeting","context","errorMessage"],description:"Run BYOK AI chat; never invent or expose keys."},
  {kind:"choice",fields:["prompt","options"],description:"Branch by choice; must be final custom step."}
];
const PORT_RULES = [
  "Exactly one welcome block; it cannot be a connection target.",
  "menu, clickable_menu, quick_reply, lead_qualify, language and interactive_list have one output per configured option, in option order.",
  "condition ports: 0=true, 1=false; business_hours: 0=open, 1=closed; product_search: 0=found, 1=not found; http_request/send_email: 0=success, 1=error; payment_gateway: 0=paid, 1=failed (declined, expired, cancelled or gateway not configured).",
  "payment_gateway needs the owner to save Payment settings (gateway keys + webhook secret) for the bot in the builder; the config itself holds only amount, currency and messages — never keys. Use payment_link instead when the owner only has a static payment URL.",
  "csat has five output ports, ratings 1 through 5.",
  "goodbye and human_handoff_resolver are terminal and have zero output ports.",
  "Shopify action nodes use port 0=success and port 1=error; Shopify Trigger has one continuation output. Simulator supports cached List/Search Products only and never performs Shopify writes.",
  "Other single-path blocks use output port 0. A custom block has one output unless its final step is choice.",
  "Edges are {from, fromPort, to}; fromPort is zero-based and connects the exact output dot.",
  "Never include provider API keys or secrets in generated bot configs.",
  "Resolver handover requires incoming Message.Received webhook to stay enabled; resolver replies #TICKET_ID to the bot number."
];
function outputCount(type, config={}) {
  const block = BLOCKS.find((item)=>item[0]===type);
  if (!block) return null;
  if (block[4]==="options") return Array.isArray(config.options) ? config.options.length : 0;
  if (block[4]==="two") return 2;
  if (block[4]==="five") return 5;
  if (block[4]==="none" || block[4]==="terminal") return 0;
  if (block[4]==="custom") {
    const steps=Array.isArray(config.steps)?config.steps:[];
    const last=steps[steps.length-1];
    return last?.kind==="choice" && Array.isArray(last.options) ? last.options.length : 1;
  }
  return 1;
}
function getBlock(type) {
  const b=BLOCKS.find((item)=>item[0]===type);
  return b ? {type:b[0],label:b[1],description:b[2],configFields:b[3],outputRule:b[4],outputs:outputCount(type,{})} : null;
}
function listBlocks(){return BLOCKS.map((b)=>getBlock(b[0]));}
function searchBlocks(query){
  const terms=String(query||"").toLowerCase().trim().split(/\s+/).filter(Boolean);
  return listBlocks().filter((b)=>{
    const haystack=[b.type,b.label,b.description,...b.configFields].join(" ").toLowerCase();
    return !terms.length || terms.every((term)=>haystack.includes(term));
  });
}
module.exports={BLOCKS,STEP_KINDS,PORT_RULES,outputCount,getBlock,listBlocks,searchBlocks};