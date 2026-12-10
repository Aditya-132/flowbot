import { useState, useRef, useEffect } from "react";
import PaymentSettings from "./PaymentSettings";
import { api, getToken, setToken } from "./api.js";
import AuthPage from "./Auth.jsx";
import { TEMPLATES } from "./templates.js";
import MiniStoreEditors from "./MiniStoreEditors.jsx";
import ShopifyIntegration from "./ShopifyIntegration.jsx";

/* ============================================================
   FlowBot — WhatsApp Bot Builder (full-stack)
   Design a flowchart → backend stores it → deterministic code
   export → activate with provider creds → live webhook + simulator.
   38 pre-embedded features. NO AI in the bot runtime.
   ============================================================ */

const NODE_W = 220;

// Latest models per provider — used by the AI Builder panel and the AI Reply
// block. First entry = default when switching provider.
const MODEL_OPTIONS = {
  groq: ["openai/gpt-oss-120b"],
  sarvam: ["sarvam-105b"],
  anthropic: ["claude-sonnet-5", "claude-fable-5", "claude-opus-4-8", "claude-haiku-4-5"],
  openai: ["gpt-5.1", "gpt-5", "gpt-5-mini", "gpt-4o-mini"],
  gemini: ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3-pro-preview", "gemini-2.5-flash", "gemini-2.5-pro"],
};
// cheap+fast defaults for the customer-facing AI Reply block (owner pays per message)
const CHAT_MODEL_DEFAULTS = { groq: "openai/gpt-oss-120b", anthropic: "claude-haiku-4-5", openai: "gpt-5-mini", gemini: "gemini-3.6-flash" };

