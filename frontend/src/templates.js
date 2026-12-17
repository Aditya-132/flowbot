/* ============================================================
   Ready-made bot templates — realistic, fully wired flows
   (15+ blocks each) that work in the simulator and live bots.
   Coordinates are laid out on a simple column/row grid.
   ============================================================ */

const at = (col, row) => ({ x: 40 + col * 310, y: 40 + row * 130 });
const N = (id, type, col, row, config) => ({ id, type, ...at(col, row), config });
const E = (from, fromPort, to) => ({ id: `${from}-${fromPort}-${to}`, from, fromPort, to });

/* ---------------- 🍽️ Spice Villa — Restaurant ---------------- */
const restaurant = {
  name: "Spice Villa Restaurant",
  emoji: "🍽️",
  desc: "Table booking, food orders, menu & offers, location, staff handoff — 20 blocks.",
  nodes: () => [
    N("w", "welcome", 0, 2, { message: "🍛 Welcome to Spice Villa! I'm your dining assistant — bookings, orders and more, right here on WhatsApp." }),
    N("bh", "business_hours", 1, 2, { timezone: "Asia/Kolkata", startHour: 11, endHour: 23, openMessage: "🟢 We're open right now (11 AM – 11 PM).", closedMessage: "" }),
    N("closed", "text", 2, 0, { message: "🌙 We're closed at the moment (open 11 AM – 11 PM), but you can still book a table or browse the menu!" }),
    N("m", "menu", 2, 2, { prompt: "How can I serve you today?", options: ["Book a table", "Order food", "Menu & offers", "Location & timings", "Talk to our staff"] }),
    // — Book a table —
    N("bkname", "collect", 3, 0, { question: "Lovely! What name should I book the table under?", field: "name" }),
    N("bkphone", "collect_phone", 4, 0, { question: "And your phone number, {name}?", ack: "Got it 👍" }),
    N("bkguests", "collect", 5, 0, { question: "How many guests should I expect?", field: "guests" }),
    N("appt", "appointment", 6, 0, { question: "Which date & time would you like? (e.g. 25 Dec, 8 PM)", ack: "One moment…" }),
    N("confirm", "booking_confirm", 7, 1, { message: "🎉 Done! Table for {guests} booked under {name} for {appointmentTime}. We'll hold it for 15 minutes past the hour." }),
    // — Order food —
    N("cat", "catalog", 3, 2, { title: "👨‍🍳 Today's specials", items: [
      { name: "Butter Chicken + Naan", price: "₹349" },
      { name: "Paneer Tikka Masala", price: "₹299" },
      { name: "Hyderabadi Biryani", price: "₹329" },
      { name: "Dal Makhani + Rice", price: "₹249" },
      { name: "Gulab Jamun (2 pc)", price: "₹99" },
    ] }),
    N("order", "collect", 4, 2, { question: "Type the dishes you'd like to order (e.g. 1 Biryani, 2 Naan):", field: "order" }),
    N("addr", "collect_address", 5, 2, { question: "Where should we deliver? Please share your full address:", ack: "📍 Address saved." }),
    N("pay", "payment_link", 6, 2, { message: "🧾 Order noted: {order}\nPay securely here and we'll start cooking:", url: "https://rzp.io/l/spicevilla-pay" }),
    // — Menu & offers —
    N("menucard", "link", 3, 4, { message: "📜 Our full menu card:", url: "https://spicevilla.example.com/menu.pdf" }),
    N("coup", "coupon", 4, 4, { message: "🎁 Weekday special — 10% off on orders above ₹499:", code: "TASTY10" }),
    // — Location —
    N("loc", "text", 3, 5.5, { message: "📍 Spice Villa, 12 MG Road, Pune 411001\n🕚 Open daily 11 AM – 11 PM\n📞 +91 98765 43210" }),
    N("map", "link", 4, 5.5, { message: "🗺️ Find us on Google Maps:", url: "https://maps.google.com/?q=Spice+Villa+MG+Road+Pune" }),
    // — Staff + wrap-up —
    N("staff", "human_handoff", 3, 7, { message: "🙋 Connecting you to our team — someone will reply here within a few minutes." }),
    N("csat", "csat", 7, 3, { question: "Before you go — rate your experience with me (1–5):", field: "rating", thanks: "Thanks for the {rating}/5! 🙏" }),
    N("bye", "goodbye", 8, 3, { message: "Thank you for choosing Spice Villa! 🌶️ Send any message to start again." }),
  ],
  edges: () => [
    E("w", 0, "bh"),
    E("bh", 0, "m"), E("bh", 1, "closed"), E("closed", 0, "m"),
    E("m", 0, "bkname"), E("bkname", 0, "bkphone"), E("bkphone", 0, "bkguests"),
    E("bkguests", 0, "appt"), E("appt", 0, "confirm"), E("confirm", 0, "csat"),
    E("m", 1, "cat"), E("cat", 0, "order"), E("order", 0, "addr"), E("addr", 0, "pay"), E("pay", 0, "csat"),
    E("m", 2, "menucard"), E("menucard", 0, "coup"), E("coup", 0, "bye"),
    E("m", 3, "loc"), E("loc", 0, "map"), E("map", 0, "bye"),
    E("m", 4, "staff"), E("staff", 0, "bye"),
    E("csat", 0, "bye"),
  ],
};

/* ---------------- 🏦 SafeBank — Bank support ---------------- */
const bank = {
  name: "SafeBank Assistant",
  emoji: "🏦",
  desc: "Account services, card block, loan leads, branch info, FAQ, agent handoff — 19 blocks.",
  nodes: () => [
    N("w", "welcome", 0, 2, { message: "🏦 Welcome to SafeBank! I'm your 24×7 virtual assistant. I never ask for OTPs, PINs or passwords." }),
    N("lang", "language", 1, 2, { prompt: "Choose your language / भाषा चुनें:", options: ["English", "हिन्दी"] }),
    N("m", "menu", 2, 2, { prompt: "How can I help you today?", options: ["Account services", "Cards", "Loans", "Branch & timings", "FAQs", "Talk to an agent"] }),
    // — Account services —
    N("acct", "menu", 3, 0, { prompt: "Account services:", options: ["Check balance", "Mini statement", "Update details"] }),
    N("bal", "collect", 4, 0, { question: "🔐 For verification, share the LAST 4 digits of your account number:", field: "acct4" }),
    N("baltxt", "text", 5, 0, { message: "✅ Verified account ••••{acct4}. Your balance and mini statement have been sent by SMS to your registered mobile number." }),
    // — Cards —
    N("cards", "quick_reply", 3, 2, { prompt: "Card services:", options: ["🚫 Block my card", "💳 Apply for a new card"] }),
    N("blockc", "collect", 4, 2, { question: "⚠️ Share the LAST 4 digits of the card to block:", field: "card4" }),
    N("blocked", "text", 5, 2, { message: "🚫 Card ending ••••{card4} has been blocked immediately. Reference: SB-{card4}-BLK. A replacement card reaches you in 5–7 working days." }),
    N("applylink", "link", 4, 3.2, { message: "💳 Compare and apply for credit & debit cards here:", url: "https://safebank.example.com/cards" }),
    // — Loans —
    N("loans", "lead_qualify", 3, 4.5, { prompt: "Which loan are you interested in?", options: ["🏠 Home loan @ 8.4%", "🚗 Car loan @ 9.1%", "👤 Personal loan @ 11.5%"] }),
    N("lphone", "collect_phone", 4, 4.5, { question: "Great choice! Share your phone number and our loan officer will call you within 24 hours:", ack: "📞 Number saved." }),
    N("ltag", "tag_customer", 5, 4.5, { tag: "loan_lead", message: "📝 You're registered for: {lead_qualify_choice}. Our officer will call you shortly." }),
    // — Branch, FAQs, agent —
    N("branch", "business_hours", 3, 6, { timezone: "Asia/Kolkata", startHour: 9, endHour: 17, openMessage: "🟢 Branches are open right now (Mon–Sat, 9 AM – 5 PM).", closedMessage: "🔴 Branches are closed now (Mon–Sat, 9 AM – 5 PM)." }),
    N("baddr", "text", 4, 6, { message: "🏢 Nearest branch: SafeBank, 45 FC Road, Pune 411004\nIFSC: SAFE0000123 · ATM available 24×7" }),
    N("faqs", "faq", 3, 7.5, { pairs: [
      { k: "interest", a: "Savings account interest is 4% p.a., credited quarterly." },
      { k: "ifsc", a: "Our IFSC code is SAFE0000123 (FC Road branch)." },
      { k: "minimum", a: "Minimum balance is ₹2,000 for savings accounts (zero for salary accounts)." },
      { k: "netbanking", a: "Register for netbanking at safebank.example.com/register with your debit card." },
    ] }),
    N("agent", "human_handoff", 3, 9, { message: "🙋 Connecting you to a SafeBank agent. Average wait time: under 5 minutes." }),
    N("csat", "csat", 6, 2, { question: "How was my help today? Rate 1–5:", field: "rating", thanks: "Thank you for the {rating}/5! 🙏" }),
    N("bye", "goodbye", 7, 2, { message: "Thanks for banking with SafeBank! 🏦 Stay alert: we NEVER call to ask for OTP or PIN. Send any message to start again." }),
  ],
  edges: () => [
    E("w", 0, "lang"), E("lang", 0, "m"), E("lang", 1, "m"),
    E("m", 0, "acct"), E("acct", 0, "bal"), E("acct", 1, "bal"), E("acct", 2, "agent"),
    E("bal", 0, "baltxt"), E("baltxt", 0, "csat"),
    E("m", 1, "cards"), E("cards", 0, "blockc"), E("blockc", 0, "blocked"), E("blocked", 0, "csat"),
    E("cards", 1, "applylink"), E("applylink", 0, "bye"),
    E("m", 2, "loans"), E("loans", 0, "lphone"), E("loans", 1, "lphone"), E("loans", 2, "lphone"),
    E("lphone", 0, "ltag"), E("ltag", 0, "bye"),
    E("m", 3, "branch"), E("branch", 0, "baddr"), E("branch", 1, "baddr"), E("baddr", 0, "bye"),
    E("m", 4, "faqs"), E("faqs", 0, "csat"),
    E("m", 5, "agent"), E("agent", 0, "bye"),
    E("csat", 0, "bye"),
  ],
};

