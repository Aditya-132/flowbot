(function () {
  "use strict";
  const root = document.createElement("section");
  root.className = "flow-chat-demo";
  root.id = "flow-chat-demo";
  root.setAttribute("aria-label", "Interactive FlowBot flow builder and WhatsApp chat preview");
  root.innerHTML = [
    '<div class="flow-demo-heading"><span class="flow-demo-kicker">LIVE FLOW PREVIEW</span><h2>Build a flow. See the conversation.</h2><p>Watch each connected block turn into a WhatsApp message.</p></div>',
    '<div class="flow-demo-shell"><div class="flow-demo-panel flow-demo-canvas"><div class="flow-demo-panel-head"><span><i class="flow-demo-dot"></i> Flow builder</span><small id="flow-demo-progress">Building · 0/5</small></div>',
    '<div class="flow-demo-stage"><svg class="flow-demo-wires" viewBox="0 0 460 390" preserveAspectRatio="none" aria-hidden="true"><path id="flow-wire-1" d="M230 65 V99"/><path id="flow-wire-2" d="M230 151 V181"/><path id="flow-wire-shop" d="M230 235 C230 254 112 248 112 282 V300"/><path id="flow-wire-support" d="M230 235 C230 254 348 248 348 282 V300"/></svg>',
    '<div class="flow-demo-node flow-node-start"><span class="flow-node-icon">✦</span><span><b>Start</b><small>Customer sends a message</small></span><em>●</em></div>',
    '<div class="flow-demo-node flow-node-welcome"><span class="flow-node-icon">▤</span><span><b>Welcome message</b><small>Greet the customer</small></span><em>●</em></div>',
    '<div class="flow-demo-node flow-node-menu"><span class="flow-node-icon">◇</span><span><b>Interactive menu</b><small>Shop products · Talk to support</small></span><em>●</em></div>',
    '<div class="flow-demo-branches"><div class="flow-demo-node flow-node-shop"><span class="flow-node-icon">▦</span><span><b>Product catalog</b><small>Show products</small></span><em>●</em></div><div class="flow-demo-node flow-node-support"><span class="flow-node-icon">♧</span><span><b>Human support</b><small>Hand over conversation</small></span><em>●</em></div></div></div>',
    '<div class="flow-demo-foot"><span><i></i> One flow · two paths</span><span>5 blocks</span></div></div>',
    '<div class="flow-demo-bridge" aria-hidden="true"><span>LIVE</span><b>↠</b></div>',
    '<div class="flow-demo-panel flow-demo-phone"><div class="flow-demo-wa-head"><span class="flow-demo-avatar">F</span><span><b>FlowBot Store</b><small>business account · online</small></span><span class="flow-demo-wa-more">•••</span></div>',
    '<div class="flow-demo-chat" id="flow-demo-chat" aria-live="polite"><div class="flow-demo-chat-empty"><span>◌</span><b>Your WhatsApp chat</b><small>Messages appear as the flow is built.</small></div></div>',
    '<div class="flow-demo-input"><span>Type a message</span><b>➤</b></div></div></div>',
    '<div class="flow-demo-controls"><span id="flow-demo-status">Building the conversation…</span><button type="button" id="flow-demo-replay">↻ Replay flow</button></div>'
  ].join("");
  const hero = document.querySelector("main.home-page .hero");
  const videoWrap = hero && hero.querySelector(".videowrap");
  if (!videoWrap) return;
  videoWrap.replaceWith(root);

  const chat = root.querySelector("#flow-demo-chat");
  const progress = root.querySelector("#flow-demo-progress");
  const status = root.querySelector("#flow-demo-status");
  const replay = root.querySelector("#flow-demo-replay");
  const selectors = [".flow-node-start", ".flow-node-welcome", ".flow-node-menu", ".flow-node-shop", ".flow-node-support"];
  const nodes = selectors.map(s => root.querySelector(s));
  const wireIds = ["flow-wire-1", "flow-wire-2", "flow-wire-shop", "flow-wire-support"];
  const wires = wireIds.map(id => root.querySelector("#" + id));
  let timers = [];
  let index = 0;
  let reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function later(fn, delay) { timers.push(window.setTimeout(fn, reduced ? 0 : delay)); }
  function clear() { timers.forEach(window.clearTimeout); timers = []; }
  function bubble(textValue, options) {
    options = options || {};
    const empty = chat.querySelector(".flow-demo-chat-empty");
    if (empty) empty.remove();
    const item = document.createElement("div");
    item.className = "flow-demo-bubble";
    const text = document.createElement("span");
    text.textContent = textValue;
    item.appendChild(text);
    if (options.choices) {
      const choices = document.createElement("div");
      choices.className = "flow-demo-choices";
      options.choices.forEach(choice => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = choice.label;
        button.addEventListener("click", () => choose(choice.value));
        choices.appendChild(button);
      });
      item.appendChild(choices);
    }
    if (options.product) {
      const product = document.createElement("div");
      product.className = "flow-demo-product";
      product.innerHTML = '<span class="flow-demo-product-art">◈</span><span><b>Everyday essentials</b><small>Explore the latest collection</small></span>';
      item.appendChild(product);
    }
    const time = document.createElement("small");
    time.className = "flow-demo-time";
    time.textContent = "9:41";
    item.appendChild(time);
    chat.appendChild(item);
    chat.scrollTop = chat.scrollHeight;
    requestAnimationFrame(() => item.classList.add("is-visible"));
  }
  function choose(value) {
    const user = document.createElement("div");
    user.className = "flow-demo-user";
    user.textContent = value === "shop" ? "Shop products" : "Talk to support";
    chat.appendChild(user);
    if (value === "shop") {
      root.querySelector(".flow-node-shop").classList.add("is-selected");
      root.querySelector("#flow-wire-shop").classList.add("is-selected");
      bubble("Great choice! Here’s our latest collection 🛍️", { product: true });
      status.textContent = "Shop branch selected · catalog shown";
    } else {
      root.querySelector(".flow-node-support").classList.add("is-selected");
      root.querySelector("#flow-wire-support").classList.add("is-selected");
      bubble("Connecting you with our support team. A team member will be with you shortly. 🙌");
      status.textContent = "Support branch selected · handoff started";
    }
    chat.scrollTop = chat.scrollHeight;
  }
  function step() {
    if (index >= nodes.length) {
      status.textContent = "Flow ready · try either button in the chat.";
      progress.textContent = "Flow ready · 5/5";
      replay.classList.add("is-ready");
      return;
    }
    nodes[index].classList.add("is-built");
    if (index === 1) wires[0].classList.add("is-connected");
    if (index === 2) wires[1].classList.add("is-connected");
    if (index === 3) wires[2].classList.add("is-connected");
    if (index === 4) wires[3].classList.add("is-connected");
    index++;
    progress.textContent = "Building · " + index + "/5";
    status.textContent = index < 3 ? "Adding the next block…" : "Connecting conversation branches…";
    if (index === 2) bubble("Hey! Welcome to our store 👋");
    if (index === 3) bubble("What would you like to do today?", { choices: [{ label: "Shop products", value: "shop" }, { label: "Talk to support", value: "support" }] });
    later(step, 1050);
  }
  function start() {
    clear();
    index = 0;
    nodes.forEach(node => node.classList.remove("is-built", "is-selected"));
    wires.forEach(wire => wire.classList.remove("is-connected", "is-selected"));
    chat.innerHTML = '<div class="flow-demo-chat-empty"><span>◌</span><b>Your WhatsApp chat</b><small>Messages appear as the flow is built.</small></div>';
    progress.textContent = "Building · 0/5";
    status.textContent = "Adding the start block…";
    replay.classList.remove("is-ready");
    later(step, 500);
  }
  replay.addEventListener("click", start);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
    }, { threshold: 0.15 });
    observer.observe(root);
  } else start();
})();