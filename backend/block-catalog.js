// Canonical built-in block reference for AI Builder and MCP clients.
// Keep this list aligned with frontend/src/App.jsx NODE_TYPES and backend/engine.js.
const BLOCKS = [
  ["welcome","Welcome Message","Entry point; greets the customer on their first message.",["message"],"single"],
  ["menu","Menu Options","Numbered menu; each option is a separate branch.",["prompt","options"],"options"],
  ["clickable_menu","Clickable Menu","WhatsApp tappable reply buttons; up to 3 short options.",["prompt","options"],"options"],
  ["faq","FAQ Auto-Reply","Keyword-to-answer table; customer types 0 to continue.",["pairs"],"single"],
  ["collect","Collect Info","Asks a question and saves the reply in the configured variable.",["question","field"],"single"],
  ["goodbye","Goodbye / Handoff","Ends the conversation; no outgoing ports.",["message"],"none"],
  ["text","Text Message","Sends a plain message and continues.",["message"],"single"],
  ["quick_reply","Quick Replies","Choice list; each choice gets a branch.",["prompt","options"],"options"],
  ["link","Send Link","Sends a URL with a message.",["message","url"],"single"],
  ["image","Image / Media Link","Sends a media URL as a WhatsApp-safe text link.",["caption","url"],"single"],
  ["coupon","Coupon Code","Shares an offer or discount code.",["message","code"],"single"],
  ["product_card","Product Card","Shows one product with price, details and link.",["name","price","description","link"],"single"],
  ["catalog","Mini Catalog","Lists products or services inside chat.",["title","items"],"single"],
  ["product_search","Product Search","Asks for a keyword and branches when a product is found or not found.",["question","notFound","items"],"two:found,not_found"],
  ["order_status","Order Status","Collects an order ID and stores {orderId}.",["question","ack"],"single"],
  ["tracking_link","Tracking Link","Collects a tracking ID and returns a tracking URL.",["question","baseUrl","ack"],"single"],
  ["appointment","Appointment Booking","Collects a preferred date/time and stores {appointmentTime}.",["question","ack"],"single"],
  ["booking_confirm","Booking Confirm","Confirms a booking using collected variables.",["message"],"single"],
  ["lead_qualify","Lead Qualification","Branches by lead intent, budget or need.",["prompt","options"],"options"],
  ["collect_email","Collect Email","Asks for and validates an email; stores {email}.",["question","ack"],"single"],
  ["collect_phone","Collect Phone","Asks for a phone number; stores {phone}.",["question","ack"],"single"],
  ["collect_address","Collect Address","Asks for an address; stores {address}.",["question","ack"],"single"],
  ["csat","CSAT Rating","Collects a 1–5 satisfaction score; one branch per rating.",["question","field","thanks"],"five:1,2,3,4,5"],
  ["feedback","Feedback","Collects free-text feedback as {feedback}.",["question","ack"],"single"],
  ["language","Language Router","Lets customers choose a language; one branch per option.",["prompt","options"],"options"],
  ["business_hours","Business Hours","Branches using local business timezone and opening hours.",["timezone","startTime","endTime","openMessage","closedMessage"],"two:open,closed"],
  ["human_handoff","Human Handoff","Marks the conversation as handed to a human; does not create a resolver ticket.",["message"],"single"],
  ["human_handoff_resolver","Human Handover (Resolver)","Pauses only this customer's bot, sends a numeric WhatsApp ticket to a configured resolver, and resumes when the authorized resolver sends #TICKET_ID to the bot number. Incoming Message.Received webhook must stay enabled.",["resolverName","countryCode","phone","message"],"terminal"],
  ["tag_customer","Tag Customer","Adds a tag to the customer's session variables.",["tag","message"],"single"],
  ["set_variable","Set Variable","Stores a fixed or interpolated value in a variable.",["field","value","message"],"single"],
  ["condition","Condition","Compares a variable and branches true/false.",["field","operator","value","trueMessage","falseMessage"],"two:true,false"],
  ["save_note","Save Note","Stores an internal note in a session variable.",["field","note","message"],"single"],
  ["delay","Delay / Wait","Pauses a few seconds before continuing in live WhatsApp delivery.",["seconds"],"single"],
  ["interactive_list","Interactive List","WhatsApp tappable list with up to 10 options; one branch per option.",["prompt","options"],"options"],
  ["media","Media (image/video/doc)","Sends image, video, document or audio by URL with caption.",["mediaType","url","caption"],"single"],
  ["send_email","Send Email","Sends a notification through SMTP or configured email endpoint; branches success/error.",["mode","host","port","username","appPassword","from","url","to","subject","body","successMessage","errorMessage"],"two:success,error"],
  ["http_request","HTTP Request / API","Calls an external API and saves the response; branches success/error.",["method","url","headers","body","saveAs","jsonPath","successMessage","errorMessage"],"two:success,error"],
  ["ai_reply","AI Reply (your API key)","Optional BYOK AI chat mode; customer types 0 to return to the flow. Never put API keys in generated configs.",["greeting","context","provider","apiKey","model","baseUrl","errorMessage"],"single"],
  ["payment_link","Payment Link","Shares a checkout or payment URL.",["message","url"],"single"],
  ["return_policy","Return Policy","Answers returns and exchange questions.",["message"],"single"],
  ["shipping_info","Shipping Info","Answers delivery fee and timeline questions.",["message"],"single"],
  ["abandoned_cart","Cart Recovery","Sends a cart recovery nudge.",["message"],"single"],
  ["review_request","Review Request","Asks a happy customer for a review.",["message"],"single"],
  ["collect_number","Collect Number","Asks for a numeric answer and validates it.",["question","field","ack"],"single"],
  ["location","Location / Map","Sends an address and optional map link.",["title","address","mapsUrl"],"single"],
  ["contact_card","Contact Card","Shares phone, email and website details.",["title","phone","email","website"],"single"],
  ["custom","Custom Block (Block Lab)","Runs configured steps in order; choice may only be the last step and creates one output per choice.",["label","icon","color","steps"],"custom"]
];