/* ---------------- ♟️ GrandMaster Academy — Chess coach ---------------- */
const chess = {
  name: "GrandMaster Chess Academy",
  emoji: "♟️",
  desc: "Trial lessons by level, courses & payment, daily puzzle, FAQ — 17 blocks.",
  nodes: () => [
    N("w", "welcome", 0, 2, { message: "♟️ Namaste! I'm the assistant of FM Arjun Rao (FIDE 2350). I handle trial lessons, courses and daily puzzles for the academy." }),
    N("m", "menu", 1, 2, { prompt: "What would you like to do?", options: ["Book a FREE trial lesson", "Courses & pricing", "Today's puzzle", "Ask a question", "Contact the coach"] }),
    // — Trial lesson —
    N("level", "lead_qualify", 2, 0, { prompt: "What's your current level?", options: ["Beginner (unrated / <1000)", "Intermediate (1000–1600)", "Advanced (1600+)"] }),
    N("lname", "collect", 3, 0, { question: "Great! What's the student's name?", field: "name" }),
    N("lemail", "collect_email", 4, 0, { question: "Which email should I send the meeting link to?", ack: "📧 Saved." }),
    N("sched", "appointment", 5, 0, { question: "Which day & time works for the 30-min trial? (Mon–Sat, 4–9 PM IST)", ack: "Checking the coach's calendar…" }),
    N("bconfirm", "booking_confirm", 6, 0, { message: "✅ Trial booked! {name} · {lead_qualify_choice} · {appointmentTime}. The Google Meet link is on its way to {email}. 🎯" }),
    // — Courses —
    N("courses", "catalog", 2, 2, { title: "📚 Academy courses (live, online)", items: [
      { name: "Pawn to Queen — Beginner batch (12 classes)", price: "₹3,999" },
      { name: "Tactics Bootcamp — Intermediate (8 classes)", price: "₹4,999" },
      { name: "Master Endgames — Advanced (10 classes)", price: "₹7,499" },
      { name: "1-on-1 with FM Arjun (per hour)", price: "₹1,500" },
    ] }),
    N("ccoup", "coupon", 3, 2, { message: "🎁 New student offer — 20% off your first course:", code: "CHESS20" }),
    N("cpay", "payment_link", 4, 2, { message: "Enroll now — pay securely here:", url: "https://rzp.io/l/gm-academy" }),
    // — Puzzle —
    N("puzzle", "image", 2, 4, { caption: "🧩 Daily puzzle — White to move and mate in 2. Think before you peek!", url: "https://lichess.org/training/daily" }),
    N("pshow", "quick_reply", 3, 4, { prompt: "Ready?", options: ["Show the solution", "I'll solve it myself 💪"] }),
    N("sol", "text", 4, 4, { message: "♛ Solution: 1. Qh7+!! Kxh7 2. Rh3# — the classic queen sacrifice. Want more? Book a trial lesson!" }),
    // — FAQ + contact —
    N("faqs", "faq", 2, 5.7, { pairs: [
      { k: "age", a: "We coach students from age 5 to adults — batches are grouped by level, not age." },
      { k: "online", a: "All classes are live on Google Meet with an interactive board (Lichess)." },
      { k: "fees", a: "Group courses start at ₹3,999. 1-on-1 with the coach is ₹1,500/hour." },
      { k: "timing", a: "Classes run Mon–Sat between 4 PM and 9 PM IST." },
    ] }),
    N("coach", "human_handoff", 2, 7.2, { message: "🙋 I've pinged Coach Arjun — he replies personally between games, usually within a few hours." }),
    N("csat", "csat", 6, 2.5, { question: "Rate your experience with the academy bot (1–5):", field: "rating", thanks: "Thanks for the {rating}/5! ♟️" }),
    N("bye", "goodbye", 7, 2.5, { message: "Thanks for visiting GrandMaster Academy! Keep calm and play the Sicilian. ♟️ Send any message to start again." }),
  ],
  edges: () => [
    E("w", 0, "m"),
    E("m", 0, "level"), E("level", 0, "lname"), E("level", 1, "lname"), E("level", 2, "lname"),
    E("lname", 0, "lemail"), E("lemail", 0, "sched"), E("sched", 0, "bconfirm"), E("bconfirm", 0, "csat"),
    E("m", 1, "courses"), E("courses", 0, "ccoup"), E("ccoup", 0, "cpay"), E("cpay", 0, "bye"),
    E("m", 2, "puzzle"), E("puzzle", 0, "pshow"), E("pshow", 0, "sol"), E("pshow", 1, "bye"), E("sol", 0, "csat"),
    E("m", 3, "faqs"), E("faqs", 0, "bye"),
    E("m", 4, "coach"), E("coach", 0, "bye"),
    E("csat", 0, "bye"),
  ],
};

/* ---------------- 🛍️ TrendKart — Online store ---------------- */
const store = {
  name: "TrendKart Online Store",
  emoji: "🛍️",
  desc: "Catalog, product search, order tracking, returns, offers, support — 19 blocks.",
  nodes: () => [
    N("w", "welcome", 0, 2, { message: "🛍️ Hey! Welcome to TrendKart — fashion & accessories delivered across India. I can help you shop, track and more." }),
    N("m", "menu", 1, 2, { prompt: "What are you looking for today?", options: ["Browse bestsellers", "Search a product", "Track my order", "Returns & shipping", "Offers", "Customer support"] }),
    // — Browse & buy —
    N("cat", "catalog", 2, 0, { title: "🔥 This week's bestsellers", items: [
      { name: "Oversized Graphic Tee", price: "₹699" },
      { name: "Classic White Sneakers", price: "₹1,999" },
      { name: "Denim Jacket — Indigo", price: "₹2,499" },
      { name: "Canvas Tote Bag", price: "₹499" },
    ] }),
    N("pcard", "product_card", 3, 0, { name: "⭐ Deal of the day: Classic White Sneakers", price: "₹1,999 ₹1,499", description: "Cushioned sole, all-day comfort. Sizes UK 6–11. 4.6★ (2,300 reviews).", link: "https://trendkart.example.com/p/sneakers" }),
    N("buy", "quick_reply", 4, 0, { prompt: "Like it?", options: ["🛒 Buy now", "↩️ Back to menu"] }),
    N("tag", "tag_customer", 5, 0, { tag: "hot_lead", message: "🔖 Reserved for you for 30 minutes!" }),
    N("pay", "payment_link", 6, 0, { message: "Complete your purchase securely:", url: "https://rzp.io/l/trendkart-checkout" }),
    N("review", "review_request", 7, 0.5, { message: "💚 Loved shopping with us? A quick review helps a lot: https://trendkart.example.com/review" }),
    // — Search —
    N("search", "product_search", 2, 2.2, { question: "🔎 What are you looking for? (e.g. shoes, jacket, bag)", notFound: "Hmm, couldn't find that. Try 'tee', 'sneakers', 'jacket' or 'bag'.", items: [
      { name: "Oversized Graphic Tee", keywords: "tshirt tee top shirt", price: "₹699", description: "100% cotton, unisex fit.", link: "https://trendkart.example.com/p/tee" },
      { name: "Classic White Sneakers", keywords: "shoes sneaker footwear", price: "₹1,999", description: "Cushioned sole, UK 6–11.", link: "https://trendkart.example.com/p/sneakers" },
      { name: "Denim Jacket — Indigo", keywords: "jacket denim winter", price: "₹2,499", description: "Heavy-wash denim, S–XXL.", link: "https://trendkart.example.com/p/jacket" },
      { name: "Canvas Tote Bag", keywords: "bag tote carry", price: "₹499", description: "Fits a 15\" laptop.", link: "https://trendkart.example.com/p/tote" },
    ] }),
    N("nf", "text", 3, 3.4, { message: "You can also browse the full store here: https://trendkart.example.com" }),
    // — Track order —
    N("ostat", "order_status", 2, 4.6, { question: "📦 Please share your order ID (e.g. TK12345):", ack: "Found it! Order {orderId} is packed and on the way." }),
    N("track", "tracking_link", 3, 4.6, { question: "Want live tracking? Share the AWB number from your shipping SMS:", baseUrl: "https://trendkart.example.com/track/", ack: "🚚 Live tracking: {baseUrl}{trackingId}" }),
    // — Returns & shipping —
    N("retn", "return_policy", 2, 6, { message: "↩️ Easy returns: 7-day no-questions-asked returns on unworn items with tags. Refund in 3–5 days to source." }),
    N("ship", "shipping_info", 3, 6, { message: "📮 Free shipping above ₹999 (else ₹79). Metro delivery 2–3 days, rest of India 4–6 days. COD available." }),
    // — Offers, support —
    N("coup", "coupon", 2, 7.3, { message: "🎉 Festive sale is LIVE — extra 15% off everything:", code: "TREND15" }),
    N("faqs", "faq", 2, 8.6, { pairs: [
      { k: "size", a: "Size charts are on every product page. Between sizes? Go one up — easy exchanges anyway!" },
      { k: "cod", a: "Yes, Cash on Delivery is available on orders up to ₹5,000 (₹49 COD fee)." },
      { k: "cancel", a: "Orders can be cancelled free of charge until they're shipped — usually within 12 hours." },
      { k: "refund", a: "Refunds reach your account in 3–5 working days after pickup." },
    ] }),
    N("agent", "human_handoff", 3, 8.6, { message: "🙋 Connecting you to TrendKart support (10 AM – 7 PM). A teammate will reply right here." }),
    N("csat", "csat", 6, 3, { question: "Rate your TrendKart chat experience (1–5):", field: "rating", thanks: "Thanks a bunch — {rating}/5 noted! 🧡" }),
    N("bye", "goodbye", 7, 3, { message: "Happy shopping with TrendKart! 🛍️ Send any message to start again." }),
  ],
  edges: () => [
    E("w", 0, "m"),
    E("m", 0, "cat"), E("cat", 0, "pcard"), E("pcard", 0, "buy"),
    E("buy", 0, "tag"), E("tag", 0, "pay"), E("pay", 0, "review"), E("review", 0, "csat"),
    E("buy", 1, "m"),
    E("m", 1, "search"), E("search", 0, "buy"), E("search", 1, "nf"), E("nf", 0, "m"),
    E("m", 2, "ostat"), E("ostat", 0, "track"), E("track", 0, "csat"),
    E("m", 3, "retn"), E("retn", 0, "ship"), E("ship", 0, "bye"),
    E("m", 4, "coup"), E("coup", 0, "cat"),
    E("m", 5, "faqs"), E("faqs", 0, "agent"), E("agent", 0, "csat"),
    E("csat", 0, "bye"),
  ],
};