// Use the browser's complete IANA timezone database when available.
const TIME_ZONE_OPTIONS = (() => {
  const fallback = ["Africa/Johannesburg", "America/Los_Angeles", "America/New_York", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney", "Europe/London", "Europe/Paris", "UTC"];
  try {
    const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : fallback;
    return [...new Set(["UTC", ...zones])].sort((a, b) => a.localeCompare(b));
  } catch {
    return fallback;
  }
})();

// A model <select> that also keeps unknown/legacy model ids selectable.
function ModelSelect({ value, provider, style, onChange }) {
  const opts = MODEL_OPTIONS[provider] || MODEL_OPTIONS.anthropic;
  const all = value && !opts.includes(value) ? [value, ...opts] : opts;
  return (
    <select style={style} value={value || opts[0]} onChange={(e) => onChange(e.target.value)}>
      {all.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  );
}

const NODE_TYPES = {
  welcome: {
    label: "Welcome Message", icon: "👋", color: "#25D366",
    desc: "Entry point. Greets the customer on their first message.",
    defaults: () => ({ message: "👋 Hi! Welcome to QuickKart. I'm your assistant bot." }),
  },
  menu: {
    label: "Menu Options", icon: "🔢", color: "#F5B841",
    desc: "Numbered menu. Each option branches to another block.",
    defaults: () => ({ prompt: "How can I help you today?", options: ["Browse products", "Order status", "Talk to a human"] }),
    outputs: (c) => (c.options || []).length,
  },
  clickable_menu: {
    label: "Clickable Menu", icon: "🖱️", color: "#14B8A6",
    desc: "Sends tappable WhatsApp reply buttons (up to 3 short options). Each button branches to another block.",
    defaults: () => ({ prompt: "How can I help you today?", options: ["Book appointment", "Our services", "Talk to staff"] }),
    outputs: (c) => (c.options || []).length,
  },
  faq: {
    label: "FAQ Auto-Reply", icon: "💬", color: "#4EA8DE",
    desc: "Keyword → answer table. Replies when a keyword matches.",
    defaults: () => ({
      pairs: [
        { k: "price", a: "Our plans start at ₹499/month." },
        { k: "delivery", a: "Delivery takes 2–4 business days." },
      ],
    }),
  },
  collect: {
    label: "Collect Info", icon: "📝", color: "#B983FF",
    desc: "Asks a question and saves the reply into a variable.",
    defaults: () => ({ question: "Please share your name:", field: "name" }),
  },
  goodbye: {
    label: "Goodbye / Handoff", icon: "🤝", color: "#ef4444",
    desc: "Ends the conversation. Supports {variables} like {name}.",
    defaults: () => ({ message: "Thanks {name}! Our team will reach out shortly. 🙌" }),
    outputs: () => 0,
  },
  text: {
    label: "Text Message", icon: "✉️", color: "#60A5FA",
    desc: "Sends a plain message and continues.",
    defaults: () => ({ message: "Here is the information you asked for." }),
  },
  quick_reply: {
    label: "Quick Replies", icon: "⚡", color: "#FACC15",
    desc: "Small choice list; each choice gets a branch.",
    defaults: () => ({ prompt: "Pick one:", options: ["Yes", "No"] }),
    outputs: (c) => (c.options || []).length,
  },
  link: {
    label: "Send Link", icon: "🔗", color: "#38BDF8",
    desc: "Shares a URL with a short message.",
    defaults: () => ({ message: "Open this link:", url: "https://example.com" }),
  },
  image: {
    label: "Image / Media Link", icon: "🖼️", color: "#A78BFA",
    desc: "Sends an image or media URL as a WhatsApp-safe text link.",
    defaults: () => ({ caption: "Here is the image:", url: "https://example.com/image.jpg" }),
  },
  coupon: {
    label: "Coupon Code", icon: "🏷️", color: "#FB7185",
    desc: "Shares an offer or discount code.",
    defaults: () => ({ message: "Limited-time offer:", code: "SAVE10" }),
  },
  product_card: {
    label: "Product Card", icon: "🛍️", color: "#34D399",
    desc: "Shows one product with price, details, and link.",
    defaults: () => ({ name: "Classic Sneakers", price: "₹1,999", description: "Comfortable daily wear sneakers.", link: "https://example.com/products/sneakers" }),
  },
  catalog: {
    label: "Mini Catalog", icon: "📦", color: "#22C55E",
    desc: "Lists products or services inside chat.",
    defaults: () => ({
      title: "Popular products",
      items: [
        { name: "Classic Sneakers", price: "₹1,999" },
        { name: "Travel Backpack", price: "₹1,499" },
      ],
    }),
  },
  store_catalog: {
    label: "Store Catalog", icon: "🛍️", color: "#0D9488",
    desc: "Mini Store product cards. Up to 3 products per block; shared cart across all Store Catalog blocks.",
    defaults: () => ({ title: "Browse products", currency: "₹", products: [{ name: "Classic Watch", price: 1999, specifications: "Stainless steel · Water resistant", description: "Everyday analog watch.", image: "" }] }),
  },
  cart: {
    label: "Cart", icon: "🛒", color: "#F59E0B",
    desc: "Collects products from every Store Catalog block for this customer and handles checkout.",
    defaults: () => ({ title: "Your cart", currency: "₹", checkoutMessage: "Thank you! Your order summary is ready." }),
  },
  product_search: {
    label: "Product Search", icon: "🔎", color: "#06B6D4",
    desc: "Asks a keyword, then replies with a matching product.",
    defaults: () => ({
      question: "What product are you looking for?",
      notFound: "I could not find that product. Try another keyword.",
      items: [
        { name: "Sneakers", keywords: "shoes footwear", price: "₹1,999", description: "Comfortable daily wear sneakers.", link: "https://example.com/sneakers" },
        { name: "Backpack", keywords: "bag travel school", price: "₹1,499", description: "Lightweight everyday backpack.", link: "https://example.com/backpack" },
      ],
    }),
    outputs: () => 2,
  },
  order_status: {
    label: "Order Status", icon: "🧾", color: "#F97316",
    desc: "Collects an order ID and stores it as {orderId}.",
    defaults: () => ({ question: "Please share your order ID:", ack: "Thanks. Checking order {orderId}. Our team will update you shortly." }),
  },
  tracking_link: {
    label: "Tracking Link", icon: "🚚", color: "#84CC16",
    desc: "Collects tracking ID and returns a tracking URL.",
    defaults: () => ({ question: "Please enter your tracking ID:", baseUrl: "https://example.com/track/", ack: "Tracking link: {baseUrl}{trackingId}" }),
  },
  appointment: {
    label: "Appointment Booking", icon: "📅", color: "#C084FC",
    desc: "Collects preferred date/time.",
    defaults: () => ({ question: "What date and time works for you?", ack: "Appointment request saved for {appointmentTime}." }),
  },
  booking_confirm: {
    label: "Booking Confirm", icon: "✅", color: "#2DD4BF",
    desc: "Confirms booking using collected variables.",
    defaults: () => ({ message: "Confirmed. We have your request for {appointmentTime}." }),
  },
  lead_qualify: {
    label: "Lead Qualification", icon: "🎯", color: "#F59E0B",
    desc: "Branches by lead intent, budget, or need.",
    defaults: () => ({ prompt: "What best describes you?", options: ["Ready to buy", "Just comparing", "Need a demo"] }),
    outputs: (c) => (c.options || []).length,
  },
  collect_email: {
    label: "Collect Email", icon: "📧", color: "#818CF8",
    desc: "Asks and saves {email}.",
    defaults: () => ({ question: "Please share your email:", ack: "Thanks, I saved your email." }),
  },
  collect_phone: {
    label: "Collect Phone", icon: "📞", color: "#14B8A6",
    desc: "Asks and saves {phone}.",
    defaults: () => ({ question: "Please share your phone number:", ack: "Thanks, I saved your phone number." }),
  },
  collect_address: {
    label: "Collect Address", icon: "📍", color: "#F43F5E",
    desc: "Asks and saves {address}.",
    defaults: () => ({ question: "Please share your delivery address:", ack: "Thanks, I saved your address." }),
  },
  csat: {
    label: "CSAT Rating", icon: "⭐", color: "#FBBF24",
    desc: "Collects a 1-5 satisfaction score; each rating can branch.",
    defaults: () => ({ question: "Rate your experience from 1 to 5.", field: "rating", thanks: "Thanks for rating us {rating}/5." }),
    outputs: () => 5,
  },
  feedback: {
    label: "Feedback", icon: "🗣️", color: "#93C5FD",
    desc: "Collects free-text feedback as {feedback}.",
    defaults: () => ({ question: "What should we improve?", ack: "Thanks for the feedback." }),
  },
  language: {
    label: "Language Router", icon: "🌐", color: "#67E8F9",
    desc: "Lets customers choose language and branches.",
    defaults: () => ({ prompt: "Choose language:", options: ["English", "हिन्दी", "मराठी"] }),
    outputs: (c) => (c.options || []).length,
  },
  business_hours: {
    label: "Business Hours", icon: "🕒", color: "#A3E635",
    desc: "Branches based on the business timezone you select.",
    defaults: () => ({ timezone: "Asia/Kolkata", startTime: "09:00", endTime: "18:00", openMessage: "We are open right now.", closedMessage: "We are closed right now. Leave a message and we will reply soon." }),
    outputs: () => 2,
  },
  human_handoff: {
    label: "Human Handoff", icon: "🙋", color: "#F87171",
    desc: "Marks handoff and tells the user a person will take over.",
    defaults: () => ({ message: "I am connecting you to a human teammate. Please wait." }),
  },
  human_handoff_resolver: {
    label: "Human Handover (Resolver)", icon: "🧑‍💼", color: "#FB7185",
    desc: "Pauses this customer’s bot, notifies the configured resolver on WhatsApp with a numeric ticket ID, and resumes only when that resolver sends #TICKET_ID to this bot number. The command is intercepted before the bot engine and never receives a reply.",
    defaults: () => ({ resolverName: "Support Agent", countryCode: "+91", phone: "", message: "Your query has been handed over to a human agent. Please wait." }),
  },
  tag_customer: {
    label: "Tag Customer", icon: "🏷️", color: "#FB923C",
    desc: "Adds a lightweight tag to session variables.",
    defaults: () => ({ tag: "hot_lead", message: "Tagged as hot_lead." }),
  },
  set_variable: {
    label: "Set Variable", icon: "🧩", color: "#4ADE80",
    desc: "Stores a fixed value, like {plan} or {source}.",
    defaults: () => ({ field: "plan", value: "starter", message: "Saved {plan} plan." }),
  },
  global_variables: {
    label: "Global Variables", icon: "🌍", color: "#0EA5E9",
    desc: "Define typed variables available to later blocks in this customer's conversation.",
    defaults: () => ({ variables: [{ name: "customer_type", type: "alphabet", value: "regular" }], message: "Variables saved." }),
  },
  math_operations: {
    label: "Math Operations", icon: "🧮", color: "#8B5CF6",
    desc: "Add, subtract or multiply numbers and save the result to a variable.",
    defaults: () => ({ operation: "addition", left: "0", right: "0", saveAs: "result", message: "Result: {result}" }),
  },
  condition: {
    label: "Condition", icon: "🔀", color: "#F472B6",
    desc: "Branches if a variable equals or contains a value.",
    defaults: () => ({ field: "plan", operator: "equals", value: "starter", trueMessage: "Matched.", falseMessage: "Did not match." }),
    outputs: () => 2,
  },
  save_note: {
    label: "Save Note", icon: "🗒️", color: "#CBD5E1",
    desc: "Creates an internal note in session variables.",
    defaults: () => ({ field: "note", note: "Customer asked about pricing.", message: "Note saved." }),
  },
  delay: {
    label: "Delay / Wait", icon: "⏳", color: "#94A3B8",
    desc: "Pauses a few seconds before sending the next message — natural typing pauses.",
    defaults: () => ({ seconds: 3 }),
  },
  interactive_list: {
    label: "Interactive List", icon: "📋", color: "#F59E0B",
    desc: "A tappable list menu — up to 10 options (more than 3 buttons allow). Each option branches.",
    defaults: () => ({ prompt: "Choose a service 💇", options: ["Haircut", "Facial", "Manicure", "Hair Spa", "Bridal Makeup"] }),
    outputs: (c) => (c.options || []).length,
  },
  media: {
    label: "Media (image/video/doc)", icon: "🎬", color: "#8B5CF6",
    desc: "Sends an image, video, document or audio by URL, with a caption.",
    defaults: () => ({ mediaType: "image", url: "https://example.com/file.jpg", caption: "Here you go:" }),
  },
  send_email: {
    label: "Send Email", icon: "📧", color: "#0EA5E9",
    desc: "Emails a notification — directly via SMTP (your app password) or by POSTing to an email endpoint. Branches on success/error.",
    defaults: () => ({
      mode: "smtp",
      host: "smtp.gmail.com", port: 465, username: "", appPassword: "", from: "",
      url: "https://your-email-endpoint/exec",
      to: "owner@example.com",
      subject: "New booking from {name}",
      body: "{name} booked {choice} on {appointmentTime}. Phone: {phone}",
      successMessage: "", errorMessage: "",
    }),
    outputs: () => 2,
  },
  shopify_trigger: {
    label: "Shopify Trigger", icon: "🛍️", color: "#16A34A",
    desc: "Starts this workflow when a connected Shopify store creates or updates an order or product.",
    defaults: () => ({ shop: "", event: "order_created" }),
    outputs: () => 1,
  },
  shopify_action: {
    label: "Shopify Action", icon: "🛒", color: "#0F766E",
    desc: "Read or update Shopify products and orders using your connected store.",
    defaults: () => ({ shop: "", action: "get_products", resourceId: "{productId}", title: "{productTitle}", description: "", status: "DRAFT", note: "", saveAs: "shopifyResult", successMessage: "Done.", errorMessage: "Sorry, the Shopify action failed." }),
    outputs: () => 2,
  },
  shopify_list_products: { label: "Shopify · List Products", icon: "📦", color: "#0F766E", desc: "Fetch recent products from your connected Shopify store.", defaults: () => ({ shop: "", action: "get_products", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_search_products: { label: "Shopify · Search Products", icon: "🔎", color: "#0F766E", desc: "Search products by title, vendor, tag or Shopify search syntax.", defaults: () => ({ shop: "", action: "search_products", search: "", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_get_product: { label: "Shopify · Get Product", icon: "🛍️", color: "#0F766E", desc: "Fetch one product and its variants by Shopify product ID.", defaults: () => ({ shop: "", action: "get_product", resourceId: "{productId}", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_get_inventory: { label: "Shopify · Get Inventory", icon: "📊", color: "#0F766E", desc: "Read inventory levels for every variant of a product.", defaults: () => ({ shop: "", action: "get_inventory_levels", resourceId: "{productId}", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_create_product: { label: "Shopify · Create Product", icon: "➕", color: "#0F766E", desc: "Create a new draft or active product.", defaults: () => ({ shop: "", action: "create_product", title: "", description: "", status: "DRAFT", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_update_product: { label: "Shopify · Update Product", icon: "✏️", color: "#0F766E", desc: "Update product title, description and status.", defaults: () => ({ shop: "", action: "update_product", resourceId: "{productId}", title: "", description: "", status: "ACTIVE", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_list_orders: { label: "Shopify · List Orders", icon: "🧾", color: "#0F766E", desc: "Fetch recent orders with an optional Shopify search filter.", defaults: () => ({ shop: "", action: "list_orders", search: "", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_get_order: { label: "Shopify · Get Order", icon: "📄", color: "#0F766E", desc: "Fetch order details, payment and fulfillment status.", defaults: () => ({ shop: "", action: "get_order", resourceId: "{orderId}", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_update_order: { label: "Shopify · Update Order Note", icon: "📝", color: "#0F766E", desc: "Update the note attached to an order.", defaults: () => ({ shop: "", action: "update_order", resourceId: "{orderId}", note: "", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_add_order_tags: { label: "Shopify · Add Order Tags", icon: "🏷️", color: "#0F766E", desc: "Add one or more tags to an order.", defaults: () => ({ shop: "", action: "add_order_tags", resourceId: "{orderId}", tags: "", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  shopify_create_draft_order: { label: "Shopify · Create Draft Order", icon: "🛒", color: "#0F766E", desc: "Create a draft order from a variant ID and quantity.", defaults: () => ({ shop: "", action: "create_draft_order", variantId: "", quantity: 1, email: "{customerEmail}", note: "", saveAs: "shopifyResult", errorMessage: "Shopify request failed." }), outputs: () => 2 },
  http_request: {
    label: "HTTP Request / API", icon: "🌐", color: "#6366F1",
    desc: "Calls any external API (GET/POST/PUT/PATCH/DELETE) mid-flow and saves the response into a variable. Branches on success/error.",
    defaults: () => ({
      method: "GET",
      url: "https://api.example.com/orders/{orderId}",
      headers: [],
      body: "",
      saveAs: "apiResult",
      jsonPath: "",
      successMessage: "",
      errorMessage: "Sorry, I couldn't reach the service right now. Please try again later.",
    }),
    outputs: () => 2,
  },
  ai_reply: {
    label: "AI Reply (built-in AI)", icon: "🤖", color: "#A855F7",
    desc: "Optional AI chat powered by Groq. No customer API key needed.",
    defaults: () => ({
      greeting: "🤖 You're chatting with our AI assistant now. Ask me anything — type 0 to go back.",
      context: "You are a helpful assistant for <your business name>. Be brief, friendly and accurate. If you are not sure, say a human teammate will follow up.",
      provider: "groq",
      apiKey: "",
      model: "openai/gpt-oss-120b",
      baseUrl: "",
      errorMessage: "Sorry, I'm having trouble thinking right now. Type 0 to continue.",
    }),
  },
  ai_takeover: {
    label: "AI Takeover", icon: "🧠", color: "#0EA5E9",
    desc: "AI controls navigation across the entire flow, choosing and executing the right blocks for each customer request.",
    defaults: () => ({
      greeting: "🤖 Hi! I'm your AI assistant. Tell me what you need and I'll guide you.",
      context: "You are a helpful WhatsApp commerce assistant. Guide customers through the available flow blocks. Be concise, friendly and accurate.",
      // Sarvam credentials/model and safety/limit/error handling are managed internally.
    }),
  },
  ai_shopping_assistant: {
    label: "AI Shopping Assistant", icon: "🛍️", color: "#0D9488",
    desc: "Understands what shoppers want, recommends matching products from your Store Catalog blocks, and adds selections to the shared Cart.",
    defaults: () => ({
      greeting: "🛍️ Hi! Tell me what you're shopping for, your budget, or the features you need. I'll find matching products from our catalog.",
      context: "You are a friendly shopping assistant. Recommend only products configured in this flow's Store Catalog blocks. Never invent prices, product details or availability.",
    }),
  },
  payment_gateway: {
    label: "Payment Gateway", icon: "💰", color: "#22C55E",
    desc: "Creates a real Razorpay or Stripe payment link on YOUR own gateway account, waits for the payment, then branches: paid / failed. Connect your keys in Payment settings.",
    defaults: () => ({
      amount: "499",
      currency: "INR",
      description: "Order payment",
      message: "💳 Please complete your payment:",
      paidMessage: "✅ Payment received. Thank you!",
      failedMessage: "Sorry, the payment didn't go through. Please try again later.",
      waitMessage: "⏳ Still waiting for your payment.",
      expiryMinutes: 60,
    }),
    outputs: () => 2,
  },
  order_billing: {
    label: "Order & Billing", icon: "🧾", color: "#0D9488",
    desc: "Create multiple product lists (up to 100 items each). Add items returns to category selection, and all selections go into one combined bill.",
    defaults: () => ({
      prompt: "🛍️ Choose an item:",
      quantityPrompt: "How many {item_name} would you like?",
      continuePrompt: "What would you like to do next?",
      billTitle: "🧾 Your order summary",
      currency: "₹",
      entryListVariable: "order_list",
      lists: [{ id: "food", name: "Food", items: [{ name: "Burger", price: 100 }, { name: "Pizza", price: 250 }] }],
    }),
  },
  payment_link: {
    label: "Payment Link", icon: "💳", color: "#10B981",
    desc: "Shares checkout or payment URL.",
    defaults: () => ({ message: "You can pay here:", url: "https://example.com/pay" }),
  },
  return_policy: {
    label: "Return Policy", icon: "↩️", color: "#FCA5A5",
    desc: "Answers returns/exchange questions.",
    defaults: () => ({ message: "Returns are accepted within 7 days for unused items with original packaging." }),
  },
  shipping_info: {
    label: "Shipping Info", icon: "📮", color: "#86EFAC",
    desc: "Answers delivery fee and timeline questions.",
    defaults: () => ({ message: "Standard delivery takes 2-4 business days. Shipping is free above ₹999." }),
  },
  abandoned_cart: {
    label: "Cart Recovery", icon: "🛒", color: "#FDBA74",
    desc: "Nudges a shopper back to checkout.",
    defaults: () => ({ message: "Looks like you left something in your cart. Want help completing the order?" }),
  },
  review_request: {
    label: "Review Request", icon: "💚", color: "#6EE7B7",
    desc: "Asks happy customers for a review.",
    defaults: () => ({ message: "If you liked the experience, please leave us a quick review: https://example.com/review" }),
  },
  collect_number: {
    label: "Collect Number", icon: "#️⃣", color: "#FDE047",
    desc: "Asks a numeric question (guests, room no.) and validates the reply.",
    defaults: () => ({ question: "How many guests?", field: "guests", ack: "Got it." }),
  },
  location: {
    label: "Location / Map", icon: "🗺️", color: "#5EEAD4",
    desc: "Sends your address with a Google Maps link.",
    defaults: () => ({ title: "Our address", address: "12 MG Road, Pune 411001", mapsUrl: "https://maps.google.com/?q=example" }),
  },
  contact_card: {
    label: "Contact Card", icon: "📇", color: "#FDA4AF",
    desc: "Shares phone, email and website in one card.",
    defaults: () => ({ title: "Reach us", phone: "+91 98765 43210", email: "hello@example.com", website: "https://example.com" }),
  },
};
const PREMIUM_BLOCK_TYPES = new Set(["ai_takeover", "ai_shopping_assistant"]);
const isPremiumBlock = (type) => PREMIUM_BLOCK_TYPES.has(type) || String(type || "").startsWith("shopify_");

const BLOCK_CATEGORIES = [
  { id: "conversation", label: "Conversation", icon: "💬", blocks: ["welcome", "text", "menu", "clickable_menu", "quick_reply", "interactive_list", "language", "goodbye"] },
  { id: "lead", label: "Leads & Forms", icon: "🎯", blocks: ["collect", "collect_name", "collect_email", "collect_phone", "collect_address", "collect_number", "lead_qualify", "appointment", "booking_confirm", "csat", "feedback"] },
  { id: "commerce", label: "Sales", icon: "🛍️", blocks: ["product_card"] },
  { id: "mini-store", label: "WhatsApp Mini Store", icon: "🏪", blocks: ["ai_shopping_assistant", "catalog", "store_catalog", "cart", "product_search", "order_status", "tracking_link", "order_billing", "payment_gateway", "payment_link", "coupon", "return_policy", "shipping_info", "abandoned_cart", "review_request"] },
  { id: "logic", label: "Logic & Data", icon: "🔀", blocks: ["condition", "business_hours", "set_variable", "global_variables", "math_operations", "tag_customer", "save_note", "delay"] },
  { id: "integrations", label: "Integrations", icon: "🔌", blocks: ["http_request", "shopify_trigger", "shopify_list_products", "shopify_search_products", "shopify_get_product", "shopify_get_inventory", "shopify_create_product", "shopify_update_product", "shopify_list_orders", "shopify_get_order", "shopify_update_order", "shopify_add_order_tags", "shopify_create_draft_order", "shopify_action", "send_email", "ai_reply", "ai_takeover"] },
  { id: "media", label: "Media & Links", icon: "🖼️", blocks: ["link", "image", "media", "location", "contact_card"] },
  { id: "support", label: "Support", icon: "🤝", blocks: ["faq", "human_handoff", "human_handoff_resolver"] },
  { id: "custom", label: "Custom", icon: "🧪", blocks: [] },
];


const shopifyActionTypes = new Set(["shopify_action","shopify_list_products","shopify_search_products","shopify_get_product","shopify_get_inventory","shopify_create_product","shopify_update_product","shopify_list_orders","shopify_get_order","shopify_update_order","shopify_add_order_tags","shopify_create_draft_order"]);
const menuLikeTypes = new Set(["menu", "clickable_menu", "quick_reply", "language", "lead_qualify", "interactive_list"]);
const branchLabels = {
  condition: ["true", "false"],
  business_hours: ["open", "closed"],
  product_search: ["found", "not found"],
  http_request: ["success", "error"],
  shopify_action: ["success", "error"],
  shopify_list_products: ["success", "error"], shopify_search_products: ["success", "error"], shopify_get_product: ["success", "error"], shopify_get_inventory: ["success", "error"], shopify_create_product: ["success", "error"], shopify_update_product: ["success", "error"], shopify_list_orders: ["success", "error"], shopify_get_order: ["success", "error"], shopify_update_order: ["success", "error"], shopify_add_order_tags: ["success", "error"], shopify_create_draft_order: ["success", "error"],
  send_email: ["success", "error"],
  payment_gateway: ["paid", "failed"],
  csat: ["1", "2", "3", "4", "5"],
};

/* ---------- custom blocks (Block Lab) ---------- */
const STEP_KINDS = {
  say: { label: "Send message", icon: "💬" },
  ask: { label: "Ask & save answer", icon: "❓" },
  set: { label: "Set variable", icon: "🧩" },
  api: { label: "Call an API (HTTP)", icon: "🌐" },
  ai: { label: "AI chat (your API key)", icon: "🤖" },
  choice: { label: "Choices (branches)", icon: "🔀" },
};
const stepDefaults = {
  say: () => ({ kind: "say", message: "Here is some information." }),
  ask: () => ({ kind: "ask", question: "What's your answer?", field: "answer", validate: "text", ack: "" }),
  set: () => ({ kind: "set", field: "source", value: "whatsapp" }),
  api: () => ({ kind: "api", method: "GET", url: "", headers: [], body: "", field: "apiResult", jsonPath: "", errorMessage: "Sorry, I couldn't fetch that right now." }),
  ai: () => ({ kind: "ai", provider: "anthropic", apiKey: "", model: "claude-haiku-4-5", baseUrl: "", greeting: "🤖 AI assistant here — ask anything, type 0 to continue.", context: "You are a helpful assistant for <your business name>. Be brief, friendly and accurate.", errorMessage: "Sorry, I can't reply right now. Type 0 to continue." }),
  choice: () => ({ kind: "choice", prompt: "Pick one:", options: ["Option A", "Option B"] }),
};
const stepSummary = (s) =>
  s.kind === "say" ? s.message
    : s.kind === "ask" ? `${s.question} → {${s.field || "value"}}`
      : s.kind === "set" ? `{${s.field}} = ${s.value}`
        : s.kind === "api" ? `${s.method || "GET"} ${s.url || ""} → {${s.field || "apiResult"}}`
          : s.kind === "ai" ? `AI chat · ${s.provider || "anthropic"} · ${s.model || "default"}${s.apiKey ? "" : " · ⚠ no key"}`
            : `${s.prompt} · ${(s.options || []).length} branches`;
const customSteps = (n) => (Array.isArray(n.config?.steps) ? n.config.steps : []);
const lastChoice = (n) => {
  const steps = customSteps(n);
  const last = steps[steps.length - 1];
  return last && last.kind === "choice" ? last : null;
};

// darkens a block accent color so it stays readable as text on light backgrounds
const shade = (hex, f = 0.55) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(((n >> 16) & 255) * f) | 0},${(((n >> 8) & 255) * f) | 0},${((n & 255) * f) | 0})`;
};

// resolves look & label for both built-in and user-made blocks
const typeInfo = (n) =>
  n.type === "custom"
    ? { label: n.config?.label || "Custom block", icon: n.config?.icon || "🧩", color: n.config?.color || "#0f766e", desc: "Your custom block" }
    : NODE_TYPES[n.type];

/* ---------- geometry ---------- */
const listRows = (n) => {
  if (menuLikeTypes.has(n.type)) return n.config.options?.length || 0;
  if (n.type === "faq") return n.config.pairs?.length || 0;
  if (n.type === "catalog" || n.type === "product_search") return n.config.items?.length || 0;
  if (n.type === "csat") return 5;
  if (n.type === "custom") return Math.min(customSteps(n).length, 8);
  if (branchLabels[n.type]) return branchLabels[n.type].length;
  return 0;
};
const nodeH = (n) => Math.max(90, 66 + listRows(n) * 26 + 12);
const outPortPos = (n, i) =>
  outputCount(n) > 1 ? { x: n.x + NODE_W, y: n.y + 66 + i * 26 + 13 } : { x: n.x + NODE_W, y: n.y + 60 };
const inPortPos = (n) => ({ x: n.x, y: n.y + 18 });
const outputCount = (n) => {
  if (n.type === "custom") {
    const c = lastChoice(n);
    return c ? Math.max(c.options.length, 1) : 1;
  }
  const fn = NODE_TYPES[n.type]?.outputs;
  if (!fn) return 1;
  const k = fn(n.config || {});
  return Number.isFinite(k) && k > 0 ? k : 1;
};
const portLabel = (n, i) => {
  if (menuLikeTypes.has(n.type)) return (n.config.options || [])[i] || `option ${i + 1}`;
  if (n.type === "custom") return (lastChoice(n)?.options || [])[i] || "";
  if (branchLabels[n.type]) return branchLabels[n.type][i] || "";
  return "";
};

/* ---------- Flow Doctor: instant, offline health check (pure rules, no AI, no network) ----------
   Runs entirely on the nodes/edges already in memory — no save required, no server round-trip.
   Catches what a first-time WhatsApp bot builder always misses: unreachable blocks, dead-end
   branches (an option or an error path nobody wired anywhere), missing/duplicate entry points,
   blank messages, and button text WhatsApp will silently refuse to render as a tappable button. */
function runFlowDoctor(nodes, edges) {
  const issues = []; // {severity: 'error'|'warn'|'info', nodeId, message}
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const welcomes = nodes.filter((n) => n.type === "welcome");

  if (welcomes.length === 0) {
    issues.push({ severity: "error", nodeId: null, message: "No Welcome block — the bot has no entry point and will never start." });
  } else if (welcomes.length > 1) {
    for (const w of welcomes.slice(1)) {
      issues.push({ severity: "warn", nodeId: w.id, message: `Extra Welcome block — only the first one on the canvas is used as the entry point; this one is ignored.` });
    }
  }

  // BFS reachability from every Welcome block, following any wired edge
  const reachable = new Set();
  const queue = welcomes.map((w) => w.id);
  while (queue.length) {
    const id = queue.shift();
    if (reachable.has(id) || !byId[id]) continue;
    reachable.add(id);
    for (const e of edges) if (e.from === id) queue.push(e.to);
  }

  for (const n of nodes) {
    // blank-message check must run before the welcome skip, or Welcome is never checked
    if (["welcome", "goodbye", "text"].includes(n.type) && !String(n.config?.message || "").trim()) {
      issues.push({ severity: "warn", nodeId: n.id, message: `"${typeInfo(n).label}" has no message text.` });
    }
    if (n.type === "welcome") continue;
    if (!reachable.has(n.id)) {
      issues.push({ severity: "warn", nodeId: n.id, message: `"${typeInfo(n).label}" is unreachable — no path from Welcome leads here yet.` });
      continue; // unreachable already explains any "dead" outputs below it
    }
    // a menu with zero options renders an empty list — nothing a customer types can
    // ever match, so everyone who reaches it is permanently stuck. The port check
    // below can't catch this: zero options means zero expected output ports.
    if (menuLikeTypes.has(n.type) && !(n.config?.options || []).length) {
      issues.push({ severity: "error", nodeId: n.id, message: `"${typeInfo(n).label}" has no options — nothing a customer types can match, so anyone who reaches it is permanently stuck.` });
    }
    // terminal blocks (goodbye) really have 0 outputs — outputCount() clamps 0 to 1
    // for canvas port rendering, which would flag every goodbye as a fake dead end
    const outFn = NODE_TYPES[n.type]?.outputs;
    const expected = outFn && outFn(n.config || {}) === 0 ? 0 : outputCount(n);
    const wiredPorts = new Set(edges.filter((e) => e.from === n.id).map((e) => e.fromPort));
    for (let i = 0; i < expected; i++) {
      if (!wiredPorts.has(i)) {
        const label = portLabel(n, i);
        issues.push({ severity: "error", nodeId: n.id, message: `"${typeInfo(n).label}" — ${label ? `the "${label}" branch` : `output ${i + 1}`} isn't connected to anything. A customer who lands there gets no reply.` });
      }
    }
    // WhatsApp only turns a menu into tappable buttons when it has <=3 options
    // each <=20 chars — longer text silently falls back to a numbered list.
    if (n.type === "clickable_menu") {
      const opts = n.config?.options || [];
      if (opts.length > 3) issues.push({ severity: "warn", nodeId: n.id, message: `"Clickable Menu" has more than 3 options — WhatsApp reply buttons support up to 3, so this menu will fall back to a numbered list.` });
      if (opts.some((o) => String(o).length > 20)) issues.push({ severity: "warn", nodeId: n.id, message: `"Clickable Menu" has an option over 20 characters — shorten it to keep the WhatsApp button tappable.` });
    }
  }

  const score = Math.max(0, 100
    - issues.filter((i) => i.severity === "error").length * 12
    - issues.filter((i) => i.severity === "warn").length * 6
    - issues.filter((i) => i.severity === "info").length * 2);
  return { score, issues };
}
const bez = (a, b) => {
  const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
};
const uid = () => Math.random().toString(36).slice(2, 9);

// true below 860px — palette becomes a drawer, inspector a bottom sheet
function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 860px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 860px)");
    const onChange = (e) => setMobile(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return mobile;
}
const nodeSummary = (n) => {
  const c = n.config || {};
  if (menuLikeTypes.has(n.type)) return `${c.prompt || "Choose"} · ${(c.options || []).join(", ")}`;
  if (n.type === "faq") return `${(c.pairs || []).length} keyword repl${(c.pairs || []).length === 1 ? "y" : "ies"}: ${(c.pairs || []).map((p) => p.k).join(", ")}`;
  if (n.type === "collect") return `${c.question} · saves {${c.field}}`;
  if (n.type === "product_card") return `${c.name} · ${c.price}`;
  if (n.type === "catalog") return `${c.title} · ${(c.items || []).length} items`;
  if (n.type === "product_search") return `${c.question} · ${(c.items || []).length} searchable items`;
  if (n.type === "business_hours") return `${c.startTime || `${String(c.startHour ?? 9).padStart(2, "0")}:00`}-${c.endTime || `${String(c.endHour ?? 18).padStart(2, "0")}:00`}`;
  if (n.type === "condition") return `{${c.field}} ${c.operator || "equals"} ${c.value}`;
  if (n.type === "http_request") return `${c.method || "GET"} ${c.url || ""} → {${c.saveAs || "apiResult"}}`;
  if (n.type === "payment_gateway") return `${c.currency || "INR"} ${c.amount || "?"} · ${c.description || "payment"} → paid / failed`;
  if (n.type === "ai_reply") return `AI chat · ${c.provider || "anthropic"} · ${c.model || "default model"}${c.apiKey ? "" : " · ⚠ no key yet"}`;
  if (n.type === "custom") return `${customSteps(n).length} step${customSteps(n).length === 1 ? "" : "s"}`;
  return c.message || c.question || c.caption || c.url || c.note || NODE_TYPES[n.type]?.desc || "";
};

/* ---------- app shell: builder is open to guests; auth appears as a
   modal only when saving, making blocks, exporting code or activating ---------- */
/* ---------- inbox display helpers ---------- */
const CHANNEL_ICON = { twilio: "📞", meta: "🟢", green: "💚", whapi: "📲", whinta: "🟩", widget: "🌐", simulator: "🧪" };
const convoLabel = (key) => {
  const from = key.split("|").slice(1).join("|");
  if (from.startsWith("web:")) return "Web visitor " + from.slice(4, 10);
  return from.replace(/^whatsapp:/, "").replace(/@c\.us$/, "");
};
const fmtTs = (ts) => {
  const d = new Date(ts);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time
    : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + time;
};

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = checking session

  useEffect(() => {
    if (!getToken()) return setUser(null);
    api.me().then((d) => setUser(d.user)).catch(() => { setToken(null); setUser(null); });
  }, []);

  const logout = async () => {
    try { await api.logout(); } catch { /* session may already be gone */ }
    setToken(null);
    setUser(null);
  };

  if (user === undefined) {
    return (
      <div style={{ ...styles.app, alignItems: "center", justifyContent: "center", fontSize: 14, color: "#64748b" }}>
        Loading…
      </div>
    );
  }
  return <Builder user={user} onAuthed={setUser} onLogout={logout} />;
}

function Builder({ user, onAuthed, onLogout }) {
  const [hasPremiumAccess, setHasPremiumAccess] = useState(false);
  const [premiumPrompt, setPremiumPrompt] = useState("");
  useEffect(() => {
    let active = true;
    if (!user || !getToken()) {
      setHasPremiumAccess(false);
      return () => { active = false; };
    }
    api.currentSubscription()
      .then(({ subscription }) => {
        if (active) setHasPremiumAccess(
          !!subscription && ["starter", "scale", "test_1rs"].includes(String(subscription.plan_id).toLowerCase())
        );
      })
      .catch(() => { if (active) setHasPremiumAccess(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user || !getToken()) { setAiUsage(null); return; }
    let active = true;
    const refresh = () => api.aiUsage().then((usage) => {
      // Keep the plan identifier even when token budgeting is not applicable,
      // so Free users can see explicit zero balances in Activate & Test.
      if (active) setAiUsage(usage || null);
    }).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [user]);

  const [tab, setTab] = useState(0);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [botId, setBotId] = useState(null);
  const [botName, setBotName] = useState("FreshMart Grocery Store");
  const [nodes, setNodes] = useState(() => TEMPLATES.grocery.nodes());
  const [edges, setEdges] = useState(() => TEMPLATES.grocery.edges());
  const [dirty, setDirty] = useState(true);
  const [savedFlows, setSavedFlows] = useState([]);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const [connecting, setConnecting] = useState(null);
  const [hoveredEdge, setHoveredEdge] = useState(null);
  const [provider, setProvider] = useState("meta");
  const [creds, setCreds] = useState({ sid: "", token: "", number: "" });
  const [metaCreds, setMetaCreds] = useState({ accessToken: "", phoneNumberId: "" });
  const [greenCreds, setGreenCreds] = useState({ idInstance: "", apiTokenInstance: "", apiUrl: "https://api.green-api.com" });
  const [whapiCreds, setWhapiCreds] = useState({ token: "", apiUrl: "https://gate.whapi.cloud" });
  const [whintaCreds, setWhintaCreds] = useState({ token: "", apiUrl: "https://app.whinta.com/api" });
  const [activation, setActivation] = useState(null); // {webhook, verifyToken?}
  const [activated, setActivated] = useState(false);
  const [voiceInputEnabled, setVoiceInputEnabled] = useState(false);
  const [code, setCode] = useState("");
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [micRecording, setMicRecording] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [voiceUsage, setVoiceUsage] = useState(null);
  const [aiUsage, setAiUsage] = useState(null);
  const micRecorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [customBlocks, setCustomBlocks] = useState([]);
  const [blockLab, setBlockLab] = useState(null); // null | draft {id?, name, icon, color, descr, steps}
  const [authOpen, setAuthOpen] = useState(false);
  const isMobile = useIsMobile();
  const [showPalette, setShowPalette] = useState(false); // mobile drawer
  const [activeBlockCategory, setActiveBlockCategory] = useState("conversation");
  // ---- AI Builder (BYOK): describe a bot in chat → flow lands on the canvas ----
  const [aiPanel, setAiPanel] = useState(false);
  const [aiMsgs, setAiMsgs] = useState([]);
  const [aiInput, setAiInput] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiCfg, setAiCfg] = useState(() => {
    try { return { provider: "anthropic", apiKey: "", model: "claude-sonnet-5", ...(JSON.parse(localStorage.getItem("flowbot_ai_builder") || "{}")) }; }
    catch { return { provider: "anthropic", apiKey: "", model: "claude-sonnet-5" }; }
  });
  const aiUndo = useRef(null); // {nodes, edges} before the last AI generation
  const aiEndRef = useRef(null);
  const saveAiCfg = (patch) => {
    const next = { ...aiCfg, ...patch };
    setAiCfg(next);
    try { localStorage.setItem("flowbot_ai_builder", JSON.stringify(next)); } catch { /* private mode */ }
  };
  // ---- guided tour: auto-opens once for first-time visitors (desktop) ----
  const [tourStep, setTourStep] = useState(null); // null = closed
  useEffect(() => {
    let done = "1";
    try { done = localStorage.getItem("flowbot_tour_done"); } catch { /* private mode */ }
    if (!isMobile && !done) {
      const t = setTimeout(() => setTourStep(0), 900);
      return () => clearTimeout(t);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const openTour = () => { setTab(0); setAiPanel(false); setShowPalette(false); setTourStep(0); };
  const closeTour = () => {
    setTourStep(null);
    try { localStorage.setItem("flowbot_tour_done", "1"); } catch { /* private mode */ }
  };

  /* ---------- Share & Embed: website widget + public share page + analytics ---------- */
  const [sharePanel, setSharePanel] = useState(false);
  const [shareInfo, setShareInfo] = useState(null); // {publicKey, widgetEnabled, shareEnabled}
  const [shareStats, setShareStats] = useState(null);

  /* ---------- Funnel overlay: conversations reaching each block ---------- */
  const [funnel, setFunnel] = useState(null); // null = off | {totalSessions, nodes}
  useEffect(() => { setFunnel(null); }, [botId]); // counts belong to one bot

  /* ---------- Time Machine: test the draft against real past conversations ---------- */
  const [tmOpen, setTmOpen] = useState(false);
  const [tmBusy, setTmBusy] = useState(false);
  const [tmReport, setTmReport] = useState(null); // {total, same, changed:[...]}
  async function runTimeMachine() {
    if (!userRef.current) { needAuth(runTimeMachine); return; }
    if (!botId) { flash("Save your bot first — the Time Machine replays its real conversations", true); return; }
    setTmBusy(true); setTmOpen(true); setTmReport(null);
    try {
      const body = { nodes: nodes.map(({ id, type, config }) => ({ id, type, config })), edges };
      setTmReport(await api.timeMachine(botId, body));
    } catch (e) { setTmOpen(false); flash("Time Machine failed: " + e.message, true); }
    finally { setTmBusy(false); }
  }

  /* ---------- Flow Doctor: instant offline health check ---------- */
  const [doctorOpen, setDoctorOpen] = useState(false);
  const [doctorReport, setDoctorReport] = useState(null); // {score, issues}
  function runDoctor() {
    setDoctorReport(runFlowDoctor(nodes, edges));
    setDoctorOpen(true);
  }
  function gotoDoctorIssue(nodeId) {
    if (!nodeId) return;
    setDoctorOpen(false);
    setTab(0); setSel(nodeId);
    setTimeout(() => document.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }), 60);
  }

  /* ---------- Chaos Test: 100 simulated messy customers hammer the draft ---------- */
  const [chaosOpen, setChaosOpen] = useState(false);
  const [chaosBusy, setChaosBusy] = useState(false);
  const [chaosReport, setChaosReport] = useState(null); // {score, weakSpots, ...}
  async function runChaosTest() {
    setChaosBusy(true); setChaosOpen(true); setChaosReport(null);
    try {
      const body = { nodes: nodes.map(({ id, type, config }) => ({ id, type, config })), edges };
      setChaosReport(await api.chaos(body));
    } catch (e) { setChaosOpen(false); flash("Chaos Test failed: " + e.message, true); }
    finally { setChaosBusy(false); }
  }
  function gotoChaosIssue(nodeId) {
    if (!nodeId) return;
    setChaosOpen(false);
    setTab(0); setSel(nodeId);
    setTimeout(() => document.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }), 60);
  }

  /* ---------- Session replay: walk a real conversation across the canvas ---------- */
  const [replay, setReplay] = useState(null); // null | {key, trail:[{node,ts}], idx, playing}
  useEffect(() => { setReplay(null); }, [botId]);
  useEffect(() => {
    if (!replay?.playing) return;
    const t = setInterval(() => {
      setReplay((r) => {
        if (!r) return r;
        if (r.idx >= r.trail.length - 1) return { ...r, playing: false };
        return { ...r, idx: r.idx + 1 };
      });
    }, 900);
    return () => clearInterval(t);
  }, [replay?.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = replay?.trail[replay.idx]?.node;
    if (!id) return;
    document.querySelector(`[data-node-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [replay?.idx]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startReplay(key) {
    try {
      const { trail } = await api.replay(botId, key);
      const valid = (trail || []).filter((s) => nodes.some((n) => n.id === s.node));
      if (!valid.length) { flash("No replay data for this conversation yet — it fills in as the bot runs live", true); return; }
      setInboxOpen(false); setTab(0); setSel(null);
      setReplay({ key, trail: valid, idx: 0, playing: true });
    } catch (e) { flash("Could not load replay: " + e.message, true); }
  }

  /* ---------- Live inbox: real conversations + human takeover ---------- */
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxConvos, setInboxConvos] = useState(null); // null = loading
  const [inboxSel, setInboxSel] = useState(null); // selected conversation key
  const [inboxThread, setInboxThread] = useState(null); // {messages, agentMode, channel}
  const [inboxInput, setInboxInput] = useState("");

  /* ---------- Broadcasts: message every past WhatsApp contact ---------- */
  const [bcOpen, setBcOpen] = useState(false);
  const [bcInfo, setBcInfo] = useState(null); // {channel, active, contacts, broadcasts}
  const [bcMsg, setBcMsg] = useState("");
  const [bcBusy, setBcBusy] = useState(false);

  /* ---------- Data table: every {variable} collected, per phone number ---------- */
  const [dataOpen, setDataOpen] = useState(false);
  const [dataMode, setDataMode] = useState("own"); // "own" = my bot, "shared" = opened via a share link (read-only)
  const [dataKey, setDataKey] = useState(null); // share key when dataMode === "shared"
  const [dataInfo, setDataInfo] = useState(null); // {columns, rows, shareKey?, botName?}

  // /app?template=KEY — preload a ready-made template (from the template gallery pages)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const key = params.get("template");
    if (!key || params.get("clone") || !TEMPLATES[key]) return;
    window.history.replaceState({}, "", window.location.pathname);
    loadTemplate(key);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // /app?clone=KEY — load a publicly shared bot onto the canvas as a copy
  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get("clone");
    if (!key) return;
    window.history.replaceState({}, "", window.location.pathname);
    api.getSharedFlow(key).then((f) => {
      const loadedNodes = (f.nodes || []).filter((n) => NODE_TYPES[n.type] || n.type === "custom");
      const ids = new Set(loadedNodes.map((n) => n.id));
      setBotId(null);
      setBotName(((f.name || "Shared bot") + " (copy)").slice(0, 60));
      setNodes(loadedNodes);
      setEdges((f.edges || []).filter((e) => ids.has(e.from) && ids.has(e.to)));
      setActivated(false); setActivation(null);
      setDirty(true); setSel(null); setChat([]); setTab(0);
      flash("⚡ Bot cloned onto your canvas — hit Save to keep it");
    }).catch(() => flash("Could not load that shared bot — the link may be unpublished", true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function openShare() {
    if (!userRef.current) { needAuth(openShare); return; }
    const id = await ensureSaved();
    if (!id) return;
    setSharePanel(true); setShareInfo(null); setShareStats(null);
    try { setShareInfo(await api.publish(id, {})); }
    catch (e) { setSharePanel(false); flash("Could not load sharing info: " + e.message, true); return; }
    api.analytics(id).then(setShareStats).catch(() => {});
  }
  async function togglePublic(what, value) {
    try { setShareInfo(await api.publish(botId, { [what]: value })); }
    catch (e) { flash("Update failed: " + e.message, true); }
  }

  /* ---------- funnel overlay ---------- */
  async function toggleFunnel() {
    if (funnel) { setFunnel(null); return; }
    if (!userRef.current) { needAuth(toggleFunnel); return; }
    if (!botId) { flash("Save your bot first — the funnel shows real conversations", true); return; }
    try {
      const f = await api.funnel(botId);
      setFunnel(f);
      if (!f.totalSessions) flash("No live conversations yet — counts appear once people chat with your bot");
    } catch (e) { flash("Could not load funnel: " + e.message, true); }
  }

  /* ---------- live inbox ---------- */
  const refreshInbox = (id) => api.inbox(id).then((d) => setInboxConvos(d.conversations)).catch(() => {});
  const refreshThread = (id, key) => api.inboxThread(id, key).then(setInboxThread).catch(() => {});
  function openInbox() {
    if (!userRef.current) { needAuth(openInbox); return; }
    if (!botId) { flash("Save your bot first — conversations appear once people chat with it", true); return; }
    setInboxOpen(true); setInboxConvos(null); setInboxSel(null); setInboxThread(null); setInboxInput("");
    refreshInbox(botId);
  }
  const openConvo = (key) => { setInboxSel(key); setInboxThread(null); refreshThread(botId, key); };
  useEffect(() => {
    if (!inboxOpen || !botId) return;
    const t = setInterval(() => {
      refreshInbox(botId);
      if (inboxSel) refreshThread(botId, inboxSel);
    }, 4000);
    return () => clearInterval(t);
  }, [inboxOpen, inboxSel, botId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function sendAgentReply() {
    const msg = inboxInput.trim();
    if (!msg || !inboxSel) return;
    setInboxInput("");
    try {
      await api.inboxSend(botId, inboxSel, msg);
      refreshThread(botId, inboxSel);
    } catch (e) { flash(e.message, true); setInboxInput(msg); }
  }
  async function setTakeover(on) {
    try {
      await api.inboxAgent(botId, inboxSel, on);
      refreshThread(botId, inboxSel);
      refreshInbox(botId);
    } catch (e) { flash(e.message, true); }
  }

  /* ---------- broadcasts ---------- */
  function openBroadcast() {
    if (!userRef.current) { needAuth(openBroadcast); return; }
    if (!botId) { flash("Save your bot first — broadcasts go to people who've chatted with it", true); return; }
    setBcOpen(true); setBcInfo(null);
    api.broadcasts(botId).then(setBcInfo).catch((e) => { setBcOpen(false); flash(e.message, true); });
  }
  useEffect(() => {
    if (!bcOpen || !botId) return;
    const t = setInterval(() => api.broadcasts(botId).then(setBcInfo).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [bcOpen, botId]);
  async function sendBroadcast() {
    const msg = bcMsg.trim();
    if (!msg || !bcInfo || bcBusy) return;
    if (!window.confirm(`Send this message to ${bcInfo.contacts} contact${bcInfo.contacts === 1 ? "" : "s"} on WhatsApp?`)) return;
    setBcBusy(true);
    try {
      await api.createBroadcast(botId, msg);
      setBcMsg("");
      flash("📢 Broadcast queued — sending starts within seconds");
      api.broadcasts(botId).then(setBcInfo).catch(() => {});
    } catch (e) { flash(e.message, true); }
    setBcBusy(false);
  }
  /* ---------- data table ---------- */
  function openData() {
    if (!userRef.current) { needAuth(openData); return; }
    if (!botId) { flash("Save your bot first — the data table fills in as people chat with it", true); return; }
    setDataMode("own"); setDataKey(null); setDataOpen(true); setDataInfo(null);
    api.botData(botId).then(setDataInfo).catch((e) => { setDataOpen(false); flash(e.message, true); });
  }
  function openSharedData(key) {
    setDataMode("shared"); setDataKey(key); setDataOpen(true); setDataInfo(null);
    api.sharedData(key).then(setDataInfo).catch((e) => { setDataOpen(false); flash(e.message, true); });
  }
  async function changeDataShare(body) {
    try {
      const { shareKey } = await api.setDataShare(botId, body);
      setDataInfo((d) => (d ? { ...d, shareKey } : d));
    } catch (e) { flash(e.message, true); }
  }
  // keep the table live while it is open
  useEffect(() => {
    if (!dataOpen) return;
    const load = () => (dataMode === "shared" ? api.sharedData(dataKey) : api.botData(botId));
    if (dataMode === "own" && !botId) return;
    const t = setInterval(() => load().then((d) => setDataInfo((old) => ({ ...(old || {}), ...d }))).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [dataOpen, dataMode, dataKey, botId]);
  // /app?data=KEY — a shared data link: log in first, then show the table read-only
  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get("data");
    if (!key) return;
    window.history.replaceState({}, "", window.location.pathname);
    needAuth(() => openSharedData(key));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copyText = (text, label) =>
    navigator.clipboard?.writeText(text).then(() => flash("📋 " + label + " copied"), () => flash("Copy failed — select the text and copy manually", true));
  const pendingAuth = useRef(null); // action to resume after a successful login
  const userRef = useRef(user);
  const canvasRef = useRef(null);
  const chatEndRef = useRef(null);

  const hasWelcome = nodes.some((n) => n.type === "welcome");
  const selNode = nodes.find((n) => n.id === sel);
  const funnelMax = funnel ? Math.max(1, ...Object.values(funnel.nodes).map((v) => v.sessions)) : 1;

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => {
    if (user) { refreshList(); refreshBlocks(); }
    else { setSavedFlows([]); setCustomBlocks([]); }
  }, [user]);

  // Gate an action behind login: run it now, or open the auth modal and
  // resume it right after a successful login/signup.
  const needAuth = (action) => {
    if (userRef.current) return action();
    pendingAuth.current = action;
    setAuthOpen(true);
  };
  const handleAuthed = (u) => {
    userRef.current = u;
    onAuthed(u);
    setAuthOpen(false);
    const fn = pendingAuth.current;
    pendingAuth.current = null;
    if (fn) setTimeout(fn, 0); // let state settle, then resume what they were doing
  };
  const handleLogout = () => {
    onLogout();
    // the flow on canvas stays, but it no longer points at a server-side bot
    setBotId(null); setActivated(false); setActivation(null); setDirty(true); setChat([]);
  };
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);
  useEffect(() => { aiEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [aiMsgs, aiBusy]);

  /* ---------- AI Builder: describe → flowchart on canvas ---------- */
  async function askAssistant() {
    const text = aiInput.trim();
    if (!text || aiBusy) return;
    const history = aiMsgs.slice(-8).map((m) => ({ role: m.side === "me" ? "user" : "assistant", content: m.text }));
    setAiMsgs((m) => [...m, { side: "me", text }]);
    setAiInput("");
    setAiBusy(true);
    try {
      const r = await api.assistant({
        ...aiCfg,
        message: text,
        history,
        currentFlow: { nodes: nodes.map(({ id, type, config }) => ({ id, type, config })), edges },
      });
      if (r.flow?.nodes?.length) {
        const lockedNode = !hasPremiumAccess && r.flow.nodes.find((node) => isPremiumBlock(node.type));
        if (lockedNode) {
          const lockedType = NODE_TYPES[lockedNode.type]?.label || "Premium block";
          setPremiumPrompt(lockedType);
          setAiMsgs((m) => [...m, { side: "bot", text: lockedType + " is a premium block. Upgrade to Starter or Scale to add it to your flow." }]);
          return;
        }
        aiUndo.current = { nodes, edges };
        setNodes(r.flow.nodes);
        setEdges(r.flow.edges);
        // AI Builder returns graph-laid-out coordinates; reset the viewport to the flow's entry point.
        requestAnimationFrame(() => {
          if (canvasRef.current) {
            canvasRef.current.scrollTo({ left: 0, top: 0, behavior: "smooth" });
          }
        });
        setSel(null);
        setConnecting(null);
        markDirty();
        flash("✨ Flow updated by AI Builder — hit Save to keep it");
      }
      setAiMsgs((m) => [...m, { side: "bot", text: r.reply || "Done — your flow is on the canvas!" }]);
    } catch (e) {
      setAiMsgs((m) => [...m, { side: "bot", text: "⚠️ " + (e.message || "Generation failed — try again.") }]);
    } finally {
      setAiBusy(false);
    }
  }
  const undoAssistant = () => {
    if (!aiUndo.current) return;
    setNodes(aiUndo.current.nodes);
    setEdges(aiUndo.current.edges);
    aiUndo.current = null;
    setSel(null);
    markDirty();
    flash("↩ Restored the flow from before the last AI edit");
  };

  const flash = (msg, err = false) => { setToast({ msg, err }); setTimeout(() => setToast(null), 2400); };
  const refreshList = () => api.listFlows().then(setSavedFlows).catch(() => {});
  const refreshBlocks = () => api.listBlocks().then(setCustomBlocks).catch(() => {});
  const markDirty = () => setDirty(true);
  const webhookFor = (p, id) =>
    p === "meta" ? `/meta/webhook/${id}` : p === "green" ? `/green/webhook/${id}` : p === "whapi" ? `/whapi/webhook/${id}` : p === "whinta" ? `/whinta/webhook/${id}` : `/whatsapp/${id}`;

  /* ---------- persistence ---------- */
  // Returns the bot id on success, null on failure (avoids stale-state reads
  // right after the first save creates the id).
  async function saveFlow() {
    if (!userRef.current) { needAuth(() => saveFlow()); return null; }
    setBusy(true);
    try {
      let id = botId;
      if (id) {
        await api.updateFlow(id, { name: botName, nodes, edges, voiceInputEnabled });
      } else {
        const created = await api.createFlow({ name: botName, nodes, edges, voiceInputEnabled });
        id = created.id;
        setBotId(id);
      }
      setDirty(false);
      refreshList();
      flash("💾 Flow saved");
      return id;
    } catch (e) {
      flash("Save failed: " + e.message, true);
      return null;
    } finally { setBusy(false); }
  }

  async function ensureSaved() {
    if (!dirty && botId) return botId;
    return saveFlow();
  }

  async function loadFlow(id) {
    try {
      const f = await api.getFlow(id);
      // drop blocks of unknown type and wires pointing at missing blocks
      const loadedNodes = (f.nodes || []).filter((n) => NODE_TYPES[n.type] || n.type === "custom");
      const ids = new Set(loadedNodes.map((n) => n.id));
      const loadedEdges = (f.edges || []).filter((e) => ids.has(e.from) && ids.has(e.to));
      setBotId(f.id); setBotName(f.name); setNodes(loadedNodes); setEdges(loadedEdges);
      setActivated(!!f.active);
      setVoiceInputEnabled(f.voiceInputEnabled === true);
      setVoiceUsage(null);
      setProvider(f.provider || "meta");
      setCreds({ sid: f.twilio?.sid || "", token: "", number: f.twilio?.number || "" });
      setMetaCreds({ accessToken: "", phoneNumberId: f.meta?.phoneNumberId || "" });
      setGreenCreds({
        idInstance: f.green?.idInstance || "",
        apiTokenInstance: "",
        apiUrl: f.green?.apiUrl || "https://api.green-api.com",
      });
      setWhapiCreds({ token: "", apiUrl: f.whapi?.apiUrl || "https://gate.whapi.cloud" });
      setWhintaCreds({ token: "", apiUrl: f.whinta?.apiUrl || "https://app.whinta.com/api" });
      setActivation(f.active ? { webhook: webhookFor(f.provider, f.id), verifyToken: f.meta?.verifyToken } : null);
      setDirty(false); setSel(null); setChat([]); setTab(0);
      flash("📂 Loaded: " + f.name);
    } catch (e) { flash("Load failed: " + e.message, true); }
  }

  function newFlow() {
    setBotId(null); setBotName("My WhatsApp Bot"); setVoiceInputEnabled(false);
    setNodes(demoNodes()); setEdges(demoEdges());
    setActivated(false); setCreds({ sid: "", token: "", number: "" });
    setMetaCreds({ accessToken: "", phoneNumberId: "" });
    setGreenCreds({ idInstance: "", apiTokenInstance: "", apiUrl: "https://api.green-api.com" });
    setWhapiCreds({ token: "", apiUrl: "https://gate.whapi.cloud" });
    setWhintaCreds({ token: "", apiUrl: "https://app.whinta.com/api" });
    setActivation(null);
    setDirty(true); setSel(null); setChat([]); setTab(0);
  }

  function loadTemplate(key) {
    const t = TEMPLATES[key];
    if (!t) return;
    newFlow();
    setBotName(t.name);
    setNodes(t.nodes());
    setEdges(t.edges());
    flash(`${t.emoji} Template loaded: ${t.name} — hit Save to keep it`);
  }

  /* ---------- tab switching (auto-saves before code/activate) ---------- */
  async function goTab(i) {
    if (i > 0 && !userRef.current) { needAuth(() => goTab(i)); return; }
    if (i > 0) {
      const id = await ensureSaved();
      if (!id) return;
      if (i === 1) {
        try { setCode(await api.getCode(id)); } catch { setCode("// could not load code — is the backend running?"); }
      }
      if (i === 2 && chat.length === 0) resetChat(id);
    }
    setTab(i);
  }

  useEffect(() => {
    if (tab === 1 && botId) api.getCode(botId).then(setCode).catch(() => {});
  }, [tab, botId, dirty]);

  /* ---------- canvas interactions ---------- */
  const canvasXY = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left + canvasRef.current.scrollLeft, y: e.clientY - r.top + canvasRef.current.scrollTop };
  };
  const suppressCanvasClick = useRef(false);

  const startDrag = (e, n) => {
    e.stopPropagation();
    e.preventDefault();
    const p = canvasXY(e);
    setDrag({ id: n.id, dx: p.x - n.x, dy: p.y - n.y });
    setSel(n.id);
  };
  const startConnect = (e, n, port) => {
    e.stopPropagation();
    e.preventDefault();
    const p = outPortPos(n, port);
    setConnecting({ from: n.id, port, x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, moved: false });
  };
  const connectTo = (targetId) => {
    setConnecting((conn) => {
      if (!conn) return null;
      const target = nodes.find((n) => n.id === targetId);
      if (!target || conn.from === targetId) return null;
      if (target.type === "welcome") {
        flash("Welcome is the entry point — it can't receive a connection.", true);
        return null;
      }
      setEdges((es) => [
        ...es.filter((x) => !(x.from === conn.from && x.fromPort === conn.port)),
        { id: uid(), from: conn.from, fromPort: conn.port, to: targetId },
      ]);
      markDirty();
      return null;
    });
  };

  // Window-level drag/connect handling: never loses the pointer, supports both
  // drag-to-connect (release on target) and click-then-click wiring.
  useEffect(() => {
    if (!drag && !connecting) return;
    const onMove = (e) => {
      const p = canvasXY(e);
      if (drag) {
        setNodes((ns) => ns.map((n) => (n.id === drag.id ? { ...n, x: Math.max(0, p.x - drag.dx), y: Math.max(0, p.y - drag.dy) } : n)));
        markDirty();
      } else {
        setConnecting((c) => c && { ...c, x: p.x, y: p.y, moved: c.moved || Math.hypot(e.clientX - c.sx, e.clientY - c.sy) > 6 });
      }
    };
    const onUp = (e) => {
      if (drag) { setDrag(null); return; }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const nodeEl = el && el.closest ? el.closest("[data-node-id]") : null;
      if (nodeEl && nodeEl.getAttribute("data-node-id") !== connecting.from) {
        connectTo(nodeEl.getAttribute("data-node-id"));
        suppressCanvasClick.current = true;
      } else if (connecting.moved) {
        // dragged out into empty space → cancel
        setConnecting(null);
        suppressCanvasClick.current = true;
      }
      // plain click on the output dot → stay in click-then-click mode
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
  }, [drag, connecting, nodes]);

  // Keyboard: Esc cancels wiring/selection, Delete removes the selected block.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") { setConnecting(null); setSel(null); return; }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel && tab === 0) deleteNode(sel);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, tab]);

  const addNode = (type) => {
    if (isPremiumBlock(type) && !hasPremiumAccess) {
      setPremiumPrompt(NODE_TYPES[type]?.label || "This premium block");
      return false;
    }
    if (type === "welcome" && hasWelcome) {
      flash("Your flow already has a Welcome block — there can be only one entry point.", true);
      return false;
    }
    const view = canvasRef.current;
    const baseX = (view?.scrollLeft || 0) + 120;
    const baseY = (view?.scrollTop || 0) + 80;
    const n = { id: uid(), type, x: baseX + Math.random() * 120, y: baseY + Math.random() * 140, config: NODE_TYPES[type].defaults() };
    setNodes((ns) => [...ns, n]); setSel(n.id); markDirty();
    return true;
  };
  // drop an instance of a user-made block: its look + steps are copied into the
  // node config, so the flow stays self-contained (simulator, live, ZIP export)
  const addCustomNode = (def) => {
    const view = canvasRef.current;
    const n = {
      id: uid(), type: "custom",
      x: (view?.scrollLeft || 0) + 120 + Math.random() * 120,
      y: (view?.scrollTop || 0) + 80 + Math.random() * 140,
      config: { label: def.name, icon: def.icon, color: def.color, steps: JSON.parse(JSON.stringify(def.steps || [])) },
    };
    setNodes((ns) => [...ns, n]); setSel(n.id); markDirty();
  };

  async function saveBlockLab() {
    if (!blockLab) return;
    if (!userRef.current) { needAuth(() => saveBlockLab()); return; }
    if (!(blockLab.steps || []).length) return flash("Add at least one step to your block.", true);
    try {
      const saved = blockLab.id
        ? await api.updateBlock(blockLab.id, blockLab)
        : await api.createBlock(blockLab);
      refreshBlocks();
      setBlockLab(null);
      flash(`🧪 Block saved: ${saved.name} — it's in your palette now`);
    } catch (e) { flash("Could not save block: " + e.message, true); }
  }
  const deleteNode = (id) => {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.from !== id && e.to !== id));
    setSel(null); setConnecting(null); markDirty();
  };
  const updateConfig = (id, patch) => {
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, config: { ...n.config, ...patch } } : n)));
    markDirty();
  };
  // Removing option i: drop its edge and shift edges on higher ports down one,
  // so remaining branches keep pointing at the right blocks.
  const removeOption = (node, i) => {
    const options = (node.config.options || []).filter((_, j) => j !== i);
    if (!options.length) return;
    updateConfig(node.id, { options });
    setEdges((es) =>
      es
        .filter((e2) => !(e2.from === node.id && e2.fromPort === i))
        .map((e2) => (e2.from === node.id && e2.fromPort > i ? { ...e2, fromPort: e2.fromPort - 1 } : e2))
    );
  };

  /* ---------- activation + simulator (both via backend) ---------- */
  async function activateBot() {
    if (!userRef.current) { needAuth(activateBot); return; }
    const ok = await ensureSaved();
    if (!ok) return;
    setBusy(true);
    try {
      const payload =
        provider === "meta"
          ? { provider: "meta", ...metaCreds }
          : provider === "green"
            ? { provider: "green", ...greenCreds }
            : provider === "whapi"
              ? { provider: "whapi", ...whapiCreds }
              : provider === "whinta"
                ? { provider: "whinta", ...whintaCreds }
            : creds;
      payload.voiceInputEnabled = voiceInputEnabled;
      const r = await api.activate(botId, payload);
      setActivated(true);
      setActivation({ webhook: r.webhook, verifyToken: r.verifyToken });
      refreshList();
      resetChat();
      flash("🚀 Bot activated — webhook " + r.webhook);
    } catch (e) { flash(e.message, true); }
    finally { setBusy(false); }
  }

  async function deactivateBot() {
    if (!botId) return;
    setBusy(true);
    try {
      await api.deactivate(botId);
      setActivated(false);
      setActivation(null);
      refreshList();
      flash("⏸ Bot deactivated — webhook is off until you activate again");
    } catch (e) { flash(e.message, true); }
    finally { setBusy(false); }
  }

  // Convert backend's private clickable-menu marker into simulator UI data.
  // The invisible separator may be stripped by transport/logging, so accept both forms.
  function parseSimulatorReply(value) {
    if (value && typeof value === "object" && value.type === "media") {
      return {
        side: "bot",
        text: String(value.caption || ""),
        mediaUrl: value.url,
        mediaType: value.mediaType || "image",
      };
    }
    if (value && typeof value === "object" && value.type === "shopify_products") {
      return { side: "bot", text: value.products?.length ? "Shopify products" : "No products found.", products: Array.isArray(value.products) ? value.products : [] };
    }
    const raw = String(value ?? "");
    const marker = raw.match(/(?:\u2063)?MENU:\s*(\{[\s\S]*\})\s*$/);
    if (marker) {
      try {
        const menu = JSON.parse(marker[1]);
        const options = Array.isArray(menu.options) ? menu.options.map((v) => String(v).trim()).filter(Boolean) : [];
        return { side: "bot", text: String(menu.prompt || "Choose an option"), options };
      } catch { /* malformed marker: fall through to safe plain-text rendering */ }
    }
    const match = raw.match(/\n\n((?:\d+[.)]\s+[^\n]+\n?)+)(?:\n\nReply with a number\.)?$/);
    const options = match ? [...match[1].matchAll(/^\d+[.)]\s+(.+)$/gm)].map((m) => m[1].trim()) : [];
    const displayText = options.length ? raw.replace(/\n\n(?:\d+[.)]\s+[^\n]+\n?)+(?:\n\nReply with a number\.)?$/, "").trim() : raw.replace(/\u2063/g, "");
    return { side: "bot", text: displayText, options };
  }

  async function resetChat(idOverride) {
    const id = idOverride || botId;
    if (!id) return;
    await api.simulate(id, { from: "simulator", reset: true }).catch(() => {});
    setChat([{ side: "bot", text: "Simulator ready — say hi! Messages run through the backend's live engine." }]);
  }

  async function sendChat() {
    const text = chatInput.trim();
    if (!text || !botId) return;
    setChatInput("");
    setChat((c) => [...c, { side: "me", text }]);
    try {
      const { replies } = await api.simulate(botId, { from: "simulator", message: text });
      setChat((c) => [...c, ...replies.map(parseSimulatorReply)]);
    } catch (e) {
      setChat((c) => [...c, { side: "bot", text: "⚠️ " + (e.message || "The backend did not respond.") }]);
    }
  }

  async function toggleSimulatorMic() {
    if (micBusy) return;
    if (micRecorderRef.current?.state === "recording") {
      micRecorderRef.current.stop();
      setMicRecording(false);
      return;
    }
    if (!voiceInputEnabled) { flash("Turn on Voice Input in Activate & Test first.", true); return; }
    const flowId = await ensureSaved();
    if (!flowId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      flash("Microphone recording is not supported in this browser. Try the latest Chrome.", true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      micRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        micStreamRef.current = null;
        micRecorderRef.current = null;
        setMicRecording(false);
        flash("Microphone recording failed. Please try again.", true);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        micStreamRef.current = null;
        micRecorderRef.current = null;
        setMicRecording(false);
        const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
        const audio = new Blob(chunks, { type });
        if (!audio.size) { flash("No audio was captured. Try recording again.", true); return; }
        if (audio.size > 24 * 1024 * 1024) { flash("Voice recording is too large. Keep it under 24 MB.", true); return; }
        setMicBusy(true);
        try {
          const result = await api.simulateVoice(flowId, audio, type);
          setVoiceUsage(result.usage || null);
          setChat((messages) => [
            ...messages,
            { side: "me", text: "🎙️ " + result.transcript },
            ...(result.replies || []).map(parseSimulatorReply),
          ]);
        } catch (error) {
          setChat((messages) => [...messages, { side: "bot", text: "⚠️ " + (error.message || "Voice input failed.") }]);
        } finally {
          setMicBusy(false);
        }
      };
      recorder.start(250);
      setMicRecording(true);
    } catch (error) {
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
      flash(error?.name === "NotAllowedError" ? "Allow microphone access in your browser to record a test voice note." : "Could not start the microphone. Please try again.", true);
    }
  }

  async function simulatePayment(outcome) {
    try {
      const { replies } = await api.simulatePayment(botId, outcome);
      setChat((c) => [...c, ...replies.map(parseSimulatorReply)]);
    } catch (e) {
      setChat((c) => [...c, { side: "bot", text: "⚠️ " + (e.message || "No pending test payment.") }]);
    }
  }
  const simWaitingForPayment = [...chat].reverse().find((m) => m.side === "bot")?.text?.includes("(test mode — no real money moves)");

  const chooseSimulatorOption = (option) => {
    setChat((c) => [...c, { side: "me", text: option }]);
    api.simulate(botId, { from: "simulator", message: option }).then(({ replies }) => {
      setChat((c) => [...c, ...replies.map(parseSimulatorReply)]);
    }).catch((e) => setChat((c) => [...c, { side: "bot", text: "⚠️ " + (e.message || "The backend did not respond.") }]));
  };

  const requestCodeUpgrade = () => setPremiumPrompt("Full bot code viewing, copying and downloads are included with Starter and Scale.");

  const copyCode = () => {
    if (!hasPremiumAccess) { requestCodeUpgrade(); return; }
    const ta = document.createElement("textarea");
    ta.value = code;
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); flash("✓ Code copied"); } catch {}
    document.body.removeChild(ta);
  };
  const downloadZip = async () => {
    if (!hasPremiumAccess) { requestCodeUpgrade(); return; }
    if (!userRef.current) { needAuth(downloadZip); return; }
    const id = await ensureSaved();
    if (!id) return;
    try {
      const blob = await api.getCodeZip(id);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(botName || "flowbot").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}-bot.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      flash("📦 Full project downloaded as ZIP");
    } catch (e) { flash("Download failed: " + e.message, true); }
  };

  const S = styles;
  const providerReady =
    provider === "meta"
      ? metaCreds.accessToken && metaCreds.phoneNumberId
      : provider === "green"
        ? greenCreds.idInstance && greenCreds.apiTokenInstance
        : provider === "whapi"
          ? whapiCreds.token
          : provider === "whinta"
            ? whintaCreds.token
        : creds.sid && creds.token && creds.number;

  return (
    <div style={S.app}>
      <form id="flowbot-credential-fields" onSubmit={(e) => e.preventDefault()} hidden />
      {/* ---------- header ---------- */}
      <div style={S.header}>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10, flexWrap: "wrap" }}>
          <div style={S.logo}>⚡</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>FlowBot</div>
            {!isMobile && <div style={{ fontSize: 10.5, color: "#64748b" }}>flowchart → WhatsApp bot · no AI needed</div>}
          </div>
          <input style={{ ...S.input, width: isMobile ? 120 : 190 }} value={botName}
            onChange={(e) => { setBotName(e.target.value); markDirty(); }} placeholder="Bot name" />
          <button data-tour="save" style={S.ghostBtn} onClick={saveFlow} disabled={busy}>
            {dirty ? "💾 Save*" : "✓ Saved"}
          </button>
          <select style={{ ...S.input, width: isMobile ? 130 : 160 }} value=""
            onChange={(e) => e.target.value && loadFlow(e.target.value)}>
            <option value="">📂 Open saved bot…</option>
            {savedFlows.map((f) => (
              <option key={f.id} value={f.id}>{f.name} {f.active ? "· live" : ""}</option>
            ))}
          </select>
          <button style={S.ghostBtn} onClick={newFlow}>+ New</button>
          <select style={{ ...S.input, width: isMobile ? 130 : 180 }} value=""
            onChange={(e) => e.target.value && loadTemplate(e.target.value)}>
            <option value="">✨ Start from template…</option>
            {Object.entries(TEMPLATES).map(([k, t]) => (
              <option key={k} value={k}>{t.emoji} {t.name}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>

          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={() => { window.location.href = "/billing"; }} title="Upgrade your FlowBot plan">💳 Plans & Billing</button>
          <button data-tour="ai-builder" style={{ ...S.primaryBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={() => setAiPanel((v) => !v)}>
            ✨ AI Builder
          </button>
          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={openShare}
            title="Website widget, public share link & analytics">
            📣 Share
          </button>
          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={openInbox}
            title="Live conversations — read along and take over from the bot">
            📥 Inbox
          </button>
          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={openBroadcast}
            title="Send one message to everyone who has chatted with your bot on WhatsApp">
            📢 Broadcast
          </button>
          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={openData}
            title="Every variable your bot collected, per phone number — shareable with login">
            🗂️ Data
          </button>
          {tab === 0 && (
            <button onClick={toggleFunnel}
              title="Overlay: how many conversations reached each block (last 30 days)"
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5, ...(funnel ? { background: "#dcfce7", borderColor: "#059669", color: "#065f46" } : {}) }}>
              📊 Heatmap{funnel ? ` · ${funnel.totalSessions} convos` : ""}
            </button>
          )}
          {tab === 0 && (
            <button onClick={runDoctor}
              title="Instant health check — dead ends, unreachable blocks, blank messages. Runs offline, no save needed."
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }}>
              🩺 Flow Doctor
            </button>
          )}
          {tab === 0 && (
            <button onClick={runTimeMachine}
              title="Replay your bot's real past conversations through this draft — see who'd get a different experience BEFORE you save. Dry-run: nothing is sent, no API/email fires."
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }}>
              🕰 Time Machine
            </button>
          )}
          {tab === 0 && (
            <button onClick={runChaosTest}
              title="100 simulated messy customers — typos, emoji, blank messages, wrong numbers, out-of-range choices — hammer this draft to find where real customers would get stuck. Dry-run, no save needed."
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }}>
              🌪 Chaos Test
            </button>
          )}
          <div data-tour="tabs" style={{ display: "flex", gap: 6 }}>
            {(isMobile ? ["🎨 Design", "💻 Code", "🚀 Go live"] : ["1 · Design flow", "2 · Bot code", "3 · Activate & test"]).map((t, i) => (
              <button key={t} onClick={() => goTab(i)} style={{ ...S.tab, ...(isMobile ? { padding: "7px 10px" } : {}), ...(tab === i ? S.tabActive : {}) }}>{t}</button>
            ))}
          </div>
          <a
            href="/docs"
            title="Read FlowBot documentation"
            style={{ ...S.ghostBtn, padding: "8px 13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>
            📚 Docs
          </a>
          <a
            href="https://chat.whatsapp.com/JBWlJr0uxTvJjZ7hcjqPo8?s=sw&p=a&iam=2"
            target="_blank"
            rel="noopener noreferrer"
            title="Get help in the FlowBot WhatsApp community"
            style={{ ...S.ghostBtn, padding: "8px 13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>
            💬 Help
          </a>
          {!isMobile && (
            <button style={{ ...S.ghostBtn, padding: "8px 11px" }} title="Show the tutorial again" onClick={openTour}>❓</button>
          )}
          {user ? (<>
            <span style={{ fontSize: 11.5, color: "#64748b", marginLeft: 8, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              title={user.email}>
              👤 {user.name || user.email}
            </span>
            <button style={S.ghostBtn} onClick={handleLogout}>Log out</button>
          </>) : (
            <button style={{ ...S.primaryBtn, marginLeft: 8 }} onClick={() => setAuthOpen(true)}>🔐 Log in / Sign up</button>
          )}
        </div>
      </div>

      {tab === 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "9px 14px", overflowX: "auto", borderBottom: "1px solid #e2e8f0", background: "#ffffff", flexShrink: 0 }}>
          {BLOCK_CATEGORIES.map((category) => (
            <button key={category.id} onClick={() => { setActiveBlockCategory(category.id); if (isMobile) setShowPalette(true); }}
              style={{ flexShrink: 0, padding: "8px 13px", borderRadius: 9, border: activeBlockCategory === category.id ? "1px solid #059669" : "1px solid #e2e8f0", background: activeBlockCategory === category.id ? "#ecfdf5" : "#ffffff", color: activeBlockCategory === category.id ? "#047857" : "#475569", fontSize: 12, fontWeight: 750, cursor: "pointer", fontFamily: "inherit" }}>
              {category.icon} {category.label}
            </button>
          ))}
        </div>
      )}

      {toast && <div style={{ ...S.toast, background: toast.err ? "#fef2f2" : "#ecfdf5", borderColor: toast.err ? "#ef4444" : "#059669", color: toast.err ? "#b91c1c" : "#0f766e" }}>{toast.msg}</div>}
      {premiumPrompt && (
        <div role="dialog" aria-modal="true" aria-label="Upgrade to use premium block" style={{ position: "fixed", inset: 0, zIndex: 10000, display: "grid", placeItems: "center", padding: 20, background: "rgba(15,23,42,.55)" }}>
          <div style={{ width: "min(420px, 100%)", boxSizing: "border-box", borderRadius: 16, padding: 22, background: "#fff", boxShadow: "0 20px 60px rgba(0,0,0,.25)" }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>⭐ Upgrade required</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{premiumPrompt}</div>
            <p style={{ margin: "9px 0 16px", color: "#475569", fontSize: 13, lineHeight: 1.6 }}>This feature is available on Starter and Scale plans. Upgrade your plan to unlock it.</p>
            <button type="button" onClick={() => window.location.assign("/billing")} style={{ width: "100%", padding: "11px 14px", border: 0, borderRadius: 9, background: "#059669", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Please upgrade for more usage</button>
            <button type="button" onClick={() => setPremiumPrompt("")} style={{ width: "100%", marginTop: 8, padding: 9, border: "1px solid #e2e8f0", borderRadius: 9, background: "#fff", color: "#475569", fontWeight: 700, cursor: "pointer" }}>Maybe later</button>
          </div>
        </div>
      )}


      {/* ============ GUIDED TOUR: first visit + ❓ button ============ */}
      {tourStep !== null && <Tour step={tourStep} setStep={setTourStep} onClose={closeTour} />}

      {/* ============ AI BUILDER: describe your bot → flowchart on canvas ============ */}
      {aiPanel && (
        <div style={S.aiPanel}>
          <div style={S.aiHeader}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>✨ AI Builder</div>
            <button style={{ ...S.miniBtn, marginLeft: "auto" }} onClick={() => setAiPanel(false)}>✕</button>
          </div>
          <div style={{ padding: 16 }}>
            <button style={{ ...S.primaryBtn, width: "100%" }}
              onClick={() => window.open("https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=FlowBot&connectorUrl=" + encodeURIComponent(window.location.origin + "/mcp"), "_blank", "noopener,noreferrer")}>
              🔌 Integrate with Claude ↗
            </button>
            <div style={{ marginTop: 14, fontSize: 12, color: "#64748b", lineHeight: 1.7 }}>
              <b style={{ color: "#334155" }}>How to connect</b><br />
              1. Click the button above. The FlowBot connector page opens in Claude.<br />
              2. Click Connect and sign in to FlowBot if asked.<br />
              3. Review and approve the requested access.<br />
              4. Done. Claude can now list, create, inspect, update and simulate your bots.
            </div>
          </div>
        </div>
      )}

      {/* ============ SHARE & EMBED: website widget, share page, analytics ============ */}
      {sharePanel && (
        <div style={S.overlay} onClick={() => setSharePanel(false)}>
          <div style={{ background: "#ffffff", borderRadius: 16, padding: 20, width: "min(600px, 94vw)", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>📣 Share &amp; Embed — {botName}</div>
              <button style={S.miniBtn} onClick={() => setSharePanel(false)}>✕ close</button>
            </div>
            {!shareInfo ? (
              <div style={{ padding: 30, textAlign: "center", color: "#64748b", fontSize: 13 }}>Loading…</div>
            ) : (() => {
              const origin = window.location.origin;
              const snippet = `<script src="${origin}/widget.js" data-flowbot="${shareInfo.publicKey}" async></` + "script>";
              const shareUrl = `${origin}/share/${shareInfo.publicKey}`;
              const chatUrl = `${origin}/chat/${shareInfo.publicKey}`;
              const maxDaily = shareStats ? Math.max(...shareStats.daily.map((d) => d.messages), 1) : 1;
              return (<>
                <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, marginTop: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: 13.5 }}>🌐 Website chat widget</div>
                      <div style={{ fontSize: 11.5, color: "#64748b" }}>A chat bubble on your own website that runs this exact flow — no WhatsApp needed.</div>
                    </div>
                    <Toggle on={!!shareInfo.widgetEnabled} onChange={(v) => togglePublic("widget", v)} />
                  </div>
                  {shareInfo.widgetEnabled && (<>
                    <div style={{ fontSize: 11.5, color: "#64748b", margin: "10px 0 4px" }}>Paste this just before &lt;/body&gt; on your site:</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input readOnly style={{ ...S.input, flex: 1, fontFamily: "monospace", fontSize: 11 }} value={snippet} onFocus={(e) => e.target.select()} />
                      <button style={S.ghostBtn} onClick={() => copyText(snippet, "Embed code")}>Copy</button>
                    </div>
                    <div style={{ fontSize: 11.5, marginTop: 8 }}>
                      Preview the chat: <a href={chatUrl} target="_blank" rel="noreferrer">{chatUrl}</a>
                    </div>
                  </>)}
                </div>

                <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, marginTop: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: 13.5 }}>🔗 Public share page</div>
                      <div style={{ fontSize: 11.5, color: "#64748b" }}>Anyone with the link sees your flowchart, chats with the bot live, and can clone it (your API keys are never included).</div>
                    </div>
                    <Toggle on={!!shareInfo.shareEnabled} onChange={(v) => togglePublic("share", v)} />
                  </div>
                  {shareInfo.shareEnabled && (
                    <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                      <input readOnly style={{ ...S.input, flex: 1, fontSize: 11.5 }} value={shareUrl} onFocus={(e) => e.target.select()} />
                      <button style={S.ghostBtn} onClick={() => copyText(shareUrl, "Share link")}>Copy</button>
                      <a href={shareUrl} target="_blank" rel="noreferrer" style={{ ...S.ghostBtn, textDecoration: "none", display: "inline-block" }}>Open</a>
                    </div>
                  )}
                </div>

                <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, marginTop: 12 }}>
                  <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>📊 Last 30 days</div>
                  {!shareStats ? (
                    <div style={{ fontSize: 12, color: "#64748b" }}>Loading…</div>
                  ) : shareStats.totals.messages_in === 0 ? (
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      No conversations yet. They'll show up here once people talk to your bot — on WhatsApp, the website widget or your share page.
                    </div>
                  ) : (<>
                    <div style={{ display: "flex", gap: 22, flexWrap: "wrap", fontSize: 11.5, color: "#64748b" }}>
                      <div><b style={{ fontSize: 19, color: "#0f172a" }}>{shareStats.totals.conversations}</b><br />conversations</div>
                      <div><b style={{ fontSize: 19, color: "#0f172a" }}>{shareStats.totals.messages_in}</b><br />messages received</div>
                      <div><b style={{ fontSize: 19, color: "#0f172a" }}>{shareStats.totals.messages_out}</b><br />replies sent</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 46, marginTop: 12 }}>
                      {shareStats.daily.map((d) => (
                        <div key={d.day} title={`${d.day}: ${d.messages} messages, ${d.conversations} conversations`}
                          style={{ flex: 1, minWidth: 3, background: "#25D366", borderRadius: 2, height: Math.max(3, Math.round(44 * d.messages / maxDaily)) }} />
                      ))}
                    </div>
                    {shareStats.channels.length > 0 && (
                      <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 8 }}>
                        {shareStats.channels.map((c) => `${c.channel}: ${c.messages}`).join(" · ")}
                      </div>
                    )}
                  </>)}
                </div>
              </>);
            })()}
          </div>
        </div>
      )}

      {/* ============ LIVE INBOX: real conversations + human takeover ============ */}
      {inboxOpen && (
        <div style={S.overlay} onClick={() => setInboxOpen(false)}>
          <div style={{ background: "#fff", borderRadius: 16, width: "min(880px, 96vw)", height: "min(640px, 90vh)", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                📥 Inbox — {botName}
                <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8", marginLeft: 10 }}>auto-refreshes</span>
              </div>
              <button style={S.miniBtn} onClick={() => setInboxOpen(false)}>✕ close</button>
            </div>
            <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
              {/* conversation list */}
              <div style={{
                width: isMobile ? "100%" : 290, flexShrink: 0, borderRight: "1px solid #e2e8f0", overflowY: "auto",
                display: isMobile && inboxSel ? "none" : "block",
              }}>
                {!inboxConvos ? (
                  <div style={{ padding: 24, fontSize: 12.5, color: "#64748b", textAlign: "center" }}>Loading…</div>
                ) : inboxConvos.length === 0 ? (
                  <div style={{ padding: 24, fontSize: 12.5, color: "#64748b", lineHeight: 1.6 }}>
                    No conversations yet. They appear here as soon as someone talks to your bot — on WhatsApp, the website widget or your share page.
                  </div>
                ) : inboxConvos.map((c) => (
                  <div key={c.key} onClick={() => openConvo(c.key)}
                    style={{
                      padding: "11px 14px", cursor: "pointer", borderBottom: "1px solid #f1f5f9",
                      background: inboxSel === c.key ? "#ecfdf5" : "transparent",
                    }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 12.5, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {CHANNEL_ICON[c.channel] || "💬"} {convoLabel(c.key)}
                      </span>
                      {c.agentMode && <span style={{ fontSize: 10, background: "#fef3c7", color: "#92400e", borderRadius: 999, padding: "1px 7px", fontWeight: 700 }}>🧑 you</span>}
                      <span style={{ fontSize: 10.5, color: "#94a3b8", flexShrink: 0 }}>{fmtTs(c.lastTs)}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.lastDirection === "in" ? "" : c.lastDirection === "agent" ? "🧑 " : "🤖 "}{c.lastBody}
                    </div>
                  </div>
                ))}
              </div>
              {/* thread */}
              <div style={{ flex: 1, minWidth: 0, display: isMobile && !inboxSel ? "none" : "flex", flexDirection: "column" }}>
                {!inboxSel ? (
                  <div style={{ margin: "auto", fontSize: 12.5, color: "#94a3b8", padding: 24, textAlign: "center", lineHeight: 1.6 }}>
                    Pick a conversation to read along.<br />Reply to take over from the bot — it goes quiet until you hand back.
                  </div>
                ) : (<>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 14px", borderBottom: "1px solid #e2e8f0", flexWrap: "wrap" }}>
                    {isMobile && <button style={S.miniBtn} onClick={() => { setInboxSel(null); setInboxThread(null); }}>← back</button>}
                    <span style={{ fontWeight: 700, fontSize: 12.5, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {convoLabel(inboxSel)}
                    </span>
                    <button style={{ ...S.miniBtn, background: "#f5f3ff", borderColor: "#ddd6fe", color: "#7c3aed", fontWeight: 700 }}
                      onClick={() => startReplay(inboxSel)}
                      title="Watch this conversation walk through your flowchart, block by block">
                      🎬 Replay on canvas
                    </button>
                    {inboxThread && (inboxThread.agentMode ? (<>
                      <span style={{ fontSize: 10.5, background: "#fef3c7", color: "#92400e", borderRadius: 999, padding: "2px 9px", fontWeight: 700 }}>🧑 you're replying — bot paused</span>
                      <button style={S.miniBtn} onClick={() => setTakeover(false)} title="The bot resumes from its Welcome block">🤖 Hand back to bot</button>
                    </>) : (<>
                      <span style={{ fontSize: 10.5, background: "#ecfdf5", color: "#065f46", borderRadius: 999, padding: "2px 9px", fontWeight: 700 }}>🤖 bot is replying</span>
                      <button style={S.miniBtn} onClick={() => setTakeover(true)}>🧑 Take over</button>
                    </>))}
                  </div>
                  <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, background: "#f8fafc" }}>
                    {!inboxThread ? (
                      <div style={{ margin: "auto", fontSize: 12, color: "#94a3b8" }}>Loading…</div>
                    ) : inboxThread.messages.map((m) => (
                      <div key={m.id} style={{ display: "flex", justifyContent: m.direction === "in" ? "flex-start" : "flex-end" }}>
                        <div title={fmtTs(m.ts)} style={{
                          maxWidth: "78%", padding: "7px 11px", borderRadius: 12, fontSize: 12.5, lineHeight: 1.5,
                          whiteSpace: "pre-wrap", wordBreak: "break-word",
                          background: m.direction === "in" ? "#ffffff" : m.direction === "agent" ? "#fef3c7" : "#d9fdd3",
                          border: "1px solid " + (m.direction === "in" ? "#e2e8f0" : m.direction === "agent" ? "#fde68a" : "#bbf7d0"),
                          borderTopLeftRadius: m.direction === "in" ? 4 : 12,
                          borderTopRightRadius: m.direction === "in" ? 12 : 4,
                        }}>
                          {m.direction === "out" && <span style={{ fontSize: 10, color: "#059669", fontWeight: 700 }}>🤖 bot · </span>}
                          {m.direction === "agent" && <span style={{ fontSize: 10, color: "#92400e", fontWeight: 700 }}>🧑 you · </span>}
                          {m.body}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, padding: "10px 14px", borderTop: "1px solid #e2e8f0" }}>
                    <input style={{ ...S.input, flex: 1, borderRadius: 20 }} value={inboxInput}
                      placeholder={inboxThread?.agentMode ? "Reply as yourself…" : "Type to take over and reply as yourself…"}
                      onChange={(e) => setInboxInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && sendAgentReply()} />
                    <button style={{ ...S.primaryBtn, borderRadius: 20, padding: "8px 16px", opacity: inboxInput.trim() ? 1 : 0.5 }}
                      disabled={!inboxInput.trim()} onClick={sendAgentReply}>➤</button>
                  </div>
                </>)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============ TIME MACHINE: draft vs real past conversations ============ */}
      {tmOpen && (
        <div style={S.overlay} onClick={() => setTmOpen(false)}>
          <div style={{ background: "#fff", borderRadius: 16, width: "min(620px, 94vw)", maxHeight: "86vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "15px 18px", borderBottom: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 22 }}>🕰</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>Time Machine</div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>
                  Your current canvas, tested against the bot's real past conversations — before you save.
                </div>
              </div>
              <button style={S.miniBtn} onClick={() => setTmOpen(false)}>✕ close</button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
              {tmBusy ? (
                <div style={{ padding: 40, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                  ⏳ Replaying real conversations through your draft…<br />
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Dry-run — nothing is sent, no API or email fires.</span>
                </div>
              ) : !tmReport ? null : tmReport.total === 0 ? (
                <div style={{ padding: 30, textAlign: "center", color: "#64748b", fontSize: 12.5, lineHeight: 1.7 }}>
                  No past conversations to test against yet.<br />
                  The Time Machine gets smarter with every real chat your bot has.
                </div>
              ) : (<>
                <div style={{
                  display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 12, marginBottom: 12,
                  background: tmReport.changed.length === 0 ? "#ecfdf5" : "#fffbeb",
                  border: `1px solid ${tmReport.changed.length === 0 ? "#34d399" : "#fcd34d"}`,
                }}>
                  <div style={{ fontSize: 26 }}>{tmReport.changed.length === 0 ? "✅" : "⚠️"}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: tmReport.changed.length === 0 ? "#065f46" : "#92400e", lineHeight: 1.5 }}>
                    {tmReport.same} of {tmReport.total} real conversation{tmReport.total === 1 ? "" : "s"} behave exactly the same on this draft.
                    {tmReport.changed.length > 0 && <> {tmReport.changed.length} would change{tmReport.changed.some((c) => c.stuckMore) ? " — some customers would get stuck" : ""}.</>}
                  </div>
                </div>
                {tmReport.changed.map((c, i) => (
                  <div key={i} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12, marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <span style={{ fontWeight: 800, fontSize: 12.5 }}>💬 {convoLabel(c.key)}</span>
                      <span style={{ fontSize: 10.5, color: "#94a3b8" }}>changes at message {c.firstDiff.turn} of {c.turns}</span>
                      {c.stuckMore && <span style={{ fontSize: 10, background: "#fef2f2", color: "#b91c1c", borderRadius: 999, padding: "2px 8px", fontWeight: 800 }}>⚠ gets stuck</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: "#475569", marginBottom: 6 }}>
                      Customer said: <b>“{c.firstDiff.customerSaid}”</b>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 8 }}>
                      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 10 }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#64748b", marginBottom: 4 }}>LIVE BOT REPLIED</div>
                        <div style={{ fontSize: 11.5, whiteSpace: "pre-wrap", color: "#334155" }}>{c.firstDiff.before}</div>
                      </div>
                      <div style={{ background: "#faf5ff", border: "1px solid #ddd6fe", borderRadius: 10, padding: 10 }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#7c3aed", marginBottom: 4 }}>YOUR DRAFT WOULD REPLY</div>
                        <div style={{ fontSize: 11.5, whiteSpace: "pre-wrap", color: "#334155" }}>{c.firstDiff.after}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </>)}
            </div>
            <div style={{ padding: "10px 18px", borderTop: "1px solid #e2e8f0", fontSize: 10.5, color: "#94a3b8" }}>
              Deterministic engine ⇒ identical input, identical output — any change you see is caused by your edit alone. Fully dry-run: no messages, APIs or emails fire.
            </div>
          </div>
        </div>
      )}

      {/* ============ FLOW DOCTOR: instant offline health check ============ */}
      {doctorOpen && doctorReport && (() => {
        const sevStyle = { error: { bg: "#fef2f2", bd: "#fca5a5", fg: "#b91c1c", icon: "🔴" }, warn: { bg: "#fffbeb", bd: "#fcd34d", fg: "#92400e", icon: "🟡" }, info: { bg: "#eff6ff", bd: "#93c5fd", fg: "#1d4ed8", icon: "🔵" } };
        const scoreColor = doctorReport.score >= 90 ? "#059669" : doctorReport.score >= 70 ? "#d97706" : "#dc2626";
        const order = { error: 0, warn: 1, info: 2 };
        const sorted = [...doctorReport.issues].sort((a, b) => order[a.severity] - order[b.severity]);
        return (
          <div style={S.overlay} onClick={() => setDoctorOpen(false)}>
            <div style={{ background: "#fff", borderRadius: 16, width: "min(560px, 94vw)", maxHeight: "86vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
              onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 18px", borderBottom: "1px solid #e2e8f0" }}>
                <div style={{
                  width: 52, height: 52, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 16, fontWeight: 800, color: scoreColor, border: `3px solid ${scoreColor}`, background: scoreColor + "12",
                }}>{doctorReport.score}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🩺 Flow Doctor</div>
                  <div style={{ fontSize: 11.5, color: "#64748b" }}>
                    {sorted.length === 0 ? "No issues found — this bot is ready to go live 🎉"
                      : `${sorted.filter((i) => i.severity === "error").length} error(s) · ${sorted.filter((i) => i.severity === "warn").length} warning(s) · ${sorted.filter((i) => i.severity === "info").length} tip(s)`}
                  </div>
                </div>
                <button style={S.miniBtn} onClick={() => setDoctorOpen(false)}>✕ close</button>
              </div>
              <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
                {sorted.length === 0 ? (
                  <div style={{ padding: 30, textAlign: "center", color: "#059669", fontSize: 13, fontWeight: 700 }}>
                    ✅ No dead ends, no unreachable blocks, nothing blank. Ship it.
                  </div>
                ) : sorted.map((iss, i) => {
                  const sv = sevStyle[iss.severity];
                  const n = iss.nodeId ? nodes.find((x) => x.id === iss.nodeId) : null;
                  return (
                    <div key={i} onClick={() => gotoDoctorIssue(iss.nodeId)}
                      style={{
                        display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", marginBottom: 8,
                        borderRadius: 10, background: sv.bg, border: `1px solid ${sv.bd}`, cursor: n ? "pointer" : "default",
                      }}>
                      <span style={{ fontSize: 13 }}>{sv.icon}</span>
                      <div style={{ flex: 1, fontSize: 12.5, color: sv.fg, lineHeight: 1.5 }}>
                        {iss.message}
                        {n && <div style={{ fontSize: 10.5, marginTop: 3, opacity: 0.75 }}>→ click to jump to this block</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ padding: "10px 18px", borderTop: "1px solid #e2e8f0", fontSize: 10.5, color: "#94a3b8" }}>
                Runs instantly on your current canvas — no save needed, nothing leaves your browser.
              </div>
            </div>
          </div>
        );
      })()}

      {/* ============ CHAOS TEST: 100 simulated messy customers ============ */}
      {chaosOpen && (
        <div style={S.overlay} onClick={() => setChaosOpen(false)}>
          <div style={{ background: "#fff", borderRadius: 16, width: "min(620px, 94vw)", maxHeight: "86vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            {chaosBusy || !chaosReport ? (<>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "15px 18px", borderBottom: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: 22 }}>🌪</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>Chaos Test</div>
                  <div style={{ fontSize: 11.5, color: "#64748b" }}>100 messy simulated customers vs your draft</div>
                </div>
                <button style={S.miniBtn} onClick={() => setChaosOpen(false)}>✕ close</button>
              </div>
              <div style={{ padding: 40, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                🌪 Unleashing 100 messy customers on your draft…<br />
                <span style={{ fontSize: 11, color: "#94a3b8" }}>typos · emoji · blank messages · wrong numbers · out-of-range choices — all dry-run, nothing real is sent</span>
              </div>
            </>) : (() => {
              const r = chaosReport;
              const scoreColor = r.score >= 90 ? "#059669" : r.score >= 70 ? "#d97706" : "#dc2626";
              const allClear = !r.weakSpots.length && !r.faqSpots.length && !r.loops;
              return (<>
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 18px", borderBottom: "1px solid #e2e8f0" }}>
                  <div style={{
                    width: 52, height: 52, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 16, fontWeight: 800, color: scoreColor, border: `3px solid ${scoreColor}`, background: scoreColor + "12",
                  }}>{r.score}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>🌪 Chaos Test — resilience</div>
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                      {r.clean} of {r.customers} messy customers got through without getting stuck · {r.turns} messages sent, {r.rejections} rejected
                    </div>
                  </div>
                  <button style={S.miniBtn} onClick={() => setChaosOpen(false)}>✕ close</button>
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
                  {allClear && (
                    <div style={{ padding: 30, textAlign: "center", color: "#059669", fontSize: 13, fontWeight: 700, lineHeight: 1.7 }}>
                      💪 Typos, emoji, blanks, wrong numbers — nobody got stuck.<br />This flow can take a beating. Ship it.
                    </div>
                  )}
                  {r.loops > 0 && (
                    <div style={{ padding: "10px 12px", marginBottom: 8, borderRadius: 10, background: "#fef2f2", border: "1px solid #fca5a5", fontSize: 12.5, color: "#b91c1c", lineHeight: 1.5 }}>
                      🌀 {r.loops} message{r.loops === 1 ? "" : "s"} triggered a burst of 40+ replies — some blocks likely form a loop with no question in between. Check wires that point backwards.
                    </div>
                  )}
                  {r.weakSpots.map((w) => {
                    const n = nodes.find((x) => x.id === w.nodeId);
                    return (
                      <div key={w.nodeId} onClick={() => gotoChaosIssue(w.nodeId)}
                        style={{ padding: "10px 12px", marginBottom: 8, borderRadius: 10, background: "#fef2f2", border: "1px solid #fca5a5", cursor: n ? "pointer" : "default" }}>
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: "#b91c1c" }}>
                          🚧 {n ? typeInfo(n).label : "A block"} — {w.stuckCustomers} customer{w.stuckCustomers === 1 ? "" : "s"} got stuck here
                        </div>
                        <div style={{ fontSize: 11, color: "#991b1b", marginTop: 2 }}>
                          rejected {w.rejections} of {w.attempts} messy inputs · worst: {w.worstStreak} misses in a row
                        </div>
                        {w.sample && (
                          <div style={{ fontSize: 11, color: "#7f1d1d", marginTop: 6, background: "#fff", border: "1px solid #fecaca", borderRadius: 8, padding: 8, lineHeight: 1.5 }}>
                            customer sent: <b>“{w.sample.sent}”</b><br />
                            bot replied: <span style={{ whiteSpace: "pre-wrap" }}>“{w.sample.reply}”</span>
                          </div>
                        )}
                        {n && <div style={{ fontSize: 10.5, marginTop: 4, color: "#b91c1c", opacity: 0.75 }}>→ click to jump to this block</div>}
                      </div>
                    );
                  })}
                  {r.faqSpots.map((f) => {
                    const n = nodes.find((x) => x.id === f.nodeId);
                    return (
                      <div key={f.nodeId} onClick={() => gotoChaosIssue(f.nodeId)}
                        style={{ padding: "10px 12px", marginBottom: 8, borderRadius: 10, background: "#eff6ff", border: "1px solid #93c5fd", fontSize: 12.5, color: "#1d4ed8", cursor: n ? "pointer" : "default", lineHeight: 1.5 }}>
                        💬 {n ? typeInfo(n).label : "FAQ"} answered only {f.asked - f.missed} of {f.asked} chaos questions — add more keywords so fewer real questions fall through.
                      </div>
                    );
                  })}
                  {r.deadEnds > 0 && (
                    <div style={{ padding: "10px 12px", marginBottom: 8, borderRadius: 10, background: "#fffbeb", border: "1px solid #fcd34d", fontSize: 12.5, color: "#92400e", lineHeight: 1.5 }}>
                      🕳 {r.deadEnds} time{r.deadEnds === 1 ? "" : "s"} the conversation fell off an unwired branch mid-chat (the bot papered over it with a generic “that's all for now”). Run 🩺 Flow Doctor to find the loose ports.
                    </div>
                  )}
                </div>
                <div style={{ padding: "10px 18px", borderTop: "1px solid #e2e8f0", fontSize: 10.5, color: "#94a3b8" }}>
                  Seeded &amp; fully dry-run — the same canvas always gets the same chaos, and nothing real is sent (APIs, emails and AI are stubbed). No save needed.
                </div>
              </>);
            })()}
          </div>
        </div>
      )}

      {/* ============ BROADCAST: one message to every past WhatsApp contact ============ */}
      {bcOpen && (
        <div style={S.overlay} onClick={() => setBcOpen(false)}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 20, width: "min(580px, 94vw)", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>📢 Broadcast — {botName}</div>
              <button style={S.miniBtn} onClick={() => setBcOpen(false)}>✕ close</button>
            </div>
            {!bcInfo ? (
              <div style={{ padding: 30, textAlign: "center", color: "#64748b", fontSize: 13 }}>Loading…</div>
            ) : (<>
              {!bcInfo.active ? (
                <div style={{ fontSize: 12.5, color: "#64748b", lineHeight: 1.6, border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, marginTop: 10 }}>
                  Broadcasts push a message to everyone who has chatted with your bot on WhatsApp.
                  Activate your bot on a provider first (tab <b>3 · Activate &amp; test</b>) — website-widget visitors can't receive pushed messages.
                </div>
              ) : (<>
                <div style={{ fontSize: 12.5, color: "#334155", margin: "10px 0 8px" }}>
                  Reachable contacts on <b>{bcInfo.channel}</b>: <b style={{ fontSize: 15 }}>{bcInfo.contacts}</b>
                  <span style={{ color: "#94a3b8" }}> — everyone who messaged your bot on this provider (max 500 per send)</span>
                </div>
                <textarea style={{ ...S.textarea, width: "100%" }} rows={4} value={bcMsg} maxLength={1500}
                  placeholder="Your announcement, offer or update — e.g. 🎉 Weekend sale: 20% off everything with code SAVE20"
                  onChange={(e) => setBcMsg(e.target.value)} />
                <div style={{ fontSize: 11, color: "#94a3b8", margin: "6px 0 10px", lineHeight: 1.5 }}>
                  ⚠️ WhatsApp providers deliver freeform messages reliably only to people active in the last 24 h — older contacts may silently not receive it (Meta requires pre-approved templates for those).
                </div>
                <button style={{ ...S.primaryBtn, width: "100%", opacity: bcBusy || !bcMsg.trim() || !bcInfo.contacts ? 0.5 : 1 }}
                  disabled={bcBusy || !bcMsg.trim() || !bcInfo.contacts} onClick={sendBroadcast}>
                  📢 Send to {bcInfo.contacts} contact{bcInfo.contacts === 1 ? "" : "s"}
                </button>
              </>)}
              {bcInfo.broadcasts.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>Past broadcasts</div>
                  {bcInfo.broadcasts.map((b) => (
                    <div key={b.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "9px 12px", marginBottom: 6, fontSize: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{
                          fontSize: 10, fontWeight: 800, borderRadius: 999, padding: "1px 8px",
                          background: { queued: "#fef3c7", sending: "#dbeafe", done: "#dcfce7", failed: "#fee2e2" }[b.status] || "#e2e8f0",
                          color: { queued: "#92400e", sending: "#1d4ed8", done: "#065f46", failed: "#b91c1c" }[b.status] || "#334155",
                        }}>{b.status}</span>
                        <span style={{ color: "#94a3b8", fontSize: 10.5 }}>{fmtTs(b.created_at)}</span>
                        <span style={{ marginLeft: "auto", color: "#64748b", fontSize: 11 }}>
                          {b.status === "queued" ? `${b.total} queued` : `${b.sent_count}/${b.total} sent${b.fail_count ? ` · ${b.fail_count} failed` : ""}`}
                        </span>
                      </div>
                      <div style={{ color: "#334155", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.message}</div>
                      {(b.status === "failed" || b.fail_count > 0) && (
                        <div style={{ marginTop: 6, padding: "6px 9px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 11.5, lineHeight: 1.45 }}>
                          {b.last_error && <div style={{ wordBreak: "break-word" }}>Error: {b.last_error}</div>}
                          <div style={{ fontWeight: 700 }}>
                            Contact <a href="tel:+919949269933" style={{ color: "inherit" }}>+91 9949269933</a> for fix
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>)}
          </div>
        </div>
      )}

      {/* ============ DATA TABLE: collected variables per phone number ============ */}
      {dataOpen && (
        <div style={S.overlay} onClick={() => setDataOpen(false)}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 20, width: "min(1000px, 96vw)", maxHeight: "90vh", overflowY: "auto", boxShadow: "0 24px 80px rgba(15,23,42,.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                🗂️ Data — {dataMode === "shared" ? (dataInfo?.botName || "shared bot") : botName}
                <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8", marginLeft: 10 }}>
                  {dataMode === "shared" ? "read-only · auto-refreshes" : "auto-refreshes"}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button style={{ ...S.miniBtn, opacity: dataInfo?.rows?.length ? 1 : 0.5 }} disabled={!dataInfo?.rows?.length}
                  title="Download this table as a CSV file"
                  onClick={() => exportDataCsv(dataInfo.columns || [], dataInfo.rows || [], dataMode === "shared" ? dataInfo?.botName : botName)}>
                  ⬇ Export CSV
                </button>
                <button style={S.miniBtn} onClick={() => setDataOpen(false)}>✕ close</button>
              </div>
            </div>

            {dataMode === "own" && dataInfo && (
              <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12, margin: "10px 0 12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>🔗 Shareable link (login required)</div>
                    <div style={{ fontSize: 11.5, color: "#64748b", lineHeight: 1.5 }}>
                      Anyone with this link can view this table read-only, but must log in to FlowBot first.
                      It shows customers' phone numbers and details — share it only with people you trust.
                    </div>
                  </div>
                  <Toggle on={!!dataInfo.shareKey} onChange={(v) => changeDataShare({ enabled: v })} />
                </div>
                {dataInfo.shareKey && (() => {
                  const link = `${window.location.origin}/app?data=${dataInfo.shareKey}`;
                  return (
                    <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                      <input readOnly style={{ ...S.input, flex: 1, fontSize: 11.5 }} value={link} onFocus={(e) => e.target.select()} />
                      <button style={S.ghostBtn} onClick={() => copyText(link, "Data link")}>Copy</button>
                      <button style={S.ghostBtn} title="Make a new link — the old one stops working"
                        onClick={() => { if (window.confirm("Make a new link? The old link will stop working.")) changeDataShare({ enabled: true, regenerate: true }); }}>
                        New link
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {dataInfo?.dataLimit === 4 && (
              <div style={{ fontSize: 12, color: "#64748b", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 10px", margin: "10px 0" }}>
                Free plan: showing the 4 most recently updated records. Upgrade for full data history.
              </div>
            )}
            {!dataInfo ? (
              <div style={{ padding: 30, textAlign: "center", color: "#64748b", fontSize: 13 }}>Loading…</div>
            ) : (
              <DataTable columns={dataInfo.columns || []} rows={dataInfo.rows || []} />
            )}
          </div>
        </div>
      )}

      {/* ============ AUTH MODAL: only when an action needs an account ============ */}
      {authOpen && (
        <AuthPage modal onAuth={handleAuthed}
          onClose={() => { setAuthOpen(false); pendingAuth.current = null; }} />
      )}

      {/* ============ BLOCK LAB: design your own feature block ============ */}
      {blockLab && (
        <div style={S.overlay} onClick={() => setBlockLab(null)}>
          <div style={S.labCard} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>🧪 Block Lab — {blockLab.id ? "edit block" : "invent a new block"}</div>
              <button style={S.miniBtn} onClick={() => setBlockLab(null)}>✕ close</button>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
              Chain simple steps into any feature you can imagine. It becomes a reusable block in your palette
              and runs everywhere — simulator, live WhatsApp, exported code. Use {"{variables}"} anywhere.
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <Field label="Icon (emoji)">
                <input style={{ ...S.input, width: 64, textAlign: "center" }} value={blockLab.icon}
                  onChange={(e) => setBlockLab({ ...blockLab, icon: e.target.value.slice(0, 4) })} />
              </Field>
              <div style={{ flex: 1 }}>
                <Field label="Block name">
                  <input style={S.input} value={blockLab.name}
                    onChange={(e) => setBlockLab({ ...blockLab, name: e.target.value })} />
                </Field>
              </div>
            </div>
            <Field label="Short description (shows in the palette)">
              <input style={S.input} value={blockLab.descr} placeholder="e.g. 3-question quiz that saves a score"
                onChange={(e) => setBlockLab({ ...blockLab, descr: e.target.value })} />
            </Field>
            <Field label="Color">
              <div style={{ display: "flex", gap: 6 }}>
                {["#9BE8C0", "#F5B841", "#4EA8DE", "#B983FF", "#ef4444", "#34D399", "#F472B6", "#67E8F9"].map((c) => (
                  <button key={c} onClick={() => setBlockLab({ ...blockLab, color: c })}
                    style={{ width: 26, height: 26, borderRadius: 8, background: c, cursor: "pointer", border: blockLab.color === c ? "2.5px solid #0f172a" : "2.5px solid transparent" }} />
                ))}
              </div>
            </Field>
            <Field label="Steps (run top to bottom)">
              <StepsEditor steps={blockLab.steps} onChange={(steps) => setBlockLab({ ...blockLab, steps })} />
            </Field>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
              <button style={S.ghostBtn} onClick={() => setBlockLab(null)}>Cancel</button>
              <button style={S.primaryBtn} onClick={saveBlockLab}>💾 Save block</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ TAB 1: DESIGN ============ */}
      {tab === 0 && (
        <div style={S.designWrap}>
          {isMobile && showPalette && <div style={S.drawerBackdrop} onClick={() => setShowPalette(false)} />}
          <div data-tour="palette" style={isMobile ? { ...S.palette, ...S.paletteDrawer, ...(showPalette ? {} : { display: "none" }) } : S.palette}>
            {isMobile && (
              <button style={{ ...S.ghostBtn, width: "100%", marginBottom: 10 }} onClick={() => setShowPalette(false)}>✕ Close blocks</button>
            )}
            <div style={S.paneTitle}>{BLOCK_CATEGORIES.find((category) => category.id === activeBlockCategory)?.icon} {BLOCK_CATEGORIES.find((category) => category.id === activeBlockCategory)?.label} blocks</div>
            {activeBlockCategory === "integrations" && <ShopifyIntegration hasPremiumAccess={hasPremiumAccess} />}
            {activeBlockCategory === "custom" ? (
              <>
                <button style={{ ...S.addBtn, marginBottom: 8 }} onClick={() => setBlockLab({ name: "My block", icon: "🧪", color: "#9BE8C0", descr: "", steps: [stepDefaults.say()] })}>
                  ＋ Create your own block
                </button>
                {customBlocks.map((b) => (
                  <div key={b.id} style={{ ...S.paletteItem, position: "relative", paddingRight: 30 }}>
                    <span style={{ fontSize: 18, cursor: "pointer" }} onClick={() => { addCustomNode(b); if (isMobile) setShowPalette(false); }}>{b.icon}</span>
                    <span style={{ cursor: "pointer", flex: 1 }} onClick={() => { addCustomNode(b); if (isMobile) setShowPalette(false); }}>
                      <span style={{ display: "block", fontWeight: 700, fontSize: 13, color: shade(b.color) }}>{b.name}</span>
                      <span style={{ display: "block", fontSize: 11, color: "#64748b", lineHeight: 1.35 }}>{b.descr || `${(b.steps || []).length} step${(b.steps || []).length === 1 ? "" : "s"} · tap to add`}</span>
                    </span>
                    <button title="Edit block" style={{ ...S.miniBtn, position: "absolute", right: 4, top: 6, padding: "2px 5px" }} onClick={(e) => { e.stopPropagation(); setBlockLab({ ...b, steps: JSON.parse(JSON.stringify(b.steps || [])) }); }}>✎</button>
                    <button title="Delete block" style={{ ...S.miniBtn, position: "absolute", right: 4, top: 30, padding: "2px 5px", color: "#ef4444" }} onClick={async (e) => { e.stopPropagation(); await api.deleteBlock(b.id).catch(() => {}); refreshBlocks(); }}>✕</button>
                  </div>
                ))}
                {!customBlocks.length && <div style={{ fontSize: 11, color: "#94a3b8" }}>Create reusable blocks from simple steps. Your custom blocks will appear here.</div>}
              </>
            ) : (
              BLOCK_CATEGORIES.find((category) => category.id === activeBlockCategory)?.blocks.filter((key) => NODE_TYPES[key]).map((key) => {
                const t = NODE_TYPES[key];
                return <button key={key} onClick={() => { const added = addNode(key); if (added && isMobile) setShowPalette(false); }} style={{ ...S.paletteItem, ...(isPremiumBlock(key) && !hasPremiumAccess ? { borderColor: "#fbbf24", background: "#fffbeb" } : {}) }}>
                  <span style={{ fontSize: 18 }}>{t.icon}</span>
                  <span style={{ flex: 1 }}><span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 13, color: shade(t.color) }}>{t.label}{isPremiumBlock(key) && <span style={{ color: "#a16207", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" }}>⭐ Premium</span>}</span><span style={{ display: "block", fontSize: 11, color: "#64748b", lineHeight: 1.35 }}>{t.desc}</span></span>
                </button>;
              })
            )}
            <div style={S.tipBox}>
              💡 Drag blocks by their header · to wire, <b>drag from a right dot onto any block</b> (or click the dot, then click the target) · click a wire to delete it · <b>Esc</b> cancels · <b>Delete</b> removes the selected block.
            </div>
          </div>

          <div ref={canvasRef} data-tour="canvas" style={{ ...S.canvas, cursor: connecting ? "crosshair" : "default" }}
            onClick={() => {
              if (suppressCanvasClick.current) { suppressCanvasClick.current = false; return; }
              setSel(null); setConnecting(null);
            }}>
            <svg style={S.svg}
              width={Math.max(2400, ...nodes.map((n) => n.x + NODE_W + 400))}
              height={Math.max(1600, ...nodes.map((n) => n.y + nodeH(n) + 400))}>
              {edges.map((e) => {
                const a = nodes.find((n) => n.id === e.from);
                const b = nodes.find((n) => n.id === e.to);
                if (!a || !b || e.fromPort >= outputCount(a)) return null;
                const pa = outPortPos(a, e.fromPort);
                const d = bez(pa, inPortPos(b));
                const hot = hoveredEdge === e.id;
                const label = outputCount(a) > 1 ? portLabel(a, e.fromPort) : "";
                return (
                  <g key={e.id}>
                    <path d={d} stroke={hot ? "#ef4444" : "#059669"} strokeWidth={hot ? 3 : 2.5}
                      strokeDasharray="7 5" fill="none" style={{ pointerEvents: "none" }}>
                      <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1s" repeatCount="indefinite" />
                    </path>
                    {label && (
                      <text x={pa.x + 12} y={pa.y - 7} fill={hot ? "#ef4444" : "#64748b"} fontSize="10" fontWeight="700" style={{ pointerEvents: "none", userSelect: "none" }}>
                        {label.length > 18 ? label.slice(0, 18) + "…" : label}
                      </text>
                    )}
                    {/* wide invisible hit area so wires are easy to hover + click-delete */}
                    <path d={d} stroke="transparent" strokeWidth="14" fill="none"
                      style={{ cursor: "pointer", pointerEvents: "stroke" }}
                      onMouseEnter={() => setHoveredEdge(e.id)} onMouseLeave={() => setHoveredEdge(null)}
                      onClick={(ev) => { ev.stopPropagation(); setEdges((es) => es.filter((x) => x.id !== e.id)); setHoveredEdge(null); markDirty(); }}>
                      <title>Click to delete this connection</title>
                    </path>
                  </g>
                );
              })}
              {connecting && (
                <path d={bez(outPortPos(nodes.find((n) => n.id === connecting.from), connecting.port), { x: connecting.x, y: connecting.y })}
                  stroke="#0f766e" strokeWidth="2" strokeDasharray="4 4" fill="none" style={{ pointerEvents: "none" }} />
              )}
            </svg>

            {nodes.map((n) => {
              const t = typeInfo(n);
              const selected = sel === n.id;
              const isConnectTarget = connecting && connecting.from !== n.id && n.type !== "welcome";
              // heatmap: tint each block by how much real traffic reaches it
              const heat = funnel && !replay ? (() => {
                const sess = funnel.nodes[n.id]?.sessions || 0;
                const pct = funnel.totalSessions ? sess / funnel.totalSessions : 0;
                return { sess, pct, color: sess ? `hsl(${Math.round(140 * pct)}, 72%, 40%)` : null };
              })() : null;
              // replay: current block glows, visited stay tinted, the rest dim out
              const rp = replay ? {
                current: replay.trail[replay.idx]?.node === n.id,
                visited: replay.trail.slice(0, replay.idx + 1).some((s) => s.node === n.id),
              } : null;
              return (
                <div key={n.id} data-node-id={n.id}
                  style={{
                    ...S.node, left: n.x, top: n.y, height: nodeH(n),
                    borderColor: rp ? (rp.current ? "#7c3aed" : rp.visited ? "#c4b5fd" : "#e2e8f0")
                      : isConnectTarget ? "#0f766e" : selected ? t.color : heat?.color || "#e2e8f0",
                    borderStyle: heat && !heat.sess ? "dashed" : "solid",
                    opacity: rp && !rp.visited && !rp.current ? 0.35 : heat && !heat.sess ? 0.7 : 1,
                    boxShadow: rp?.current ? "0 0 0 4px #7c3aed44, 0 14px 34px rgba(124,58,237,.35)"
                      : selected ? `0 0 0 2px ${t.color}55, 0 10px 24px rgba(15,23,42,.18)`
                      : heat?.color ? `0 0 0 2px ${heat.color}33, 0 8px 20px rgba(15,23,42,.08)`
                      : "0 8px 20px rgba(15,23,42,.08)",
                    transition: "opacity .3s ease, border-color .3s ease, box-shadow .3s ease",
                    zIndex: rp?.current ? 4 : undefined,
                    cursor: isConnectTarget ? "crosshair" : undefined,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (connecting) { connectTo(n.id); return; }
                    setSel(n.id);
                  }}>
                  <div style={{ ...S.nodeHeader, background: t.color + "30", color: shade(t.color) }} onPointerDown={(e) => { if (!connecting) startDrag(e, n); }}>
                    <span>{t.icon} {t.label}</span>
                    {n.type === "welcome" && <span style={S.entryBadge}>ENTRY</span>}
                  </div>
                  <div style={S.nodeBody}>
                    <Trunc text={nodeSummary(n)} />
                    {menuLikeTypes.has(n.type) && (n.config.options || []).map((o, i) => (
                      <div key={i} style={S.menuRow}>{i + 1}. {o.length > 20 ? o.slice(0, 20) + "…" : o}</div>
                    ))}
                    {n.type === "csat" && [1, 2, 3, 4, 5].map((o, i) => (
                      <div key={i} style={S.menuRow}>{o}. rating branch</div>
                    ))}
                    {branchLabels[n.type] && !menuLikeTypes.has(n.type) && n.type !== "csat" && branchLabels[n.type].map((o, i) => (
                      <div key={i} style={S.menuRow}>{i + 1}. {o}</div>
                    ))}
                    {n.type === "collect" && <span style={S.chip}>saves → {"{" + n.config.field + "}"}</span>}
                    {n.type === "catalog" && (n.config.items || []).map((o, i) => (
                      <div key={i} style={S.menuRow}>{i + 1}. {(o.name || "Item").length > 20 ? o.name.slice(0, 20) + "…" : o.name}</div>
                    ))}
                    {n.type === "custom" && customSteps(n).slice(0, 8).map((s, i) => (
                      <div key={i} style={S.menuRow}>{STEP_KINDS[s.kind]?.icon} {stepSummary(s).length > 22 ? stepSummary(s).slice(0, 22) + "…" : stepSummary(s)}</div>
                    ))}
                  </div>
                  {n.type !== "welcome" && (
                    <div style={{
                      ...S.port, left: -7, top: 11,
                      background: isConnectTarget ? "#0f766e" : "#94a3b8",
                      boxShadow: isConnectTarget ? "0 0 0 4px #0f766e33" : "none",
                      transform: isConnectTarget ? "scale(1.3)" : "none",
                    }}
                      onClick={(e) => { e.stopPropagation(); connectTo(n.id); }} title="input — drop or click a wire here" />
                  )}
                  {Array.from({ length: outputCount(n) }).map((_, i) => (
                    <div key={i}
                      style={{
                        ...S.port, right: -7, top: outPortPos(n, i).y - n.y - 7, background: t.color,
                        boxShadow: connecting?.from === n.id && connecting?.port === i ? `0 0 0 4px ${t.color}55` : "none",
                      }}
                      onPointerDown={(e) => startConnect(e, n, i)}
                      title={outputCount(n) > 1 ? `drag to connect · ${portLabel(n, i)}` : "drag to connect"} />
                  ))}
                  {funnel && !replay && (() => {
                    const st = funnel.nodes[n.id];
                    const sess = st ? st.sessions : 0;
                    const pct = funnel.totalSessions ? Math.round((100 * sess) / funnel.totalSessions) : 0;
                    return (
                      <div title={`${sess} conversation${sess === 1 ? "" : "s"} (${pct}% of all) reached this block in the last 30 days${st ? ` · ${st.visits} total visits` : ""}`}
                        style={{
                          position: "absolute", top: -11, right: -9, minWidth: 22, textAlign: "center",
                          padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 800,
                          color: sess ? "#ffffff" : "#64748b",
                          background: sess ? `hsl(${Math.round(140 * (funnel.totalSessions ? sess / funnel.totalSessions : 0))}, 72%, 40%)` : "#e2e8f0",
                          border: "1.5px solid #ffffff", boxShadow: "0 2px 6px rgba(15,23,42,.2)", zIndex: 3,
                        }}>
                        👤{sess} · {pct}%
                      </div>
                    );
                  })()}
                  {rp?.current && (
                    <div style={{
                      position: "absolute", top: -11, left: "50%", transform: "translateX(-50%)",
                      padding: "2px 10px", borderRadius: 999, fontSize: 10.5, fontWeight: 800,
                      color: "#ffffff", background: "linear-gradient(135deg,#7c3aed,#a855f7)",
                      border: "1.5px solid #ffffff", boxShadow: "0 2px 8px rgba(124,58,237,.4)", zIndex: 5, whiteSpace: "nowrap",
                    }}>
                      ▶ step {replay.idx + 1}
                    </div>
                  )}
                </div>
              );
            })}
            {!hasWelcome && <div style={S.warnFloat}>⚠️ Add a Welcome block — it's the bot's entry point.</div>}
            {isMobile && (
              <button style={S.fab} onClick={() => setShowPalette(true)}>🧱 Blocks</button>
            )}
            {replay && (() => {
              const curNode = nodes.find((x) => x.id === replay.trail[replay.idx]?.node);
              const rb = { border: "none", background: "rgba(255,255,255,.16)", color: "#ffffff", borderRadius: 999, width: 28, height: 28, cursor: "pointer", fontSize: 12, fontFamily: "inherit" };
              return (
                <div style={{
                  position: "fixed", bottom: 18, left: "50%", transform: "translateX(-50%)", zIndex: 55,
                  display: "flex", alignItems: "center", gap: 8, padding: "9px 16px", borderRadius: 999,
                  background: "linear-gradient(135deg,#1e1b4b,#312e81)", color: "#ffffff",
                  boxShadow: "0 14px 44px rgba(30,27,75,.5)", maxWidth: "92vw",
                }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>🎬 Replay</span>
                  <button style={rb} title="previous step"
                    onClick={() => setReplay((r) => ({ ...r, idx: Math.max(0, r.idx - 1), playing: false }))}>⏮</button>
                  <button style={{ ...rb, background: "rgba(255,255,255,.28)" }} title={replay.playing ? "pause" : "play"}
                    onClick={() => setReplay((r) => ({ ...r, playing: !r.playing, idx: !r.playing && r.idx >= r.trail.length - 1 ? 0 : r.idx }))}>
                    {replay.playing ? "⏸" : "▶"}
                  </button>
                  <button style={rb} title="next step"
                    onClick={() => setReplay((r) => ({ ...r, idx: Math.min(r.trail.length - 1, r.idx + 1), playing: false }))}>⏭</button>
                  <span style={{ fontSize: 11.5, opacity: 0.9, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {replay.idx + 1}/{replay.trail.length} · {curNode ? `${typeInfo(curNode).icon} ${typeInfo(curNode).label}` : "…"}
                  </span>
                  <button style={rb} title="close replay" onClick={() => setReplay(null)}>✕</button>
                </div>
              );
            })()}
          </div>

          <div data-tour="inspector" style={isMobile ? { ...S.inspector, ...S.inspectorSheet, ...(selNode ? {} : { display: "none" }) } : S.inspector}>
            {isMobile && selNode && (
              <button style={{ ...S.ghostBtn, width: "100%", marginBottom: 10 }} onClick={() => setSel(null)}>✓ Done</button>
            )}
            <div style={S.paneTitle}>Block settings</div>
            {!selNode && <div style={{ fontSize: 12, color: "#94a3b8" }}>Select a block on the canvas to edit its text and behavior.</div>}
            {selNode && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: shade(typeInfo(selNode).color), marginBottom: 10 }}>
                  {typeInfo(selNode).icon} {typeInfo(selNode).label}
                </div>

                {selNode.type === "custom" && (<>
                  <Field label="Block name">
                    <input style={S.input} value={selNode.config.label || ""}
                      onChange={(e) => updateConfig(selNode.id, { label: e.target.value })} />
                  </Field>
                  <Field label="Steps (run in order)">
                    <StepsEditor steps={customSteps(selNode)} onChange={(steps) => updateConfig(selNode.id, { steps })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    A Choices step must be last — each choice becomes an output dot. Edits here change only this copy, not your saved block.
                  </div>
                </>)}

                {(selNode.type === "welcome" || selNode.type === "goodbye") && (
                  <Field label="Message">
                    <textarea style={S.textarea} rows={4} value={selNode.config.message}
                      onChange={(e) => updateConfig(selNode.id, { message: e.target.value })} />
                  </Field>
                )}

                {selNode.type === "human_handoff_resolver" && (<>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginBottom: 12, padding: 10, background: "#fff7ed", borderRadius: 8 }}>
                    On handover, FlowBot pauses this customer’s bot and sends the resolver a WhatsApp ticket notification. To resolve, the resolver sends <b>#TICKET_ID</b> (for example <b>#12345</b>) to this bot’s WhatsApp number. The command is private, is not passed to the flow engine, and gets no bot reply. Only this configured resolver can resolve tickets created by this block.
                  </div>
                  <Field label="Resolver Name"><input style={S.input} value={selNode.config.resolverName || ""} onChange={(e) => updateConfig(selNode.id, { resolverName: e.target.value })} /></Field>
                  <Field label="Country Code"><input style={S.input} placeholder="+91" value={selNode.config.countryCode || "+91"} onChange={(e) => updateConfig(selNode.id, { countryCode: e.target.value.replace(/[^+\d]/g, "") })} /></Field>
                  <Field label="Resolver WhatsApp Number"><input style={S.input} placeholder="9876543210" value={selNode.config.phone || ""} onChange={(e) => updateConfig(selNode.id, { phone: e.target.value.replace(/\D/g, "") })} /></Field>
                  <Field label="Customer Handover Message"><textarea style={S.textarea} rows={3} value={selNode.config.message || ""} onChange={(e) => updateConfig(selNode.id, { message: e.target.value })} /></Field>
                </>)}

                {selNode.type === "collect" && (<>
                  <Field label="Question to ask">
                    <textarea style={S.textarea} rows={3} value={selNode.config.question}
                      onChange={(e) => updateConfig(selNode.id, { question: e.target.value })} />
                  </Field>
                  <Field label="Save reply as variable">
                    <input style={S.input} value={selNode.config.field}
                      onChange={(e) => updateConfig(selNode.id, { field: e.target.value.replace(/\W/g, "") })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>Use later as {"{" + selNode.config.field + "}"} in a Goodbye block.</div>
                </>)}

                {menuLikeTypes.has(selNode.type) && (<>
                  <Field label="Prompt">
                    <textarea style={S.textarea} rows={2} value={selNode.config.prompt}
                      onChange={(e) => updateConfig(selNode.id, { prompt: e.target.value })} />
                  </Field>
                  <Field label="Options (each gets its own output dot)">
                    {(selNode.config.options || []).map((o, i) => (
                      <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                        <input style={{ ...S.input, flex: 1 }} value={o}
                          onChange={(e) => {
                            const options = [...selNode.config.options];
                            options[i] = e.target.value;
                            updateConfig(selNode.id, { options });
                          }} />
                        <button style={S.miniBtn} title="Remove option" onClick={() => removeOption(selNode, i)}>✕</button>
                      </div>
                    ))}
                    {(selNode.config.options || []).length < 6 && (
                      <button style={S.addBtn} onClick={() => updateConfig(selNode.id, { options: [...(selNode.config.options || []), "New option"] })}>+ Add option</button>
                    )}
                  </Field>
                  {selNode.type === "clickable_menu" && (<>
                    <Field label="Twilio Quick Reply Content SID (optional)">
                      <input style={S.input} placeholder="HXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                        value={selNode.config.twilioContentSid || ""}
                        onChange={(e) => updateConfig(selNode.id, { twilioContentSid: e.target.value.trim() })} />
                    </Field>
                    <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5, marginTop: -5, marginBottom: 10 }}>
                      Twilio only: create and approve a WhatsApp Quick Reply Content Template with the same button labels in the same order. Use {"{{1}}"} in the template body for this block's prompt. Leave blank for numbered-text fallback.
                    </div>
                  </>)}
                </>)}

                {(selNode.type === "store_catalog" || selNode.type === "cart") && (
                  <MiniStoreEditors
                    type={selNode.type}
                    config={selNode.config}
                    onChange={(patch) => updateConfig(selNode.id, patch)}
                  />
                )}

                {selNode.type === "global_variables" && (<>
                  <Field label="Variables">
                    {(selNode.config.variables || []).map((variable, i) => (
                      <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 105px 1fr auto", gap: 6, alignItems: "center", marginBottom: 8 }}>
                        <input style={S.input} value={variable.name || ""} placeholder="Variable name"
                          onChange={(e) => {
                            const variables = [...(selNode.config.variables || [])];
                            variables[i] = { ...variables[i], name: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") };
                            updateConfig(selNode.id, { variables });
                          }} />
                        <select style={S.input} value={variable.type || "alphabet"}
                          onChange={(e) => {
                            const variables = [...(selNode.config.variables || [])];
                            variables[i] = { ...variables[i], type: e.target.value, value: e.target.value === "integer" ? 0 : "" };
                            updateConfig(selNode.id, { variables });
                          }}>
                          <option value="alphabet">Alphabet</option>
                          <option value="integer">Integer</option>
                        </select>
                        <input style={S.input} type={variable.type === "integer" ? "number" : "text"} step="1"
                          value={variable.value ?? ""} placeholder="Value"
                          onChange={(e) => {
                            const variables = [...(selNode.config.variables || [])];
                            variables[i] = { ...variables[i], value: variable.type === "integer" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value };
                            updateConfig(selNode.id, { variables });
                          }} />
                        <button style={S.miniBtn} title="Remove variable" onClick={() => updateConfig(selNode.id, { variables: (selNode.config.variables || []).filter((_, j) => j !== i) })}>✕</button>
                      </div>
                    ))}
                    <button style={S.addBtn} onClick={() => updateConfig(selNode.id, { variables: [...(selNode.config.variables || []), { name: "new_variable", type: "alphabet", value: "" }] })}>+ Add variable</button>
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>
                    Alphabet is the default text type. Integer accepts whole numbers only. Values are available as {"{variable_name}"} in later blocks for this conversation.
                  </div>
                </>)}

                {selNode.type === "math_operations" && (<>
                  <Field label="Operation">
                    <select style={S.input} value={selNode.config.operation || "addition"}
                      onChange={(e) => updateConfig(selNode.id, { operation: e.target.value })}>
                      <option value="addition">Addition (+)</option>
                      <option value="subtraction">Subtraction (−)</option>
                      <option value="multiplication">Multiplication (×)</option>
                    </select>
                  </Field>
                  <Field label="First number (supports variables)">
                    <input style={S.input} value={selNode.config.left ?? "0"} onChange={(e) => updateConfig(selNode.id, { left: e.target.value })} placeholder="e.g. 10 or {price}" />
                  </Field>
                  <Field label="Second number (supports variables)">
                    <input style={S.input} value={selNode.config.right ?? "0"} onChange={(e) => updateConfig(selNode.id, { right: e.target.value })} placeholder="e.g. 5 or {quantity}" />
                  </Field>
                  <Field label="Save result as variable">
                    <input style={S.input} value={selNode.config.saveAs || "result"} onChange={(e) => updateConfig(selNode.id, { saveAs: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") })} />
                  </Field>
                  <Field label="Result message (blank = silent)">
                    <input style={S.input} value={selNode.config.message ?? "Result: {result}"} onChange={(e) => updateConfig(selNode.id, { message: e.target.value })} />
                  </Field>
                </>)}

                {selNode.type === "order_billing" && (<>
                  <Field label="Product selection prompt">
                    <textarea style={S.textarea} rows={2} value={selNode.config.prompt || ""} onChange={(e) => updateConfig(selNode.id, { prompt: e.target.value })} />
                  </Field>
                  <Field label="Currency symbol">
                    <input style={S.input} value={selNode.config.currency || "₹"} onChange={(e) => updateConfig(selNode.id, { currency: e.target.value })} />
                  </Field>
                  <Field label="Entry list variable (for external branches)">
                    <input style={S.input} value={selNode.config.entryListVariable || "order_list"} onChange={(e) => updateConfig(selNode.id, { entryListVariable: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") || "order_list" })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginBottom: 10 }}>
                    To open a specific list from another branch, connect a Set Variable block before this block and set this variable to the exact list name (for example, order_list = Food).
                  </div>
                  {((selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])).map((list, listIndex) => (
                    <div key={list.id || listIndex} style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 10, marginBottom: 10 }}>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                        <strong style={{ fontSize: 12, flex: 1 }}>List {listIndex + 1}</strong>
                        <button style={S.miniBtn} disabled={(selNode.config.lists || []).length < 2} title="Remove list"
                          onClick={() => updateConfig(selNode.id, { lists: (selNode.config.lists || []).filter((_, i) => i !== listIndex) })}>✕</button>
                      </div>
                      <Field label="List name">
                        <input style={S.input} value={list.name || ""} placeholder="e.g. Food, Drinks, Desserts"
                          onChange={(e) => {
                            const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                            lists[listIndex] = { ...lists[listIndex], name: e.target.value };
                            updateConfig(selNode.id, { lists });
                          }} />
                      </Field>
                      <Field label={`Products (${(list.items || []).length}/100)`}>
                        {(list.items || []).map((item, itemIndex) => (
                          <div key={itemIndex} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 7 }}>
                            <span style={{ width: 20, color: "#64748b", fontSize: 11, fontWeight: 800 }}>{itemIndex + 1}.</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <input style={{ ...S.input, marginBottom: 5 }} value={item.name || ""} placeholder="Product name"
                                onChange={(e) => {
                                  const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                                  const items = [...(lists[listIndex].items || [])];
                                  items[itemIndex] = { ...items[itemIndex], name: e.target.value };
                                  lists[listIndex] = { ...lists[listIndex], items };
                                  updateConfig(selNode.id, { lists });
                                }} />
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                                <label style={{ fontSize: 10, color: "#64748b" }}>Price shown
                                  <input style={S.input} type="number" min="0" step="0.01" value={item.priceShown ?? item.price ?? 0} placeholder="Price shown"
                                    onChange={(e) => {
                                      const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                                      const items = [...(lists[listIndex].items || [])];
                                      items[itemIndex] = { ...items[itemIndex], priceShown: Number(e.target.value) };
                                      lists[listIndex] = { ...lists[listIndex], items };
                                      updateConfig(selNode.id, { lists });
                                    }} />
                                </label>
                                <label style={{ fontSize: 10, color: "#64748b" }}>Price used
                                  <input style={S.input} type="number" min="0" step="0.01" value={item.priceUsed ?? item.price ?? 0} placeholder="Price used"
                                    onChange={(e) => {
                                      const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                                      const items = [...(lists[listIndex].items || [])];
                                      items[itemIndex] = { ...items[itemIndex], priceUsed: Number(e.target.value) };
                                      lists[listIndex] = { ...lists[listIndex], items };
                                      updateConfig(selNode.id, { lists });
                                    }} />
                                </label>
                              </div>
                            </div>
                            <button style={S.miniBtn} title="Remove product"
                              onClick={() => {
                                const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                                lists[listIndex] = { ...lists[listIndex], items: lists[listIndex].items.filter((_, i) => i !== itemIndex) };
                                updateConfig(selNode.id, { lists });
                              }}>✕</button>
                          </div>
                        ))}
                        {(list.items || []).length < 100 && (
                          <button style={S.addBtn} onClick={() => {
                            const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                            lists[listIndex] = { ...lists[listIndex], items: [...(lists[listIndex].items || []), { name: "New product", priceShown: 0, priceUsed: 0 }] };
                            updateConfig(selNode.id, { lists });
                          }}>+ Add product</button>
                        )}
                      </Field>
                    </div>
                  ))}
                  <button style={S.addBtn} onClick={() => {
                    const lists = [...(selNode.config.lists?.length ? selNode.config.lists : [{ id: "default", name: selNode.config.listName || "Items", items: selNode.config.items || [] }])];
                    lists.push({ id: `list_${lists.length + 1}`, name: "New list", items: [{ name: "New product", priceShown: 0, priceUsed: 0 }] });
                    updateConfig(selNode.id, { lists });
                  }}>+ Add list</button>
                  <Field label="Quantity question">
                    <textarea style={S.textarea} rows={2} value={selNode.config.quantityPrompt || ""} onChange={(e) => updateConfig(selNode.id, { quantityPrompt: e.target.value })} />
                  </Field>
                  <Field label="After adding an item">
                    <textarea style={S.textarea} rows={2} value={selNode.config.continuePrompt || ""} onChange={(e) => updateConfig(selNode.id, { continuePrompt: e.target.value })} />
                  </Field>
                  <Field label="Bill heading">
                    <input style={S.input} value={selNode.config.billTitle || ""} onChange={(e) => updateConfig(selNode.id, { billTitle: e.target.value })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>
                    After choosing Add items, customers select a category again. Connect an external branch to open a specific list by setting the entry variable (e.g. order_list = Food). Repeated selections of the same product add to its quantity. All lists share one final bill with {"{total}"}, {"{item_list}"}, {"{bill}"} and {"{items_count}"}.
                  </div>
                </>)}

                {selNode.type === "business_hours" && (<>
                  <Field label="Business timezone">
                    <select style={S.input}
                      value={selNode.config.timezone || "Asia/Kolkata"}
                      onChange={(e) => updateConfig(selNode.id, { timezone: e.target.value })}>
                      {!TIME_ZONE_OPTIONS.includes(selNode.config.timezone || "Asia/Kolkata") && (
                        <option value={selNode.config.timezone}>{selNode.config.timezone}</option>
                      )}
                      {TIME_ZONE_OPTIONS.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
                    </select>
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: -7, marginBottom: 10 }}>
                    Opening and closing hours below are interpreted in this timezone. They remain displayed as entered.
                  </div>
                  <Field label="Opening time">
                    <input style={S.input} type="time" value={selNode.config.startTime || `${String(selNode.config.startHour ?? 9).padStart(2, "0")}:00`}
                      onChange={(e) => updateConfig(selNode.id, { startTime: e.target.value })} />
                  </Field>
                  <Field label="Closing time">
                    <input style={S.input} type="time" value={selNode.config.endTime || `${String(selNode.config.endHour ?? 18).padStart(2, "0")}:00`}
                      onChange={(e) => updateConfig(selNode.id, { endTime: e.target.value })} />
                  </Field>
                  <Field label="Open message">
                    <textarea style={S.textarea} rows={2} value={selNode.config.openMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { openMessage: e.target.value })} />
                  </Field>
                  <Field label="Closed message">
                    <textarea style={S.textarea} rows={2} value={selNode.config.closedMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { closedMessage: e.target.value })} />
                  </Field>
                </>)}

                {selNode.type === "faq" && (
                  <Field label="Keyword → reply pairs">
                    {selNode.config.pairs.map((p, i) => (
                      <div key={i} style={{ marginBottom: 8, padding: 8, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <input style={{ ...S.input, marginBottom: 6 }} value={p.k} placeholder="keyword"
                          onChange={(e) => updateConfig(selNode.id, { pairs: selNode.config.pairs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)) })} />
                        <textarea style={S.textarea} rows={2} value={p.a} placeholder="reply"
                          onChange={(e) => updateConfig(selNode.id, { pairs: selNode.config.pairs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} />
                        <button style={{ ...S.miniBtn, marginTop: 4 }} onClick={() => {
                          const pairs = selNode.config.pairs.filter((_, j) => j !== i);
                          if (pairs.length) updateConfig(selNode.id, { pairs });
                        }}>✕ remove</button>
                      </div>
                    ))}
                    <button style={S.addBtn} onClick={() => updateConfig(selNode.id, { pairs: [...selNode.config.pairs, { k: "keyword", a: "Answer text" }] })}>+ Add pair</button>
                  </Field>
                )}

                {selNode.type === "shopify_trigger" && (<>
                  <Field label="Connected Shopify store domain">
                    <input style={S.input} value={selNode.config.shop || ""} placeholder="your-store.myshopify.com"
                      onChange={(e) => updateConfig(selNode.id, { shop: e.target.value.trim().toLowerCase() })} />
                  </Field>
                  <Field label="When should this workflow start?">
                    <select style={S.input} value={selNode.config.event || "order_created"}
                      onChange={(e) => updateConfig(selNode.id, { event: e.target.value })}>
                      <optgroup label="Orders">
                        <option value="order_created">Order Created</option>
                        <option value="order_updated">Order Updated</option>
                        <option value="order_paid">Order Paid</option>
                        <option value="order_cancelled">Order Cancelled</option>
                        <option value="order_fulfilled">Order Fulfilled</option>
                      </optgroup>
                      <optgroup label="Products">
                        <option value="product_created">Product Created</option>
                        <option value="product_updated">Product Updated</option>
                        <option value="product_deleted">Product Deleted</option>
                      </optgroup>
                    </select>
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>Connect this store in Integrations and register its webhooks. Event fields: {'{shopifyPayload}'}, {'{orderId}'}, {'{productId}'}, {'{orderName}'}, {'{customerEmail}'}.</div>
                </>)}

                {shopifyActionTypes.has(selNode.type) && (<>
                  <Field label="Connected Shopify store domain">
                    <input style={S.input} value={selNode.config.shop || ""} placeholder="your-store.myshopify.com"
                      onChange={(e) => updateConfig(selNode.id, { shop: e.target.value.trim().toLowerCase() })} />
                  </Field>
                  {selNode.type === "shopify_action" ? <Field label="Action">
                    <select style={S.input} value={selNode.config.action || "get_products"}
                      onChange={(e) => updateConfig(selNode.id, { action: e.target.value })}>
                      <optgroup label="Products">
                        <option value="get_products">List recent products</option>
                        <option value="search_products">Search products</option>
                        <option value="get_product">Get product by ID</option>
                        <option value="get_inventory_levels">Get product inventory</option>
                        <option value="create_product">Create product (draft)</option>
                        <option value="update_product">Update product</option>
                      </optgroup>
                      <optgroup label="Orders">
                        <option value="list_orders">List recent orders</option>
                        <option value="get_order">Get order by ID</option>
                        <option value="update_order">Update order note</option>
                        <option value="add_order_tags">Add order tags</option>
                        <option value="create_draft_order">Create draft order</option>
                      </optgroup>
                    </select>
                  </Field> : <div style={{ fontSize: 12, fontWeight: 750, color: "#0f766e", padding: "7px 0" }}>{NODE_TYPES[selNode.type]?.label}</div>}
                  {["search_products", "list_orders"].includes(selNode.config.action) && <Field label={selNode.config.action === "search_products" ? "Product search query" : "Order filter (optional)"}>
                    <input style={S.input} value={selNode.config.search || ""} placeholder={selNode.config.action === "search_products" ? "shoes, title:sneaker, vendor:Nike" : "financial_status:paid"}
                      onChange={(e) => updateConfig(selNode.id, { search: e.target.value })} />
                  </Field>}
                  {["get_product", "get_inventory_levels", "get_order", "update_product", "update_order", "add_order_tags"].includes(selNode.config.action) && <Field label={selNode.config.action.includes("order") ? "Shopify order ID ({orderId} supported)" : "Shopify product ID ({productId} supported)"}>
                    <input style={S.input} value={selNode.config.resourceId || ""} placeholder={selNode.config.action.includes("order") ? "{orderId}" : "{productId}"}
                      onChange={(e) => updateConfig(selNode.id, { resourceId: e.target.value })} />
                  </Field>}
                  {["create_product", "update_product"].includes(selNode.config.action) && <>
                    <Field label="Product title">
                      <input style={S.input} value={selNode.config.title || ""} onChange={(e) => updateConfig(selNode.id, { title: e.target.value })} />
                    </Field>
                    <Field label="Description (HTML)">
                      <textarea style={S.textarea} rows={3} value={selNode.config.description || ""} onChange={(e) => updateConfig(selNode.id, { description: e.target.value })} />
                    </Field>
                    <Field label="Product status">
                      <select style={S.input} value={selNode.config.status || "DRAFT"} onChange={(e) => updateConfig(selNode.id, { status: e.target.value })}>
                        <option value="DRAFT">Draft</option><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option>
                      </select>
                    </Field>
                  </>}
                  {selNode.config.action === "update_order" && <Field label="New order note">
                    <textarea style={S.textarea} rows={2} value={selNode.config.note || ""} onChange={(e) => updateConfig(selNode.id, { note: e.target.value })} />
                  </Field>}
                  {selNode.config.action === "add_order_tags" && <Field label="Tags (comma separated)">
                    <input style={S.input} value={selNode.config.tags || ""} placeholder="priority, whatsapp, vip"
                      onChange={(e) => updateConfig(selNode.id, { tags: e.target.value })} />
                  </Field>}
                  {selNode.config.action === "create_draft_order" && <>
                    <Field label="Variant ID (Shopify GraphQL ID)">
                      <input style={S.input} value={selNode.config.variantId || ""} placeholder="gid://shopify/ProductVariant/..."
                        onChange={(e) => updateConfig(selNode.id, { variantId: e.target.value })} />
                    </Field>
                    <Field label="Quantity">
                      <input style={S.input} type="number" min="1" max="999" value={selNode.config.quantity || 1}
                        onChange={(e) => updateConfig(selNode.id, { quantity: Number(e.target.value) })} />
                    </Field>
                    <Field label="Customer email (optional)">
                      <input style={S.input} value={selNode.config.email || ""} placeholder="{customerEmail}"
                        onChange={(e) => updateConfig(selNode.id, { email: e.target.value })} />
                    </Field>
                    <Field label="Draft order note (optional)">
                      <textarea style={S.textarea} rows={2} value={selNode.config.note || ""} onChange={(e) => updateConfig(selNode.id, { note: e.target.value })} />
                    </Field>
                  </>}
                  <Field label="Save response as variable">
                    <input style={S.input} value={selNode.config.saveAs || "shopifyResult"} onChange={(e) => updateConfig(selNode.id, { saveAs: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>Result is available as an object in {'{shopifyResult}'}. List actions return up to 20 records and a pagination cursor. Use the success/error output branches for routing.</div>
                  <Field label="Success message (optional)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.successMessage || ""} onChange={(e) => updateConfig(selNode.id, { successMessage: e.target.value })} />
                  </Field>
                  <Field label="Error message">
                    <textarea style={S.textarea} rows={2} value={selNode.config.errorMessage || ""} onChange={(e) => updateConfig(selNode.id, { errorMessage: e.target.value })} />
                  </Field>
                </>)}

                {selNode.type === "http_request" && (<>
                  <Field label="Method">
                    <select style={S.input} value={selNode.config.method || "GET"}
                      onChange={(e) => updateConfig(selNode.id, { method: e.target.value })}>
                      {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Field>
                  <Field label="URL ({vars} allowed)">
                    <input style={S.input} value={selNode.config.url || ""} placeholder="https://api.example.com/orders/{orderId}"
                      onChange={(e) => updateConfig(selNode.id, { url: e.target.value })} />
                  </Field>
                  <Field label="Headers">
                    <HeadersEditor value={Array.isArray(selNode.config.headers) ? selNode.config.headers : []}
                      onChange={(headers) => updateConfig(selNode.id, { headers })} />
                  </Field>
                  {(selNode.config.method || "GET") !== "GET" && (
                    <Field label="Body — JSON, {vars} allowed">
                      <textarea style={S.textarea} rows={4} value={selNode.config.body || ""}
                        placeholder={'{"name": "{name}", "phone": "{phone}"}'}
                        onChange={(e) => updateConfig(selNode.id, { body: e.target.value })} />
                    </Field>
                  )}
                  <Field label="Save response as variable">
                    <input style={S.input} value={selNode.config.saveAs || ""}
                      onChange={(e) => updateConfig(selNode.id, { saveAs: e.target.value.replace(/\W/g, "") })} />
                  </Field>
                  <Field label="JSON path (optional)">
                    <input style={S.input} value={selNode.config.jsonPath || ""} placeholder="e.g. data.0.status"
                      onChange={(e) => updateConfig(selNode.id, { jsonPath: e.target.value })} />
                  </Field>
                  <Field label="Success message (optional)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.successMessage || ""}
                      placeholder={"e.g. Your order is {" + (selNode.config.saveAs || "apiResult") + "}"}
                      onChange={(e) => updateConfig(selNode.id, { successMessage: e.target.value })} />
                  </Field>
                  <Field label="Error message">
                    <textarea style={S.textarea} rows={2} value={selNode.config.errorMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { errorMessage: e.target.value })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    Response is saved as {"{" + (selNode.config.saveAs || "apiResult") + "}"} — use it in any later block.
                    Wire dot 1 (success) and dot 2 (error) to different branches.
                  </div>
                </>)}

                {selNode.type === "ai_shopping_assistant" && (<>
                  <div style={{ fontSize: 11, color: "#0f766e", background: "#f0fdfa", border: "1px solid #99f6e4", borderRadius: 8, padding: 10, marginBottom: 10, lineHeight: 1.5 }}>
                    🛍️ AI understands the customer's needs, recommends matching products from every Store Catalog block in this flow, and adds selected items to the shared Cart.
                  </div>
                  <div style={{ fontSize: 11, color: "#047857", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 9, marginBottom: 10, lineHeight: 1.5 }}>
                    ✓ FlowBot AI — managed provider. Free uses Groq; Starter and Scale use Sarvam. No API key or model setup required.
                  </div>
                  <Field label="Shopping assistant instructions">
                    <textarea style={S.textarea} rows={5} value={selNode.config.context || ""} onChange={(e) => updateConfig(selNode.id, { context: e.target.value })} />
                  </Field>
                  <Field label="Greeting">
                    <textarea style={S.textarea} rows={2} value={selNode.config.greeting || ""} onChange={(e) => updateConfig(selNode.id, { greeting: e.target.value })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginTop: 8 }}>
                    Add products to Store Catalog blocks in this flow. The assistant can recommend all relevant matching products from your Store Catalogs. Selected products go into the same Cart used by your Mini Store.
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginTop: 8 }}>More usage? Contact 7385041646 for higher limits plans.</div>
                </>)}

                {selNode.type === "ai_takeover" && (<>
                  <div style={{ fontSize: 11, color: "#0369a1", background: "#eff6ff", borderRadius: 8, padding: 10, marginBottom: 10, lineHeight: 1.5 }}>
                    AI can navigate to any block in this flow, execute it using FlowBot's existing engine, and choose another block after each customer reply. Connect this block from your Welcome or another entry path.
                  </div>
                  <div style={{ fontSize: 11, color: "#047857", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 9, marginBottom: 10, lineHeight: 1.5 }}>
                    ✓ FlowBot AI — managed provider. Free uses Groq; Starter and Scale use Sarvam. No API key or model setup required.
                  </div>
                  <Field label="Business instructions"><textarea style={S.textarea} rows={5} value={selNode.config.context || ""} onChange={(e) => updateConfig(selNode.id, { context: e.target.value })} /></Field>
                  <Field label="Greeting"><textarea style={S.textarea} rows={2} value={selNode.config.greeting || ""} onChange={(e) => updateConfig(selNode.id, { greeting: e.target.value })} /></Field>

                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginTop: 8 }}>More usage? Contact 7385041646 for higher limits plans.</div>
                </>)}

                {selNode.type === "ai_reply" && (<>
                  <div style={{ fontSize: 11, color: "#047857", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 9, marginBottom: 10, lineHeight: 1.5 }}>
                    ✓ FlowBot AI — Groq (GPT-OSS 120B). Built in; no API key or model setup required.
                  </div>
                  <Field label="Business context (the AI's instructions)">
                    <textarea style={S.textarea} rows={5} value={selNode.config.context || ""}
                      placeholder="Describe your business, prices, policies — the AI answers only from this."
                      onChange={(e) => updateConfig(selNode.id, { context: e.target.value })} />
                  </Field>
                  <Field label="Greeting (shown when AI chat starts)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.greeting || ""} onChange={(e) => updateConfig(selNode.id, { greeting: e.target.value })} />
                  </Field>
                  <Field label="Error message (if the AI can't reply)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.errorMessage || ""} onChange={(e) => updateConfig(selNode.id, { errorMessage: e.target.value })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
                    Customer types <b>0</b> to leave AI chat and continue the flow.
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginTop: 8 }}>More usage? Contact 7385041646 for higher limits plans.</div>
                </>)}

                {selNode.type === "send_email" && (<>
                  <Field label="How to send">
                    <select style={S.input} value={selNode.config.mode || "smtp"}
                      onChange={(e) => updateConfig(selNode.id, { mode: e.target.value })}>
                      <option value="smtp">SMTP — send directly (your app password)</option>
                      <option value="endpoint">Endpoint — POST to a URL (Apps Script / API)</option>
                    </select>
                  </Field>
                  {(selNode.config.mode || "smtp") === "smtp" ? (<>
                    <Field label="SMTP host">
                      <input style={S.input} placeholder="smtp.gmail.com" value={selNode.config.host || ""}
                        onChange={(e) => updateConfig(selNode.id, { host: e.target.value.trim() })} />
                    </Field>
                    <Field label="Port (465 = SSL, 587 = TLS)">
                      <input style={S.input} type="number" value={selNode.config.port ?? 465}
                        onChange={(e) => updateConfig(selNode.id, { port: parseInt(e.target.value, 10) || 465 })} />
                    </Field>
                    <Field label="Username (your email)">
                      <input style={S.input} placeholder="you@gmail.com" value={selNode.config.username || ""}
                        onChange={(e) => updateConfig(selNode.id, { username: e.target.value.trim() })} />
                    </Field>
                    <Field label="App password">
                      <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="16-char app password (not your login password)"
                        value={selNode.config.appPassword || ""}
                        onChange={(e) => updateConfig(selNode.id, { appPassword: e.target.value })} />
                    </Field>
                    <Field label="From (optional — defaults to username)">
                      <input style={S.input} placeholder="Glow Salon <you@gmail.com>" value={selNode.config.from || ""}
                        onChange={(e) => updateConfig(selNode.id, { from: e.target.value })} />
                    </Field>
                    <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
                      Gmail: turn on 2-Step Verification, then create an <b>App Password</b> (Google Account → Security → App passwords) and paste the 16-char code here. Stored with your bot on the server — never shown to customers.
                    </div>
                  </>) : (<>
                    <Field label="Email endpoint URL (POST)">
                      <input style={S.input} placeholder="https://script.google.com/…/exec" value={selNode.config.url || ""}
                        onChange={(e) => updateConfig(selNode.id, { url: e.target.value.trim() })} />
                    </Field>
                    <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
                      Posts <code>{`{to, subject, body}`}</code> as JSON. Use an Apps Script with <code>MailApp.sendEmail</code> (no password needed) or any email API.
                    </div>
                  </>)}
                  <Field label="To (recipient email)">
                    <input style={S.input} placeholder="owner@example.com" value={selNode.config.to || ""}
                      onChange={(e) => updateConfig(selNode.id, { to: e.target.value.trim() })} />
                  </Field>
                  <Field label="Subject">
                    <input style={S.input} value={selNode.config.subject || ""}
                      onChange={(e) => updateConfig(selNode.id, { subject: e.target.value })} />
                  </Field>
                  <Field label="Body (use {name}, {choice}, {phone}…)">
                    <textarea style={S.textarea} rows={4} value={selNode.config.body || ""}
                      onChange={(e) => updateConfig(selNode.id, { body: e.target.value })} />
                  </Field>
                  <Field label="Success message to customer (optional)">
                    <input style={S.input} value={selNode.config.successMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { successMessage: e.target.value })} />
                  </Field>
                  <Field label="Error message to customer (optional)">
                    <input style={S.input} value={selNode.config.errorMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { errorMessage: e.target.value })} />
                  </Field>
                </>)}

                {selNode.type === "payment_gateway" && (<>
                  <Field label="Amount (number, or a {variable} like {total})">
                    <input style={S.input} value={selNode.config.amount ?? ""} placeholder="499 or {total}"
                      onChange={(e) => updateConfig(selNode.id, { amount: e.target.value })} />
                  </Field>
                  <Field label="Currency">
                    <input style={S.input} value={selNode.config.currency || ""} placeholder="INR" maxLength={3}
                      onChange={(e) => updateConfig(selNode.id, { currency: e.target.value.toUpperCase() })} />
                  </Field>
                  <Field label="What the payment is for (shown on the gateway page)">
                    <input style={S.input} value={selNode.config.description || ""}
                      onChange={(e) => updateConfig(selNode.id, { description: e.target.value })} />
                  </Field>
                  <Field label="Message above the link">
                    <textarea style={S.textarea} rows={2} value={selNode.config.message || ""}
                      onChange={(e) => updateConfig(selNode.id, { message: e.target.value })} />
                  </Field>
                  <Field label="Paid message (wire dot 1)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.paidMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { paidMessage: e.target.value })} />
                  </Field>
                  <Field label="Failed / expired / cancelled message (wire dot 2)">
                    <textarea style={S.textarea} rows={2} value={selNode.config.failedMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { failedMessage: e.target.value })} />
                  </Field>
                  <Field label="Reminder when the customer writes while waiting">
                    <input style={S.input} value={selNode.config.waitMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { waitMessage: e.target.value })} />
                  </Field>
                  <Field label="Link valid for (minutes, 30–600)">
                    <input style={S.input} type="number" min={30} max={600} value={selNode.config.expiryMinutes ?? 60}
                      onChange={(e) => updateConfig(selNode.id, { expiryMinutes: Number(e.target.value) })} />
                  </Field>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    Sets {"{payment_status}"}, {"{payment_amount}"} and {"{payment_id}"}. The customer continues automatically when your gateway confirms the payment; typing 0 cancels.
                    The simulator uses a fake link — press “Simulate paid” there.
                  </div>
                  <PaymentSettings botId={botId} flash={flash} copyText={copyText} />
                </>)}

                {!["welcome", "goodbye", "collect", "faq", "custom", "http_request", "ai_reply", "send_email", "business_hours", "payment_gateway", "order_billing", "global_variables", "math_operations"].includes(selNode.type) && !menuLikeTypes.has(selNode.type) && (
                  <GenericConfig node={selNode} updateConfig={updateConfig} />
                )}

                <button style={S.dangerBtn} onClick={() => deleteNode(selNode.id)}>🗑 Delete block</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ TAB 2: CODE ============ */}
      {tab === 1 && (
        <div style={S.codeWrap}>
          <div style={S.codeBar}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>Generated bot code — <span style={{ color: "#059669" }}>server.js</span></div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                Assembled on the server from fixed templates per block + your flow as JSON. Deterministic — zero AI. Runs standalone with just <code style={S.inlineCode}>npm install express</code>.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {hasPremiumAccess ? (
                <>
                  <button style={S.ghostBtn} onClick={copyCode}>Copy full server.js</button>
                  <button style={S.primaryBtn} onClick={downloadZip}>📦 Download full code (ZIP)</button>
                </>
              ) : (
                <button style={S.primaryBtn} onClick={requestCodeUpgrade}>⭐ Unlock full code & download</button>
              )}
            </div>
          </div>
          {!hasWelcome && <div style={S.warnBar}>⚠️ Your flow has no Welcome block, so the bot has no entry point yet.</div>}
          {!hasPremiumAccess && (
            <div style={{ marginBottom: 10, padding: "11px 13px", border: "1px solid #fbbf24", borderRadius: 9, background: "#fffbeb", color: "#92400e", fontSize: 12, lineHeight: 1.5 }}>
              <strong>Code preview — limited access.</strong> You're seeing a partial preview. Upgrade to Starter or Scale to view, copy and download the complete bot code.
            </div>
          )}
          <pre style={S.codeBox}>{code || "// loading…"}</pre>
        </div>
      )}

      {/* ============ TAB 3: ACTIVATE ============ */}
      {tab === 2 && (
        <div style={S.activateWrap}>
          {aiUsage && (aiUsage.applicable || aiUsage.planId === "free") && (
            <div style={{ ...S.credCard, marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", marginBottom: 8 }}>✨ AI token usage</div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginBottom: 9 }}>
                {aiUsage.planId === "free"
                  ? "Token allowance is not included in the Free plan."
                  : "Shared Sarvam token balance across all bots. Cached input is shown separately using provider-reported cache usage. Refreshes every 30 seconds."}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 8 }}>
                {[
                  ["Daily input", aiUsage.planId === "free" ? 0 : Math.max(0, aiUsage.daily.inputLimit - aiUsage.daily.input), aiUsage.planId === "free" ? 0 : aiUsage.daily.inputLimit],
                  ["Daily output", aiUsage.planId === "free" ? 0 : Math.max(0, aiUsage.daily.outputLimit - aiUsage.daily.output), aiUsage.planId === "free" ? 0 : aiUsage.daily.outputLimit],
                  ["Monthly input", aiUsage.planId === "free" ? 0 : Math.max(0, aiUsage.monthly.inputLimit - aiUsage.monthly.input), aiUsage.planId === "free" ? 0 : aiUsage.monthly.inputLimit],
                  ["Monthly output", aiUsage.planId === "free" ? 0 : Math.max(0, aiUsage.monthly.outputLimit - aiUsage.monthly.output), aiUsage.planId === "free" ? 0 : aiUsage.monthly.outputLimit],
                  ["Daily cached input remaining", aiUsage.planId === "free" ? 0 : Math.max(0, Number(aiUsage.daily.cachedInputLimit || 0) - Number(aiUsage.daily.cachedInput || 0)), aiUsage.planId === "free" ? 0 : Number(aiUsage.daily.cachedInputLimit || 0), false],
                  ["Monthly cached input remaining", aiUsage.planId === "free" ? 0 : Math.max(0, Number(aiUsage.monthly.cachedInputLimit || 0) - Number(aiUsage.monthly.cachedInput || 0)), aiUsage.planId === "free" ? 0 : Number(aiUsage.monthly.cachedInputLimit || 0), false],
                ].map(([label, remaining, limit, isUsed = false]) => (
                  <div key={label} style={{ padding: "9px 10px", border: "1px solid #e2e8f0", borderRadius: 9, background: "#f8fafc" }}>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginBottom: 3 }}>{label} {isUsed ? "used" : "remaining"}</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                      {limit == null ? `${Number(remaining).toLocaleString("en-IN")} tokens` : `${Number(remaining).toLocaleString("en-IN")} / ${Number(limit).toLocaleString("en-IN")}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{ ...S.credCard, marginBottom: 12 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontWeight: 800, color: "#0f172a" }}>
              <input type="checkbox" checked={voiceInputEnabled} onChange={(e) => { setVoiceInputEnabled(e.target.checked); setDirty(true); }} />
              🎙️ Activate &amp; Test Voice Input
            </label>
            <div style={{ margin: "6px 0 0 26px", fontSize: 12, lineHeight: 1.55, color: "#64748b" }}>
              When enabled, WhatsApp voice notes (up to 30 seconds) are transcribed with Sarvam Saaras and interpreted against this bot’s existing blocks, options and variables. No API key is needed from you.
            </div>
          </div>
          <div style={S.credCard}>
            <div style={S.paneTitle}>Connect a provider</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {[["meta", "Meta Cloud API"], ["whinta", "Whinta"], ["green", "Green API"], ["whapi", "Whapi.cloud"], ["twilio", "Twilio"]].map(([p, label]) => (
                <button key={p} onClick={() => setProvider(p)}
                  style={{ ...S.tab, flex: "1 1 auto", borderRadius: 9, padding: "7px 10px", fontSize: 11.5, whiteSpace: "nowrap", ...(provider === p ? S.tabActive : {}) }}>{label}</button>
              ))}
              <button type="button" onClick={openShare}
                style={{ ...S.tab, flex: "1 1 auto", borderRadius: 9, padding: "7px 10px", fontSize: 11.5, whiteSpace: "nowrap" }}>
                🌐 Website Widget
              </button>
            </div>

            {provider === "meta" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>developers.facebook.com</b> → your app → <b>WhatsApp → API Setup</b>. The free test number needs no credit card. The access token is never sent back to the browser.
              </div>
              <Field label="Access Token">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="temporary or system-user token" value={metaCreds.accessToken}
                  onChange={(e) => setMetaCreds({ ...metaCreds, accessToken: e.target.value })} />
              </Field>
              <Field label="Phone Number ID">
                <input style={S.input} placeholder="e.g. 123456789012345" value={metaCreds.phoneNumberId}
                  onChange={(e) => setMetaCreds({ ...metaCreds, phoneNumberId: e.target.value })} />
              </Field>
              <button
                style={{ ...S.primaryBtn, width: "100%", opacity: hasWelcome && providerReady && !busy ? 1 : 0.45 }}
                disabled={!(hasWelcome && providerReady) || busy}
                onClick={activateBot}>
                🚀 Activate bot
              </button>
            </>)}

            {provider === "green" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>console.green-api.com</b> → create a developer instance → scan QR with WhatsApp Linked Devices. REST token stays on your backend. Same unofficial-API ban-risk caveat applies.
              </div>
              <Field label="ID Instance">
                <input style={S.input} placeholder="e.g. 1101000001" value={greenCreds.idInstance}
                  onChange={(e) => setGreenCreds({ ...greenCreds, idInstance: e.target.value })} />
              </Field>
              <Field label="API Token Instance">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="your Green API token" value={greenCreds.apiTokenInstance}
                  onChange={(e) => setGreenCreds({ ...greenCreds, apiTokenInstance: e.target.value })} />
              </Field>
              <Field label="API URL">
                <input style={S.input} placeholder="https://api.green-api.com" value={greenCreds.apiUrl}
                  onChange={(e) => setGreenCreds({ ...greenCreds, apiUrl: e.target.value })} />
              </Field>
              <button
                style={{ ...S.primaryBtn, width: "100%", opacity: hasWelcome && providerReady && !busy ? 1 : 0.45 }}
                disabled={!(hasWelcome && providerReady) || busy}
                onClick={activateBot}>
                🚀 Activate bot
              </button>
            </>)}

            {provider === "whapi" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>panel.whapi.cloud</b> → create a sandbox/channel → pair by QR → copy API token. Token stays on your backend. Same linked-device ban-risk caveat applies.
              </div>
              <Field label="API Token">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="Bearer token from Whapi.cloud" value={whapiCreds.token}
                  onChange={(e) => setWhapiCreds({ ...whapiCreds, token: e.target.value })} />
              </Field>
              <Field label="API URL">
                <input style={S.input} placeholder="https://gate.whapi.cloud" value={whapiCreds.apiUrl}
                  onChange={(e) => setWhapiCreds({ ...whapiCreds, apiUrl: e.target.value })} />
              </Field>
              <button
                style={{ ...S.primaryBtn, width: "100%", opacity: hasWelcome && providerReady && !busy ? 1 : 0.45 }}
                disabled={!(hasWelcome && providerReady) || busy}
                onClick={activateBot}>
                🚀 Activate bot
              </button>
            </>)}

            {provider === "whinta" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>app.whinta.com → Developer Tools → Access Token</b> → generate an API key. Your WhatsApp number is already connected inside Whinta; the token stays on your backend.
              </div>
              <Field label="API Token">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="Whinta API key (Bearer token)" value={whintaCreds.token}
                  onChange={(e) => setWhintaCreds({ ...whintaCreds, token: e.target.value })} />
              </Field>
              <Field label="API URL">
                <input style={S.input} placeholder="https://app.whinta.com/api" value={whintaCreds.apiUrl}
                  onChange={(e) => setWhintaCreds({ ...whintaCreds, apiUrl: e.target.value })} />
              </Field>
              <button
                style={{ ...S.primaryBtn, width: "100%", opacity: hasWelcome && providerReady && !busy ? 1 : 0.45 }}
                disabled={!(hasWelcome && providerReady) || busy}
                onClick={activateBot}>
                🚀 Activate bot
              </button>
            </>)}

            {provider === "twilio" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>Twilio Console → WhatsApp Sandbox</b>. Stored on your backend; the auth token is never sent back to the browser.
              </div>
              <Field label="Account SID">
                <input style={S.input} placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" value={creds.sid}
                  onChange={(e) => setCreds({ ...creds, sid: e.target.value })} />
              </Field>
              <Field label="Auth Token">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="your auth token" value={creds.token}
                  onChange={(e) => setCreds({ ...creds, token: e.target.value })} />
              </Field>
              <Field label="WhatsApp number">
                <input style={S.input} placeholder="whatsapp:+14155238886" value={creds.number}
                  onChange={(e) => setCreds({ ...creds, number: e.target.value })} />
              </Field>
              <button
                style={{ ...S.primaryBtn, width: "100%", opacity: hasWelcome && providerReady && !busy ? 1 : 0.45 }}
                disabled={!(hasWelcome && providerReady) || busy}
                onClick={activateBot}>
                🚀 Activate bot
              </button>
            </>)}

            {activated && botId && (() => {
              // On the hosted app the page origin IS the webhook host; only local
              // dev (vite on localhost) needs the tunnel + placeholder guidance.
              const isLocal = /^(localhost|127\.|0\.0\.0\.0)/.test(window.location.hostname);
              const base = isLocal ? "https://<your-host>" : window.location.origin;
              const CodeRow = ({ text, label }) => (
                <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0" }}>
                  <div style={{ ...S.inlineCode, display: "block", padding: 8, flex: 1, wordBreak: "break-all" }}>{text}</div>
                  {!isLocal && <button style={S.miniBtn} onClick={() => copyText(text, label)}>Copy</button>}
                </div>
              );
              return (
                <div style={S.liveBox}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, color: "#059669" }}>● Bot is live on this backend</span>
                    <span style={S.liveBadge}>LIVE</span>
                    <button
                      style={{ ...S.miniBtn, marginLeft: "auto", border: "1px solid #fecdd3", background: "#fff1f2", color: "#e11d48", fontWeight: 700, opacity: busy ? 0.5 : 1 }}
                      disabled={busy} onClick={deactivateBot}
                      title="Turn the webhook off — the bot stops replying until you activate again">
                      ⏸ Deactivate
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.7 }}>
                    {provider === "meta" ? (<>
                      Callback URL (paste in Meta App → WhatsApp → Configuration):
                      <CodeRow text={`${base}/meta/webhook/${botId}`} label="Callback URL" />
                      Verify token:
                      <CodeRow text={activation?.verifyToken || "(re-activate to view)"} label="Verify token" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        {isLocal && <li>Expose the backend: <code style={S.inlineCode}>ngrok http 3001</code> (Meta needs https).</li>}
                        <li>Meta App → WhatsApp → Configuration → Webhook: paste Callback URL + Verify token, click Verify & save.</li>
                        <li>Subscribe to the <b>messages</b> webhook field.</li>
                        <li>In API Setup, add your personal WhatsApp number as a recipient, then message the test number — the bot will reply. 🎉</li>
                      </ol>
                    </>) : provider === "green" ? (<>
                      Webhook URL (paste in Green API instance settings):
                      <CodeRow text={`${base}/green/webhook/${botId}`} label="Webhook URL" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        {isLocal && <li>Expose the backend: <code style={S.inlineCode}>ngrok http 3001</code>.</li>}
                        <li>Green API Console → Instance → Settings: enable incoming webhooks and paste the Webhook URL.</li>
                        <li>Scan QR from your Green API instance, then message the paired WhatsApp number. Done. 🎉</li>
                      </ol>
                    </>) : provider === "whapi" ? (<>
                      Webhook URL (paste in Whapi.cloud channel settings):
                      <CodeRow text={`${base}/whapi/webhook/${botId}`} label="Webhook URL" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        {isLocal && <li>Expose the backend: <code style={S.inlineCode}>ngrok http 3001</code>.</li>}
                        <li>Whapi.cloud Channel Settings → Webhooks: add this URL for <b>messages.post</b>.</li>
                        <li>Pair the channel by QR, then message the paired WhatsApp number. Done. 🎉</li>
                      </ol>
                    </>) : provider === "whinta" ? (<>
                      Webhook URL (paste in Whinta → Developer Tools → Webhooks):
                      <CodeRow text={`${base}/whinta/webhook/${botId}`} label="Webhook URL" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        <li>Whinta → Developer Tools → Webhooks → Add Webhook: paste this URL, select the <b>Message.Received</b> event, save.</li>
                        <li>Message your connected Whinta WhatsApp number — the bot replies via Whinta's API. Done. 🎉</li>
                      </ol>
                    </>) : (<>
                      Webhook endpoint:
                      <CodeRow text={isLocal ? `POST http://<your-host>:3001/whatsapp/${botId}` : `${base}/whatsapp/${botId}`} label="Webhook URL" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        {isLocal && <li>Expose the backend (e.g. <code style={S.inlineCode}>ngrok http 3001</code>).</li>}
                        <li>Paste the URL into Twilio Sandbox → "When a message comes in".</li>
                        <li>Message your sandbox number on WhatsApp — done. 🎉</li>
                      </ol>
                    </>)}
                    <div style={{ marginTop: 6 }}>Or download <b>server.js</b> from tab 2 and host the bot anywhere on its own.</div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* phone simulator */}
          <div style={S.phone}>
            <div style={S.phoneHeader}>
              <div style={S.avatar}>🤖</div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, color: "#ffffff" }}>{botName}</div>
                <div style={{ fontSize: 10.5, color: activated ? "#d9fdd3" : "#d3ece4" }}>
                  {activated ? "online · live webhook" : botId ? "test mode · backend engine" : "save the flow to test"}
                </div>
              </div>
              <button style={{ ...S.miniBtn, marginLeft: "auto" }} onClick={resetChat}>↺ reset</button>
            </div>
            <div style={S.phoneBody}>
              {chat.length === 0 && (
                <div style={{ textAlign: "center", fontSize: 12, color: "#8a8375", marginTop: 60 }}>
                  The simulator hits <b>the same backend engine</b><br />that serves the real provider webhook.
                </div>
              )}
              {chat.map((m, i) => (
                <div key={i} style={{ display: "flex", justifyContent: m.side === "me" ? "flex-end" : "flex-start" }}>
                  <div style={{ ...S.bubble, ...(m.side === "me" ? S.bubbleMe : S.bubbleBot) }}>
                    {m.mediaUrl && m.mediaType === "image" && (
                      <img src={m.mediaUrl} alt="Product" loading="lazy"
                        style={{ display: "block", width: "100%", maxWidth: 220, maxHeight: 220, objectFit: "contain", borderRadius: 8, marginBottom: m.text ? 7 : 0 }} />
                    )}
                    {m.text && <div>{m.text}</div>}
                    {m.products?.length > 0 && <div style={{ display: "grid", gap: 9, marginTop: 9, width: "100%", minWidth: 0 }}>
                      {m.products.map((product, pi) => {
                        const image = product.image || product.featuredImage?.url || product.images?.[0]?.url || "";
                        const variants = Array.isArray(product.variants) ? product.variants : product.variants?.nodes || [];
                        const prices = variants.map((v) => Number(v.price)).filter(Number.isFinite);
                        const price = prices.length ? Math.min(...prices).toFixed(2) : "";
                        const description = String(product.description || product.descriptionHtml || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim();
                        return <div key={product.id || pi} style={{ background: "#ffffff", border: "1px solid #dce5df", borderRadius: 10, overflow: "hidden", color: "#1f2937" }}>
                          {image && <img src={image} alt={product.imageAlt || product.title || "Shopify product"} loading="lazy" style={{ display: "block", width: "100%", height: 132, objectFit: "cover", background: "#f8fafc" }} />}
                          <div style={{ padding: "9px 10px" }}>
                            <div style={{ fontWeight: 800, fontSize: 12.5 }}>{product.title || "Untitled product"}</div>
                            {price && <div style={{ color: "#0f766e", fontWeight: 800, marginTop: 4 }}>From {price} {variants[0]?.currencyCode || ""}</div>}
                            {description && <div style={{ color: "#64748b", fontSize: 11, lineHeight: 1.4, marginTop: 4 }}>{description.slice(0, 110)}{description.length > 110 ? "…" : ""}</div>}
                            {variants.length > 0 && <div style={{ color: "#64748b", fontSize: 10.5, marginTop: 5 }}>{variants.length} variant{variants.length === 1 ? "" : "s"}</div>}
                          </div>
                        </div>;
                      })}
                    </div>}
                    {m.side === "bot" && m.options?.length > 0 && <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
                      {m.options.map((option, oi) => <button key={`${i}-${oi}`} onClick={() => chooseSimulatorOption(option)} style={{ border: "1px solid #14B8A6", background: "#ffffff", color: "#0f766e", borderRadius: 8, padding: "9px 10px", fontWeight: 700, cursor: "pointer", textAlign: "center" }}>{option}</button>)}
                    </div>}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            {simWaitingForPayment && (
              <div style={{ display: "flex", gap: 6, padding: "6px 10px", background: "#ecfdf5", borderTop: "1px solid #d1fae5" }}>
                <button style={{ ...S.miniBtn, flex: 1, color: "#047857", fontWeight: 700 }} onClick={() => simulatePayment("paid")}>💰 Simulate paid</button>
                <button style={{ ...S.miniBtn, flex: 1, color: "#b91c1c", fontWeight: 700 }} onClick={() => simulatePayment("failed")}>✕ Simulate failed</button>
              </div>
            )}
            <div style={S.phoneInput}>
              <button
                type="button"
                title={micRecording ? "Stop recording" : voiceInputEnabled ? "Record a voice note" : "Enable Voice Input in Activate & Test"}
                aria-label={micRecording ? "Stop voice recording" : "Record voice message"}
                disabled={!botId || micBusy}
                onClick={toggleSimulatorMic}
                style={{
                  width: 38, height: 38, flexShrink: 0, borderRadius: "50%",
                  border: micRecording ? "1px solid #dc2626" : "1px solid #cbd5e1",
                  background: micRecording ? "#fee2e2" : "#ffffff",
                  color: micRecording ? "#b91c1c" : voiceInputEnabled ? "#0f766e" : "#94a3b8",
                  cursor: !botId || micBusy ? "not-allowed" : "pointer",
                  fontSize: 17, opacity: !botId || micBusy ? 0.5 : 1,
                }}>
                {micBusy ? "…" : micRecording ? "■" : "🎙️"}
              </button>
              <input style={{ ...S.input, flex: 1, borderRadius: 20 }}
                placeholder={micRecording ? "Recording… tap ■ to send" : micBusy ? "Transcribing voice…" : botId ? "Type a message…" : "Save the flow first"}
                disabled={!botId || micRecording || micBusy} value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChat()} />
              <button style={{ ...S.primaryBtn, borderRadius: 20, padding: "8px 16px", opacity: botId ? 1 : 0.45 }} disabled={!botId || micRecording || micBusy} onClick={sendChat}>➤</button>
            </div>
            <div style={{ padding: "4px 12px 8px", fontSize: 10, color: "#94a3b8", textAlign: "center" }}>
              {micRecording ? "Recording voice note · tap ■ when finished" : voiceUsage?.limit
                ? voiceUsage.planId === "free"
                  ? `Free lifetime voice conversations: ${voiceUsage.used}/${voiceUsage.limit}`
                  : `Voice inputs today: ${voiceUsage.used}/${voiceUsage.limit}`
                : voiceInputEnabled ? "Tap 🎙️ to test WhatsApp-style voice input" : "Enable Voice Input in Activate & Test to use the mic"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Block Lab: step editor (shared by lab modal + inspector) ---------- */
function StepsEditor({ steps, onChange }) {
  const S = styles;
  const patch = (i, p) => onChange(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const hasChoice = steps.some((s) => s.kind === "choice");
  return (
    <div>
      {steps.map((s, i) => (
        <div key={i} style={{ marginBottom: 8, padding: 8, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: "#0f766e", flex: 1 }}>
              {i + 1}. {STEP_KINDS[s.kind]?.icon} {STEP_KINDS[s.kind]?.label}
            </span>
            <button style={S.miniBtn} title="Move up" onClick={() => move(i, -1)}>↑</button>
            <button style={S.miniBtn} title="Move down" onClick={() => move(i, 1)}>↓</button>
            <button style={{ ...S.miniBtn, color: "#ef4444" }} title="Remove step" onClick={() => onChange(steps.filter((_, j) => j !== i))}>✕</button>
          </div>
          {s.kind === "say" && (
            <textarea style={S.textarea} rows={2} value={s.message} placeholder="Message to send — {vars} allowed"
              onChange={(e) => patch(i, { message: e.target.value })} />
          )}
          {s.kind === "ask" && (<>
            <textarea style={{ ...S.textarea, marginBottom: 6 }} rows={2} value={s.question} placeholder="Question to ask"
              onChange={(e) => patch(i, { question: e.target.value })} />
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field} placeholder="save as variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <select style={{ ...S.input, width: 110 }} value={s.validate || "text"}
                onChange={(e) => patch(i, { validate: e.target.value })}>
                <option value="text">any text</option>
                <option value="number">number</option>
                <option value="email">email</option>
                <option value="phone">phone</option>
              </select>
            </div>
            <input style={S.input} value={s.ack || ""} placeholder={"reply after saving (optional) — e.g. Got it, {" + (s.field || "value") + "}!"}
              onChange={(e) => patch(i, { ack: e.target.value })} />
          </>)}
          {s.kind === "set" && (
            <div style={{ display: "flex", gap: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field} placeholder="variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <input style={{ ...S.input, flex: 1 }} value={s.value} placeholder="value"
                onChange={(e) => patch(i, { value: e.target.value })} />
            </div>
          )}
          {s.kind === "api" && (<>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <select style={{ ...S.input, width: 92 }} value={s.method || "GET"}
                onChange={(e) => patch(i, { method: e.target.value })}>
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input style={{ ...S.input, flex: 1 }} value={s.url || ""} placeholder="https://api.example.com/{var}"
                onChange={(e) => patch(i, { url: e.target.value })} />
            </div>
            <HeadersEditor value={Array.isArray(s.headers) ? s.headers : []}
              onChange={(headers) => patch(i, { headers })} />
            {(s.method || "GET") !== "GET" && (
              <textarea style={{ ...S.textarea, marginTop: 6 }} rows={2} value={s.body || ""}
                placeholder={'Body (JSON, {vars} ok) — {"name": "{name}"}'}
                onChange={(e) => patch(i, { body: e.target.value })} />
            )}
            <div style={{ display: "flex", gap: 6, marginTop: 6, marginBottom: 6 }}>
              <input style={{ ...S.input, flex: 1 }} value={s.field || ""} placeholder="save response as variable"
                onChange={(e) => patch(i, { field: e.target.value.replace(/\W/g, "") })} />
              <input style={{ ...S.input, flex: 1 }} value={s.jsonPath || ""} placeholder="JSON path (optional)"
                onChange={(e) => patch(i, { jsonPath: e.target.value })} />
            </div>
            <input style={S.input} value={s.errorMessage || ""} placeholder="message if the request fails"
              onChange={(e) => patch(i, { errorMessage: e.target.value })} />
          </>)}
          {s.kind === "ai" && (<>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <select style={{ ...S.input, width: 150 }} value={s.provider || "anthropic"}
                onChange={(e) => {
                  const provider = e.target.value;
                  patch(i, { provider, model: CHAT_MODEL_DEFAULTS[provider] || "" });
                }}>
                <option value="anthropic">Anthropic (Claude)</option>
                <option value="openai">OpenAI / compatible</option>
                <option value="gemini">Google Gemini</option>
              </select>
              <ModelSelect style={{ ...S.input, flex: 1 }} provider={s.provider || "anthropic"}
                value={s.model || ""} onChange={(model) => patch(i, { model })} />
            </div>
            <input style={{ ...S.input, marginBottom: 6 }} type="password" form="flowbot-credential-fields" value={s.apiKey || ""}
              placeholder="your provider API key (used server-side only)"
              onChange={(e) => patch(i, { apiKey: e.target.value.trim() })} />
            {(s.provider || "anthropic") === "openai" && (
              <input style={{ ...S.input, marginBottom: 6 }} value={s.baseUrl || ""}
                placeholder="base URL (optional — OpenAI-compatible provider…)"
                onChange={(e) => patch(i, { baseUrl: e.target.value.trim() })} />
            )}
            <textarea style={{ ...S.textarea, marginBottom: 6 }} rows={3} value={s.context || ""}
              placeholder="Business context — the AI's instructions"
              onChange={(e) => patch(i, { context: e.target.value })} />
            <input style={{ ...S.input, marginBottom: 6 }} value={s.greeting || ""}
              placeholder="greeting when AI chat starts"
              onChange={(e) => patch(i, { greeting: e.target.value })} />
            <input style={S.input} value={s.errorMessage || ""} placeholder="message if the AI can't reply"
              onChange={(e) => patch(i, { errorMessage: e.target.value })} />
            <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 4 }}>
              Customer chats with the AI until they type 0 — then the next step runs.
            </div>
          </>)}
          {s.kind === "choice" && (<>
            <input style={{ ...S.input, marginBottom: 6 }} value={s.prompt} placeholder="Prompt"
              onChange={(e) => patch(i, { prompt: e.target.value })} />
            {(s.options || []).map((o, oi) => (
              <div key={oi} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input style={{ ...S.input, flex: 1 }} value={o}
                  onChange={(e) => patch(i, { options: s.options.map((x, xj) => (xj === oi ? e.target.value : x)) })} />
                {s.options.length > 1 && (
                  <button style={S.miniBtn} onClick={() => patch(i, { options: s.options.filter((_, xj) => xj !== oi) })}>✕</button>
                )}
              </div>
            ))}
            {(s.options || []).length < 8 && (
              <button style={S.addBtn} onClick={() => patch(i, { options: [...(s.options || []), "New option"] })}>+ Add option</button>
            )}
            <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 4 }}>Each option becomes an output dot on the block.</div>
          </>)}
        </div>
      ))}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {Object.entries(STEP_KINDS).map(([kind, meta]) => (
          <button key={kind} style={{ ...styles.miniBtn, opacity: kind === "choice" && hasChoice ? 0.4 : 1 }}
            disabled={kind === "choice" && hasChoice}
            onClick={() => onChange([...steps.filter((s) => s.kind !== "choice"), stepDefaults[kind](), ...steps.filter((s) => s.kind === "choice")])}>
            + {meta.icon} {meta.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- guided tour for first-time visitors ---------- */
const TOUR_STEPS = [
  { target: null, title: "👋 Welcome to FlowBot!", body: "Build a real WhatsApp bot by drawing a flowchart — no code needed. This 60-second tour shows you everything." },
  { target: "palette", title: "🧱 Feature blocks", body: "40 ready-made blocks — menus, FAQs, bookings, payments, API calls, even AI chat. Click any block to drop it on the canvas. You can also invent your own in the Block Lab." },
  { target: "canvas", title: "🎨 The canvas — your bot", body: "This flowchart IS your bot. Drag blocks by their colored header. To connect two blocks, drag from a block's right dot onto the next block. Click a wire to delete it." },
  { target: "inspector", title: "⚙️ Block settings", body: "Click any block on the canvas and edit its texts, options and behavior here. Use {variables} like {name} to personalize messages." },
  { target: "ai-builder", title: "✨ Or just describe it — AI Builder", body: "Type what you want — \"a bot for my restaurant with menu and table booking\" — in any language, and the whole flowchart appears on your canvas. Uses your own AI key." },
  { target: "save", title: "💾 Save your bot", body: "Saving needs a free account and keeps your bot on the server — ready for the simulator and for going live." },
  { target: "tabs", title: "🚀 Code, test & go live", body: "Tab 2 shows your bot's complete source code (download as ZIP — it's yours). Tab 3 has a WhatsApp-style simulator and one-click activation on Meta, Twilio, Green API or Whapi." },
  { target: null, title: "🎉 You're ready!", body: "Pro tip: pick a ready-made bot from \"Start from template…\" and customize it. Reopen this tour anytime with the ❓ button in the header." },
];

function Tour({ step, setStep, onClose }) {
  const s = TOUR_STEPS[step];
  const [rect, setRect] = useState(null);
  useEffect(() => {
    const measure = () => {
      if (!s.target) return setRect(null);
      const el = document.querySelector(`[data-tour="${s.target}"]`);
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step, s.target]);

  const vw = window.innerWidth, vh = window.innerHeight;
  const W = 320, H = 240;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let cardStyle;
  if (!rect) {
    cardStyle = { top: "50%", left: "50%", transform: "translate(-50%,-50%)" };
  } else if (rect.left + rect.width + W + 28 < vw) {
    cardStyle = { top: clamp(rect.top, 12, vh - H), left: rect.left + rect.width + 14 };
  } else if (rect.left - W - 28 > 0) {
    cardStyle = { top: clamp(rect.top, 12, vh - H), left: rect.left - W - 14 };
  } else {
    const below = rect.top + rect.height + 14;
    cardStyle = { top: below + H < vh ? below : Math.max(12, rect.top - H - 14), left: clamp(rect.left, 12, vw - W - 12) };
  }

  return (
    <>
      {rect ? (
        <div style={{
          position: "fixed", zIndex: 94, pointerEvents: "none",
          top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12,
          border: "2.5px solid #25D366", borderRadius: 12,
          boxShadow: "0 0 0 9999px rgba(15,23,42,.55)",
        }} />
      ) : (
        <div style={{ position: "fixed", inset: 0, zIndex: 94, background: "rgba(15,23,42,.55)" }} onClick={onClose} />
      )}
      <div style={{
        position: "fixed", zIndex: 95, width: W, background: "#ffffff", borderRadius: 14,
        padding: 16, boxShadow: "0 20px 50px rgba(15,23,42,.35)", border: "1px solid #e2e8f0", ...cardStyle,
      }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>{s.title}</div>
        <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.6, marginBottom: 12 }}>{s.body}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", gap: 4, marginRight: "auto" }}>
            {TOUR_STEPS.map((_, i) => (
              <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: i === step ? "#25D366" : "#dbe3ee" }} />
            ))}
          </div>
          <button style={styles.miniBtn} onClick={onClose}>Skip</button>
          {step > 0 && <button style={styles.miniBtn} onClick={() => setStep(step - 1)}>← Back</button>}
          <button style={{ ...styles.primaryBtn, padding: "6px 14px", fontSize: 12 }}
            onClick={() => (step + 1 < TOUR_STEPS.length ? setStep(step + 1) : onClose())}>
            {step + 1 < TOUR_STEPS.length ? "Next →" : "Let's build! 🚀"}
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------- small components ---------- */
// key/value pairs for the HTTP Request block + api steps ({vars} allowed in values)
function HeadersEditor({ value, onChange }) {
  return (
    <div>
      {value.map((h, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <input style={{ ...styles.input, flex: 1 }} placeholder="Header" value={h.key || ""}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
          <input style={{ ...styles.input, flex: 1 }} placeholder="Value — {vars} ok" value={h.value || ""}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <button style={styles.miniBtn} title="Remove header" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button style={styles.addBtn} onClick={() => onChange([...value, { key: "", value: "" }])}>+ Add header</button>
    </div>
  );
}
// Export the data table as a CSV file (Excel-safe: UTF-8 BOM, quoted cells, formula-injection guard).
function exportDataCsv(columns, rows, name) {
  const esc = (v) => {
    let t = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t) && !/^[+-]?\d+(\.\d+)?$/.test(t) && !/^\+?[\d\s()-]+$/.test(t)) t = "'" + t;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const head = ["Name", "Phone", ...columns, "Channel", "Last updated"];
  const lines = [head, ...rows.map((r) => [
    r.name ?? "", r.phone ?? "",
    ...columns.map((c) => r.vars?.[c] ?? ""),
    r.channel ?? "", r.updatedAt ? new Date(r.updatedAt).toISOString() : "",
  ])].map((l) => l.map(esc).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = String(name || "flowbot").replace(/[^\w\-]+/g, "_").slice(0, 60);
  a.href = url; a.download = `${safe}-data-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Read-only table of collected variables: one row per contact, one column per variable.
function DataTable({ columns, rows }) {
  if (!rows.length) {
    return (
      <div style={{ padding: 28, textAlign: "center", color: "#64748b", fontSize: 13, border: "1px dashed #cbd5e1", borderRadius: 12, marginTop: 10, lineHeight: 1.6 }}>
        No data yet. The fields you set up in your flow (Collect Info and similar blocks) show up here next to the
        customer's name and phone number — your <b>simulator</b> tests appear too, with the phone shown as <b>simulator</b>.
        {columns.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 12 }}>
            Your columns: {columns.map((c) => (
              <span key={c} style={{ display: "inline-block", background: "#e2e8f0", color: "#334155", borderRadius: 999, padding: "1px 9px", margin: "2px 3px", fontWeight: 700 }}>{c}</span>
            ))}
          </div>
        )}
      </div>
    );
  }
  const th = { position: "sticky", top: 0, background: "#f1f5f9", textAlign: "left", padding: "8px 10px", fontSize: 11.5, fontWeight: 800, color: "#334155", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" };
  const td = { padding: "7px 10px", fontSize: 12.5, color: "#0f172a", borderBottom: "1px solid #f1f5f9", verticalAlign: "top", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  return (
    <div style={{ overflow: "auto", maxHeight: "58vh", border: "1px solid #e2e8f0", borderRadius: 10, marginTop: 10 }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={th}>Name</th>
            <th style={th}>Phone</th>
            {columns.map((c) => <th key={c} style={th}>{c}</th>)}
            <th style={th}>Channel</th>
            <th style={th}>Last updated</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td style={{ ...td, fontWeight: 700 }} title={r.name ?? ""}>
                {r.name ?? <span style={{ color: "#cbd5e1", fontWeight: 500 }}>—</span>}
              </td>
              <td style={{ ...td, fontWeight: 700 }}>
                {r.phone === "simulator"
                  ? <span style={{ background: "#ede9fe", color: "#5b21b6", borderRadius: 999, padding: "1px 8px", fontSize: 11.5 }}>simulator</span>
                  : r.phone ?? <span style={{ color: "#94a3b8", fontWeight: 500 }}>null</span>}
              </td>
              {columns.map((c) => (
                <td key={c} style={td} title={r.vars?.[c] ?? ""}>
                  {r.vars?.[c] ?? <span style={{ color: "#cbd5e1" }}>—</span>}
                </td>
              ))}
              <td style={{ ...td, color: "#64748b" }}>{r.channel}</td>
              <td style={{ ...td, color: "#64748b" }}>{fmtTs(r.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Toggle({ on, onChange }) {
  return (
    <button onClick={() => onChange(!on)} aria-pressed={on}
      style={{ width: 46, height: 26, borderRadius: 999, border: "none", cursor: "pointer", background: on ? "#25D366" : "#cbd5e1", position: "relative", transition: "background .15s", flex: "none" }}>
      <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .15s", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
    </button>
  );
}
function Trunc({ text }) {
  return <div style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.4 }}>{text.length > 62 ? text.slice(0, 62) + "…" : text}</div>;
}
function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 5 }}>{label}</div>
      {children}
    </div>
  );
}
function GenericConfig({ node, updateConfig }) {
  const patch = (key, value) => updateConfig(node.id, { [key]: value });
  return (
    <>
      {Object.entries(node.config || {}).map(([key, value]) => (
        <Field key={key} label={key.replace(/([A-Z])/g, " $1")}>
          {Array.isArray(value) ? (
            <ArrayEditor value={value} onChange={(next) => patch(key, next)} />
          ) : typeof value === "number" ? (
            <input style={styles.input} type="number" value={value} onChange={(e) => patch(key, Number(e.target.value))} />
          ) : longField(key, value) ? (
            <textarea style={styles.textarea} rows={3} value={value}
              onChange={(e) => patch(key, e.target.value)} />
          ) : (
            <input style={styles.input} value={value}
              onChange={(e) => patch(key, e.target.value)} />
          )}
        </Field>
      ))}
    </>
  );
}
function longField(key, value) {
  return /message|question|description|caption|note|policy|ack|notFound|thanks/i.test(key) || String(value || "").length > 54;
}
function ArrayEditor({ value, onChange }) {
  const isObjectList = value.some((item) => item && typeof item === "object" && !Array.isArray(item));
  const updateItem = (idx, next) => onChange(value.map((item, i) => (i === idx ? next : item)));
  const removeItem = (idx) => onChange(value.filter((_, i) => i !== idx));
  const addItem = () => {
    if (isObjectList) {
      const template = value[0] || { name: "New item", price: "" };
      onChange([...value, Object.fromEntries(Object.keys(template).map((k) => [k, k === "name" ? "New item" : ""]))]);
    } else {
      onChange([...value, "New option"]);
    }
  };
  return (
    <div>
      {value.map((item, idx) => (
        <div key={idx} style={{ marginBottom: 8, padding: 8, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
          {isObjectList ? Object.entries(item).map(([k, v]) => (
            <input key={k} style={{ ...styles.input, marginBottom: 6 }} placeholder={k} value={v}
              onChange={(e) => updateItem(idx, { ...item, [k]: e.target.value })} />
          )) : (
            <input style={styles.input} value={item} onChange={(e) => updateItem(idx, e.target.value)} />
          )}
          {value.length > 1 && <button style={{ ...styles.miniBtn, marginTop: 4 }} onClick={() => removeItem(idx)}>✕ remove</button>}
        </div>
      ))}
      <button style={styles.addBtn} onClick={addItem}>+ Add</button>
    </div>
  );
}

/* ---------- demo flow ---------- */
function demoNodes() {
  return [
    { id: "n1", type: "welcome", x: 40, y: 120, config: NODE_TYPES.welcome.defaults() },
    { id: "n2", type: "menu", x: 320, y: 100, config: NODE_TYPES.menu.defaults() },
    { id: "n3", type: "faq", x: 620, y: 30, config: NODE_TYPES.faq.defaults() },
    { id: "n4", type: "collect", x: 620, y: 200, config: NODE_TYPES.collect.defaults() },
    { id: "n5", type: "goodbye", x: 900, y: 200, config: NODE_TYPES.goodbye.defaults() },
  ];
}
function demoEdges() {
  return [
    { id: "e1", from: "n1", fromPort: 0, to: "n2" },
    { id: "e2", from: "n2", fromPort: 0, to: "n3" },
    { id: "e3", from: "n2", fromPort: 1, to: "n4" },
    { id: "e4", from: "n2", fromPort: 2, to: "n5" },
    { id: "e5", from: "n4", fromPort: 0, to: "n5" },
    { id: "e6", from: "n3", fromPort: 0, to: "n5" },
  ];
}

/* ---------- styles (light + colorful) ---------- */
const mono = "'JetBrains Mono','SF Mono',Menlo,Consolas,monospace";
const styles = {
  app: { height: "100vh", display: "flex", flexDirection: "column", background: "linear-gradient(160deg,#eef2f9 0%,#e8f4ee 100%)", color: "#0f172a", fontFamily: "'Sora','Segoe UI',system-ui,sans-serif", overflow: "hidden" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "10px 16px", borderBottom: "1px solid rgba(226,232,240,.9)", background: "rgba(255,255,255,.92)", backdropFilter: "blur(10px)", boxShadow: "0 2px 20px rgba(15,23,42,.07)" },
  logo: { width: 38, height: 38, borderRadius: 11, background: "linear-gradient(135deg,#25D366,#128C7E)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19, boxShadow: "0 6px 20px #25d36666, inset 0 1px 0 rgba(255,255,255,.35)" },
  tab: { padding: "8px 15px", borderRadius: 999, border: "1px solid #dbe3ee", background: "#ffffff", color: "#64748b", fontSize: 12.5, fontWeight: 700, cursor: "pointer" },
  tabActive: { background: "linear-gradient(135deg,#25D366,#128C7E)", borderColor: "transparent", color: "#ffffff", boxShadow: "0 5px 16px rgba(18,140,126,.4)" },
  toast: { position: "fixed", top: 70, left: "50%", transform: "translateX(-50%)", zIndex: 99, padding: "8px 18px", borderRadius: 10, border: "1px solid", fontSize: 13, fontWeight: 700, boxShadow: "0 10px 30px rgba(15,23,42,.15)" },
  overlay: { position: "fixed", inset: 0, zIndex: 90, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 },
  labCard: { width: 560, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 20, boxShadow: "0 24px 60px rgba(15,23,42,.25)" },

  designWrap: { flex: 1, display: "flex", minHeight: 0 },
  palette: { width: 230, padding: 14, borderRight: "1px solid #e2e8f0", overflowY: "auto", background: "#ffffff", flexShrink: 0 },
  paneTitle: { fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, color: "#0f766e", marginBottom: 8 },
  paletteItem: { display: "flex", gap: 10, alignItems: "flex-start", width: "100%", textAlign: "left", padding: 10, marginBottom: 8, borderRadius: 11, border: "1px solid #e5eaf2", background: "linear-gradient(180deg,#ffffff,#f8fafc)", cursor: "pointer", color: "inherit", fontFamily: "inherit", boxShadow: "0 1px 3px rgba(15,23,42,.04)" },
  tipBox: { marginTop: 10, padding: 10, fontSize: 11, color: "#64748b", background: "#f0fdf4", border: "1px dashed #86d5ac", borderRadius: 10, lineHeight: 1.5 },

  // canvas pans with touch; nodes set touchAction:none so dragging them doesn't scroll
  canvas: { flex: 1, position: "relative", overflow: "auto", backgroundImage: "radial-gradient(#c6d3e8 1.2px, transparent 1.2px)", backgroundSize: "22px 22px", backgroundColor: "#f1f5fb", touchAction: "pan-x pan-y", WebkitOverflowScrolling: "touch" },
  svg: { position: "absolute", top: 0, left: 0, pointerEvents: "none" },

  node: { position: "absolute", width: NODE_W, background: "#ffffff", border: "1.5px solid #e2e8f0", borderRadius: 13, boxShadow: "0 4px 16px rgba(15,23,42,.07)", userSelect: "none", touchAction: "none" },
  nodeHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", fontSize: 12, fontWeight: 800, borderRadius: "10px 10px 0 0", cursor: "grab" },
  entryBadge: { fontSize: 9, fontWeight: 800, background: "#25D366", color: "#ffffff", padding: "1px 6px", borderRadius: 6 },
  nodeBody: { padding: "8px 10px" },
  menuRow: { fontSize: 11, color: "#334155", background: "#f1f5f9", borderRadius: 6, padding: "3px 8px", marginTop: 5 },
  chip: { display: "inline-block", marginTop: 6, fontSize: 10, fontFamily: mono, color: "#7c3aed", background: "#7c3aed14", padding: "2px 8px", borderRadius: 6 },
  port: { position: "absolute", width: 14, height: 14, borderRadius: "50%", border: "2.5px solid #ffffff", cursor: "crosshair", zIndex: 5 },
  warnFloat: { position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", background: "#fff7ed", border: "1px solid #f59e0b", color: "#b45309", fontSize: 12, padding: "6px 14px", borderRadius: 8, boxShadow: "0 6px 20px rgba(15,23,42,.12)" },

  inspector: { width: 260, padding: 14, borderLeft: "1px solid #e2e8f0", overflowY: "auto", background: "#ffffff", flexShrink: 0 },

  /* mobile: palette slides in from the left, inspector rises as a bottom sheet */
  paletteDrawer: { position: "fixed", top: 0, left: 0, bottom: 0, width: "min(320px, 85vw)", zIndex: 70, borderRight: "1px solid #e2e8f0", boxShadow: "12px 0 40px rgba(15,23,42,.2)" },
  drawerBackdrop: { position: "fixed", inset: 0, zIndex: 65, background: "rgba(15,23,42,.4)" },
  inspectorSheet: { position: "fixed", left: 0, right: 0, bottom: 0, width: "auto", maxHeight: "58vh", zIndex: 60, borderLeft: "none", borderTop: "1px solid #e2e8f0", borderRadius: "16px 16px 0 0", boxShadow: "0 -12px 40px rgba(15,23,42,.2)" },
  fab: { position: "fixed", bottom: 16, left: 16, zIndex: 40, padding: "12px 18px", fontSize: 14, fontWeight: 800, borderRadius: 999, border: "none", background: "linear-gradient(135deg,#25D366,#128C7E)", color: "#ffffff", cursor: "pointer", fontFamily: "inherit", boxShadow: "0 8px 24px rgba(18,140,126,.4)" },
  input: { boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: "1px solid #d6dee9", background: "#ffffff", color: "#0f172a", fontSize: 12.5, outline: "none", fontFamily: "inherit", width: "100%" },
  textarea: { width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: "1px solid #d6dee9", background: "#ffffff", color: "#0f172a", fontSize: 12.5, outline: "none", resize: "vertical", fontFamily: "inherit" },
  miniBtn: { padding: "4px 8px", fontSize: 11, borderRadius: 6, border: "1px solid #dbe3ee", background: "#ffffff", color: "#64748b", cursor: "pointer", fontFamily: "inherit" },
  addBtn: { width: "100%", padding: "7px", fontSize: 12, fontWeight: 700, borderRadius: 8, border: "1px dashed #059669", background: "transparent", color: "#059669", cursor: "pointer", fontFamily: "inherit" },
  dangerBtn: { width: "100%", marginTop: 8, padding: "8px", fontSize: 12, fontWeight: 700, borderRadius: 8, border: "1px solid #fecdd3", background: "#fff1f2", color: "#e11d48", cursor: "pointer", fontFamily: "inherit" },
  primaryBtn: { padding: "9px 18px", fontSize: 13, fontWeight: 800, borderRadius: 10, border: "none", background: "linear-gradient(135deg,#2ce07a 0%,#25D366 45%,#128C7E 100%)", color: "#ffffff", cursor: "pointer", fontFamily: "inherit", boxShadow: "0 6px 18px rgba(18,140,126,.38), inset 0 1px 0 rgba(255,255,255,.28)" },
  ghostBtn: { padding: "8px 14px", fontSize: 12.5, fontWeight: 700, borderRadius: 9, border: "1px solid #c8e6d5", background: "#f0fdf4", color: "#0f766e", cursor: "pointer", fontFamily: "inherit" },

  codeWrap: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0, padding: 16, gap: 10 },
  codeBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  warnBar: { padding: "8px 12px", borderRadius: 8, background: "#fff7ed", border: "1px solid #f59e0b", color: "#b45309", fontSize: 12 },
  codeBox: { flex: 1, margin: 0, overflow: "auto", background: "#0f172a", border: "1px solid #1e293b", borderRadius: 12, padding: 16, fontSize: 11.5, lineHeight: 1.55, color: "#86efac", fontFamily: mono, whiteSpace: "pre", boxShadow: "0 10px 30px rgba(15,23,42,.15)" },
  inlineCode: { fontFamily: mono, fontSize: 11, background: "#e8eef7", padding: "1px 6px", borderRadius: 5, color: "#0f766e" },

  activateWrap: { flex: 1, display: "flex", gap: 18, padding: 18, overflow: "auto", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "center" },
  credCard: { width: 360, maxWidth: "100%", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18, boxShadow: "0 14px 40px rgba(15,23,42,.09)" },
  liveBox: { marginTop: 14, padding: 12, borderRadius: 12, background: "linear-gradient(160deg,#ecfdf5,#f0fdf9)", border: "1px solid #34d399", boxShadow: "0 6px 20px rgba(52,211,153,.15)" },
  liveBadge: { fontSize: 9.5, fontWeight: 800, letterSpacing: 1, color: "#ffffff", background: "linear-gradient(135deg,#22c55e,#059669)", padding: "2px 8px", borderRadius: 999, boxShadow: "0 0 0 3px rgba(34,197,94,.18)", animation: "none" },

  phone: { width: 340, maxWidth: "100%", height: "min(560px, calc(100dvh - 180px))", minHeight: 380, display: "flex", flexDirection: "column", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 22, overflow: "hidden", boxShadow: "0 20px 50px rgba(15,23,42,.18)" },
  phoneHeader: { display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "linear-gradient(135deg,#128C7E,#25D366)", color: "#ffffff" },
  avatar: { width: 32, height: 32, borderRadius: "50%", background: "rgba(255,255,255,.25)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 },
  phoneBody: { flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 7, backgroundColor: "#efeae2", backgroundImage: "radial-gradient(#dcd3c3 1px, transparent 1px)", backgroundSize: "16px 16px" },
  bubble: { maxWidth: "80%", padding: "8px 11px", borderRadius: 12, fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap" },
  bubbleBot: { background: "#ffffff", border: "1px solid #e5decf", borderTopLeftRadius: 3 },
  bubbleMe: { background: "#d9fdd3", color: "#0b3d2c", borderTopRightRadius: 3 },
  phoneInput: { display: "flex", gap: 8, padding: 10, borderTop: "1px solid #e2e8f0", background: "#f8fafc" },

  /* AI Builder side panel */
  aiPanel: { position: "fixed", top: 0, right: 0, bottom: 0, width: "min(370px, 100vw)", zIndex: 85, display: "flex", flexDirection: "column", background: "#ffffff", borderLeft: "1px solid #e2e8f0", boxShadow: "-12px 0 40px rgba(15,23,42,.18)" },
  aiHeader: { display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", background: "linear-gradient(135deg,#7c3aed,#a855f7)", color: "#ffffff" },
  aiSettings: { padding: "10px 12px", borderBottom: "1px solid #e2e8f0", background: "#faf5ff" },
  aiBody: { flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 7, background: "#f8fafc" },
  aiBubbleMe: { background: "linear-gradient(135deg,#7c3aed,#a855f7)", color: "#ffffff", borderTopRightRadius: 3 },
  aiBubbleBot: { background: "#ffffff", border: "1px solid #e2e8f0", borderTopLeftRadius: 3, color: "#334155" },
  aiInputRow: { display: "flex", gap: 8, padding: 10, borderTop: "1px solid #e2e8f0", background: "#ffffff" },
};