const STEP_KINDS = [
  { kind: "say", fields: ["message"], description: "Send a message." },
  { kind: "ask", fields: ["question","field","validate","ack"], description: "Ask and save an answer; optional validation text/number/email/phone." },
  { kind: "set", fields: ["field","value"], description: "Set a variable." },
  { kind: "api", fields: ["method","url","headers","body","field","jsonPath","errorMessage"], description: "Call an API and save a response." },
  { kind: "ai", fields: ["provider","apiKey","model","baseUrl","greeting","context","errorMessage"], description: "Run BYOK AI chat; never include the owner's API key." },
  { kind: "choice", fields: ["prompt","options"], description: "Branch by choice; must be the final custom step." }
];

const PORT_RULES = [
  "Exactly one welcome block per flow; it is the entry point and cannot receive connections.",
  "menu, clickable_menu, quick_reply, lead_qualify, language and interactive_list: one output per configured option, indexed from 0 in option order.",
  "condition: port 0=true, port 1=false.",
  "business_hours: port 0=open, port 1=closed.",
  "product_search: port 0=found, port 1=not found.",
  "http_request and send_email: port 0=success, port 1=error.",
  "csat: five outputs for ratings 1 through 5.",
  "goodbye has zero outputs. Other single-path blocks use output 0.",
  "human_handoff_resolver pauses the customer session and is a terminal handover in live runtime; the resolver's #TICKET_ID reply resumes the customer session. Keep the incoming Message.Received webhook enabled.",
  "AI Reply and custom AI steps use the bot owner's BYOK key; never embed secrets in workflow config.",
  "Live engine execution is deterministic except explicit AI Reply/custom AI blocks. MCP simulation is isolated and must not send real messages."
];

const OUTPUTS = {
  none: 0, single: 1, terminal: 0,
  "two:found,not_found": 2, "two:open,closed": 2,
  "two:true,false": 2, "two:success,error": 2,
  "five:1,2,3,4,5": 5
};
function outputCount(type, config = {}) {
  const entry = BLOCKS.find((x) => x[0] === type);
  if (!entry) return null;
  if (entry[4] === "options") return Array.isArray(config.options) ? config.options.length : 0;
  if (entry[4] === "custom") {
    const steps = Array.isArray(config.steps) ? config.steps : [];
    const last = steps[steps.length - 1];
    return last?.kind === "choice" ? (last.options || []).length : 1;
  }
  return OUTPUTS[entry[4]] ?? 1;
}
function getBlock(type) {
  const b = BLOCKS.find((x) => x[0] === type);
  return b ? { type: b[0], label: b[1], description: b[2], configFields: b[3], outputRule: b[4], outputs: b[4] === "options" ? "one per config.options item" : b[4] === "custom" ? "one per final choice option, otherwise one" : outputCount(type, {}) } : null;
}
function listBlocks() {
  return BLOCKS.map((b) => getBlock(b[0]));
}
function searchBlocks(query) {
  const q = String(query || "").toLowerCase().trim();
  return listBlocks().filter((b) => !q || [b.type,b.label,b.description,...b.configFields].join(" ").toLowerCase().includes(q));
}
module.exports = { BLOCKS, STEP_KINDS, PORT_RULES, outputCount, getBlock, listBlocks, searchBlocks };