/* ---------------- 🏨 Hotel Paradise — Hyderabad (78 blocks) ---------------- */
const hotel = {
  name: "Hotel Paradise Hyderabad",
  emoji: "🏨",
  desc: "Full concierge: rooms, dining & room service, spa, banquets, airport transfer, bookings, info desk — 77 blocks.",
  nodes: () => [
    /* — reception core — */
    N("w", "welcome", 0, 8, { message: "🏨 Namaste! Welcome to Hotel Paradise, Banjara Hills, Hyderabad ⭐⭐⭐⭐⭐\nI'm Pari, your 24×7 digital concierge." }),
    N("lang", "language", 1, 8, { prompt: "Choose your language / भाषा चुनें / భాష ఎంచుకోండి:", options: ["English", "हिन्दी", "తెలుగు"] }),
    N("m", "menu", 2, 8, { prompt: "How may I assist you today?", options: [
      "🛏️ Book a room", "🍽️ Dining & room service", "💆 Spa & wellness", "💒 Banquets & events",
      "🚖 Airport transfer", "📂 My booking", "ℹ️ Hotel info & FAQs", "🙋 Talk to reception",
    ] }),

    /* — 1. rooms — */
    N("rmenu", "menu", 4, 0, { prompt: "Our rooms (all include breakfast + WiFi):", options: [
      "🛏️ Deluxe Room — ₹6,999/night", "🛋️ Executive Suite — ₹11,999/night", "👑 Presidential Suite — ₹24,999/night", "📋 Compare all rooms",
    ] }),
    N("rc1", "product_card", 5.2, 0, { name: "🛏️ Deluxe Room", price: "₹6,999/night", description: "32 m² · king bed · city view · rain shower · 43\" TV. Fits 2 adults + 1 child.", link: "https://hotelparadise.example.com/rooms/deluxe" }),
    N("rc2", "product_card", 5.2, 1.3, { name: "🛋️ Executive Suite", price: "₹11,999/night", description: "58 m² · separate living room · lake view · bathtub · lounge access. Fits 3 adults.", link: "https://hotelparadise.example.com/rooms/executive" }),
    N("rc3", "product_card", 5.2, 2.6, { name: "👑 Presidential Suite", price: "₹24,999/night", description: "120 m² · 2 bedrooms · private terrace · butler service · jacuzzi.", link: "https://hotelparadise.example.com/rooms/presidential" }),
    N("rcat", "catalog", 5.2, 3.9, { title: "📋 All rooms at a glance", items: [
      { name: "Deluxe Room · 32 m² · 2+1 guests", price: "₹6,999" },
      { name: "Executive Suite · 58 m² · 3 guests", price: "₹11,999" },
      { name: "Presidential Suite · 120 m² · 4 guests", price: "₹24,999" },
    ] }),
    N("rbuy", "quick_reply", 6.5, 1.3, { prompt: "Shall I reserve it?", options: ["✅ Book this room", "🔙 See other rooms"] }),
    N("bname", "collect", 7.7, 0, { question: "Wonderful choice! What name should the reservation be under?", field: "name" }),
    N("bphone", "collect_phone", 8.9, 0, { question: "Your phone number, {name}?", ack: "📞 Saved." }),
    N("bemail", "collect_email", 10.1, 0, { question: "And an email for the confirmation voucher?", ack: "📧 Saved." }),
    N("bdate", "appointment", 11.3, 0, { question: "Check-in date & number of nights? (e.g. 24 Dec, 2 nights)", ack: "🗓️ Noted." }),
    N("bguests", "collect_number", 12.5, 0, { question: "How many guests will be staying?", field: "guests", ack: "Got it — {guests} guest(s)." }),
    N("bnote", "save_note", 7.7, 1.5, { field: "roomChoice", note: "{menu_choice}", message: "" }),
    N("btag", "tag_customer", 8.9, 1.5, { tag: "room_booking", message: "" }),
    N("bconfirm", "booking_confirm", 10.1, 1.5, { message: "🎉 Reserved! {roomChoice}\n👤 {name} · {guests} guest(s)\n🗓️ {appointmentTime}\nVoucher heading to {email}." }),
    N("bpay", "payment_link", 11.3, 1.5, { message: "Secure it with a ₹2,000 advance (adjusted at checkout):", url: "https://rzp.io/l/hotelparadise-advance" }),
    N("bcoup", "coupon", 12.5, 1.5, { message: "🎁 Direct-booking bonus — 10% off dining during your stay:", code: "WELCOME10" }),

    /* — 2. dining & room service — */
    N("dmenu", "menu", 4, 5.5, { prompt: "🍽️ Dining at Paradise:", options: [
      "Book a restaurant table", "Order room service", "Today's specials & offers", "Dining venues & timings",
    ] }),
    N("dtname", "collect", 5.2, 5.5, { question: "Which name should the table be under?", field: "name" }),
    N("dtguests", "collect_number", 6.4, 5.5, { question: "For how many people?", field: "tableGuests", ack: "👥 Table for {tableGuests}." }),
    N("dttime", "appointment", 7.6, 5.5, { question: "Date & time? (e.g. tonight 8 PM)", ack: "🗓️ Checking availability…" }),
    N("dtconf", "booking_confirm", 8.8, 5.5, { message: "✅ Table for {tableGuests} under {name} at {appointmentTime} — Jewel of Nizam rooftop. Dress code: smart casual." }),
    N("rsroom", "collect_number", 5.2, 6.8, { question: "🛎️ Room service! Which room number are you in?", field: "roomNo", ack: "Room {roomNo} ✔️" }),
    N("rscat", "catalog", 6.4, 6.8, { title: "In-room dining (24×7)", items: [
      { name: "Hyderabadi Dum Biryani", price: "₹549" },
      { name: "Paneer Butter Masala + Naan", price: "₹449" },
      { name: "Club Sandwich + Fries", price: "₹349" },
      { name: "Double Ka Meetha", price: "₹199" },
      { name: "Masala Chai Pot", price: "₹149" },
    ] }),
    N("rsorder", "collect", 7.6, 6.8, { question: "What would you like? (e.g. 1 Biryani + chai)", field: "order" }),
    N("rsnote", "save_note", 8.8, 6.8, { field: "orderNote", note: "Room {roomNo}: {order}", message: "" }),
    N("rsconf", "text", 10, 6.8, { message: "🛎️ Order confirmed: {order}\n🚪 Room {roomNo} · arrives in ~35 minutes. Bon appétit!" }),
    N("dspec", "catalog", 5.2, 8.4, { title: "👨‍🍳 Today's chef specials", items: [
      { name: "Haleem (seasonal special)", price: "₹399" },
      { name: "Patthar ka Gosht", price: "₹649" },
      { name: "Qubani ka Meetha", price: "₹249" },
    ] }),
    N("dcoup", "coupon", 6.4, 8.4, { message: "🥂 Happy hours 4–7 PM — flat 20% off F&B:", code: "DINE20" }),
    N("dhours", "business_hours", 5.2, 9.9, { timezone: "Asia/Kolkata", startHour: 7, endHour: 23, openMessage: "🟢 Our restaurants are serving right now!", closedMessage: "🔴 Kitchens are closed (7 AM – 11 PM) — but room service runs 24×7." }),
    N("dvenues", "text", 6.4, 9.9, { message: "🍽️ Venues:\n• Jewel of Nizam (rooftop, 12–11 PM)\n• Café Charminar (all-day, 7 AM–11 PM)\n• Aqua Bar (poolside, 4 PM–12 AM)\n• In-room dining 24×7" }),

    /* — 3. spa & wellness — */
    N("simg", "image", 4, 11.5, { caption: "💆 Paradise Spa — Kerala ayurveda, deep-tissue & couples therapies:", url: "https://hotelparadise.example.com/img/spa.jpg" }),
    N("scat", "catalog", 5.2, 11.5, { title: "Spa menu (60–90 min)", items: [
      { name: "Abhyanga Ayurvedic Massage", price: "₹3,500" },
      { name: "Deep Tissue Massage", price: "₹4,000" },
      { name: "Couples Suite Ritual", price: "₹7,999" },
      { name: "Head & Shoulder Express (30 min)", price: "₹1,500" },
    ] }),
    N("squick", "quick_reply", 6.4, 11.5, { prompt: "Book a session?", options: ["💆 Yes, book me in", "🔙 Main menu"] }),
    N("sname", "collect", 7.6, 11.5, { question: "Name for the spa appointment?", field: "name" }),
    N("stime", "appointment", 8.8, 11.5, { question: "Preferred date & time? (spa open 8 AM – 9 PM)", ack: "🧘 Checking the therapist roster…" }),
    N("sconf", "booking_confirm", 10, 11.5, { message: "💆 Spa session for {name} at {appointmentTime} is blocked. Please arrive 15 min early." }),
    N("scoup", "coupon", 11.2, 11.5, { message: "🌸 Weekday mornings — 15% off all therapies:", code: "SPA15" }),
    N("stag", "tag_customer", 12.4, 11.5, { tag: "spa_booking", message: "" }),

    /* — 4. banquets & events — */
    N("elead", "lead_qualify", 4, 13.2, { prompt: "What are you celebrating?", options: ["💒 Wedding", "🏢 Corporate event", "🎂 Birthday / private party"] }),
    N("ecat", "catalog", 5.2, 13.2, { title: "🏛️ Our venues", items: [
      { name: "Nizam Grand Ballroom · up to 800 guests", price: "from ₹3.5L" },
      { name: "Pearl Lawn (outdoor) · up to 400", price: "from ₹2L" },
      { name: "Boardroom Charminar · up to 40", price: "from ₹25k" },
    ] }),
    N("edate", "appointment", 6.4, 13.2, { question: "Tentative event date?", ack: "🗓️ Noted." }),
    N("eguests", "collect_number", 7.6, 13.2, { question: "Expected number of guests?", field: "eventGuests", ack: "👥 Planning for {eventGuests}." }),
    N("ephone", "collect_phone", 8.8, 13.2, { question: "Best number for our events team to call you on?", ack: "📞 Saved." }),
    N("enote", "save_note", 10, 13.2, { field: "eventNote", note: "{lead_qualify_choice} · {eventGuests} pax · {appointmentTime}", message: "" }),
    N("etag", "tag_customer", 11.2, 13.2, { tag: "event_lead", message: "" }),
    N("ebroch", "link", 12.4, 13.2, { message: "📖 Meanwhile, our banquet brochure & menus:", url: "https://hotelparadise.example.com/banquets.pdf" }),
    N("ehand", "human_handoff", 13.6, 13.2, { message: "🤝 Our events manager Ayesha will call you within 2 hours with a tailored quote for your {lead_qualify_choice}." }),

    /* — 5. airport transfer — */
    N("atext", "text", 4, 15, { message: "🚖 Airport transfers (RGIA ↔ hotel, 45 min):\n• Sedan — ₹1,200\n• Innova — ₹1,800\n• BMW 5-series — ₹4,500\nAll include meet & greet + water." }),
    N("aq", "quick_reply", 5.2, 15, { prompt: "Which way?", options: ["🛬 Airport → Hotel pickup", "🛫 Hotel → Airport drop"] }),
    N("aflight", "collect", 6.4, 15, { question: "Flight number please? (e.g. 6E 342)", field: "flight" }),
    N("atime", "appointment", 7.6, 15, { question: "Pickup date & time?", ack: "🗓️ Noted." }),
    N("aname", "collect", 8.8, 15, { question: "Passenger name for the placard?", field: "name" }),
    N("anote", "save_note", 10, 15, { field: "transferNote", note: "{quick_reply_choice} · flight {flight} · {appointmentTime}", message: "" }),
    N("aconf", "booking_confirm", 11.2, 15, { message: "🚖 Transfer booked!\n👤 {name} · ✈️ {flight}\n🗓️ {appointmentTime}\nChauffeur details come by SMS 2 hrs before." }),
    N("apay", "payment_link", 12.4, 15, { message: "Pay now or at the hotel — your choice:", url: "https://rzp.io/l/hotelparadise-transfer" }),

    /* — 6. my booking — */
    N("bkid", "order_status", 4, 16.8, { question: "📂 Please share your booking ID (e.g. HP-10234):", ack: "🔎 Found booking {orderId}." }),
    N("bkstat", "text", 5.2, 16.8, { message: "✅ Booking {orderId}: CONFIRMED\nDeluxe Room · 24–26 Dec · 2 guests · breakfast included (demo data)." }),
    N("bkmod", "quick_reply", 6.4, 16.8, { prompt: "Anything to change?", options: ["✏️ Modify booking", "❌ Cancel booking", "👍 All good"] }),
    N("bkhand", "human_handoff", 7.6, 16, { message: "✏️ Connecting you to reservations to modify {orderId} — one moment." }),
    N("bkreason", "collect", 7.6, 17.2, { question: "Sorry to see that! May I know the reason for cancelling?", field: "cancelReason" }),
    N("bkcanc", "text", 8.8, 17.2, { message: "❌ Cancellation for {orderId} is registered (\"{cancelReason}\"). Free cancellation till 48 hrs before check-in — refund in 5–7 days." }),
    N("bkok", "text", 7.6, 18.4, { message: "🥳 Great! We look forward to hosting you. Need anything before arrival, just message me." }),

    /* — 7. hotel info & FAQs — */
    N("imenu", "menu", 4, 20.4, { prompt: "ℹ️ Hotel Paradise info desk:", options: [
      "📍 Location & directions", "🏊 Facilities", "🖼️ Photo gallery", "🕑 Check-in / check-out", "☎️ Contact us", "❓ FAQs",
    ] }),
    N("iloc", "location", 5.4, 19.2, { title: "Hotel Paradise, Hyderabad", address: "Road No. 2, Banjara Hills, Hyderabad 500034\n(25 min from HITEC City · 45 min from RGIA airport)", mapsUrl: "https://maps.google.com/?q=Hotel+Paradise+Banjara+Hills+Hyderabad" }),
    N("ifac", "catalog", 5.4, 20.6, { title: "🏊 Facilities (all included)", items: [
      { name: "Infinity rooftop pool (6 AM–10 PM)", price: "" },
      { name: "24×7 gym & yoga deck", price: "" },
      { name: "Paradise Spa", price: "" },
      { name: "Kids' play zone & crèche", price: "" },
      { name: "Business centre & 5 meeting rooms", price: "" },
      { name: "Valet parking (complimentary)", price: "" },
    ] }),
    N("iimg", "image", 5.4, 22.6, { caption: "🖼️ A peek inside Hotel Paradise:", url: "https://hotelparadise.example.com/img/gallery.jpg" }),
    N("itimes", "text", 5.4, 23.9, { message: "🕑 Check-in: 2 PM · Check-out: 12 noon\nEarly check-in / late check-out subject to availability (₹1,500 per 3 hrs)." }),
    N("ipol", "return_policy", 6.6, 23.9, { message: "📋 Cancellation policy: free till 48 hrs before check-in; within 48 hrs, one night is charged. No-show: full first night." }),
    N("icontact", "contact_card", 5.4, 25.2, { title: "Hotel Paradise — front desk (24×7)", phone: "+91 40 6789 0000", email: "stay@hotelparadise.example.com", website: "https://hotelparadise.example.com" }),
    N("ifaq", "faq", 5.4, 26.5, { pairs: [
      { k: "wifi", a: "High-speed WiFi is free across the hotel — network 'Paradise-Guest', password shared at check-in." },
      { k: "parking", a: "Complimentary valet parking for in-house guests; ₹100/hr for visitors." },
      { k: "pet", a: "We're pet-friendly! Pets up to 15 kg, ₹1,500/night — do inform us in advance." },
      { k: "breakfast", a: "Buffet breakfast at Café Charminar, 7–10:30 AM, included in all room rates." },
      { k: "pool", a: "The rooftop infinity pool is open 6 AM – 10 PM for all guests. Towels provided." },
      { k: "smoking", a: "Smoking rooms are available on request; all suites are non-smoking." },
    ] }),

    /* — 8. reception + wrap-up — */
    N("rhand", "human_handoff", 4, 28.5, { message: "🙋 Connecting you to the front desk — a colleague will reply right here within minutes." }),
    N("gcsat", "csat", 14, 8, { question: "One last thing — how did I do today? (1–5)", field: "rating", thanks: "Thank you for the {rating}/5! 🙏" }),
    N("grev", "review_request", 15.2, 8, { message: "💚 If you enjoyed Paradise, a quick review means the world: https://g.page/hotelparadise/review" }),
    N("gbye", "goodbye", 16.4, 8, { message: "It was a pleasure assisting you! 🏨✨ Hotel Paradise, Banjara Hills — send any message to start again." }),
  ],
  edges: () => [
    /* core */
    E("w", 0, "lang"), E("lang", 0, "m"), E("lang", 1, "m"), E("lang", 2, "m"),
    E("m", 0, "rmenu"), E("m", 1, "dmenu"), E("m", 2, "simg"), E("m", 3, "elead"),
    E("m", 4, "atext"), E("m", 5, "bkid"), E("m", 6, "imenu"), E("m", 7, "rhand"),
    /* rooms */
    E("rmenu", 0, "rc1"), E("rmenu", 1, "rc2"), E("rmenu", 2, "rc3"), E("rmenu", 3, "rcat"),
    E("rcat", 0, "rmenu"), E("rc1", 0, "rbuy"), E("rc2", 0, "rbuy"), E("rc3", 0, "rbuy"),
    E("rbuy", 0, "bname"), E("rbuy", 1, "rmenu"),
    E("bname", 0, "bphone"), E("bphone", 0, "bemail"), E("bemail", 0, "bdate"),
    E("bdate", 0, "bguests"), E("bguests", 0, "bnote"), E("bnote", 0, "btag"),
    E("btag", 0, "bconfirm"), E("bconfirm", 0, "bpay"), E("bpay", 0, "bcoup"), E("bcoup", 0, "gcsat"),
    /* dining */
    E("dmenu", 0, "dtname"), E("dtname", 0, "dtguests"), E("dtguests", 0, "dttime"),
    E("dttime", 0, "dtconf"), E("dtconf", 0, "gcsat"),
    E("dmenu", 1, "rsroom"), E("rsroom", 0, "rscat"), E("rscat", 0, "rsorder"),
    E("rsorder", 0, "rsnote"), E("rsnote", 0, "rsconf"), E("rsconf", 0, "gcsat"),
    E("dmenu", 2, "dspec"), E("dspec", 0, "dcoup"), E("dcoup", 0, "gcsat"),
    E("dmenu", 3, "dhours"), E("dhours", 0, "dvenues"), E("dhours", 1, "dvenues"), E("dvenues", 0, "gbye"),
    /* spa */
    E("simg", 0, "scat"), E("scat", 0, "squick"),
    E("squick", 0, "sname"), E("squick", 1, "m"),
    E("sname", 0, "stime"), E("stime", 0, "sconf"), E("sconf", 0, "scoup"),
    E("scoup", 0, "stag"), E("stag", 0, "gcsat"),
    /* events */
    E("elead", 0, "ecat"), E("elead", 1, "ecat"), E("elead", 2, "ecat"),
    E("ecat", 0, "edate"), E("edate", 0, "eguests"), E("eguests", 0, "ephone"),
    E("ephone", 0, "enote"), E("enote", 0, "etag"), E("etag", 0, "ebroch"),
    E("ebroch", 0, "ehand"), E("ehand", 0, "gbye"),
    /* airport */
    E("atext", 0, "aq"), E("aq", 0, "aflight"), E("aq", 1, "aflight"),
    E("aflight", 0, "atime"), E("atime", 0, "aname"), E("aname", 0, "anote"),
    E("anote", 0, "aconf"), E("aconf", 0, "apay"), E("apay", 0, "gcsat"),
    /* my booking */
    E("bkid", 0, "bkstat"), E("bkstat", 0, "bkmod"),
    E("bkmod", 0, "bkhand"), E("bkhand", 0, "gbye"),
    E("bkmod", 1, "bkreason"), E("bkreason", 0, "bkcanc"), E("bkcanc", 0, "gcsat"),
    E("bkmod", 2, "bkok"), E("bkok", 0, "gbye"),
    /* info */
    E("imenu", 0, "iloc"), E("iloc", 0, "gbye"),
    E("imenu", 1, "ifac"), E("ifac", 0, "gbye"),
    E("imenu", 2, "iimg"), E("iimg", 0, "gbye"),
    E("imenu", 3, "itimes"), E("itimes", 0, "ipol"), E("ipol", 0, "gbye"),
    E("imenu", 4, "icontact"), E("icontact", 0, "gbye"),
    E("imenu", 5, "ifaq"), E("ifaq", 0, "gcsat"),
    /* reception + wrap-up */
    E("rhand", 0, "gbye"),
    E("gcsat", 0, "grev"), E("grev", 0, "gbye"),
  ],
};

