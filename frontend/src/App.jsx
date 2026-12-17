import { useState, useRef, useEffect } from "react";
import PaymentSettings from "./PaymentSettings";
import { api, getToken, setToken } from "./api.js";
import AuthPage from "./Auth.jsx";
import { TEMPLATES } from "./templates.js";
import MiniStoreEditors from "./MiniStoreEditors.jsx";
import ShopifyIntegration from "./ShopifyIntegration.jsx";
import WorkspaceShell from "./WorkspaceShell.jsx";
import { BOT_LANGUAGES, languageName } from "./bot-languages.js";
import { t, setUiLanguage, useUiLanguage, isRtl, uiLanguage } from "./i18n.js";
import AccountSettings from "./AccountSettings.jsx";

/* ============================================================
   FlowBot — WhatsApp Bot Builder (full-stack)
   Design a flowchart → backend stores it → deterministic code
   export → activate with provider creds → live webhook + simulator.
   38 pre-embedded features. NO AI in the bot runtime.
   ============================================================ */

import { NODE_W, MODEL_OPTIONS, CHAT_MODEL_DEFAULTS, TIME_ZONE_OPTIONS, ModelSelect, NODE_TYPES, PREMIUM_BLOCK_TYPES, isPremiumBlock, BLOCK_CATEGORIES, shopifyActionTypes, menuLikeTypes, branchLabels, STEP_KINDS, stepDefaults, stepSummary, customSteps, lastChoice } from "./app/config.jsx";
import { shade, typeInfo, listRows, nodeH, outPortPos, inPortPos, outputCount, portLabel, runFlowDoctor, bez, uid, nodeSummary, CHANNEL_ICON, convoLabel, fmtTs } from "./app/flowUtils.js";
import useIsMobile from "./app/useIsMobile.js";
import { mono, styles } from "./app/styles.js";
import StepsEditor from "./components/StepsEditor.jsx";
import Tour from "./components/Tour.jsx";
import { HeadersEditor, exportDataCsv, DataTable } from "./components/DataTable.jsx";
import { Field, GenericConfig } from "./components/NodeConfig.jsx";
import { Toggle, Trunc, ArrayEditor } from "./components/SmallControls.jsx";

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
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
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
      // so Free users can see explicit zero balances in Connect to WhatsApp and test.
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
  const [workspacePage, setWorkspacePage] = useState(() => { const hash = window.location.hash.replace(/^#/, ""); return ["overview","bots","builder","inbox","learning","catalog","bookings","wording","lead-finder","analytics","heatmap","broadcasts","data","ai-data","time-machine","mini-store","orders","integrations","settings","billing","help"].includes(hash) ? hash : "builder"; });
  const [workspaceReturnPage, setWorkspaceReturnPage] = useState("analytics");
  const [mcpCopied, setMcpCopied] = useState(false);
  const [botId, setBotId] = useState(null);
  const [aiEmployeePdf, setAiEmployeePdf] = useState(null);
  const [aiEmployeePdfBusy, setAiEmployeePdfBusy] = useState(false);
  const [aiEmployeeMemoryRows, setAiEmployeeMemoryRows] = useState([]);
  const [aiEmployeeLearningRows, setAiEmployeeLearningRows] = useState([]);
  // The product library is workspace-wide, so it loads with the page rather than with
  // whichever bot happens to be open.
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [catalogImport, setCatalogImport] = useState(null);
  const [catalogImportBusy, setCatalogImportBusy] = useState(false);
  const [catalogLimit, setCatalogLimit] = useState(null);
  const [catalogTick, setCatalogTick] = useState(0);
  // Bookings are a workspace view: one month at a time, across every bot.
  const [bookingMonth, setBookingMonth] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() }; });
  const [bookings, setBookings] = useState([]);
  const [bookingTick, setBookingTick] = useState(0);
  const [wording, setWording] = useState(null);   // {defaults, base, groups, overrides, language}
  const [wordingTick, setWordingTick] = useState(0);
  const [learningRefreshTick, setLearningRefreshTick] = useState(0);

  const [botName, setBotName] = useState("FreshMart Grocery Store");
  const [nodes, setNodes] = useState(() => TEMPLATES.grocery.nodes());
  useEffect(() => {
    if (workspacePage !== "ai-data" || !botId) { setAiEmployeeMemoryRows([]); return; }
    let active = true;
    const employees = (nodes || []).filter(n => ["ai_employee","ai_employee_sarvam","ai_employee_pro","ai_sales_employee"].includes(n.type));
    Promise.all(employees.map(async n => {
      try { const result = await api.aiEmployeeRecords(botId,n.id); return (result.records || []).map(record => ({...record,nodeId:n.id,employeeLabel:"AI Employee"})); }
      catch { return []; }
    })).then(groups => { if(active) setAiEmployeeMemoryRows(groups.flat()); });
    return () => { active = false; };
  }, [workspacePage,botId,nodes]);
  useEffect(() => {
    if (workspacePage !== "learning" || !botId) { setAiEmployeeLearningRows([]); return; }
    let active = true;
    const employees = (nodes || []).filter(n => ["ai_employee","ai_employee_sarvam","ai_employee_pro","ai_sales_employee"].includes(n.type));
    Promise.all(employees.map(async n => {
      const label = n.type === "ai_sales_employee" ? "AI Sales Employee" : n.type === "ai_employee_pro" ? "AI Employee Pro" : n.type === "ai_employee" ? "GLM AI Employee" : "Sarvam AI Employee";
      try {
        // Settings ride along with the questions: the owner numbers that receive
        // escalations belong on the same page where those questions are answered.
        // Daily updates and the learned record shape are Pro-only routes, so an
        // original block never asks for them.
        const isPro = ["ai_employee_pro", "ai_sales_employee"].includes(n.type);
        const [result, settings, pro] = await Promise.all([
          api.aiEmployeeLearning(botId,n.id),
          api.aiEmployeeSettings(botId,n.id).catch(() => ({})),
          isPro ? api.aiEmployeeUpdates(botId,n.id).catch(() => ({updates:[],fields:[]})) : Promise.resolve({updates:[],fields:[]}),
        ]);
        return {nodeId:n.id,employeeLabel:label,isPro,questions:result.questions||[],knowledge:result.knowledge||[],settings:settings||{},updates:pro.updates||[],fields:pro.fields||[]};
      } catch { return {nodeId:n.id,employeeLabel:label,isPro:["ai_employee_pro","ai_sales_employee"].includes(n.type),questions:[],knowledge:[],settings:{},updates:[],fields:[],error:true}; }
    })).then(rows => { if(active) setAiEmployeeLearningRows(rows); });
    return () => { active = false; };
  }, [workspacePage,botId,nodes,learningRefreshTick]);
  const refreshLearning = () => setLearningRefreshTick(value => value + 1);
  useEffect(() => {
    if (workspacePage !== "catalog") return;
    let active = true;
    api.catalogProducts()
      .then(result => { if (!active) return; setCatalogProducts(result.products || []); setCatalogLimit(result.limit ?? null); })
      .catch(() => { if (active) setCatalogProducts([]); });
    return () => { active = false; };
  }, [workspacePage, catalogTick]);
  const refreshCatalog = () => setCatalogTick(value => value + 1);

  // The language the bot answers in on its own behalf. Offered in both top bars, so
  // the handler lives here rather than beside either of them.
  async function changeBotLanguage(code) {
    setBotLanguage(code);
    setUiLanguage(code);   // one control: the bot's language and the site's language
    setLangBusy(true);
    try {
      // Saved bots switch right away; an unsaved one carries the choice to its first save.
      if (botId) {
        await api.saveBotLanguage(botId, code);
        setWording(null);
        setWordingTick(tick => tick + 1);   // the wording page reloads against the new language
        flash(t("Bot now answers in {lang}.", { lang: languageName(code) }));
      } else setDirty(true);
    } catch (e) {
      flash(t("Could not change language: ") + e.message, true);
    } finally { setLangBusy(false); }
  }

  useEffect(() => {
    if (workspacePage !== "wording" || !botId) { setWording(null); return; }
    let active = true;
    api.systemMessages(botId).then(r => { if (active) setWording(r); }).catch(() => { if (active) setWording(null); });
    return () => { active = false; };
  }, [workspacePage, botId, wordingTick]);
  useEffect(() => {
    if (workspacePage !== "bookings") return;
    let active = true;
    const pad = (n) => String(n).padStart(2, "0");
    const { year, month } = bookingMonth;
    const from = `${year}-${pad(month + 1)}-01`;
    const to = `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`;
    api.bookings(from, to)
      .then(result => { if (active) setBookings(result.bookings || []); })
      .catch(() => { if (active) setBookings([]); });
    return () => { active = false; };
  }, [workspacePage, bookingMonth, bookingTick]);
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
  const [wasenderCreds, setWasenderCreds] = useState({ apiKey: "", apiUrl: "https://www.wasenderapi.com/api", webhookSecret: "" });
  const [activation, setActivation] = useState(null); // {webhook, verifyToken?}
  const [activated, setActivated] = useState(false);
  const [voiceInputEnabled, setVoiceInputEnabled] = useState(false);
  // Starts at the language the site is already in, so the picker never disagrees with
  // what is on screen before a bot is opened.
  const [botLanguage, setBotLanguage] = useState(uiLanguage());
  const [langBusy, setLangBusy] = useState(false);
  useUiLanguage();   // re-render the builder chrome when the site language changes
  const [code, setCode] = useState("");
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [micRecording, setMicRecording] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [voiceUsage, setVoiceUsage] = useState(null);
  const [aiUsage, setAiUsage] = useState(null);
  // /api/ai/usage omits daily/monthly entirely when token budgeting does not apply
  // (every plan outside starter/test_1rs), yet Connect to WhatsApp and test still shows
  // Free users their explicit zero balances — so read the counters through a zeroed
  // default rather than off the response, which would crash the whole builder.
  const NO_TOKENS = { input: 0, output: 0, cachedInput: 0 };
  const aiDaily = aiUsage?.daily || NO_TOKENS;
  const aiMonthly = aiUsage?.monthly || NO_TOKENS;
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
      const timer = setTimeout(() => setTourStep(0), 900);
      return () => clearTimeout(timer);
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
    const timer = setInterval(() => {
      setReplay((r) => {
        if (!r) return r;
        if (r.idx >= r.trail.length - 1) return { ...r, playing: false };
        return { ...r, idx: r.idx + 1 };
      });
    }, 900);
    return () => clearInterval(timer);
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
    const timer = setInterval(() => {
      refreshInbox(botId);
      if (inboxSel) refreshThread(botId, inboxSel);
    }, 4000);
    return () => clearInterval(timer);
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
    const timer = setInterval(() => api.broadcasts(botId).then(setBcInfo).catch(() => {}), 5000);
    return () => clearInterval(timer);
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
    const timer = setInterval(() => load().then((d) => setDataInfo((old) => ({ ...(old || {}), ...d }))).catch(() => {}), 5000);
    return () => clearInterval(timer);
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

  useEffect(() => {
    if (!botId || !["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(selNode?.type)) {
      setAiEmployeePdf(null);
      return undefined;
    }
    let active = true;
    api.getAiEmployeePdf(botId, selNode.id)
      .then(({ document }) => { if (active) setAiEmployeePdf(document || null); })
      .catch(() => { if (active) setAiEmployeePdf(null); });
    return () => { active = false; };
  }, [botId, selNode?.id, selNode?.type]);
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

  const flash = (msg, err = false) => { setToast({ msg, err }); setTimeout(() => setToast(null), 4200); };
  useEffect(() => { if (user?.accountRestored) flash("Your account has been restored. The deletion request is cancelled."); }, [user]);
  const refreshList = () => api.listFlows().then(setSavedFlows).catch(() => {});
  const refreshBlocks = () => api.listBlocks().then(setCustomBlocks).catch(() => {});
  const markDirty = () => setDirty(true);
  const webhookFor = (p, id) =>
    p === "meta" ? `/meta/webhook/${id}` : p === "green" ? `/green/webhook/${id}` : p === "whapi" ? `/whapi/webhook/${id}` : p === "whinta" ? `/whinta/webhook/${id}` : p === "wasender" ? `/wasender/webhook/${id}` : `/whatsapp/${id}`;

  /* ---------- persistence ---------- */
  // Returns the bot id on success, null on failure (avoids stale-state reads
  // right after the first save creates the id).
  async function saveFlow() {
    if (!userRef.current) { needAuth(() => saveFlow()); return null; }
    setBusy(true);
    try {
      let id = botId;
      if (id) {
        await api.updateFlow(id, { name: botName, nodes, edges, voiceInputEnabled, language: botLanguage });
      } else {
        const created = await api.createFlow({ name: botName, nodes, edges, voiceInputEnabled, language: botLanguage });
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
      setBotLanguage(f.language || "en");
      setUiLanguage(f.language || "en");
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
      setWasenderCreds({ apiKey: "", apiUrl: f.wasender?.apiUrl || "https://www.wasenderapi.com/api", webhookSecret: "" });
      setActivation(f.active ? { webhook: webhookFor(f.provider, f.id), verifyToken: f.meta?.verifyToken } : null);
      setDirty(false); setSel(null); setChat([]); setTab(0);
      flash("📂 Loaded: " + f.name);
    } catch (e) { flash("Load failed: " + e.message, true); }
  }

  function newFlow() {
    setBotId(null); setBotName("My WhatsApp Bot"); setVoiceInputEnabled(false); setBotLanguage(uiLanguage());
    setNodes(demoNodes()); setEdges(demoEdges());
    setActivated(false); setCreds({ sid: "", token: "", number: "" });
    setMetaCreds({ accessToken: "", phoneNumberId: "" });
    setGreenCreds({ idInstance: "", apiTokenInstance: "", apiUrl: "https://api.green-api.com" });
    setWhapiCreds({ token: "", apiUrl: "https://gate.whapi.cloud" });
    setWhintaCreds({ token: "", apiUrl: "https://app.whinta.com/api" });
    setWasenderCreds({ apiKey: "", apiUrl: "https://www.wasenderapi.com/api", webhookSecret: "" });
    setActivation(null);
    setDirty(true); setSel(null); setChat([]); setTab(0);
  }

  function loadTemplate(key) {
    const tpl = TEMPLATES[key];
    if (!tpl) return;
    newFlow();
    setBotName(tpl.name);
    setNodes(tpl.nodes());
    setEdges(tpl.edges());
    flash(`${tpl.emoji} Template loaded: ${tpl.name} — hit Save to keep it`);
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
    // Defaults see the canvas so a block can number itself against its own kind.
    const n = { id: uid(), type, x: baseX + Math.random() * 120, y: baseY + Math.random() * 140, config: NODE_TYPES[type].defaults(nodes) };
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
                : provider === "wasender"
                  ? { provider: "wasender", ...wasenderCreds }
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
    if (!voiceInputEnabled) { flash("Turn on Voice Input in Connect to WhatsApp and test first.", true); return; }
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
  const navigateWorkspace = (page) => { setWorkspacePage(page); window.history.replaceState({}, "", page === "overview" ? "/app" : "/app#" + page); };
  const openBuilderPage = () => { navigateWorkspace("builder"); setTab(0); };
  const addIntegrationBlock = (type) => {
    openBuilderPage();
    window.setTimeout(() => {
      if (addNode(type)) flash(`${NODE_TYPES[type]?.label || "Integration"} block added to your canvas`);
    }, 0);
  };
  const openToolPage = (fn, returnPage = "analytics") => { setWorkspaceReturnPage(returnPage); navigateWorkspace("builder"); window.setTimeout(() => fn(), 0); };
  const providerReady =
    provider === "meta"
      ? metaCreds.accessToken && metaCreds.phoneNumberId
      : provider === "green"
        ? greenCreds.idInstance && greenCreds.apiTokenInstance
        : provider === "whapi"
          ? whapiCreds.token
          : provider === "whinta"
            ? whintaCreds.token
            : provider === "wasender"
              ? wasenderCreds.apiKey
        : creds.sid && creds.token && creds.number;

  return (
    <WorkspaceShell
      page={workspacePage}
      setPage={setWorkspacePage}
      user={user}
      botName={botName}
      botId={botId}
      savedFlows={savedFlows}
      aiEmployeeMemoryRows={aiEmployeeMemoryRows}
      aiEmployeeLearningRows={aiEmployeeLearningRows}
      onApproveLearning={async (nodeId, questionId, answer) => { await api.approveAiEmployeeLearning(botId,nodeId,questionId,answer); refreshLearning(); }}
      onUpdateLearningKnowledge={async (nodeId, knowledgeId, answer) => { await api.updateAiEmployeeKnowledge(botId,nodeId,knowledgeId,answer); refreshLearning(); }}
      onRetireLearningKnowledge={async (nodeId, knowledgeId) => { await api.retireAiEmployeeKnowledge(botId,nodeId,knowledgeId); refreshLearning(); }}
      onSaveLearningSettings={async (nodeId, current, changes) => { await api.saveAiEmployeeSettings(botId,nodeId,{...current,...changes}); refreshLearning(); }}
      botLanguage={botLanguage}
      onChangeBotLanguage={changeBotLanguage}
      wording={wording}
      onSaveWording={async (overrides) => {
        const saved = await api.saveSystemMessages(botId, overrides);
        setWording(w => w ? { ...w, overrides: saved.overrides || {} } : w);
      }}
      bookings={bookings}
      bookingMonth={bookingMonth}
      onChangeBookingMonth={setBookingMonth}
      onSetBookingStatus={async (id, status) => { await api.setBookingStatus(id, status); setBookingTick(v => v + 1); }}
      catalogProducts={catalogProducts}
      catalogLimit={catalogLimit}
      onSaveProduct={async (product) => {
        if (product.id) await api.updateCatalogProduct(product.id, product);
        else await api.addCatalogProduct(product);
        refreshCatalog();
      }}
      onDeleteProduct={async (id) => { await api.deleteCatalogProduct(id); refreshCatalog(); }}
      onUploadProductImage={(file) => api.uploadMiniStoreImage(file)}
      onAddDailyUpdate={async (nodeId, body, hours) => { await api.addAiEmployeeUpdate(botId,nodeId,body,hours); refreshLearning(); }}
      onDeleteDailyUpdate={async (nodeId, updateId) => { await api.deleteAiEmployeeUpdate(botId,nodeId,updateId); refreshLearning(); }}
      onLoadAIEmployeeHistory={(nodeId, recordId) => api.aiEmployeeRecordHistory(botId, nodeId, recordId)}
      onOpenBuilder={openBuilderPage}
      onAddIntegrationBlock={addIntegrationBlock}
      onOpenActivation={() => { navigateWorkspace("builder"); window.setTimeout(() => goTab(2), 0); }}
      hasPremiumAccess={hasPremiumAccess}
      flash={flash}
      copyText={copyText}
      onLoadBot={(id) => { openBuilderPage(); window.setTimeout(() => loadFlow(id), 0); }}
      onOpenInbox={() => openToolPage(openInbox, "inbox")}
      onOpenBroadcast={() => openToolPage(openBroadcast, "broadcasts")}
      onOpenData={() => openToolPage(openData, "data")}
      onRunTimeMachine={() => openToolPage(runTimeMachine, "time-machine")}
      onToggleHeatmap={() => openToolPage(toggleFunnel, "heatmap")}
      onOpenAI={() => { openBuilderPage(); setAiPanel(true); }}
      onOpenShare={() => openToolPage(openShare)}
      onOpenBilling={() => { window.location.href = "/billing"; }}
      onLogout={handleLogout}
    >
    <div style={S.app} dir={isRtl() ? "rtl" : "ltr"}>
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
            onChange={(e) => { setBotName(e.target.value); markDirty(); }} placeholder={t("Bot name")} />
          <button data-tour="save" style={S.ghostBtn} onClick={saveFlow} disabled={busy}>
            {dirty ? t("💾 Save*") : t("✓ Saved")}
          </button>
          <select style={{ ...S.input, width: isMobile ? 130 : 160 }} value=""
            onChange={(e) => e.target.value && loadFlow(e.target.value)}>
            <option value="">{t("📂 Open saved bot…")}</option>
            {savedFlows.map((f) => (
              <option key={f.id} value={f.id}>{f.name} {f.active ? "· live" : ""}</option>
            ))}
          </select>
          <button style={S.ghostBtn} onClick={newFlow}>{t("+ New")}</button>
          <select style={{ ...S.input, width: isMobile ? 116 : 150 }} value={botLanguage} disabled={langBusy}
            title={t("The language your bot answers in on its own — menus, errors, cart lines")}
            onChange={(e) => changeBotLanguage(e.target.value)}>
            {BOT_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>{lang.flag} {lang.native}</option>
            ))}
          </select>
          <select style={{ ...S.input, width: isMobile ? 130 : 180 }} value=""
            onChange={(e) => e.target.value && loadTemplate(e.target.value)}>
            <option value="">{t("✨ Start from template…")}</option>
            {Object.entries(TEMPLATES).map(([k, tpl]) => (
              <option key={k} value={k}>{tpl.emoji} {tpl.name}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>

          <button data-tour="ai-builder" style={{ ...S.primaryBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={() => setAiPanel((v) => !v)}>
            {t("✨ AI Builder")}
          </button>
          <button style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }} onClick={openShare}
            title="Website widget, public share link & analytics">
            📣 Share
          </button>
          {tab === 0 && (
            <button onClick={runDoctor}
              title="Instant health check — dead ends, unreachable blocks, blank messages. Runs offline, no save needed."
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }}>
              {t("🩺 Flow Doctor")}
            </button>
          )}
          {tab === 0 && (
            <button onClick={runChaosTest}
              title="100 simulated messy customers — typos, emoji, blank messages, wrong numbers, out-of-range choices — hammer this draft to find where real customers would get stuck. Dry-run, no save needed."
              style={{ ...S.ghostBtn, padding: "8px 14px", fontSize: 12.5 }}>
              {t("🌪 Chaos Test")}
            </button>
          )}
          <div data-tour="tabs" style={{ display: "flex", gap: 6 }}>
            {(isMobile ? ["🎨 Design", "💻 Code", "🚀 Go live"] : ["1 · Design flow", "2 · Bot code", "3 · Connect to WhatsApp and test"]).map((label, i) => (
              <button key={label} onClick={() => goTab(i)} style={{ ...S.tab, ...(isMobile ? { padding: "7px 10px" } : {}), ...(tab === i ? S.tabActive : {}) }}>{t(label)}</button>
            ))}
          </div>
          {!isMobile && (
            <button style={{ ...S.ghostBtn, padding: "8px 11px" }} title="Show the tutorial again" onClick={openTour}>❓</button>
          )}
          {user ? (<>
            <span style={{ fontSize: 11.5, color: "#64748b", marginLeft: 8, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              title={user.email}>
              👤 {user.name || user.email}
            </span>
            <button style={S.ghostBtn} onClick={() => setAccountSettingsOpen(true)}>{t("⚙ Settings")}</button>
            <button style={S.ghostBtn} onClick={handleLogout}>{t("Log out")}</button>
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
      
      {/* Catalog picker: copies chosen products into the selected Store Catalog block,
          respecting the per-block limit the plan already enforces on save. */}
      {catalogImport && (
        <div role="dialog" aria-modal="true" aria-label="Import products from your Catalog"
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", zIndex: 70, padding: 16 }}
          onClick={(e) => { if (e.target === e.currentTarget) setCatalogImport(null); }}>
          <div style={{ width: "min(560px, 100%)", maxHeight: "80vh", overflow: "auto", boxSizing: "border-box", borderRadius: 16, padding: 20, background: "#fff" }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>Import from your Catalog</div>
            <p style={{ margin: "7px 0 14px", color: "#64748b", fontSize: 12, lineHeight: 1.6 }}>
              Pick what this block should sell. They are copied in, so editing them here leaves your Catalog untouched.
            </p>
            {catalogImport.products.map((product) => {
              const picked = !!catalogImport.picked[product.id];
              return (
                <label key={product.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 10px", borderRadius: 10, cursor: "pointer", border: picked ? "1px solid #86efac" : "1px solid #e2e8f0", background: picked ? "#f0fdf4" : "#fff", marginBottom: 7 }}>
                  <input type="checkbox" checked={picked}
                    onChange={() => setCatalogImport((old) => ({ ...old, picked: { ...old.picked, [product.id]: !old.picked[product.id] } }))} />
                  {product.image && <img src={product.image} alt="" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 8 }} />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: "block", fontSize: 12.5 }}>{product.name}</b>
                    <small style={{ color: "#64748b", fontSize: 11 }}>
                      {[product.price ? `${product.currency || ""}${product.price}` : "", String(product.stock || "").trim() ? `stock ${product.stock}` : ""].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                </label>
              );
            })}
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button type="button" style={{ ...S.primaryBtn, flex: 1 }}
                onClick={() => {
                  const chosen = catalogImport.products.filter((p) => catalogImport.picked[p.id]);
                  if (!chosen.length) { setCatalogImport(null); return; }
                  const node = nodes.find((n) => n.id === catalogImport.nodeId);
                  const existing = node?.config?.products || [];
                  // Same shape the block already stores, so nothing downstream has to know
                  // these came from the library.
                  const incoming = chosen.map((p) => ({
                    name: p.name, price: Number(String(p.price).replace(/[^\d.]/g, "")) || p.price || "",
                    specifications: p.description || "", description: p.description || "",
                    image: p.image || "", ...(String(p.stock || "").trim() ? { stock: p.stock } : {}),
                  }));
                  updateConfig(catalogImport.nodeId, { products: [...existing, ...incoming], currency: node?.config?.currency || chosen[0].currency || "₹" });
                  flash(`${chosen.length} product${chosen.length === 1 ? "" : "s"} imported. Save the bot to keep them.`);
                  setCatalogImport(null);
                }}>
                Import selected
              </button>
              <button type="button" style={{ ...S.secondaryBtn, flex: 1 }} onClick={() => setCatalogImport(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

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
        <div style={{ ...S.overlay, padding: 0, alignItems: "stretch", justifyContent: "stretch" }} onClick={() => { setInboxOpen(false); navigateWorkspace("inbox"); }}>
          <div style={{ background: "#fff", borderRadius: 0, width: "100%", height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "none" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                📥 Inbox — {botName}
                <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8", marginLeft: 10 }}>auto-refreshes</span>
              </div>
              <button style={S.miniBtn} onClick={() => { setInboxOpen(false); navigateWorkspace(workspaceReturnPage); }}>✕ close</button>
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
                    <div style={{ fontSize: 11.5, color: c.lastDirection === "delivery_failed" ? "#b91c1c" : "#64748b", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.lastDirection === "delivery_failed" ? "⚠️ Delivery failed: " : c.lastDirection === "in" ? "" : c.lastDirection === "agent" ? "🧑 " : "🤖 "}{c.lastBody}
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
                    ) : inboxThread.messages.map((m) => m.direction === "delivery_failed" ? (
                      <div key={m.id} style={{ display: "flex", justifyContent: "center" }}>
                        <div title={fmtTs(m.ts)} style={{
                          maxWidth: "90%", padding: "6px 11px", borderRadius: 10, fontSize: 11, lineHeight: 1.5,
                          whiteSpace: "pre-wrap", wordBreak: "break-word",
                          background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b",
                        }}>
                          ⚠️ Delivery failed — the bot's reply was not actually sent: {m.body}
                        </div>
                      </div>
                    ) : (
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
        <div style={{ ...S.overlay, padding: 0, alignItems: "stretch", justifyContent: "stretch" }} onClick={() => { setTmOpen(false); navigateWorkspace(workspaceReturnPage); }}>
          <div style={{ background: "#fff", borderRadius: 0, width: "100%", height: "100vh", maxHeight: "100vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "none" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "15px 18px", borderBottom: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 22 }}>🕰</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>Time Machine</div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>
                  Your current canvas, tested against the bot's real past conversations — before you save.
                </div>
              </div>
              <button style={S.miniBtn} onClick={() => { setTmOpen(false); setWorkspacePage("analytics"); }}>✕ close</button>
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
        <div style={{ ...S.overlay, padding: 0, alignItems: "stretch", justifyContent: "stretch" }} onClick={() => { setBcOpen(false); navigateWorkspace(workspaceReturnPage); }}>
          <div style={{ background: "#fff", borderRadius: 0, padding: 28, width: "100%", height: "100vh", maxHeight: "100vh", overflowY: "auto", boxShadow: "none" }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>📢 Broadcast — {botName}</div>
              <button style={S.miniBtn} onClick={() => { setBcOpen(false); setWorkspacePage("analytics"); }}>✕ close</button>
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
        <div style={{ ...S.overlay, padding: 0, alignItems: "stretch", justifyContent: "stretch" }} onClick={() => { setDataOpen(false); navigateWorkspace(workspaceReturnPage); }}>
          <div style={{ background: "#fff", borderRadius: 0, padding: 28, width: "100%", height: "100vh", maxHeight: "100vh", overflowY: "auto", boxShadow: "none" }}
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
                <button style={S.miniBtn} onClick={() => { setDataOpen(false); setWorkspacePage("analytics"); }}>✕ close</button>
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
      {accountSettingsOpen && <AccountSettings onClose={() => setAccountSettingsOpen(false)} onDeleted={() => { setAccountSettingsOpen(false); setToken(null); onAuthed(null); }} />}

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
                const info = NODE_TYPES[key];
                return <button key={key} onClick={() => { const added = addNode(key); if (added && isMobile) setShowPalette(false); }} style={{ ...S.paletteItem, ...(isPremiumBlock(key) && !hasPremiumAccess ? { borderColor: "#fbbf24", background: "#fffbeb" } : {}) }}>
                  <span style={{ fontSize: 18 }}>{info.icon}</span>
                  <span style={{ flex: 1 }}><span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 13, color: shade(info.color) }}>{info.label}{isPremiumBlock(key) && <span style={{ color: "#a16207", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" }}>⭐ Premium</span>}</span><span style={{ display: "block", fontSize: 11, color: "#64748b", lineHeight: 1.35 }}>{info.desc}</span></span>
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
              const info = typeInfo(n);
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
                      : isConnectTarget ? "#0f766e" : selected ? info.color : heat?.color || "#e2e8f0",
                    borderStyle: heat && !heat.sess ? "dashed" : "solid",
                    opacity: rp && !rp.visited && !rp.current ? 0.35 : heat && !heat.sess ? 0.7 : 1,
                    boxShadow: rp?.current ? "0 0 0 4px #7c3aed44, 0 14px 34px rgba(124,58,237,.35)"
                      : selected ? `0 0 0 2px ${info.color}55, 0 10px 24px rgba(15,23,42,.18)`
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
                  <div style={{ ...S.nodeHeader, background: info.color + "30", color: shade(info.color) }} onPointerDown={(e) => { if (!connecting) startDrag(e, n); }}>
                    <span>{info.icon} {info.label}</span>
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
                        ...S.port, right: -7, top: outPortPos(n, i).y - n.y - 7, background: info.color,
                        boxShadow: connecting?.from === n.id && connecting?.port === i ? `0 0 0 4px ${info.color}55` : "none",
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
                {/* Import from the workspace catalog, so a product typed once is not
                    retyped into every block that sells it. The block's own plan limit
                    still decides how many fit. */}
                {selNode.type === "store_catalog" && (
                  <Field label="Import from your Catalog">
                    <button style={{ ...S.secondaryBtn, width: "100%" }} disabled={catalogImportBusy}
                      onClick={async () => {
                        setCatalogImportBusy(true);
                        try {
                          const { products = [] } = await api.catalogProducts();
                          if (!products.length) { flash("Your Catalog is empty — add products in the Catalog page first.", true); return; }
                          setCatalogImport({ nodeId: selNode.id, products, picked: {} });
                        } catch (error) { flash(error.message || "Could not load your Catalog.", true); }
                        finally { setCatalogImportBusy(false); }
                      }}>
                      {catalogImportBusy ? "Loading…" : "📦 Pick products from Catalog"}
                    </button>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 6, lineHeight: 1.5 }}>
                      Products live in the Catalog page. Importing copies them in, so editing one here does not change your Catalog.
                    </div>
                  </Field>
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
                  <div style={{ border: "1px solid #c7d2fe", background: "#f8faff", borderRadius: 10, padding: 12, margin: "12px 0" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#3730a3", marginBottom: 8 }}>Employee behaviour</div>
                    <Field label="Communication tone">
                      <select style={S.input} value={selNode.config.tone || "friendly"} onChange={(e) => updateConfig(selNode.id, { tone: e.target.value })}>
                        <option value="professional">Professional</option><option value="friendly">Friendly</option><option value="casual">Casual</option><option value="empathetic">Empathetic</option><option value="custom">Custom</option>
                      </select>
                    </Field>
                    {selNode.config.tone === "custom" && <Field label="Describe the custom tone">
                      <textarea style={S.textarea} rows={2} maxLength={1000} value={selNode.config.customTone || ""} placeholder="E.g. confident, warm, concise and proactive." onChange={(e) => updateConfig(selNode.id, { customTone: e.target.value })} />
                    </Field>}
                    <Field label="Data this employee should remember">
                      <textarea style={S.textarea} rows={4} maxLength={5000} value={selNode.config.captureInstructions || ""} placeholder="Capture only information needed for business tasks. Example: appointment date, time, service, customer name, booking status and rescheduling requests. Ignore greetings, general doubts and one-off questions." onChange={(e) => updateConfig(selNode.id, { captureInstructions: e.target.value })} />
                    </Field>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#334155" }}>
                      <input type="checkbox" checked={selNode.config.captureEnabled !== false} onChange={(e) => updateConfig(selNode.id, { captureEnabled: e.target.checked })} />
                      Enable AI data capture and record updates
                    </label>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 7, lineHeight: 1.5 }}>Changes are saved with the bot. The employee stores task-related details only when this capture rule is filled in.</div>
                  </div>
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

                {["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(selNode.type) && (<>
                  <div style={{ fontSize: 11, color: "#047857", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 10, marginBottom: 12, lineHeight: 1.5 }}>
                    ✓ {selNode.type === "ai_sales_employee" ? "AI Sales Employee · GLM-5.3-Flash" : selNode.type === "ai_employee_pro" ? "AI Employee Pro · GLM-5.3-Flash" : selNode.type === "ai_employee" ? "GLM AI Employee · GLM-5.3-Flash" : "Sarvam AI Employee · Sarvam"} · Uses your existing configured provider. No separate key required.
                  </div>
                  <Field label="Business instructions">
                    <textarea style={S.textarea} rows={8} maxLength={20000} value={selNode.config.context || ""}
                      placeholder="Describe your business, products, services, prices, policies, support rules and when to hand over to a human."
                      onChange={(e) => updateConfig(selNode.id, { context: e.target.value })} />
                  </Field>
                  <Field label="Greeting">
                    <textarea style={S.textarea} rows={2} value={selNode.config.greeting || ""}
                      onChange={(e) => updateConfig(selNode.id, { greeting: e.target.value })} />
                  </Field>
                  <Field label="Error message">
                    <textarea style={S.textarea} rows={2} value={selNode.config.errorMessage || ""}
                      onChange={(e) => updateConfig(selNode.id, { errorMessage: e.target.value })} />
                  </Field>
                  <div style={{ border: "1px solid #ddd6fe", background: "#faf5ff", borderRadius: 10, padding: 12, marginTop: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#5b21b6", marginBottom: 5 }}>Business knowledge PDF</div>
                    <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginBottom: 10 }}>
                      Upload one text-based PDF (up to 4 MB). FlowBot extracts and indexes it once; only relevant passages are sent to the selected AI Employee model when customers ask questions.
                    </div>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 8, background: aiEmployeePdfBusy ? "#94a3b8" : "#6d28d9", color: "#fff", fontSize: 12, fontWeight: 700, cursor: aiEmployeePdfBusy ? "wait" : "pointer" }}>
                      {aiEmployeePdfBusy ? "Processing PDF…" : aiEmployeePdf ? "Replace PDF" : "Upload PDF"}
                      <input type="file" accept="application/pdf,.pdf" disabled={aiEmployeePdfBusy} style={{ display: "none" }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) {
                            flash("Please choose a PDF file.", true);
                            return;
                          }
                          if (file.size > 4 * 1024 * 1024) {
                            flash("PDF must be 4 MB or smaller.", true);
                            return;
                          }
                          setAiEmployeePdfBusy(true);
                          try {
                            const flowId = await ensureSaved();
                            if (!flowId) throw new Error("Save this bot before uploading its PDF.");
                            const result = await api.uploadAiEmployeePdf(flowId, selNode.id, file);
                            setAiEmployeePdf(result.document || null);
                            flash("AI Employee knowledge PDF uploaded and indexed.");
                          } catch (error) {
                            flash(error.message || "PDF upload failed.", true);
                          } finally {
                            setAiEmployeePdfBusy(false);
                          }
                        }} />
                    </label>
                    {aiEmployeePdf ? (
                      <div style={{ marginTop: 10, fontSize: 11, color: "#334155", lineHeight: 1.6 }}>
                        <b>Uploaded:</b> {aiEmployeePdf.file_name}<br />
                        {aiEmployeePdf.page_count} pages · {Number(aiEmployeePdf.word_count || 0).toLocaleString()} words
                      </div>
                    ) : (
                      <div style={{ marginTop: 9, fontSize: 11, color: "#64748b" }}>No PDF uploaded yet.</div>
                    )}
                  </div>
                  <div style={{ border: "1px solid #dbe3ef", borderRadius: 14, padding: 14, marginTop: 12, background: "linear-gradient(145deg, #ffffff 0%, #f8faff 100%)", boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)", minWidth: 0, boxSizing: "border-box" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12, minWidth: 0 }}>
                      <div style={{ width: 36, height: 36, flex: "0 0 36px", display: "grid", placeItems: "center", borderRadius: 11, background: "#eef2ff", color: "#4f46e5", fontSize: 18 }}>◷</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>Calendar & Clock Scheduler</div>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 999, padding: "3px 8px", background: selNode.config.schedulerEnabled === true ? "#dcfce7" : "#f1f5f9", color: selNode.config.schedulerEnabled === true ? "#166534" : "#64748b", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: selNode.config.schedulerEnabled === true ? "#16a34a" : "#94a3b8" }} />
                            {selNode.config.schedulerEnabled === true ? "ENABLED" : "DISABLED"}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, lineHeight: 1.45 }}>Connect the built-in scheduler to this AI Employee.</div>
                      </div>
                    </div>
                    <button type="button" onClick={() => updateConfig(selNode.id, { schedulerEnabled: selNode.config.schedulerEnabled !== true })} aria-pressed={selNode.config.schedulerEnabled === true} style={{ width: "100%", minHeight: 42, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: selNode.config.schedulerEnabled === true ? "1px solid #bbf7d0" : "1px solid #4338ca", borderRadius: 10, padding: "10px 14px", background: selNode.config.schedulerEnabled === true ? "#ecfdf5" : "linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)", color: selNode.config.schedulerEnabled === true ? "#166534" : "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: selNode.config.schedulerEnabled === true ? "none" : "0 3px 8px rgba(79, 70, 229, 0.2)" }}>
                      <span style={{ fontSize: 15, lineHeight: 1 }}>{selNode.config.schedulerEnabled === true ? "✓" : "+"}</span>
                      {selNode.config.schedulerEnabled === true ? "Scheduler enabled · Turn off" : "Enable Scheduler"}
                    </button>
                    <div style={{ fontSize: 10.5, color: "#64748b", lineHeight: 1.5, marginTop: 9 }}>
                      Used only when your PDF or business instructions explicitly require a calendar availability check. Enabling it alone does not change the AI Employee's direct-confirmation behaviour.
                    </div>
                  </div>
                  {/* Photo understanding. On by default: a customer who sends a picture of
                      the thing they are asking about expects it to be looked at. */}
                  <div style={{ border: "1px solid #dbe3ef", borderRadius: 14, padding: 14, marginTop: 12, background: "linear-gradient(140deg,#f8fbff,#fff)" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12, minWidth: 0 }}>
                      <div style={{ width: 36, height: 36, flex: "0 0 36px", display: "grid", placeItems: "center", borderRadius: 10, background: "#e0f2fe", fontSize: 18 }}>📷</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>Read customer photos</div>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 999, padding: "3px 8px", background: selNode.config.imageReading !== false ? "#dcfce7" : "#f1f5f9", color: selNode.config.imageReading !== false ? "#166534" : "#64748b", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: selNode.config.imageReading !== false ? "#16a34a" : "#94a3b8" }} />
                            {selNode.config.imageReading !== false ? "ENABLED" : "DISABLED"}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, lineHeight: 1.45 }}>
                          When a customer sends a picture — a prescription, a product, a damaged part — your employee reads it and answers about what it sees. A photo with no caption works too.
                        </div>
                      </div>
                    </div>
                    <button type="button" onClick={() => updateConfig(selNode.id, { imageReading: selNode.config.imageReading === false })} aria-pressed={selNode.config.imageReading !== false} style={{ width: "100%", minHeight: 42, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: selNode.config.imageReading !== false ? "1px solid #bbf7d0" : "1px solid #0284c7", borderRadius: 10, padding: "10px 14px", background: selNode.config.imageReading !== false ? "#ecfdf5" : "linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)", color: selNode.config.imageReading !== false ? "#166534" : "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
                      <span style={{ fontSize: 15, lineHeight: 1 }}>{selNode.config.imageReading !== false ? "✓" : "📷"}</span>
                      {selNode.config.imageReading !== false ? "Photo reading on · Turn off" : "Turn on photo reading"}
                    </button>
                    <div style={{ fontSize: 10.5, color: "#64748b", lineHeight: 1.5, marginTop: 9 }}>
                      Each photo costs one extra AI call. Turn this off if your customers send pictures you do not want read.
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, marginTop: 9 }}>Customer types <b>0</b> to leave the AI Employee and continue the flow.</div>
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

                {!["welcome", "goodbye", "collect", "faq", "custom", "http_request", "ai_reply", "send_email", "business_hours", "payment_gateway", "order_billing", "global_variables", "math_operations", "ai_employee", "ai_employee_sarvam", "ai_employee_pro"].includes(selNode.type) && !menuLikeTypes.has(selNode.type) && (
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
        <div className="fb-connect-page" style={S.activateWrap}>
          <style>{`.fb-connect-page{display:grid!important;grid-template-columns:minmax(0,1.08fr) minmax(320px,.92fr);align-items:start!important;justify-content:stretch!important;gap:22px!important;padding:24px 26px!important;background:#f5f7fb;min-height:calc(100vh - 110px)} .fb-connect-page>.fb-connect-config,.fb-connect-page>.fb-connect-token,.fb-connect-page>.fb-connect-voice,.fb-connect-page>.fb-connect-providers{grid-column:1;min-width:0;width:100%!important;max-width:none!important} .fb-connect-page>.fb-connect-phone{grid-column:2;grid-row:1 / span 4;position:sticky;top:27px;align-self:start;justify-self:center;transform:translateY(-35px);width:min(85%,332px)!important;height:min(586px,calc(85dvh - 89px))!important;min-height:425px!important} .fb-connect-page .fb-connect-token,.fb-connect-page .fb-connect-voice,.fb-connect-page .fb-connect-providers,.fb-connect-page .fb-connect-config{border:1px solid #e4e9f2!important;border-radius:18px!important;padding:20px!important;background:#fff!important;box-shadow:0 8px 28px rgba(25,39,70,.05)!important} .fb-connect-page .fb-connect-token{background:linear-gradient(145deg,#fff,#fbfcff)!important} .fb-connect-page .fb-connect-heading{font-size:16px!important;letter-spacing:-.35px;color:#17243a!important;font-weight:800!important} .fb-connect-page .fb-connect-metric{border:1px solid #e8edf5!important;border-radius:12px!important;background:#f8faff!important;padding:12px!important} .fb-connect-page .fb-connect-tabs button{min-height:39px!important;border-radius:10px!important;font-weight:700!important} .fb-connect-page .fb-connect-tabs button:hover{border-color:#b7c8e4!important} .fb-connect-page .fb-connect-token-chart{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:14px 0 16px} .fb-connect-page .fb-connect-chart-group{padding:13px;border:1px solid #e8edf5;border-radius:13px;background:#fbfcff} .fb-connect-page .fb-connect-chart-title{font-size:11px;font-weight:800;color:#64748b;margin-bottom:10px;letter-spacing:.04em;text-transform:uppercase} .fb-connect-page .fb-connect-bar-row{display:grid;grid-template-columns:75px minmax(0,1fr) 54px;align-items:center;gap:8px;margin:9px 0;font-size:10px;color:#64748b} .fb-connect-page .fb-connect-bar-track{height:7px;background:#e9eef6;border-radius:99px;overflow:hidden} .fb-connect-page .fb-connect-bar-fill{height:100%;border-radius:99px;background:linear-gradient(90deg,#4779d8,#7c9be7)} .fb-connect-page .fb-connect-bar-value{text-align:right;font-variant-numeric:tabular-nums;color:#34445e;font-weight:750} .fb-connect-page .fb-connect-phone{border:1px solid #d8e1ef!important;border-radius:26px!important;outline:5px solid rgba(255,255,255,.88);box-shadow:0 30px 80px rgba(23,42,76,.2),0 8px 22px rgba(23,42,76,.09),0 0 0 1px rgba(148,163,184,.12)!important} @media(max-width:900px){.fb-connect-page{grid-template-columns:minmax(0,1fr)!important;padding:16px!important}.fb-connect-page>.fb-connect-phone{grid-column:1;grid-row:auto;position:relative;top:auto;justify-self:center;width:min(85%,332px)!important;height:510px!important}.fb-connect-page>.fb-connect-token,.fb-connect-page>.fb-connect-voice,.fb-connect-page>.fb-connect-providers,.fb-connect-page>.fb-connect-config{grid-column:1}} @media(max-width:520px){.fb-connect-page .fb-connect-token-chart{grid-template-columns:1fr}.fb-connect-page{gap:14px!important;padding:12px!important}}`}</style>
          {aiUsage && (aiUsage.applicable || aiUsage.planId === "free") && (
            <div className="fb-connect-token" style={{ ...S.credCard, marginBottom: 12 }}>
              <div className="fb-connect-heading" style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", marginBottom: 8 }}>AI token usage <span style={{fontSize:10,fontWeight:600,color:"#8290a5",marginLeft:6}}>Live usage</span></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 8 }}>
                {[
                  ["Daily input used", aiDaily.input],
                  ["Daily output used", aiDaily.output],
                  ["Monthly input used", aiMonthly.input],
                  ["Monthly output used", aiMonthly.output],
                  ["Daily cached input used", aiDaily.cachedInput],
                  ["Monthly cached input used", aiMonthly.cachedInput],
                ].map(([label, used]) => (
                  <div key={label} style={{ padding: "9px 10px", border: "1px solid #e2e8f0", borderRadius: 9, background: "#f8fafc" }}>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginBottom: 3 }}>{label}</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                      {Number(used || 0).toLocaleString("en-IN")} tokens
                    </div>
                  </div>
                ))}
              </div>
              {(() => {
                const groups = [
                  { title: "Daily tokens", values: [["Input", aiDaily.input], ["Output", aiDaily.output], ["Cached input", aiDaily.cachedInput]] },
                  { title: "Monthly tokens", values: [["Input", aiMonthly.input], ["Output", aiMonthly.output], ["Cached input", aiMonthly.cachedInput]] },
                ];
                return <div className="fb-connect-token-chart">{groups.map((group) => {
                  const max = Math.max(1, ...group.values.map(([, value]) => Number(value || 0)));
                  return <div className="fb-connect-chart-group" key={group.title}>
                    <div className="fb-connect-chart-title">{group.title}</div>
                    {group.values.map(([label, value]) => <div className="fb-connect-bar-row" key={label}>
                      <span>{label}</span><div className="fb-connect-bar-track"><div className="fb-connect-bar-fill" style={{width: (Math.max(2, Number(value || 0) / max * 100)) + "%"}} /></div>
                      <span className="fb-connect-bar-value">{Number(value || 0).toLocaleString("en-IN")}</span>
                    </div>)}
                  </div>;
                })}</div>;
              })()}
            </div>
          )}
          <div className="fb-connect-voice" style={{ ...S.credCard, marginBottom: 12 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontWeight: 800, color: "#0f172a" }}>
              <input type="checkbox" checked={voiceInputEnabled} onChange={(e) => { setVoiceInputEnabled(e.target.checked); setDirty(true); }} />
              🎙️ Activate &amp; Test Voice Input
            </label>
            <div style={{ margin: "6px 0 0 26px", fontSize: 12, lineHeight: 1.55, color: "#64748b" }}>
              When enabled, WhatsApp voice notes (up to 30 seconds) are transcribed with Sarvam Saaras and interpreted against this bot’s existing blocks, options and variables. No API key is needed from you.
            </div>
          </div>
          <div className="fb-connect-providers" style={S.credCard}>
            <div className="fb-connect-heading" style={S.paneTitle}>Connect a provider</div>
            <div className="fb-connect-tabs" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {/* The two providers people actually choose between carry a one-line hint:
                  Meta is free but needs a developer account, Wasender costs $6/month and
                  only needs a QR scan. The rest stay bare — their trade-offs are niche. */}
              {[["meta", "Meta Cloud API", "Free · best if you’re technical"], ["whinta", "Whinta"], ["wasender", "WasenderAPI", "$6/month · no tech skills needed"], ["green", "Green API"], ["whapi", "Whapi.cloud"], ["twilio", "Twilio"]].map(([p, label, hint]) => (
                <button key={p} onClick={() => setProvider(p)}
                  style={{ ...S.tab, flex: "1 1 auto", borderRadius: 9, padding: "7px 10px", fontSize: 11.5, whiteSpace: "nowrap", ...(provider === p ? S.tabActive : {}) }}>
                  {label}
                  {hint && <div style={{ fontSize: 9.5, fontWeight: 600, marginTop: 3, maxWidth: 150, whiteSpace: "normal", lineHeight: 1.3, opacity: 0.75 }}>{hint}</div>}
                </button>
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

            {provider === "wasender" && (<>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, lineHeight: 1.5 }}>
                From <b>wasenderapi.com → connect a WhatsApp session → Session Management</b> → copy that session's API key. The key stays on your backend.
              </div>
              <Field label="Session API Key">
                <input style={S.input} type="password" form="flowbot-credential-fields" placeholder="WasenderAPI session API key (Bearer token)" value={wasenderCreds.apiKey}
                  onChange={(e) => setWasenderCreds({ ...wasenderCreds, apiKey: e.target.value })} />
              </Field>
              <Field label="API URL">
                <input style={S.input} placeholder="https://www.wasenderapi.com/api" value={wasenderCreds.apiUrl}
                  onChange={(e) => setWasenderCreds({ ...wasenderCreds, apiUrl: e.target.value })} />
              </Field>
              <Field label="Webhook Secret (optional)">
                <input style={S.input} type="password" placeholder="Only if you set one in Wasender's Webhook Secret field" value={wasenderCreds.webhookSecret}
                  onChange={(e) => setWasenderCreds({ ...wasenderCreds, webhookSecret: e.target.value })} />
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
                    </>) : provider === "wasender" ? (<>
                      Webhook URL (paste in Wasender → your session → Webhook URL field):
                      <CodeRow text={`${base}/wasender/webhook/${botId}`} label="Webhook URL" />
                      <ol style={{ margin: 0, paddingLeft: 18 }}>
                        {isLocal && <li>Expose the backend: <code style={S.inlineCode}>ngrok http 3001</code>.</li>}
                        <li>Wasender dashboard → your connected session → paste this URL into <b>Webhook URL</b> (must be HTTPS) and save.</li>
                        <li>Message the connected WhatsApp number — the bot replies via WasenderAPI. Done. 🎉</li>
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
          <div className="fb-connect-phone" style={S.phone}>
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
              {/* Send a photo the way a customer would. Whatever the caption box holds
                  travels with it, exactly as a WhatsApp caption does. */}
              <label
                title={botId ? "Send a photo (the typed text becomes its caption)" : "Open a bot first"}
                style={{
                  width: 38, height: 38, flexShrink: 0, borderRadius: "50%",
                  border: "1px solid #cbd5e1", background: "#ffffff",
                  color: photoBusy ? "#94a3b8" : "#0284c7",
                  display: "grid", placeItems: "center",
                  cursor: !botId || photoBusy || micRecording ? "not-allowed" : "pointer",
                  fontSize: 16, opacity: !botId || photoBusy || micRecording ? 0.5 : 1,
                }}>
                {photoBusy ? "…" : "📷"}
                <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }}
                  disabled={!botId || photoBusy || micRecording}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 8 * 1024 * 1024) { flash("Keep the photo under 8 MB.", true); return; }
                    const caption = chatInput.trim();
                    setPhotoBusy(true);
                    setChatInput("");
                    setChat((messages) => [...messages, { side: "me", text: "📷 " + (caption || file.name) }]);
                    try {
                      const result = await api.simulateImage(botId, file, caption);
                      setChat((messages) => [
                        ...messages,
                        ...(result.replies || []).map(parseSimulatorReply),
                        // Owner-only diagnosis: the bot's reply says "I couldn't read that",
                        // which is right for a customer and useless for whoever has to fix it.
                        ...(result.imageRead?.error
                          ? [{ side: "bot", text: `⚠️ Photo not read — ${result.imageRead.error.code}: ${result.imageRead.error.message}` }]
                          : []),
                      ]);
                    } catch (error) {
                      setChat((messages) => [...messages, { side: "bot", text: "⚠️ " + (error.message || "Could not send that photo.") }]);
                    } finally {
                      setPhotoBusy(false);
                    }
                  }} />
              </label>
              <button
                type="button"
                title={micRecording ? "Stop recording" : voiceInputEnabled ? "Record a voice note" : "Enable Voice Input in Connect to WhatsApp and test"}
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
                : voiceInputEnabled ? "Tap 🎙️ to test WhatsApp-style voice input" : "Enable Voice Input in Connect to WhatsApp and test to use the mic"}
            </div>
          </div>
        </div>
      )}
    </div>
    </WorkspaceShell>
  );
}

/* ---------- Block Lab: step editor (shared by lab modal + inspector) ---------- */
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