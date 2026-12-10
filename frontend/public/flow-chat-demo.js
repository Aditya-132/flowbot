(function () {
  "use strict";
  const root = document.createElement("section");
  root.className = "flow-chat-demo";
  root.id = "flow-chat-demo";
  root.setAttribute("aria-label", "Live example: a flowchart building a WhatsApp conversation");
  root.innerHTML = [
    '<div class="flow-demo-heading"><span class="flow-demo-kicker">ONE FLOW. ONE LIVE CONVERSATION.</span><h2>Build the flow. Watch the chat come alive.</h2><p>Every block you add becomes the next message in the conversation.</p></div>',
    '<div class="flow-demo-shell"><div class="flow-demo-panel flow-demo-canvas"><div class="flow-demo-panel-head"><span><i class="flow-demo-dot"></i> Flow builder</span><small id="flow-demo-progress">Building your flow · 0/4</small></div>',
    '<div class="flow-demo-stage"><svg class="flow-demo-wires" viewBox="0 0 460 390" preserveAspectRatio="none" aria-hidden="true"><path id="flow-wire-1" d="M230 76 V112"/><path id="flow-wire-2" d="M230 166 V202"/><path id="flow-wire-3" d="M230 256 V292"/></svg>',
    '<div class="flow-demo-node flow-node-1"><span class="flow-node-icon">✦</span><span><b>Start</b><small>Conversation begins</small></span><em>●</em></div>',
    '<div class="flow-demo-node flow-node-2"><span class="flow-node-icon">▤</span><span><b>Welcome message</b><small>“Hey! Welcome to our store 👋”</small></span><em>●</em></div>',
    '<div class="flow-demo-node flow-node-3"><span class="flow-node-icon">◇</span><span><b>Ask a question</b><small>“What are you looking for?”</small></span><em>●</em></div>',
    '<div class="flow-demo-node flow-node-4"><span class="flow-node-icon">▦</span><span><b>Show product catalog</b><small>Display products in WhatsApp</small></span><em>●</em></div></div>',
    '<div class="flow-demo-foot"><span><i></i> Nodes connect automatically</span><span>4 blocks</span></div></div>',
    '<div class="flow-demo-bridge" aria-hidden="true"><span>LIVE</span><b>↠</b></div>',
    '<div class="flow-demo-panel flow-demo-phone"><div class="flow-demo-wa-head"><span class="flow-demo-avatar">F</span><span><b>FlowBot Store</b><small>business account · online</small></span><span class="flow-demo-wa-more">•••</span></div>',
    '<div class="flow-demo-chat" id="flow-demo-chat" aria-live="polite"><div class="flow-demo-chat-empty"><span>◌</span><b>Your WhatsApp chat</b><small>Messages appear as the flow is built.</small></div></div>',
    '<div class="flow-demo-input"><span>Type a message</span><b>➤</b></div></div></div>',
    '<div class="flow-demo-controls"><span id="flow-demo-status">Creating the first block…</span><button type="button" id="flow-demo-replay">↻ Replay animation</button></div>'
  ].join("");
  const hero = document.querySelector("main.home-page .hero");
  if (!hero) return;
  hero.insertAdjacentElement("afterend", root);
  const chat = root.querySelector("#flow-demo-chat");
  const progress = root.querySelector("#flow-demo-progress");
  const status = root.querySelector("#flow-demo-status");
  const replay = root.querySelector("#flow-demo-replay");
  const nodes = [...root.querySelectorAll(".flow-demo-node")];
  const wires = [1, 2, 3].map(n => root.querySelector("#flow-wire-" + n));
  const messages = [
    { text: "Hey! Welcome to our store 👋", time: "9:41" },
    { text: "What are you looking for today?", time: "9:41", buttons: ["Shop products", "Talk to support"] },
    { text: "Here’s our latest collection 🛍️", time: "9:42", product: true }
  ];
  let timers = [];
  let index = 0;
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function later(fn, delay) { timers.push(window.setTimeout(fn, reduced ? 0 : delay)); }
  function clear() { timers.forEach(window.clearTimeout); timers = []; }
  function bubble(message) {
    const empty = chat.querySelector(".flow-demo-chat-empty");
    if (empty) empty.remove();
    const item = document.createElement("div");
    item.className = "flow-demo-bubble";
    const text = document.createElement("span");
    text.textContent = message.text;
    item.appendChild(text);
    if (message.buttons) {
      const choices = document.createElement("div");
      choices.className = "flow-demo-choices";
      message.buttons.forEach(label => {
        const button = document.createElement("span");
        button.textContent = label;
        choices.appendChild(button);
      });
      item.appendChild(choices);
    }
    if (message.product) {
      const product = document.createElement("div");
      product.className = "flow-demo-product";
      product.innerHTML = '<span class="flow-demo-product-art">◈</span><span><b>Everyday essentials</b><small>Explore the collection</small></span>';
      item.appendChild(product);
    }
    const time = document.createElement("small");
    time.className = "flow-demo-time";
    time.textContent = message.time;
    item.appendChild(time);
    chat.appendChild(item);
    chat.scrollTop = chat.scrollHeight;
    requestAnimationFrame(() => item.classList.add("is-visible"));
  }
  function step() {
    if (index >= nodes.length) {
      status.textContent = "Your flow is now a WhatsApp conversation.";
      progress.textContent = "Flow complete · 4/4";
      replay.classList.add("is-ready");
      return;
    }
    nodes[index].classList.add("is-built");
    if (index > 0) wires[index - 1].classList.add("is-connected");
    index++;
    progress.textContent = "Building your flow · " + index + "/4";
    status.textContent = index === 1 ? "Start block added…" : "Block connected · generating chat…";
    if (index === 2) bubble(messages[0]);
    if (index === 3) bubble(messages[1]);
    if (index === 4) bubble(messages[2]);
    later(step, index === 1 ? 850 : 1150);
  }
  function start() {
    clear();
    index = 0;
    nodes.forEach(node => node.classList.remove("is-built"));
    wires.forEach(wire => wire.classList.remove("is-connected"));
    chat.innerHTML = '<div class="flow-demo-chat-empty"><span>◌</span><b>Your WhatsApp chat</b><small>Messages appear as the flow is built.</small></div>';
    progress.textContent = "Building your flow · 0/4";
    status.textContent = "Creating the first block…";
    replay.classList.remove("is-ready");
    later(step, 500);
  }
  replay.addEventListener("click", start);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
    }, { threshold: 0.2 });
    observer.observe(root);
  } else start();
})();