/* ---------------- 🏋️ PowerFit Gym — Fitness studio ---------------- */
const gym = {
  name: "PowerFit Gym",
  emoji: "🏋️",
  desc: "Free-trial booking, membership plans & payment, class timings, location, FAQ, trainer handoff — 17 blocks.",
  nodes: () => [
    N("w", "welcome", 0, 2, { message: "🏋️ Welcome to PowerFit Gym! I'm your fitness assistant — book a free trial, check plans and class timings, right here on WhatsApp." }),
    N("m", "menu", 1, 2, { prompt: "How can I help you at PowerFit today?", options: ["Book a FREE trial", "Membership plans", "Class timings", "FAQs", "Talk to a trainer"] }),
    // — Free trial —
    N("goal", "lead_qualify", 2, 0, { prompt: "Awesome! What's your main fitness goal?", options: ["Lose weight", "Build muscle", "Stay fit & active"] }),
    N("tname", "collect", 3, 0, { question: "Love it! What name should I book the free trial under?", field: "name" }),
    N("tphone", "collect_phone", 4, 0, { question: "And your phone number, {name}?", ack: "Got it 👍" }),
    N("tslot", "appointment", 5, 0, { question: "Which day & time works for your free session? (Mon–Sat, 6 AM – 9 PM)", ack: "Checking the trainer's slots…" }),
    N("tconfirm", "booking_confirm", 6, 0, { message: "🎉 All set, {name}! Your FREE trial at PowerFit is booked for {appointmentTime}. Come 10 min early — bring water & shoes! 💪" }),
    // — Membership plans —
    N("plans", "catalog", 2, 2, { title: "💳 PowerFit membership plans", items: [
      { name: "1 Month — all access", price: "₹1,999" },
      { name: "3 Months — all access + 1 PT session", price: "₹4,999" },
      { name: "12 Months — all access + diet plan", price: "₹14,999" },
      { name: "Personal Training (per session)", price: "₹600" },
    ] }),
    N("mcoup", "coupon", 3, 2, { message: "🎁 New-member offer — 20% off any plan this week:", code: "FIT20" }),
    N("mpay", "payment_link", 4, 2, { message: "Join now — pay securely here and start today:", url: "https://rzp.io/l/powerfit-join" }),
    N("review", "review_request", 5, 2, { message: "💚 Loving PowerFit? A quick review helps other members find us: https://g.page/powerfit/review" }),
    // — Class timings + location —
    N("classes", "text", 2, 3.6, { message: "🗓️ Class timings (Mon–Sat):\n• Yoga — 6:00 & 7:00 AM\n• HIIT — 8:00 AM & 6:00 PM\n• Zumba — 5:00 PM\n• Strength — 7:00 PM\nGym floor open 5 AM – 11 PM." }),
    N("loc", "location", 3, 3.6, { title: "PowerFit Gym", address: "2nd Floor, Metro Plaza, FC Road, Pune 411005\nAmple parking · Open 5 AM – 11 PM", mapsUrl: "https://maps.google.com/?q=PowerFit+Gym+FC+Road+Pune" }),
    // — FAQ —
    N("faqs", "faq", 2, 5, { pairs: [
      { k: "trial", a: "Yes! Your first session is a free trial — no card needed. Just book a slot above." },
      { k: "timing", a: "The gym floor is open 5 AM to 11 PM daily. Group classes run Mon–Sat." },
      { k: "trainer", a: "Every plan includes a fitness assessment. Personal training is ₹600/session or bundled in the 3-month+ plans." },
      { k: "fees", a: "Plans start at ₹1,999/month. Use code FIT20 for 20% off your first plan." },
    ] }),
    // — Trainer + wrap-up —
    N("trainer", "human_handoff", 2, 6.4, { message: "🙋 Connecting you to a PowerFit trainer — they'll reply right here in a few minutes." }),
    N("csat", "csat", 6, 2, { question: "Before you go — rate your experience with me (1–5):", field: "rating", thanks: "Thanks for the {rating}/5! 💪" }),
    N("bye", "goodbye", 7, 2, { message: "See you at PowerFit! 🏋️ Send any message to start again." }),
  ],
  edges: () => [
    E("w", 0, "m"),
    E("m", 0, "goal"), E("goal", 0, "tname"), E("goal", 1, "tname"), E("goal", 2, "tname"),
    E("tname", 0, "tphone"), E("tphone", 0, "tslot"), E("tslot", 0, "tconfirm"), E("tconfirm", 0, "csat"),
    E("m", 1, "plans"), E("plans", 0, "mcoup"), E("mcoup", 0, "mpay"), E("mpay", 0, "review"), E("review", 0, "csat"),
    E("m", 2, "classes"), E("classes", 0, "loc"), E("loc", 0, "bye"),
    E("m", 3, "faqs"), E("faqs", 0, "csat"),
    E("m", 4, "trainer"), E("trainer", 0, "bye"),
    E("csat", 0, "bye"),
  ],
};


