// FlowBot editor configuration and block metadata.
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
    }),
  },
  ai_employee: {
    label: "GLM AI Employee", icon: "👩‍💼", color: "#7C3AED",
    desc: "Premium AI Employee powered by GLM-5.3-Flash through Sarvam. Standard value ₹2,000/employee/month — currently included in Starter. Configure its business instructions and greeting.",
    defaults: () => ({
      greeting: "👋 Hi! I'm your support assistant. How can I help you today?",
      context: "You are a helpful customer-support employee. Follow the business instructions exactly. Be friendly, concise and accurate. Never invent prices, policies, order status or availability. If unsure, ask a clarifying question or offer human support.",
      tone: "friendly",
      customTone: "",
      captureInstructions: "",
      errorMessage: "Sorry, I'm having trouble replying right now. Please try again shortly.",
    }),
  },
  ai_employee_sarvam: {
    label: "AI Employee", icon: "👩‍💼", color: "#7C3AED",
    desc: "Premium AI Employee powered by GLM-5.3-Flash through Sarvam API. Standard value ₹2,000/employee/month — currently included in Starter. Configure its business instructions and greeting.",
    defaults: () => ({
      greeting: "👋 Hi! I'm your support assistant. How can I help you today?",
      context: "You are a helpful customer-support employee. Follow the business instructions exactly. Be friendly, concise and accurate. Never invent prices, policies, order status or availability. If unsure, ask a clarifying question or offer human support.",
      tone: "friendly",
      customTone: "",
      captureInstructions: "",
      errorMessage: "Sorry, I'm having trouble replying right now. Please try again shortly.",
    }),
  },
  ai_employee_pro: {
    label: "AI Employee Pro", icon: "🧠", color: "#6D28D9",
    desc: "Everything the AI Employee does, plus it asks you on WhatsApp when it doesn't know an answer, replies to the waiting customer once you answer, remembers it forever, and reminds customers before their appointments. Set your number in the Learning Center.",
    defaults: () => ({
      greeting: "👋 Hi! I'm your support assistant. How can I help you today?",
      context: "You are a helpful customer-support employee. Follow the business instructions exactly. Be friendly, concise and accurate. Never invent prices, policies, order status or availability. When you do not know something business-specific, say you are checking with the team — it will be escalated to the owner and answered here.",
      tone: "friendly",
      customTone: "",
      captureInstructions: "",
      schedulerEnabled: true,
      errorMessage: "Sorry, I'm having trouble replying right now. Please try again shortly.",
    }),
  },
  image_reader: {
    label: "Image Reader", icon: "📷", color: "#0EA5E9",
    desc: "Asks the customer for a photo and reads it — a prescription, a meter, a damaged part, a payment screenshot. What it reads goes into a variable, and the block branches on whether it could read it.",
    // Numbered per block, so a flow that reads two photos keeps two answers instead of
    // the second quietly overwriting the first.
    defaults: (nodes = []) => {
      const n = nodes.filter((node) => node?.type === "image_reader").length + 1;
      const field = `image_${n}_text`;
      return {
        prompt: "Please send a photo and I'll take a look.",
        instructions: "Say what this photo shows in a few plain sentences, and include any text, numbers or amounts that matter. No headings or bullet points. Keep it under 80 words.",
        field,
        showOutput: true,
        ack: `Got it — here's what I can see:\n\n{${field}}`,
        retryMessage: "I need a photo for this — please send the picture itself.",
        skipMessage: "No problem — let's carry on without the photo.",
        failureMessage: "I couldn't read that image, sorry.",
        maxAttempts: 2,
      };
    },
    outputs: () => 2,
  },
  ai_sales_employee: {
    label: "AI Sales Employee", icon: "🤝", color: "#C2410C",
    desc: "Everything AI Employee Pro does, tuned to sell: understands the customer's problem before pitching, recommends from your Store Catalog blocks, handles objections, takes the initiative and asks for the sale. Quotes only real prices, stock and offers.",
    defaults: () => ({
      greeting: "👋 Hi! Tell me what you're looking for and I'll help you find the right one.",
      context: "You sell for this business. Follow the SOP and product information given to you exactly. Never invent a price, discount, stock level or delivery promise.",
      tone: "friendly",
      customTone: "",
      captureInstructions: "Save the customer's name, what they are looking for, their budget, the product they chose, what they have ordered before, objections they raised, and anything else they tell you about themselves.",
      schedulerEnabled: true,
      imageReading: true,
      errorMessage: "Sorry, I'm having trouble replying right now. Please try again shortly.",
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
const PREMIUM_BLOCK_TYPES = new Set(["ai_takeover", "ai_shopping_assistant", "ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"]);
const isPremiumBlock = (type) => PREMIUM_BLOCK_TYPES.has(type) || String(type || "").startsWith("shopify_");

const BLOCK_CATEGORIES = [
  { id: "conversation", label: "Conversation", icon: "💬", blocks: ["welcome", "text", "menu", "clickable_menu", "quick_reply", "interactive_list", "language", "goodbye"] },
  { id: "lead", label: "Leads & Forms", icon: "🎯", blocks: ["collect", "collect_name", "collect_email", "collect_phone", "collect_address", "collect_number", "lead_qualify", "appointment", "booking_confirm", "csat", "feedback"] },
  { id: "commerce", label: "Sales", icon: "🛍️", blocks: ["product_card"] },
  { id: "mini-store", label: "WhatsApp Mini Store", icon: "🏪", blocks: ["catalog", "store_catalog", "cart", "product_search", "order_status", "tracking_link", "order_billing", "payment_gateway", "payment_link", "coupon", "return_policy", "shipping_info", "abandoned_cart", "review_request"] },
  { id: "logic", label: "Logic & Data", icon: "🔀", blocks: ["condition", "business_hours", "set_variable", "global_variables", "math_operations", "tag_customer", "save_note", "delay"] },
  { id: "ai", label: "AI", icon: "🤖", blocks: ["ai_reply", "ai_takeover", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee", "ai_shopping_assistant", "image_reader"] },
  { id: "integrations", label: "Integrations", icon: "🔌", blocks: ["http_request", "shopify_trigger", "shopify_list_products", "shopify_search_products", "shopify_get_product", "shopify_get_inventory", "shopify_create_product", "shopify_update_product", "shopify_list_orders", "shopify_get_order", "shopify_update_order", "shopify_add_order_tags", "shopify_create_draft_order", "shopify_action", "send_email"] },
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
  image_reader: ["read", "no photo"],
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

export { NODE_W, MODEL_OPTIONS, CHAT_MODEL_DEFAULTS, TIME_ZONE_OPTIONS, ModelSelect, NODE_TYPES, PREMIUM_BLOCK_TYPES, isPremiumBlock, BLOCK_CATEGORIES, shopifyActionTypes, menuLikeTypes, branchLabels, STEP_KINDS, stepDefaults, stepSummary, customSteps, lastChoice };