/* ---------------- 🛒 FreshMart — Advanced Grocery Store ---------------- */
const grocery = {
  name: "FreshMart Grocery Store",
  emoji: "🛒",
  desc: "Advanced grocery WhatsApp assistant: category ordering, product search, billing, delivery, API validation, payments, AI support and customer care.",
  nodes: () => [
    N("gw", "welcome", 0, 3, { message: "🛒 Namaste! Welcome to FreshMart Grocery. Your neighbourhood store on WhatsApp. Browse fresh produce, daily essentials and household items — and get them delivered to your door." }),
    N("hours", "business_hours", 1, 3, { timezone: "Asia/Kolkata", startHour: 7, endHour: 22, openMessage: "🟢 FreshMart is open (7 AM–10 PM). Let's get your groceries!", closedMessage: "🌙 Our store is currently closed. You can still browse and place a request; our team will confirm when we reopen." }),
    N("closedmsg", "text", 2, 0, { message: "Your request is saved for our next opening. You can browse the catalogue now." }),
    N("lang", "language", 2, 3, { prompt: "Choose your preferred language:", options: ["English", "हिन्दी", "తెలుగు"] }),
    N("main", "menu", 3, 3, { prompt: "What would you like to do today?", options: ["Shop by category", "Search a product", "Order help & FAQs", "Today's offers", "Ask our AI assistant", "Talk to store team"] }),
    N("categories", "interactive_list", 4, 0, { prompt: "🧺 Choose a grocery category:", options: ["🥦 Fruits & Vegetables", "🥛 Dairy & Bakery", "🍚 Rice, Atta & Staples", "🥫 Snacks & Beverages", "🧹 Home & Personal Care"] }),
    N("search", "product_search", 4, 2, { question: "🔎 Which product are you looking for? Try milk, rice, apples or detergent.", notFound: "I couldn't find an exact match. Try another product or browse categories.", items: [
      { name: "Amul Taaza Milk 1L", keywords: "milk dairy amul", price: "₹ yapıl", description: "Fresh toned milk, 1 litre.", link: "https://example.com/products/milk" },
      { name: "India Gate Basmati Rice 1kg", keywords: "rice basmati grain", price: "₹149", description: "Premium basmati rice, 1 kg.", link: "https://example.com/products/rice" },
      { name: "Fresh Apples 1kg", keywords: "apple fruits fresh", price: "₹180", description: "Crisp seasonal apples, 1 kg.", link: "https://example.com/products/apples" },
      { name: "Dishwash Liquid 500ml", keywords: "dishwash detergent cleaning", price: "₹99", description: "Kitchen cleaning liquid, 500 ml.", link: "https://example.com/products/dishwash" },
    ] }),
    N("faq", "faq", 4, 4, { pairs: [
      { k: "delivery", a: "Standard delivery is usually within 60–90 minutes, subject to your area and store availability." },
      { k: "minimum", a: "Our minimum order value is ₹199. Delivery fee is shown before payment." },
      { k: "payment", a: "You can pay securely using the payment link. Cash on delivery can be enabled by the store." },
      { k: "returns", a: "If an item is damaged or incorrect, contact us with your order ID and a photo within 24 hours." },
      { k: "timing", a: "FreshMart is open daily from 7 AM to 10 PM." },
    ] }),
    N("faqmenu", "text", 5, 4, { message: "💡 You can ask about delivery, minimum order, payment, returns or store timings. Type a keyword or choose Shop by category from the menu." }),
    N("offer", "coupon", 4, 6, { message: "🎉 Welcome offer! Use this code on your first eligible order:", code: "FRESH10" }),
    N("offerback", "text", 5, 6, { message: "Add your groceries to the cart and enter FRESH10 at checkout. Terms and minimum order apply." }),
    N("ai", "ai_reply", 4, 8, { greeting: "🤖 FreshMart AI assistant is ready. Ask about products, substitutions, delivery or store policies. Type 0 to return to the flow.", context: "You are FreshMart Grocery's WhatsApp assistant in India. Be concise and friendly. Help with grocery products, common substitutions, delivery and store policies. Never invent live stock, prices, order status or payment confirmation. If live data is needed, explain that the store team must confirm. Do not ask for OTPs, PINs or passwords.", provider: "gemini", apiKey: "", model: "gemini-3.6-flash", errorMessage: "AI is temporarily unavailable. Type 0 to return to the menu or ask for a human teammate." }),
    N("support", "human_handoff", 5, 8, { message: "🙋 I'm connecting you to the FreshMart store team. A teammate will take over this chat and confirm your request." }),
    N("billing", "order_billing", 6, 0, { prompt: "🛒 Select products for your basket:", quantityPrompt: "How many {item_name} would you like?", continuePrompt: "Would you like to add more items or generate your bill?", billTitle: "🧾 FreshMart order summary", currency: "₹", entryListVariable: "order_list", lists: [
      { id: "produce", name: "Fruits & Vegetables", items: [{ name: "Tomatoes 1kg", price: 35 }, { name: "Onions 1kg", price: 40 }, { name: "Potatoes 1kg", price: 30 }, { name: "Apples 1kg", price: 180 }, { name: "Bananas 1 dozen", price: 60 }] },
      { id: "dairy", name: "Dairy & Bakery", items: [{ name: "Milk 1L", price: 32 }, { name: "Curd 500g", price: 45 }, { name: "Bread loaf", price: 40 }, { name: "Eggs 6 pack", price: 48 }, { name: "Butter 100g", price: 58 }] },
      { id: "staples", name: "Rice, Atta & Staples", items: [{ name: "Basmati Rice 1kg", price: 149 }, { name: "Wheat Atta 5kg", price: 260 }, { name: "Toor Dal 1kg", price: 165 }, { name: "Sugar 1kg", price: 48 }, { name: "Cooking Oil 1L", price: 145 }] },
      { id: "home", name: "Home & Personal Care", items: [{ name: "Dishwash Liquid 500ml", price: 99 }, { name: "Bath Soap pack", price: 120 }, { name: "Detergent 1kg", price: 135 }, { name: "Toothpaste 150g", price: 95 }] },
    ] }),
    N("address", "collect_address", 7, 0, { question: "📍 Please share your complete delivery address with landmark and PIN code.", ack: "Address saved. We'll use it for this delivery." }),
    N("phone", "collect_phone", 8, 0, { question: "📞 Please share the phone number for delivery updates.", ack: "Contact number saved." }),
    N("tag", "tag_customer", 9, 0, { tag: "grocery_order", message: "Your order is tagged for store processing." }),
    N("globals", "global_variables", 10, 0, { variables: [{ name: "customer_type", type: "alphabet", value: "retail" }, { name: "delivery_fee", type: "integer", value: "30" }], message: "Order context saved." }),
    N("math", "math_operations", 11, 0, { operation: "addition", left: "{total}", right: "{delivery_fee}", saveAs: "grand_total", message: "Your estimated total including delivery is ₹{grand_total}." }),
    N("segment", "condition", 12, 0, { field: "customer_type", operator: "equals", value: "retail", trueMessage: "Retail order verified.", falseMessage: "Wholesale order needs store approval." }),
    N("api", "http_request", 13, 0, { method: "GET", url: "https://jsonplaceholder.typicode.com/todos/1", headers: [], body: "", saveAs: "stockCheck", jsonPath: "", successMessage: "🟢 Demo API check completed. The store can connect its live inventory endpoint here.", errorMessage: "Live inventory check is unavailable. We'll continue with manual store confirmation." }),
    N("apifallback", "text", 14, 2, { message: "⚠️ We couldn't verify live stock automatically. The store team will confirm item availability before dispatch." }),
    N("payment", "payment_gateway", 15, 0, { amount: "{grand_total}", currency: "INR", description: "FreshMart grocery order", message: "💳 Please complete your grocery order payment using this secure link:", paidMessage: "✅ Payment received. Your FreshMart order is confirmed!", failedMessage: "Payment wasn't completed. Our team can help you retry.", waitMessage: "⏳ Waiting for payment confirmation. Please complete the payment link.", expiryMinutes: 60 }),
    N("paidnote", "save_note", 16, 0, { field: "last_order_note", note: "Paid grocery order for {name} · {address} · ₹{grand_total}", message: "Order note saved for the store team." }),
    N("rating", "csat", 17, 0, { question: "⭐ How was your FreshMart ordering experience? Rate us from 1 to 5.", field: "rating", thanks: "Thanks for rating FreshMart {rating}/5!" }),
    N("done", "goodbye", 18, 0, { message: "🙏 Thank you for shopping with FreshMart! We'll keep you updated. Send any message to start a new order." }),
    N("payhelp", "human_handoff", 16, 3, { message: "Payment needs attention. A FreshMart teammate will help you verify or retry it. Please do not share OTPs or PINs." }),
    N("review", "review_request", 17, 3, { message: "💚 Thank you for choosing FreshMart. Share your feedback with our team after delivery." }),
  ],
  edges: () => [
    E("gw", 0, "hours"), E("hours", 0, "lang"), E("hours", 1, "closedmsg"), E("closedmsg", 0, "lang"),
    E("lang", 0, "main"), E("lang", 1, "main"), E("lang", 2, "main"),
    E("main", 0, "categories"), E("main", 1, "search"), E("main", 2, "faq"), E("main", 3, "offer"), E("main", 4, "ai"), E("main", 5, "support"),
    E("categories", 0, "billing"), E("categories", 1, "billing"), E("categories", 2, "billing"), E("categories", 3, "billing"), E("categories", 4, "billing"),
    E("search", 0, "billing"), E("search", 1, "faqmenu"), E("faqmenu", 0, "main"),
    E("faq", 0, "main"), E("offer", 0, "offerback"), E("offerback", 0, "main"),
    E("ai", 0, "support"), E("support", 0, "done"),
    E("billing", 0, "address"), E("address", 0, "phone"), E("phone", 0, "tag"), E("tag", 0, "globals"), E("globals", 0, "math"), E("math", 0, "segment"),
    E("segment", 0, "api"), E("segment", 1, "support"),
    E("api", 0, "payment"), E("api", 1, "apifallback"), E("apifallback", 0, "payment"),
    E("payment", 0, "paidnote"), E("payment", 1, "payhelp"), E("paidnote", 0, "rating"),
    E("rating", 0, "done"), E("rating", 1, "done"), E("rating", 2, "done"), E("rating", 3, "done"), E("rating", 4, "done"),
    E("payhelp", 0, "review"), E("review", 0, "done"),
  ],
};


/* ---------- 🎄 Aurelia & Co. — Christmas clothing store ---------- */
// Built for testing the AI Sales Employee. A bot with exactly one employee block
// hands it the whole conversation, so there is no menu to click through: every
// message goes to the salesperson and the rest of the canvas is its manual.
//
// The catalogue is the only place prices, stock and the offer exist, so anything the
// bot quotes can be checked against it. Forty-four products across six blocks is more
// than fits in one prompt on purpose: the employee is handed a sample and told to ask
// rather than guess, and anything a customer names is still found on a direct search.
const christmas = {
  name: "Aurelia & Co. Christmas Store",
  emoji: "🎄",
  desc: "Clothing brand for testing the AI Sales Employee: 44 products across six catalogues, live stock counts, gift FAQ, cart and policies — the employee greets first and runs the conversation.",
  nodes: () => [
    N("w", "welcome", 0, 3, { message: "🎄 Welcome to Aurelia & Co.! Our Christmas Edit is live — knits, party wear and gifting, delivered before the 25th." }),

    // — The block under test —
    N("sales", "ai_sales_employee", 1, 3, {
      greeting: "🎁 Happy to help you pick. Who is it for, and roughly what are you hoping to spend?",
      context: [
        "You sell for Aurelia & Co., a clothing brand. The Christmas Edit is live.",
        "Only ever quote products, prices, sizes and stock from the catalogue given to you. Never invent a product, price, discount or delivery date.",
        "Real facts you may use: XMAS20 takes 20% off orders above ₹2,999 and runs to 25 December, one code per order. Orders placed by 22 December arrive before Christmas; after that, delivery is 27–30 December; metro cities get next-day on orders before 2 PM. Gift wrap and a handwritten note are free on every order. Free shipping above ₹1,499, otherwise ₹99. Cash on delivery up to ₹5,000. Exchanges open until 10 January, first one free. Flagship store: 14 Linking Road, Bandra West, Mumbai, open 10 AM – 9 PM.",
        "The stock numbers in your catalogue are live counts. Quote them exactly when they matter and never round them up.",
        "The catalogue you are shown may be only part of the range. If someone asks for something you cannot see, ask what they are after rather than saying it does not exist.",
        "Ask who the gift is for and the budget before recommending. Recommend at most three products and say why each suits that person.",
        "If someone asks for something the catalogue does not have, say so plainly and offer the nearest thing in it.",
      ].join(" "),
      tone: "friendly",
      customTone: "",
      captureInstructions: "Save the customer's name, who they are shopping for, their budget, sizes mentioned, the products they liked, and whether they want gift wrap or a note written.",
      schedulerEnabled: true,
      imageReading: true,
      errorMessage: "Sorry, I'm having trouble replying right now. Please try again shortly.",
    }),

    // — The product manual: what the salesperson may quote, and the mini-store the
    //   flow falls back to if the employee block is ever removed —
    N("scw1", "store_catalog", 2, 0, { title: "🎄 Women — Knitwear & Coats", currency: "₹", products: [
      { name: "Noel Cable-Knit Sweater", price: 2499, stock: 18, specifications: "Merino · Cream · XS–XL", description: "Our bestseller three winters running. Warm without the bulk.", image: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=600" },
      { name: "Aran Wool Cardigan — Oat", price: 3299, stock: 12, specifications: "Wool · Oat · XS–XL", description: "Hand-framed in Ludhiana. Pockets deep enough for a phone and keys.", image: "https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=600" },
      { name: "Merino Turtleneck — Berry", price: 2199, stock: 22, specifications: "Merino · Berry · XS–XL", description: "Thin enough to wear under a coat all day.", image: "https://images.unsplash.com/photo-1608030609295-a581b8f46672?w=600" },
      { name: "Chunky Knit Poncho — Grey", price: 2799, stock: 9, specifications: "Wool blend · One size", description: "The thing you throw on over everything from December to February.", image: "https://images.unsplash.com/photo-1521223890158-f9f7c3d5d504?w=600" },
      { name: "Longline Puffer — Black", price: 4799, stock: 15, specifications: "Recycled fill · XS–XL", description: "Knee-length and rated to 0°C. For the 6 AM train.", image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=600" },
      { name: "Quilted Jacket — Sage", price: 3999, stock: 11, specifications: "Cotton shell · XS–XL", description: "Light enough for an Indian winter, smart enough for the office.", image: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=600" },
      { name: "Belted Wool Coat — Camel", price: 8999, stock: 6, specifications: "Wool · Camel · XS–L", description: "Our most-photographed coat. Cut long, belted at the waist.", image: "https://images.unsplash.com/photo-1539533113208-f6df8cc8b543?w=600" },
      { name: "Faux-Fur Collar Coat", price: 5999, stock: 4, specifications: "Wool blend · S–XL", description: "Detachable collar. Only a few land each winter.", image: "https://images.unsplash.com/photo-1578587018452-892bacefd3f2?w=600" },
    ] }),
    N("scw2", "store_catalog", 2, 1.5, { title: "🎄 Women — Party & Dresses", currency: "₹", products: [
      { name: "Velvet Wrap Dress — Forest", price: 3799, stock: 9, specifications: "Velvet · Midi · XS–XL", description: "Dinner-party dress that needs no ironing after a long drive.", image: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=600" },
      { name: "Satin Slip Skirt — Champagne", price: 2199, stock: 14, specifications: "Satin · Bias cut · XS–L", description: "Pairs with the Noel sweater for a half-dressy lunch.", image: "https://images.unsplash.com/photo-1594633313593-bab3825d0caf?w=600" },
      { name: "Sequin Camisole — Midnight", price: 1799, stock: 16, specifications: "Hand-sewn · XS–XL", description: "Under a blazer for the office party, on its own after.", image: "https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=600" },
      { name: "Tulle Midi Skirt — Blush", price: 2899, stock: 7, specifications: "Tulle · Blush · XS–L", description: "Four layers, no scratch lining. Twirls properly.", image: "https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?w=600" },
      { name: "Lace Shift Dress — Wine", price: 3599, stock: 8, specifications: "Lace · Lined · XS–XL", description: "Reaches the knee, sleeves to the elbow. Works for a church service too.", image: "https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=600" },
      { name: "Black Tie Jumpsuit", price: 4499, stock: 5, specifications: "Crepe · Black · XS–L", description: "One piece, no fuss, pockets. Our stylists' own pick.", image: "https://images.unsplash.com/photo-1485462537746-965f33f7f6a7?w=600" },
      { name: "Satin Blazer — Emerald", price: 4299, stock: 6, specifications: "Satin · Emerald · XS–XL", description: "Throw it over jeans and the evening is handled.", image: "https://images.unsplash.com/photo-1551163943-3f6a855d1153?w=600" },
      { name: "Metallic Pleated Skirt", price: 2699, stock: 10, specifications: "Pleated · Gold · XS–L", description: "Catches every light in the room, packs flat for travel.", image: "https://images.unsplash.com/photo-1577900232427-18219b9166a0?w=600" },
    ] }),
    N("scm1", "store_catalog", 2, 3, { title: "🎄 Men — Knitwear & Shirts", currency: "₹", products: [
      { name: "Fair Isle Crew Sweater", price: 2699, stock: 20, specifications: "Lambswool · Navy · S–XXL", description: "The Christmas sweater that survives January.", image: "https://images.unsplash.com/photo-1614975059251-992f11792b9f?w=600" },
      { name: "Merino Roll Neck — Charcoal", price: 2899, stock: 13, specifications: "Merino · Grey · S–XXL", description: "Dressy enough for dinner, soft enough to sleep in.", image: "https://images.unsplash.com/photo-1593030761757-71fae45fa0e7?w=600" },
      { name: "Lambswool V-Neck — Navy", price: 2399, stock: 19, specifications: "Lambswool · Navy · S–XXL", description: "Over a shirt, under a coat. The safest thing we sell.", image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=600" },
      { name: "Shawl Collar Cardigan", price: 3799, stock: 8, specifications: "Wool blend · S–XXL", description: "Heavy knit with horn buttons. Replaces a jacket indoors.", image: "https://images.unsplash.com/photo-1516762689617-e1cffcef479d?w=600" },
      { name: "Flannel Overshirt — Pine", price: 2299, stock: 17, specifications: "Cotton · Green · S–XXL", description: "Shirt in the morning, jacket by evening.", image: "https://images.unsplash.com/photo-1588359348347-9bc6cbbb689e?w=600" },
      { name: "Corduroy Shirt — Rust", price: 2499, stock: 14, specifications: "Corduroy · Rust · S–XXL", description: "8-wale cord, washed soft before it ships.", image: "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=600" },
      { name: "Oxford Shirt — White", price: 1899, stock: 30, specifications: "Cotton · White · S–XXL", description: "Button-down collar, holds a crease through a wedding.", image: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600" },
      { name: "Thermal Henley — Grey", price: 1599, stock: 26, specifications: "Waffle cotton · S–XXL", description: "The layer nobody sees and everyone needs.", image: "https://images.unsplash.com/photo-1618354691373-d851c5c3a990?w=600" },
    ] }),
    N("scm2", "store_catalog", 2, 4.5, { title: "🎄 Men — Outerwear & Trousers", currency: "₹", products: [
      { name: "Quilted Gilet — Olive", price: 3499, stock: 8, specifications: "Recycled fill · S–XXL", description: "For relatives who insist on a walk after lunch.", image: "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=600" },
      { name: "Waxed Field Jacket", price: 6499, stock: 5, specifications: "Waxed cotton · S–XXL", description: "Rewaxed free for life. Gets better every winter.", image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600" },
      { name: "Herringbone Overcoat", price: 7499, stock: 3, specifications: "Wool · S–XL", description: "Our last three of the season — it does not restock until October.", image: "https://images.unsplash.com/photo-1610652492500-ded49ceeb378?w=600" },
      { name: "Shearling Trucker Jacket", price: 9999, stock: 2, specifications: "Suede · S–XL", description: "Two left. The one thing in here that outlives the decade.", image: "https://images.unsplash.com/photo-1520975954732-35dd22299614?w=600" },
      { name: "Wool Trousers — Charcoal", price: 3299, stock: 12, specifications: "Wool · 30–40 in", description: "Flat front, unfinished hem — we hem free in store.", image: "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=600" },
      { name: "Selvedge Denim — Indigo", price: 3899, stock: 16, specifications: "14 oz selvedge · 30–38 in", description: "Raw. Fades to your own shape by next Christmas.", image: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=600" },
    ] }),
    N("gift", "store_catalog", 2, 6, { title: "🎄 Gifting & Accessories", currency: "₹", products: [
      { name: "Tartan Wool Scarf — Red", price: 1299, stock: 40, specifications: "Lambswool · 180×30 cm", description: "Classic red tartan. The safest gift on this list.", image: "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?w=600" },
      { name: "Cashmere Beanie — Black", price: 1199, stock: 35, specifications: "Cashmere · One size", description: "Small box, big reaction.", image: "https://images.unsplash.com/photo-1576871337632-b9aef4c17ab9?w=600" },
      { name: "Lambswool Gloves", price: 1099, stock: 24, specifications: "Lambswool · One size", description: "Touchscreen fingertips. Nobody buys these for themselves.", image: "https://images.unsplash.com/photo-1545194445-dddb8f4487c6?w=600" },
      { name: "Leather Card Holder", price: 1599, stock: 28, specifications: "Leather · 6 slots", description: "Free initials stamped on it until the 22nd.", image: "https://images.unsplash.com/photo-1627123424574-724758594e93?w=600" },
      { name: "Monogram Tote — Natural", price: 1499, stock: 19, specifications: "Canvas · 40×35 cm", description: "Heavy canvas with free initials, ready the same day.", image: "https://images.unsplash.com/photo-1544816155-12df9643f363?w=600" },
      { name: "Wool Socks — Box of 3", price: 899, stock: 50, specifications: "Merino · UK 6–11", description: "The gift that gets worn every day of January.", image: "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?w=600" },
      { name: "Pearl Drop Earrings", price: 999, stock: 33, specifications: "Pearl · Gold plated", description: "Under ₹1,000 and still feels like a real present.", image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=600" },
      { name: "Silk Scrunchie Set of 3", price: 799, stock: 44, specifications: "Silk · Gift boxed", description: "The stocking filler that never comes back.", image: "https://images.unsplash.com/photo-1522338242992-e1a54906a8da?w=600" },
    ] }),
    N("home", "store_catalog", 2, 7.5, { title: "🎄 Home & Kids", currency: "₹", products: [
      { name: "Snowfall Pyjama Set", price: 1899, stock: 26, specifications: "Cotton · S–XXL", description: "Christmas-morning pyjamas, sized generously.", image: "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=600" },
      { name: "Quilted Slippers — Berry", price: 1099, stock: 22, specifications: "Memory foam · UK 3–8", description: "What everyone actually wears on Boxing Day.", image: "https://images.unsplash.com/photo-1595341888016-a392ef81b7de?w=600" },
      { name: "Wool Throw Blanket", price: 3499, stock: 13, specifications: "Lambswool · 130×170 cm", description: "Big enough for two on one sofa.", image: "https://images.unsplash.com/photo-1600166898405-da9535204843?w=600" },
      { name: "Scented Candle — Spiced Orange", price: 1299, stock: 30, specifications: "Soy wax · 45 hours", description: "Smells like the week before Christmas.", image: "https://images.unsplash.com/photo-1603006905003-be475563bc59?w=600" },
      { name: "Kids Fair Isle Jumper", price: 1699, stock: 18, specifications: "Lambswool · 2–10 yrs", description: "Matches the adult Fair Isle, for the annual photo.", image: "https://images.unsplash.com/photo-1519278409-1f56fdda7fe5?w=600" },
      { name: "Kids Reindeer Pyjamas", price: 1299, stock: 21, specifications: "Cotton · 2–10 yrs", description: "Glow-in-the-dark antlers. Tested by our own children.", image: "https://images.unsplash.com/photo-1503944583220-79d8926ad5e2?w=600" },
    ] }),
    N("cart", "cart", 6, 3.5, { title: "🛍️ Your Aurelia bag", currency: "₹", checkoutMessage: "🎁 Order received! We'll send tracking by WhatsApp. Gift wrap is included on every Christmas Edit order." }),

    // — Delivery, gifting and returns —
    N("ship", "shipping_info", 4, 1, { message: "🚚 Order by 22 December and it arrives before Christmas. After that, 27–30 December. Free shipping above ₹1,499." }),
    N("xmascoupon", "coupon", 4, 2.5, { message: "🎄 Christmas Edit offer — 20% off orders above ₹2,999, until 25 December:", code: "XMAS20" }),
    N("faq", "faq", 4, 4, { pairs: [
      { k: "gift wrap", a: "🎁 Gift wrap and a handwritten note are free on every Christmas Edit order — just tell us what the note should say." },
      { k: "size", a: "📏 Knits and shirts run true to size; coats run one size large; denim is raw, so take your usual waist. Tell us your usual size and we'll pick for you." },
      { k: "exchange", a: "🔄 Christmas orders can be exchanged until 10 January, unworn and with tags on. First exchange is free, including pickup." },
      { k: "return", a: "↩️ Returns within 15 days of delivery, unworn with tags. Refunds land in 3–5 working days on the original payment method." },
      { k: "delivery", a: "🚚 Order by 22 December for delivery before Christmas. After the 22nd it lands 27–30 December. Metro cities get next-day on orders before 2 PM." },
      { k: "shipping cost", a: "📦 Free shipping above ₹1,499, otherwise ₹99. Cash on delivery is available up to ₹5,000." },
      { k: "track", a: "📍 Send your order number and we'll pull up the tracking. Every order gets a WhatsApp update when it ships." },
      { k: "coupon", a: "🎄 XMAS20 takes 20% off orders above ₹2,999, valid until 25 December. One code per order." },
      { k: "payment", a: "💳 UPI, all major cards, net banking, EMI above ₹5,000, and cash on delivery up to ₹5,000." },
      { k: "store", a: "🏬 Flagship store: 14 Linking Road, Bandra West, Mumbai. Open 10 AM – 9 PM daily, and till 11 PM on 23 and 24 December." },
      { k: "monogram", a: "✒️ Free initials on the Leather Card Holder and Monogram Tote, stamped the same day until 22 December." },
      { k: "international", a: "🌍 We ship to the UAE, Singapore and the UK in 5–7 days. International orders placed after 18 December arrive after Christmas." },
      { k: "stock", a: "📦 Stock counts in the catalogue are live. If something shows two or three left, that is genuinely what is in the room." },
      { k: "gift card", a: "🎟️ Gift cards from ₹1,000 to ₹10,000, delivered on WhatsApp instantly, and they never expire." },
    ] }),

    // — People —
    N("human", "human_handoff", 4, 5.5, { message: "🙋 Putting you through to one of our stylists — one moment." }),
    N("csat", "csat", 5, 3.5, { question: "How was that? Rate us from 1 to 5 ⭐" }),
    N("bye", "goodbye", 7, 3.5, { message: "🎄 Thank you for shopping with Aurelia & Co. — have a wonderful Christmas!" }),
  ],
  // One employee block means the employee owns the conversation and none of this is
  // walked as a state machine — the wiring is here so every block stays reachable,
  // and so the bot still works as a mini-store if the employee block is deleted.
  edges: () => [
    E("w", 0, "sales"),
    E("sales", 0, "scw1"), E("scw1", 0, "scw2"), E("scw2", 0, "scm1"), E("scm1", 0, "scm2"),
    E("scm2", 0, "gift"), E("gift", 0, "home"),
    E("home", 0, "ship"), E("ship", 0, "xmascoupon"), E("xmascoupon", 0, "faq"),
    E("faq", 0, "human"), E("human", 0, "csat"),
    // Checkout is the last thing that happens, so the Cart is the last block.
    E("csat", 0, "cart"), E("csat", 1, "cart"), E("csat", 2, "cart"), E("csat", 3, "cart"), E("csat", 4, "cart"),
    E("cart", 0, "bye"),
  ],
};

export const TEMPLATES = { christmas, restaurant, bank, chess, store, hotel, gym, grocery };