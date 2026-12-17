import React from "react";
import ShopifyIntegration from "./ShopifyIntegration.jsx";
import PaymentSettings from "./PaymentSettings.jsx";
import GlobalLeadFinder from "./GlobalLeadFinder.jsx";

// Mirrors backend/wording-packs.js. The navbar needs these before any bot is open,
// so they are listed here rather than fetched.
const BOT_LANGUAGES = [
  ["en", "English"], ["hi", "हिन्दी"], ["hinglish", "Hinglish"], ["mr", "मराठी"],
  ["gu", "ગુજરાતી"], ["bn", "বাংলা"], ["pa", "ਪੰਜਾਬੀ"], ["ta", "தமிழ்"],
  ["te", "తెలుగు"], ["kn", "ಕನ್ನಡ"], ["ml", "മലയാളം"],
];

const NAV = [
  { group: "WORKSPACE", items: [
    ["overview", "⌂", "Overview"],
    ["bots", "▦", "My Bots"],
    ["builder", "⌘", "Builder"],
  ]},
  { group: "SALES INTELLIGENCE", items: [
    ["lead-finder", "◎", "Columbus Leads"],
  ]},
  { group: "ENGAGE", items: [
    ["inbox", "▤", "Inbox"],
    ["learning", "✦", "Learning Center"],
    ["catalog", "▦", "Catalog"],
    ["bookings", "◷", "Bookings"],
    ["wording", "⌯", "Bot Wording"],
  ]},
  { group: "ANALYTICS", items: [
    ["analytics", "◫", "Overview"],
    ["heatmap", "▥", "Heatmap"],
    ["broadcasts", "↗", "Broadcast"],
    ["data", "▤", "Data"],
    ["ai-data", "✦", "Data taken by AI"],
    ["time-machine", "◷", "Time Machine"],
  ]},
  { group: "INTEGRATIONS", items: [
    ["integrations", "⌘", "All integrations"],
  ]},
  { group: "MANAGE", items: [
    ["settings", "⚙", "Settings"],
    ["billing", "◇", "Billing"],
    ["help", "?", "Help & Support"],
  ]},
];

const pageMeta = {
  overview: ["Workspace overview", "A clear view of your WhatsApp automation workspace."],
  inbox: ["Inbox", "Manage customer conversations and human handover."],
  learning: ["AI Employee Learning Center", "Review unanswered questions and teach your AI Employee verified answers."],
  catalog: ["Catalog", "Your product list — add once here, import into any bot's Store Catalog block."],
  bookings: ["Bookings", "Every appointment your bots took, by day."],
  wording: ["Bot Wording", "The sentences FlowBot says on its own — rewrite them in your customers' language."],
  "lead-finder": ["Columbus Leads", "Discover and research B2B prospects across countries, with public-source evidence for every lead."],
  bots: ["My bots", "Manage every bot and jump back into its flow."],
  analytics: ["Analytics", "Understand conversations, campaigns and collected customer data."],
  heatmap: ["Conversation heatmap", "See where customers move through your flow."],
  broadcasts: ["Broadcast campaigns", "Reach customers who have already chatted with your bot."],
  data: ["Customer data", "Explore the variables collected by your WhatsApp flows."],
  "ai-data": ["Data taken by AI", "Review useful customer information and booking details captured by your AI Employee."],
  "time-machine": ["Time Machine", "Safely compare your draft with real past conversations."],
  "mini-store": ["WhatsApp Mini Store", "Manage the commerce experience connected to your bot."],
  orders: ["Orders", "Your commerce operations at a glance."],
  integrations: ["Integrations", "Connect the services that power your workflows."],
  settings: ["Workspace settings", "Manage your account and workspace preferences."],
  billing: ["Plans & billing", "Manage your FlowBot subscription."],
  help: ["Help & support", "Get help building, activating and growing your bot."],
};

function Tile({ icon, title, description, action, label = "Open page" }) {
  return <button onClick={action} className="fbw-tile">
    <span className="fbw-tile-icon">{icon}</span>
    <span className="fbw-tile-title">{title}</span>
    <span className="fbw-tile-desc">{description}</span>
    <span className="fbw-tile-action">{label} <span aria-hidden>↗</span></span>
  </button>;
}

export default function WorkspaceShell({
  page, setPage, children, user, botName, botId, savedFlows = [], aiEmployeeMemoryRows = [], aiEmployeeLearningRows = [],
  onOpenInbox, onOpenBroadcast, onOpenData, onRunTimeMachine, onToggleHeatmap,
  onLoadBot, onOpenBuilder, onLogout, onOpenAI, onOpenShare, onOpenBilling,
  onOpenActivation, onAddIntegrationBlock, hasPremiumAccess = false, flash, copyText, onLoadAIEmployeeHistory,
  onApproveLearning, onUpdateLearningKnowledge, onRetireLearningKnowledge, onSaveLearningSettings,
  onAddDailyUpdate, onDeleteDailyUpdate,
  catalogProducts = [], catalogLimit = null, onSaveProduct, onDeleteProduct, onUploadProductImage,
  bookings = [], bookingMonth = null, onChangeBookingMonth, onSetBookingStatus,
  wording = null, onSaveWording, botLanguage = "en", onChangeBotLanguage,
}) {
  const [historyByRecord, setHistoryByRecord] = React.useState({});
  const [historyBusy, setHistoryBusy] = React.useState({});
  const [learningAnswers, setLearningAnswers] = React.useState({});
  const [learningDrafts, setLearningDrafts] = React.useState({});
  const [learningBusy, setLearningBusy] = React.useState({});
  const [learningError, setLearningError] = React.useState("");
  // Drafts for the per-employee alert settings; undefined means "show what is saved".
  const [alertDrafts, setAlertDrafts] = React.useState({});
  const [updateDrafts, setUpdateDrafts] = React.useState({});
  // null = the form is closed; an object = adding (no id) or editing (with id).
  const [productDraft, setProductDraft] = React.useState(null);
  const [productBusy, setProductBusy] = React.useState(false);
  const [productError, setProductError] = React.useState("");
  const [pickedDay, setPickedDay] = React.useState(null);   // YYYY-MM-DD
  const [bookingBusy, setBookingBusy] = React.useState("");
  // Wording drafts: only keys the owner has touched this visit. Everything else reads
  // from what the server returned, so a saved override survives a tab switch.
  const [wordingDrafts, setWordingDrafts] = React.useState({});
  const [wordingBusy, setWordingBusy] = React.useState(false);
  const [wordingError, setWordingError] = React.useState("");
  const [wordingSaved, setWordingSaved] = React.useState(false);
  const [wordingFilter, setWordingFilter] = React.useState("");
  const [langBusy, setLangBusy] = React.useState(false);
  const meta = pageMeta[page] || pageMeta.overview;
  const go = (next) => {
    setPage(next);
    try { window.history.replaceState({}, "", next === "overview" ? "/app" : "/app#" + next); } catch {}
  };
  const actionFor = {
    inbox: onOpenInbox, broadcasts: onOpenBroadcast, data: onOpenData,
    "time-machine": onRunTimeMachine, heatmap: onToggleHeatmap,
  };
  const openTool = (key) => actionFor[key]?.();

  const pageBody = () => {
    if (page === "lead-finder") return <GlobalLeadFinder />;
    if (page === "builder") return children;
    if (page === "overview") return <div className="fbw-page">
      <div className="fbw-welcome"><div><div className="fbw-eyebrow">YOUR WORKSPACE</div><h2>Build conversations that convert.</h2><p>Design your WhatsApp bot, manage customer conversations and understand what is working.</p><div className="fbw-actions"><button className="fbw-primary" onClick={onOpenBuilder}>Open builder <span>→</span></button><button className="fbw-secondary" onClick={onOpenAI}>✨ Create with AI</button></div></div><div className="fbw-orbit"><div className="fbw-orbit-core">F</div><span className="fbw-orbit-node n1">✦</span><span className="fbw-orbit-node n2">↗</span><span className="fbw-orbit-node n3">▤</span></div></div>
      <div className="fbw-section-head"><div><h3>Workspace</h3><p>Pick up where you left off.</p></div></div>
      <div className="fbw-grid">
        <Tile icon="⌘" title="Flow builder" description="Design, test and activate your WhatsApp automation." action={onOpenBuilder}/>
        <Tile icon="▤" title="Live inbox" description="Read customer chats and take over when needed." action={onOpenInbox}/>
        <Tile icon="◫" title="Analytics" description="Explore traffic, broadcasts, customer data and tests." action={() => go("analytics")}/>
      </div>
      <div className="fbw-section-head"><div><h3>Recent bots</h3><p>Your saved automation flows.</p></div><button className="fbw-link" onClick={() => go("bots")}>View all →</button></div>
      <div className="fbw-list">{savedFlows.slice(0,4).map(f => <button key={f.id} className="fbw-list-row" onClick={() => onLoadBot(f.id)}><span className="fbw-bot-mark">✦</span><span className="fbw-list-main"><b>{f.name}</b><small>{f.active ? "Live and active" : "Draft flow"}</small></span><span className={f.active ? "fbw-status live" : "fbw-status"}>{f.active ? "LIVE" : "DRAFT"}</span><span>→</span></button>)}{!savedFlows.length && <div className="fbw-empty">Your saved bots will appear here. Create your first flow in the builder.</div>}</div>
    </div>;
    if (page === "inbox") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">▤</span><div><h3>Customer conversations</h3><p>Read incoming WhatsApp chats, reply as an agent and hand conversations back to the bot whenever needed.</p><button className="fbw-primary" onClick={onOpenInbox}>Open live inbox →</button></div></div></div>;
    if (page === "learning") {
      // Questions a customer is waiting on are the only thing here with someone on the
      // other end of it, so they sort to the top and say so.
      const pending = (rows) => [...rows].sort((a, b) =>
        (Number(b.waiting || 0) - Number(a.waiting || 0)) || (new Date(b.last_seen) - new Date(a.last_seen)));
      const totals = aiEmployeeLearningRows.reduce((sum, e) => ({
        questions: sum.questions + e.questions.length,
        waiting: sum.waiting + e.questions.reduce((n, q) => n + Number(q.waiting || 0), 0),
        knowledge: sum.knowledge + e.knowledge.length,
        updates: sum.updates + (e.updates || []).filter(u => !u.expires_at || new Date(u.expires_at) > new Date()).length,
      }), { questions: 0, waiting: 0, knowledge: 0, updates: 0 });
      const anyPro = aiEmployeeLearningRows.some(e => e.isPro);

      return <div className="fbw-page fbl">
      {!botId && <div className="fbw-empty">Select or open a saved bot to view its Learning Center.</div>}
      {botId && !aiEmployeeLearningRows.length && <div className="fbw-empty">No AI Employee blocks found in this bot. Add an AI Employee block to start learning.</div>}

      {!!aiEmployeeLearningRows.length && <div className="fbl-stats">
        <div className={"fbl-stat" + (totals.waiting ? " urgent" : "")}>
          <b>{totals.waiting}</b><span>{totals.waiting === 1 ? "customer waiting" : "customers waiting"}</span>
        </div>
        <div className="fbl-stat"><b>{totals.questions}</b><span>{totals.questions === 1 ? "open question" : "open questions"}</span></div>
        <div className="fbl-stat"><b>{totals.knowledge}</b><span>verified {totals.knowledge === 1 ? "answer" : "answers"}</span></div>
        {anyPro && <div className="fbl-stat"><b>{totals.updates}</b><span>live {totals.updates === 1 ? "update" : "updates"}</span></div>}
      </div>}

      {aiEmployeeLearningRows.map(employee => {
        const liveUpdates = (employee.updates || []).filter(u => !u.expires_at || new Date(u.expires_at) > new Date());
        return <section key={employee.nodeId} className="fbl-employee">
        <header className="fbl-head">
          <div>
            <h3>{employee.employeeLabel}{employee.isPro && <span className="fbl-tag">PRO</span>}</h3>
            <p>{employee.isPro
              ? "Answers reach waiting customers, and you can teach it from your phone."
              : "Questions are queued here for review."}</p>
          </div>
        </header>
        {employee.error && <div className="fbw-empty">Could not load this employee's Learning Center. Refresh the page and try again.</div>}

        {/* Questions lead: this is the only part of the page with a person waiting on it. */}
        <div className="fbl-card">
          <div className="fbl-card-head">
            <b>Unanswered questions</b>
            {!!employee.questions.length && <span className="fbl-count">{employee.questions.length}</span>}
          </div>
          {!employee.questions.length && <p className="fbl-blank">Nothing unanswered. Your employee is handling everything it is asked.</p>}
          {pending(employee.questions).map(question => {
            const key = employee.nodeId + ":" + question.id;
            const waiting = Number(question.waiting || 0);
            return <article key={key} className={"fbl-q" + (waiting ? " waiting" : "")}>
              <div className="fbl-q-head">
                <b>{question.question}</b>
                {!!waiting && <span className="fbl-pill urgent">{waiting} waiting</span>}
              </div>
              <small>Asked {question.occurrences} time{question.occurrences === 1 ? "" : "s"} · last {new Date(question.last_seen).toLocaleDateString()}{employee.isPro && waiting ? " · they were told you would reply" : ""}</small>
              <textarea aria-label="Approved business answer" placeholder="Write the answer your employee should give from now on…"
                value={learningAnswers[key] || ""} onChange={e => setLearningAnswers(old => ({...old, [key]: e.target.value}))} rows={3}/>
              <div className="fbl-actions">
                <button className="fbw-primary" disabled={!!learningBusy[key] || !String(learningAnswers[key] || "").trim()} onClick={async () => {
                  setLearningBusy(old => ({...old, [key]: true})); setLearningError("");
                  try { await onApproveLearning?.(employee.nodeId, question.id, learningAnswers[key]); setLearningAnswers(old => ({...old, [key]: ""})); }
                  catch (error) { setLearningError(error.message || "Could not approve this answer."); }
                  finally { setLearningBusy(old => ({...old, [key]: false})); }
                }}>{learningBusy[key] ? "Saving…" : waiting && employee.isPro ? "Answer & send" : "Approve & teach"}</button>
              </div>
            </article>;
          })}
        </div>

        {employee.isPro && <div className="fbl-card">
          <div className="fbl-card-head">
            <b>Today's updates</b>
            {!!liveUpdates.length && <span className="fbl-count">{liveUpdates.length}</span>}
          </div>
          <p className="fbl-hint">What changed today — closing early, someone away, a new offer. Your employee follows these over
            anything in its documents. From your phone: <code>#update closing at 5pm today</code></p>
          {(() => {
            const draft = updateDrafts[employee.nodeId] || {};
            const body = draft.body ?? "";
            const pinned = draft.pinned === true;
            const key = employee.nodeId + ":update";
            return <>
              <textarea value={body} rows={2} placeholder="Closing at 5pm today — Dr. Shah is away."
                onChange={e => setUpdateDrafts(old => ({...old, [employee.nodeId]: {...draft, body: e.target.value}}))}/>
              <div className="fbl-actions">
                <label className="fbl-check">
                  <input type="checkbox" checked={pinned} onChange={e => setUpdateDrafts(old => ({...old, [employee.nodeId]: {...draft, body, pinned: e.target.checked}}))}/>
                  Keep until I remove it
                </label>
                <button className="fbw-primary" disabled={!!learningBusy[key] || !body.trim()} onClick={async () => {
                  setLearningBusy(old => ({...old, [key]: true})); setLearningError("");
                  try { await onAddDailyUpdate?.(employee.nodeId, body.trim(), pinned ? 0 : 24); setUpdateDrafts(old => ({...old, [employee.nodeId]: undefined})); }
                  catch (error) { setLearningError(error.message || "Could not post that update."); }
                  finally { setLearningBusy(old => ({...old, [key]: false})); }
                }}>{learningBusy[key] ? "Posting…" : "Post update"}</button>
              </div>
              {!liveUpdates.length && <p className="fbl-blank">Nothing live. Your employee is going by its documents and verified answers.</p>}
              {liveUpdates.map(update => <div key={update.id} className="fbl-note">
                <span aria-hidden>📌</span>
                <div>
                  <b>{update.body}</b>
                  <small>{update.expires_at ? `Expires ${new Date(update.expires_at).toLocaleString()}` : "Pinned"} · from {update.source === "whatsapp" ? "WhatsApp" : "the dashboard"}</small>
                </div>
                <button className="fbw-secondary" disabled={!!learningBusy[key + update.id]} onClick={async () => {
                  setLearningBusy(old => ({...old, [key + update.id]: true}));
                  try { await onDeleteDailyUpdate?.(employee.nodeId, update.id); }
                  catch (error) { setLearningError(error.message || "Could not remove that update."); }
                  finally { setLearningBusy(old => ({...old, [key + update.id]: false})); }
                }}>Remove</button>
              </div>)}
            </>;
          })()}
        </div>}

        <details className="fbl-card fbl-fold">
          <summary><b>Verified answers</b><span className="fbl-count">{employee.knowledge.length}</span></summary>
          {!employee.knowledge.length && <p className="fbl-blank">Answers you approve appear here, and only these are reused as facts.</p>}
          {employee.knowledge.map(item => {
            const key = employee.nodeId + ":" + item.id;
            const draft = learningDrafts[key] ?? item.answer;
            return <article key={key} className="fbl-q">
              <div className="fbl-q-head"><b>{item.question}</b></div>
              <textarea aria-label="Edit verified answer" value={draft} rows={3}
                onChange={e => setLearningDrafts(old => ({...old, [key]: e.target.value}))}/>
              <div className="fbl-actions">
                <button className="fbw-secondary" disabled={!!learningBusy[key] || !draft.trim() || draft === item.answer} onClick={async () => {
                  setLearningBusy(old => ({...old, [key]: true})); setLearningError("");
                  try { await onUpdateLearningKnowledge?.(employee.nodeId, item.id, draft); setLearningDrafts(old => ({...old, [key]: undefined})); }
                  catch (error) { setLearningError(error.message || "Could not update the answer."); }
                  finally { setLearningBusy(old => ({...old, [key]: false})); }
                }}>Save edit</button>
                <button className="fbw-secondary" disabled={!!learningBusy[key]} onClick={async () => {
                  if (!window.confirm("Retire this answer? The employee will stop using it.")) return;
                  setLearningBusy(old => ({...old, [key]: true}));
                  try { await onRetireLearningKnowledge?.(employee.nodeId, item.id); }
                  catch (error) { setLearningError(error.message || "Could not retire this answer."); }
                  finally { setLearningBusy(old => ({...old, [key]: false})); }
                }}>Retire</button>
              </div>
            </article>;
          })}
        </details>

        {employee.isPro && !!(employee.fields || []).length && <details className="fbl-card fbl-fold">
          <summary><b>What it keeps on file</b><span className="fbl-count">{employee.fields.length}</span></summary>
          <p className="fbl-hint">Learned from the records it has saved — nothing to define. It reuses these names so one customer's details stay together.</p>
          <div className="fbl-chips">
            {employee.fields.map(field => <span key={field.field} title={field.sample ? `e.g. ${field.sample}` : ""}>
              {String(field.field).replace(/_/g, " ")}<i>{field.kind} · {field.occurrences}×</i>
            </span>)}
          </div>
        </details>}

        {!employee.isPro && <p className="fbl-upsell">
          Want these questions sent to your WhatsApp — and the waiting customer answered automatically? Use an <b>AI Employee Pro</b> block.
        </p>}

        {employee.isPro && (() => {
          const saved = employee.settings || {};
          const draft = alertDrafts[employee.nodeId] || {};
          const numbers = draft.numbers ?? (Array.isArray(saved.learningOwnerNumbers) ? saved.learningOwnerNumbers.join(", ") : String(saved.learningOwnerNumbers || ""));
          const lead = draft.lead ?? String(saved.bookingReminderMinutes || "");
          const followUp = draft.followUp ?? String(saved.learningFollowUpHours ?? 24);
          const key = employee.nodeId + ":settings";
          const edit = (patch) => setAlertDrafts(old => ({...old, [employee.nodeId]: {numbers, lead, followUp, ...old[employee.nodeId], ...patch}}));
          return <details className="fbl-card fbl-fold">
            <summary><b>Alerts &amp; reminders</b>{!numbers.trim() && <span className="fbl-pill">not set up</span>}</summary>
            <p className="fbl-hint">When your employee cannot answer, it messages these numbers and holds the customer.
              Answer from your phone with <code>#a&lt;id&gt; your answer</code>. <code>#q</code> lists open questions,
              <code>#learn question | answer</code> teaches something nobody asked yet.</p>
            <label className="fbl-label">Owner WhatsApp numbers</label>
            <input value={numbers} onChange={e => edit({numbers: e.target.value})} placeholder="+91 73850 41646, +91 98492 69933"/>
            <div className="fbl-pair">
              <div>
                <label className="fbl-label">Appointment reminder</label>
                <input value={lead} inputMode="numeric" placeholder="120" onChange={e => edit({lead: e.target.value.replace(/[^\d]/g, "")})}/>
                <small className="fbl-unit">minutes before · empty for none</small>
              </div>
              <div>
                <label className="fbl-label">Go back to the customer after</label>
                <input value={followUp} inputMode="numeric" placeholder="24" onChange={e => edit({followUp: e.target.value.replace(/[^\d]/g, "")})}/>
                <small className="fbl-unit">hours unanswered · 0 to wait forever</small>
              </div>
            </div>
            <div className="fbl-actions">
              <button className="fbw-primary" disabled={!!learningBusy[key]} onClick={async () => {
                setLearningBusy(old => ({...old, [key]: true})); setLearningError("");
                try {
                  await onSaveLearningSettings?.(employee.nodeId, saved, {learningOwnerNumbers: numbers, bookingReminderMinutes: Number(lead || 0), learningFollowUpHours: Number(followUp || 0)});
                  setAlertDrafts(old => ({...old, [employee.nodeId]: undefined}));
                } catch (error) { setLearningError(error.message || "Could not save these settings."); }
                finally { setLearningBusy(old => ({...old, [key]: false})); }
              }}>{learningBusy[key] ? "Saving…" : "Save"}</button>
            </div>
          </details>;
        })()}
      </section>;
      })}
      {learningError && <div role="alert" className="fbl-error">{learningError}</div>}
    </div>;
    }
    if (page === "wording") {
      if (!botId) return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">⌯</span><div><h3>Open a bot first</h3><p>Wording is saved per bot, so pick the bot you want to translate and come back.</p><button className="fbw-primary" onClick={onOpenBuilder}>Open builder →</button></div></div></div>;
      if (!wording) return <div className="fbw-page fbl"><p className="fbl-blank">Loading this bot's wording…</p></div>;

      const defaults = wording.defaults || {};
      // What the bot says today without any override: its language's line, or English.
      const base = { ...defaults, ...(wording.base || {}) };
      const groups = wording.groups || [];
      const hints = wording.hints || {};
      const langName = (BOT_LANGUAGES.find(([code]) => code === (wording.language || "en")) || [])[1] || "English";
      const saved = wording.overrides || {};
      const limit = wording.maxLength || 400;
      // A key the owner edited this visit wins; otherwise show what is stored.
      const valueOf = (key) => (key in wordingDrafts ? wordingDrafts[key] : (saved[key] ?? ""));
      const allKeys = groups.flatMap((g) => g.keys);
      const customised = allKeys.filter((key) => (valueOf(key) || "").trim()).length;
      const dirty = Object.keys(wordingDrafts).some((key) => (wordingDrafts[key] || "").trim() !== (saved[key] || ""));

      const needle = wordingFilter.trim().toLowerCase();
      const matches = (key) => !needle
        || key.toLowerCase().includes(needle)
        || String(defaults[key] || "").toLowerCase().includes(needle)
        || String(valueOf(key) || "").toLowerCase().includes(needle);

      const edit = (key, text) => {
        setWordingSaved(false);
        setWordingError("");
        setWordingDrafts((old) => ({ ...old, [key]: text.slice(0, limit) }));
      };
      const save = async () => {
        setWordingBusy(true);
        setWordingError("");
        try {
          await onSaveWording?.({ ...saved, ...wordingDrafts });
          setWordingDrafts({});
          setWordingSaved(true);
        } catch (err) {
          setWordingError(err?.message || "Could not save. Try again.");
        } finally {
          setWordingBusy(false);
        }
      };

      return <div className="fbw-page fbl fbt">
        <div className="fbl-stats">
          <div className="fbl-stat"><b>{allKeys.length}</b><span>sentences</span></div>
          <div className="fbl-stat"><b>{customised}</b><span>in your words</span></div>
          <div className="fbl-stat"><b>{langName}</b><span>bot language</span></div>
        </div>

        <div className="fbl-card">
          <div className="fbl-card-head"><b>{botName || "This bot"}</b></div>
          <p className="fbl-hint">
            Your blocks already speak your language — these are the lines FlowBot adds by itself when a
            customer sends something unexpected. This bot answers them in <b>{langName}</b>; switch that
            from the 🌐 picker in the top bar. Leave a box empty to keep the {langName} line shown beside it,
            or write your own wording to replace it.
          </p>
          <input className="fbt-search" type="search" placeholder="Search a sentence…" value={wordingFilter}
            onChange={(e) => setWordingFilter(e.target.value)} />
        </div>

        {groups.map((group) => {
          const keys = group.keys.filter(matches);
          if (!keys.length) return null;
          return <div className="fbl-card" key={group.id}>
            <div className="fbl-card-head">
              <b>{group.label}</b>
              <span className="fbl-count">{group.keys.filter((key) => (valueOf(key) || "").trim()).length}/{group.keys.length}</span>
            </div>
            {keys.map((key) => {
              const text = valueOf(key);
              return <div className="fbt-row" key={key}>
                <label className="fbt-default" htmlFor={"sys-" + key}>
                  {base[key]}
                  {base[key] !== defaults[key] && <small className="fbt-en">{defaults[key]}</small>}
                  {hints[key] && <small>{hints[key]}</small>}
                </label>
                <div className="fbt-input">
                  <textarea id={"sys-" + key} rows={String(base[key] || "").length > 90 ? 3 : 2}
                    placeholder={base[key]} value={text} maxLength={limit}
                    onChange={(e) => edit(key, e.target.value)} />
                  {!!text.trim() && <button type="button" className="fbt-reset" onClick={() => edit(key, "")}>Use the {langName} line</button>}
                </div>
              </div>;
            })}
          </div>;
        })}

        {wordingError && <div role="alert" className="fbl-error">{wordingError}</div>}

        <div className="fbt-save">
          <button className="fbw-primary" disabled={!dirty || wordingBusy} onClick={save}>
            {wordingBusy ? "Saving…" : "Save wording"}
          </button>
          {wordingSaved && !dirty && <span className="fbt-ok">Saved — your bot uses these from the next message.</span>}
        </div>
      </div>;
    }
    if (page === "catalog") {
      const used = catalogProducts.length;
      const full = catalogLimit != null && used >= catalogLimit;
      // trackStock is form state, not a stored field: a product either has a stock
      // number or it does not, and the toggle is how you say which.
      const blank = { name: "", price: "", currency: "₹", stock: "", description: "", image: "", trackStock: false };
      const draft = productDraft;
      const set = (patch) => setProductDraft((old) => ({ ...old, ...patch }));
      return <div className="fbw-page fbl">
        <div className="fbl-stats">
          <div className={"fbl-stat" + (full ? " urgent" : "")}>
            <b>{used}{catalogLimit != null ? ` / ${catalogLimit}` : ""}</b>
            <span>{used === 1 ? "product" : "products"}{full ? " · limit reached" : ""}</span>
          </div>
          <div className="fbl-stat"><b>{catalogProducts.filter(p => String(p.stock || "").trim()).length}</b><span>with a stock count</span></div>
          <div className="fbl-stat"><b>{catalogProducts.filter(p => p.image).length}</b><span>with a photo</span></div>
        </div>

        <div className="fbl-card" style={{marginBottom:14}}>
          <div className="fbl-card-head">
            <b>{draft?.id ? "Edit product" : "Add a product"}</b>
            {!draft && <span className="fbl-count">{full ? "limit reached" : "ready"}</span>}
          </div>
          <p className="fbl-hint">
            Add it once here and import it into any bot's Store Catalog block. A stock count is the
            only thing that lets your AI Sales Employee talk about running low — leave it empty and it will not.
          </p>
          {!draft && <div className="fbl-actions">
            <button className="fbw-primary" disabled={full} onClick={() => { setProductError(""); setProductDraft(blank); }}>
              + New product
            </button>
            {full && <span style={{fontSize:11,color:"#92400e"}}>Remove one, or upgrade your plan to hold more.</span>}
          </div>}
          {draft && <>
            <label className="fbl-label">Name</label>
            <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Classic Watch"/>
            <div className="fbl-pair">
              <div>
                <label className="fbl-label">Price</label>
                <input value={draft.price} onChange={(e) => set({ price: e.target.value })} placeholder="1999"/>
                <small className="fbl-unit">Text is fine — "1999", "₹1,999" or "From 500"</small>
              </div>
              <div>
                <label className="fbl-label">Stock</label>
                <button type="button" onClick={() => set({ trackStock: !draft.trackStock, stock: draft.trackStock ? "" : draft.stock })}
                  aria-pressed={draft.trackStock}
                  style={{
                    display: "flex", alignItems: "center", gap: 9, width: "100%", cursor: "pointer", marginTop: 10,
                    padding: "9px 12px", borderRadius: 9, fontSize: 12, fontWeight: 700, textAlign: "left",
                    border: draft.trackStock ? "1px solid #bbf7d0" : "1px solid #e2e8f0",
                    background: draft.trackStock ? "#ecfdf5" : "#f8fafc", color: draft.trackStock ? "#166534" : "#64748b",
                  }}>
                  <span style={{ width: 32, height: 18, borderRadius: 999, flexShrink: 0, position: "relative", background: draft.trackStock ? "#16a34a" : "#cbd5e1" }}>
                    <span style={{ position: "absolute", top: 2, left: draft.trackStock ? 16 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", transition: "left .15s" }}/>
                  </span>
                  {draft.trackStock ? "Tracking stock" : "Not tracking stock"}
                </button>
                {draft.trackStock && <input value={draft.stock} onChange={(e) => set({ stock: e.target.value })} placeholder="12" autoFocus/>}
                <small className="fbl-unit">
                  {draft.trackStock
                    ? "Your AI Sales Employee may mention this number when it runs low."
                    : "Off means it will never claim this product is running out."}
                </small>
              </div>
            </div>
            <label className="fbl-label">Description</label>
            <textarea rows={2} value={draft.description} onChange={(e) => set({ description: e.target.value })}
              placeholder="Steel case · brown leather strap · round dial"/>
            <label className="fbl-label">Photo</label>
            <div className="fbl-actions" style={{marginTop:6}}>
              <label className="fbw-secondary" style={{cursor: productBusy ? "wait" : "pointer"}}>
                {draft.image ? "Replace photo" : "Upload photo"}
                <input type="file" accept="image/*" style={{display:"none"}} disabled={productBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setProductBusy(true); setProductError("");
                    try { const up = await onUploadProductImage?.(file); set({ image: up?.url || up?.secure_url || "" }); }
                    catch (error) { setProductError(error.message || "Could not upload that photo."); }
                    finally { setProductBusy(false); }
                  }}/>
              </label>
              {draft.image && <img src={draft.image} alt="" style={{width:44,height:44,objectFit:"cover",borderRadius:9,border:"1px solid #e2e8f0"}}/>}
              {draft.image && <button className="fbw-secondary" onClick={() => set({ image: "" })}>Remove photo</button>}
            </div>
            <div className="fbl-actions">
              <button className="fbw-primary" disabled={productBusy || !draft.name.trim()} onClick={async () => {
                setProductBusy(true); setProductError("");
                try {
                  const { trackStock, ...product } = draft;
                  await onSaveProduct?.({ ...product, stock: trackStock ? product.stock : "" });
                  setProductDraft(null);
                }
                catch (error) { setProductError(error.message || "Could not save that product."); }
                finally { setProductBusy(false); }
              }}>{productBusy ? "Saving…" : draft.id ? "Save changes" : "Add product"}</button>
              <button className="fbw-secondary" onClick={() => { setProductDraft(null); setProductError(""); }}>Cancel</button>
            </div>
          </>}
          {productError && <div role="alert" className="fbl-error">{productError}</div>}
        </div>

        {!catalogProducts.length && <div className="fbw-empty">No products yet. Add your first one above.</div>}
        {catalogProducts.map((product) => <div key={product.id} className="fbl-card" style={{display:"flex",gap:12,alignItems:"flex-start",marginBottom:8}}>
          {product.image
            ? <img src={product.image} alt="" style={{width:52,height:52,objectFit:"cover",borderRadius:10,flexShrink:0}}/>
            : <span className="fbw-bot-mark" style={{flexShrink:0}}>▦</span>}
          <div style={{flex:1,minWidth:0}}>
            <b style={{fontSize:12.5}}>{product.name}</b>
            <div style={{fontSize:11,color:"#64748b",marginTop:3}}>
              {[product.price ? `${product.currency || ""}${product.price}` : "", String(product.stock || "").trim() ? `stock ${product.stock}` : "no stock tracked"].filter(Boolean).join(" · ")}
            </div>
            {product.description && <div style={{fontSize:11,color:"#7b887f",marginTop:4,lineHeight:1.5}}>{product.description}</div>}
          </div>
          <div style={{display:"flex",gap:7,flexShrink:0}}>
            <button className="fbw-secondary" onClick={() => { setProductError(""); setProductDraft({ ...blank, ...product, trackStock: !!String(product.stock || "").trim() }); }}>Edit</button>
            <button className="fbw-secondary" onClick={async () => {
              if (!window.confirm(`Remove "${product.name}" from your catalog?`)) return;
              try { await onDeleteProduct?.(product.id); } catch (error) { setProductError(error.message || "Could not remove that product."); }
            }}>Remove</button>
          </div>
        </div>)}
      </div>;
    }
    if (page === "bookings") {
      const pad = (n) => String(n).padStart(2, "0");
      const { year, month } = bookingMonth || { year: new Date().getFullYear(), month: new Date().getMonth() };
      const monthName = new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const todayISO = `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}-${pad(new Date().getDate())}`;
      const dayOf = (b) => String(b.booking_date).slice(0, 10);

      // One pass: how many bookings each day holds, and how many of those still stand.
      const byDay = {};
      for (const b of bookings) {
        const d = dayOf(b);
        (byDay[d] ||= { total: 0, open: 0 }).total += 1;
        if (b.status === "confirmed") byDay[d].open += 1;
      }
      const selected = pickedDay && byDay[pickedDay] ? pickedDay : (pickedDay || null);
      const dayList = selected ? bookings.filter((b) => dayOf(b) === selected) : [];

      // Monday-first grid, with the blanks before the 1st so weekdays line up.
      const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

      const STATUS = {
        confirmed: { label: "Confirmed", cls: "ok" },
        completed: { label: "Completed", cls: "done" },
        cancelled: { label: "Cancelled", cls: "off" },
        no_show: { label: "No-show", cls: "warn" },
      };
      const shiftMonth = (delta) => {
        const d = new Date(year, month + delta, 1);
        setPickedDay(null);
        onChangeBookingMonth?.({ year: d.getFullYear(), month: d.getMonth() });
      };

      return <div className="fbw-page fbl fbb">
        <div className="fbl-stats">
          <div className="fbl-stat"><b>{bookings.length}</b><span>this month</span></div>
          <div className="fbl-stat"><b>{bookings.filter((b) => b.status === "confirmed").length}</b><span>still standing</span></div>
          <div className="fbl-stat"><b>{bookings.filter((b) => dayOf(b) === todayISO).length}</b><span>today</span></div>
          <div className="fbl-stat"><b>{bookings.filter((b) => b.status === "no_show").length}</b><span>no-shows</span></div>
        </div>

        <div className="fbb-split">
          <div className="fbl-card">
            <div className="fbb-head">
              <button className="fbb-nav" onClick={() => shiftMonth(-1)} aria-label="Previous month">‹</button>
              <b>{monthName}</b>
              <button className="fbb-nav" onClick={() => shiftMonth(1)} aria-label="Next month">›</button>
            </div>
            <div className="fbb-grid fbb-dow">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
            </div>
            <div className="fbb-grid">
              {cells.map((day, i) => {
                if (!day) return <span key={"b" + i} className="fbb-day empty"/>;
                const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
                const counts = byDay[iso];
                const classes = ["fbb-day"];
                if (counts) classes.push("has");
                if (counts && !counts.open) classes.push("closed");
                if (iso === todayISO) classes.push("today");
                if (iso === selected) classes.push("picked");
                return (
                  <button key={iso} className={classes.join(" ")} onClick={() => setPickedDay(iso === selected ? null : iso)}
                    aria-label={`${day} ${monthName}${counts ? `, ${counts.total} bookings` : ", no bookings"}`}>
                    <i>{day}</i>
                    {counts && <em>{counts.total}</em>}
                  </button>
                );
              })}
            </div>
            <p className="fbl-hint" style={{ marginTop: 12 }}>
              A number means bookings that day. Grey means every one of them is cancelled or already done.
            </p>
          </div>

          <div className="fbl-card">
            <div className="fbl-card-head">
              <b>{selected ? new Date(selected + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : "Pick a day"}</b>
              {!!dayList.length && <span className="fbl-count">{dayList.length}</span>}
            </div>
            {!selected && <p className="fbl-blank">Choose a date on the left to see who is booked.</p>}
            {selected && !dayList.length && <p className="fbl-blank">Nothing booked that day.</p>}
            {dayList.map((b) => {
              const meta = STATUS[b.status] || { label: b.status, cls: "off" };
              return <article key={b.id} className={"fbb-row " + meta.cls}>
                <div className="fbb-when">{b.booking_time || "—"}</div>
                <div className="fbb-who">
                  <b>{b.customer_name || b.customer_phone || "Someone"}</b>
                  <small>
                    {[b.customer_phone, b.bot_name].filter(Boolean).join(" · ")}
                  </small>
                  {b.notes && <small className="fbb-note">{b.notes}</small>}
                </div>
                <div className="fbb-actions">
                  <span className={"fbl-pill " + meta.cls}>{meta.label}</span>
                  <select value={b.status} disabled={bookingBusy === b.id}
                    onChange={async (e) => {
                      const next = e.target.value;
                      setBookingBusy(b.id);
                      try { await onSetBookingStatus?.(b.id, next); }
                      finally { setBookingBusy(""); }
                    }}>
                    {Object.entries(STATUS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
                  </select>
                </div>
              </article>;
            })}
          </div>
        </div>
      </div>;
    }
    if (page === "bots") return <div className="fbw-page"><div className="fbw-section-head"><div><h3>All bots</h3><p>{savedFlows.length} saved flow{savedFlows.length === 1 ? "" : "s"} in this workspace.</p></div><button className="fbw-primary" onClick={onOpenBuilder}>+ New bot</button></div><div className="fbw-list">{savedFlows.map(f => <button key={f.id} className="fbw-list-row" onClick={() => onLoadBot(f.id)}><span className="fbw-bot-mark">✦</span><span className="fbw-list-main"><b>{f.name}</b><small>{f.active ? "Live and active" : "Draft"} · Open flow to edit nodes and settings</small></span><span className={f.active ? "fbw-status live" : "fbw-status"}>{f.active ? "LIVE" : "DRAFT"}</span><span>→</span></button>)}{!savedFlows.length && <div className="fbw-empty">No saved bots yet. Start with a template or build one from scratch.</div>}</div></div>;
    if (page === "analytics") return <div className="fbw-page"><div className="fbw-callout"><b>One place for performance.</b><span>Traffic insights, campaign activity, customer records and safe flow testing now live together under Analytics.</span></div><div className="fbw-grid fbw-grid-2">
      <Tile icon="▥" title="Heatmap" description="Inspect how many conversations reach each block in your flow." action={() => { onOpenBuilder(); setTimeout(onToggleHeatmap, 0); }}/>
      <Tile icon="↗" title="Broadcast" description="Compose a campaign and review queued, sent and failed messages." action={onOpenBroadcast}/>
      <Tile icon="▤" title="Data" description="View collected variables, customer records and export CSV." action={onOpenData}/>
      <Tile icon="◷" title="Time Machine" description="Replay real past conversations against your current draft." action={onRunTimeMachine}/>
    </div></div>;
    if (page === "heatmap") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">▥</span><div><h3>Flow traffic heatmap</h3><p>Visualise which blocks customers reach most often. The heatmap is rendered directly on the flow canvas so you can inspect each node in context.</p><button className="fbw-primary" onClick={() => { onOpenBuilder(); setTimeout(onToggleHeatmap, 0); }}>View heatmap on canvas →</button></div></div></div>;
    if (page === "broadcasts") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">↗</span><div><h3>Broadcast campaigns</h3><p>Create a WhatsApp broadcast for contacts who have messaged this bot. Review delivery progress and past campaigns.</p><button className="fbw-primary" onClick={onOpenBroadcast}>Open campaign manager →</button></div></div></div>;
    if (page === "data") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">▤</span><div><h3>Collected customer data</h3><p>Browse records captured by your flow, share a read-only view with teammates and export the table as CSV.</p><button className="fbw-primary" onClick={onOpenData}>Open customer data →</button></div></div></div>;
    if (page === "ai-data") return <div className="fbw-page">
      <div className="fbw-callout"><b>Useful information captured by your AI Employee.</b><span>This space is for details the AI collects to complete a business task or serve the customer later — such as appointment requests, booking details, preferred timings, rescheduling instructions, contact details and other relevant requirements. Casual questions, general doubts and one-off queries (for example, asking for an address) are not saved as customer records.</span></div>
      <div className="fbw-grid fbw-grid-2">
        <div className="fbw-feature"><span className="fbw-feature-icon">✦</span><div><h3>Flexible customer records</h3><p>The AI can capture useful fields dynamically instead of being restricted to one fixed form or predefined schema.</p></div></div>
        <div className="fbw-feature"><span className="fbw-feature-icon">◷</span><div><h3>Bookings & schedule changes</h3><p>Appointment dates, times, status and rescheduling preferences belong here. The AI should check existing records for conflicts before confirming a different time.</p></div></div>
      </div>
      <div className="fbw-section-head"><div><h3>AI-captured records</h3><p>Customer details collected for follow-up and business actions. Records are grouped by AI Employee block.</p></div></div>
      {!botId ? <div className="fbw-empty">Select or save a bot to view its AI Employee records.</div> : aiEmployeeMemoryRows.length === 0 ? <div className="fbw-empty">No AI-captured records yet. Add capture instructions in an AI Employee block to enable collection.</div> :
        <div className="fbw-grid">{aiEmployeeMemoryRows.map(row => <div className="fbw-integration-card" key={row.nodeId + ":" + row.id}>
          <div className="fbw-integration-head"><span className="fbw-integration-icon">✦</span><div><b>{row.employeeLabel} · Record #{row.id}</b><small>{row.phone || row.contact} · {row.channel || "unknown channel"}</small></div></div>
          <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:12,lineHeight:1.6,color:"#405047",background:"#f7faf8",padding:12,borderRadius:9,margin:0}}>{JSON.stringify(row.data || {},null,2)}</pre>
          <small style={{color:"#87948b"}}>Updated {row.updated_at ? new Date(row.updated_at).toLocaleString() : "recently"}</small>
          <button className="fbw-secondary" style={{marginTop:8}} disabled={!!historyBusy[row.id]} onClick={async () => {
            if (historyByRecord[row.id]) { setHistoryByRecord(current => ({...current,[row.id]:null})); return; }
            setHistoryBusy(current => ({...current,[row.id]:true}));
            try { const result = await onLoadAIEmployeeHistory?.(row.nodeId,row.id); setHistoryByRecord(current => ({...current,[row.id]:result?.history || []})); }
            catch { setHistoryByRecord(current => ({...current,[row.id]:[]})); }
            finally { setHistoryBusy(current => ({...current,[row.id]:false})); }
          }}>{historyBusy[row.id] ? "Loading history…" : historyByRecord[row.id] ? "Hide history" : "View edit history"}</button>
          {Array.isArray(historyByRecord[row.id]) && <div style={{marginTop:8,borderTop:"1px solid #e2e8f0",paddingTop:8}}>
            {!historyByRecord[row.id].length ? <small>No changes recorded yet.</small> : historyByRecord[row.id].map(change => <div key={change.id} style={{fontSize:11,marginBottom:8}}>
              <b>{change.action === "created" ? "Created" : "Updated"}</b> · {new Date(change.changed_at).toLocaleString()}
              <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:10,margin:"4px 0",background:"#f8fafc",padding:8,borderRadius:6}}>{JSON.stringify(change.new_data || {},null,2)}</pre>
            </div>)}
          </div>}
        </div>)}</div>}
    </div>;
    if (page === "time-machine") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">◷</span><div><h3>Test changes before they go live</h3><p>Time Machine replays up to 20 recent real conversations through your saved flow and current draft. It is a dry run: no messages, APIs or emails are sent.</p><button className="fbw-primary" onClick={onRunTimeMachine}>Run Time Machine →</button></div></div></div>;
    if (page === "mini-store" || page === "orders") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">▣</span><div><h3>{page === "orders" ? "Order operations" : "WhatsApp Mini Store"}</h3><p>{page === "orders" ? "Order and billing journeys are configured through your flow's commerce blocks." : "Build product discovery, cart and checkout experiences with Store Catalog and Cart blocks."}</p><button className="fbw-primary" onClick={onOpenBuilder}>Open commerce flow in builder →</button></div></div></div>;
    if (page === "integrations") return <div className="fbw-page">
      <div className="fbw-callout"><b>Connect your stack from one place.</b><span>Manage the channels, commerce platforms, payments and developer connections used by your FlowBot workspace. Credentials stay in their secure integration settings.</span></div>
      <div className="fbw-section-head"><div><h3>Messaging channels</h3><p>Connect a WhatsApp provider for each bot.</p></div></div>
      <div className="fbw-grid fbw-grid-2">
        <div className="fbw-integration-card"><div className="fbw-integration-head"><span className="fbw-integration-icon">◉</span><div><b>WhatsApp providers</b><small>Meta Cloud API · Twilio · Green API · Whapi.cloud · Whinta · WasenderAPI</small></div></div><p>Choose a provider, add its credentials and activate your bot webhook.</p><button className="fbw-primary" onClick={onOpenActivation}>Connect WhatsApp provider →</button></div>
        <div className="fbw-integration-card"><div className="fbw-integration-head"><span className="fbw-integration-icon">🛍</span><div><b>Shopify</b><small>Store, products, orders and webhooks</small></div></div><ShopifyIntegration hasPremiumAccess={hasPremiumAccess}/></div>
      </div>
      <div className="fbw-section-head"><div><h3>Payments</h3><p>Connect your own payment gateway for the selected bot.</p></div></div>
      <div className="fbw-integration-card fbw-payment-card"><PaymentSettings botId={botId} flash={flash} copyText={copyText}/></div>
      <div className="fbw-section-head"><div><h3>Developer & workflow integrations</h3><p>Connect external tools and services to your automations.</p></div></div>
      <div className="fbw-grid fbw-grid-2">
        <div className="fbw-integration-card"><div className="fbw-integration-head"><span className="fbw-integration-icon">⌘</span><div><b>Model Context Protocol (MCP)</b><small>Claude and compatible AI clients</small></div></div><p>Connect your FlowBot workspace to MCP-compatible clients using the authenticated connection flow.</p><a className="fbw-primary" href="https://flochatbot.com/docs/mcp" target="_blank" rel="noreferrer">View MCP connection guide ↗</a></div>
        <div className="fbw-integration-card"><div className="fbw-integration-head"><span className="fbw-integration-icon">↔</span><div><b>HTTP Request / API</b><small>Connect any REST API</small></div></div><p>Configure endpoints, headers and response mapping directly inside an HTTP Request block.</p><button className="fbw-secondary" onClick={() => onAddIntegrationBlock ? onAddIntegrationBlock("http_request") : onOpenBuilder()}>Add API block to canvas →</button></div>
        <div className="fbw-integration-card"><div className="fbw-integration-head"><span className="fbw-integration-icon">✉</span><div><b>Email / SMTP</b><small>Outbound workflow email</small></div></div><p>Set up SMTP or endpoint-based email delivery in your Send Email workflow block.</p><button className="fbw-secondary" onClick={() => onAddIntegrationBlock ? onAddIntegrationBlock("send_email") : onOpenBuilder()}>Add Email block to canvas →</button></div>
      </div>
    </div>;
    if (page === "settings") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">⚙</span><div><h3>Account & workspace</h3><p>{user?.email || "Sign in to manage your account."}</p><div className="fbw-actions"><button className="fbw-secondary" onClick={onLogout}>Log out</button><button className="fbw-primary" onClick={onOpenBuilder}>Builder preferences →</button></div></div></div></div>;
    if (page === "billing") return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">◇</span><div><h3>Plans & billing</h3><p>Manage your FlowBot plan, payment method and subscription.</p><button className="fbw-primary" onClick={onOpenBilling}>Open billing →</button></div></div></div>;
    return <div className="fbw-page"><div className="fbw-feature"><span className="fbw-feature-icon">?</span><div><h3>We're here to help</h3><p>Read the documentation or join the FlowBot support community for setup help.</p><div className="fbw-actions"><a className="fbw-secondary" href="/docs">Documentation</a><a className="fbw-primary" href="https://chat.whatsapp.com/JBWlJr0uxTvJjZ7hcjqPo8?s=sw&p=a&iam=2" target="_blank" rel="noreferrer">Join community →</a></div></div></div></div>;
  };

  return <div className={"fbw-shell" + (page === "builder" ? " is-builder" : "")}>
    <style>{`
      .fbw-shell{min-height:100vh;display:grid;grid-template-columns:248px minmax(0,1fr);background:#f7f9f8;color:#17231d;font-family:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}
      .fbw-sidebar{background:#fff;border-right:1px solid #e7ece8;padding:22px 14px;display:flex;flex-direction:column;gap:24px;min-height:100vh;position:sticky;top:0;height:100vh;overflow:auto}
      .fbw-brand{display:flex;align-items:center;gap:10px;padding:0 10px 12px}.fbw-brand-mark{width:34px;height:34px;border-radius:11px;background:#e8f4ec;color:#176b46;display:grid;place-items:center;font-weight:900;font-size:19px}.fbw-brand b{display:block;font-size:16px;letter-spacing:-.4px}.fbw-brand small{display:block;color:#8a968e;font-size:10px;margin-top:2px}
      .fbw-nav-group{display:grid;gap:5px}.fbw-nav-label{font-size:9px;letter-spacing:1.1px;font-weight:800;color:#a0aaa3;padding:0 11px 6px}.fbw-nav-item{height:37px;border:0;background:transparent;border-radius:9px;display:flex;align-items:center;gap:11px;padding:0 11px;color:#647168;font:600 12.5px inherit;text-align:left;cursor:pointer;width:100%}.fbw-nav-item span:first-child{width:18px;text-align:center;font-size:16px}.fbw-nav-item:hover{background:#f5f8f5;color:#234b35}.fbw-nav-item.active{background:#eaf4ed;color:#176b46;font-weight:750}.fbw-sidebar-foot{margin-top:auto;border-top:1px solid #edf0ed;padding:14px 8px 0;display:flex;align-items:center;gap:9px}.fbw-avatar{width:30px;height:30px;border-radius:50%;background:#e9f2ec;color:#176b46;display:grid;place-items:center;font-weight:800;font-size:12px}.fbw-user{min-width:0;flex:1}.fbw-user b{display:block;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fbw-user small{display:block;font-size:10px;color:#929d95;margin-top:2px}
      .fbw-shell.is-builder .fbw-top{display:none}.fbw-main{min-width:0}.fbw-top{height:66px;background:#fff;border-bottom:1px solid #e7ece8;display:flex;align-items:center;justify-content:space-between;padding:0 32px;position:sticky;top:0;z-index:5}.fbw-crumb{font-size:12px;color:#96a198}.fbw-crumb b{color:#25372c}.fbw-top-actions{display:flex;gap:8px;align-items:center}.fbw-pagehead{padding:28px 34px 0}.fbw-pagehead h1{font-size:23px;letter-spacing:-.8px;margin:0;font-weight:800}.fbw-pagehead p{font-size:12px;color:#7b887f;margin:7px 0 0}.fbw-page{padding:25px 34px 48px;max-width:1280px}
      .fbw-welcome{background:linear-gradient(115deg,#f0f7f1,#fff 70%);border:1px solid #e1ebe3;border-radius:18px;padding:32px 38px;display:flex;align-items:center;justify-content:space-between;min-height:220px;overflow:hidden}.fbw-eyebrow{font-size:9px;letter-spacing:1.4px;font-weight:800;color:#41805b}.fbw-welcome h2{font-size:29px;letter-spacing:-1.2px;margin:10px 0 8px;max-width:520px}.fbw-welcome p{font-size:12.5px;color:#758278;max-width:520px;line-height:1.7;margin:0}.fbw-actions{display:flex;gap:9px;margin-top:20px;flex-wrap:wrap}.fbw-primary,.fbw-secondary{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:9px;padding:10px 14px;font-size:11.5px;font-weight:750;text-decoration:none;cursor:pointer;border:1px solid #dfe8e1}.fbw-primary{background:#176b46;color:white;border-color:#176b46}.fbw-primary:hover{background:#105536}.fbw-secondary{background:#fff;color:#355343}.fbw-secondary:hover{background:#f4f8f5}.fbw-orbit{width:190px;height:150px;position:relative;flex-shrink:0;margin-right:25px}.fbw-orbit:before,.fbw-orbit:after{content:"";position:absolute;border:1px solid #d3e6d8;border-radius:50%;inset:10px 18px}.fbw-orbit:after{inset:0 42px;transform:rotate(45deg)}.fbw-orbit-core{position:absolute;z-index:1;left:72px;top:53px;width:48px;height:48px;border-radius:15px;background:#176b46;color:white;display:grid;place-items:center;font-size:20px;font-weight:900;box-shadow:0 8px 25px #176b4630}.fbw-orbit-node{position:absolute;z-index:2;width:29px;height:29px;border-radius:10px;background:#fff;border:1px solid #dce9df;color:#176b46;display:grid;place-items:center;box-shadow:0 5px 14px #183a2410}.fbw-orbit-node.n1{left:18px;top:22px}.fbw-orbit-node.n2{right:8px;top:52px}.fbw-orbit-node.n3{left:78px;bottom:0}
      .fbw-section-head{display:flex;align-items:center;justify-content:space-between;margin:28px 0 13px}.fbw-section-head h3{font-size:14px;margin:0;letter-spacing:-.2px}.fbw-section-head p{font-size:11px;color:#87938a;margin:4px 0 0}.fbw-link{border:0;background:none;color:#176b46;font-size:11px;font-weight:750;cursor:pointer}.fbw-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.fbw-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}.fbw-tile{background:#fff;border:1px solid #e5ebe6;border-radius:13px;padding:17px;text-align:left;display:flex;flex-direction:column;align-items:flex-start;min-height:150px;cursor:pointer;transition:.15s}.fbw-tile:hover{border-color:#b8d4c0;transform:translateY(-1px);box-shadow:0 8px 22px #1d39220b}.fbw-tile-icon{width:32px;height:32px;border-radius:10px;background:#edf5ef;color:#176b46;display:grid;place-items:center;font-size:16px}.fbw-tile-title{font-size:12.5px;font-weight:800;margin-top:13px;color:#24382b}.fbw-tile-desc{font-size:10.5px;color:#859188;line-height:1.55;margin-top:5px}.fbw-tile-action{font-size:10px;color:#176b46;font-weight:800;margin-top:auto;padding-top:13px}
      .fbw-integration-card{background:#fff;border:1px solid #e5ebe6;border-radius:14px;padding:17px;min-width:0}.fbw-integration-head{display:flex;align-items:center;gap:11px}.fbw-integration-icon{width:37px;height:37px;border-radius:11px;background:#edf5ef;color:#176b46;display:grid;place-items:center;font-size:19px;flex-shrink:0}.fbw-integration-head b{display:block;font-size:12.5px;color:#24382b}.fbw-integration-head small{display:block;font-size:10px;color:#859188;margin-top:4px;line-height:1.5}.fbw-integration-card>p{font-size:10.5px;line-height:1.6;color:#859188;margin:12px 0}.fbw-integration-card .fbw-primary,.fbw-integration-card .fbw-secondary{font-size:10.5px}.fbw-integration-card .fbw-integration-head+p{margin-top:11px}.fbw-payment-card{max-width:820px}.fbw-payment-card>div{margin-top:0!important}
      .fbw-list{background:#fff;border:1px solid #e6ece7;border-radius:13px;overflow:hidden}.fbw-list-row{display:flex;align-items:center;gap:12px;padding:13px 16px;border:0;border-bottom:1px solid #eff2ef;background:#fff;width:100%;text-align:left;cursor:pointer}.fbw-list-row:last-child{border-bottom:0}.fbw-list-row:hover{background:#f9fbf9}.fbw-bot-mark{width:31px;height:31px;border-radius:10px;background:#edf5ef;color:#176b46;display:grid;place-items:center}.fbw-list-main{flex:1;min-width:0}.fbw-list-main b{display:block;font-size:11.5px}.fbw-list-main small{display:block;font-size:10px;color:#8b968e;margin-top:3px}.fbw-status{font-size:9px;font-weight:800;letter-spacing:.5px;color:#8b958e;background:#f2f4f2;padding:4px 7px;border-radius:5px}.fbw-status.live{background:#eaf5ed;color:#247447}.fbw-empty{padding:30px;text-align:center;color:#8a958d;font-size:11px}.fbw-callout{background:#eef6f0;border:1px solid #dceade;border-radius:12px;padding:15px 18px;display:flex;flex-direction:column;gap:5px;margin-bottom:15px}.fbw-callout b{font-size:12px;color:#285b3c}.fbw-callout span{font-size:11px;color:#718078;line-height:1.5}.fbw-feature{background:#fff;border:1px solid #e5ebe6;border-radius:16px;padding:28px;display:flex;gap:18px;align-items:flex-start;max-width:820px}.fbw-feature-icon{width:45px;height:45px;border-radius:13px;background:#edf5ef;color:#176b46;display:grid;place-items:center;font-size:22px;flex-shrink:0}.fbw-feature h3{font-size:17px;margin:1px 0 8px}.fbw-feature p{font-size:12px;line-height:1.7;color:#7b887f;max-width:620px;margin:0}.fbw-feature .fbw-primary{margin-top:17px}
      /* Learning Center. Questions with a customer waiting are the only thing on this
         page with a person on the other end of it, so they are the only thing allowed
         to use the urgent colour. */
      .fbl-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:20px}
      .fbl-stat{background:#fff;border:1px solid #e6ece7;border-radius:13px;padding:14px 16px;display:grid;gap:3px}
      .fbl-stat b{font-size:22px;font-weight:800;color:#17231d;line-height:1;font-variant-numeric:tabular-nums}
      .fbl-stat span{font-size:10.5px;color:#8b968e}
      .fbl-stat.urgent{background:#fdf7ef;border-color:#f0e0c6}.fbl-stat.urgent b{color:#b45309}
      .fbl-employee{margin-bottom:30px;display:grid;gap:12px}
      .fbl-head h3{font-size:14px;margin:0;display:flex;align-items:center;gap:8px}
      .fbl-head p{font-size:11px;color:#87938a;margin:4px 0 0}
      .fbl-tag{font-size:8.5px;font-weight:800;letter-spacing:.7px;color:#176b46;background:#e8f4ec;padding:3px 6px;border-radius:5px}
      .fbl-card{background:#fff;border:1px solid #e6ece7;border-radius:14px;padding:17px 18px}
      .fbl-card-head{display:flex;align-items:center;gap:9px;margin-bottom:4px}
      .fbl-card-head b,.fbl-fold summary b{font-size:12.5px;color:#24382b}
      .fbl-count{font-size:9.5px;font-weight:800;color:#6c7a71;background:#f2f5f2;padding:3px 7px;border-radius:999px;font-variant-numeric:tabular-nums}
      .fbl-hint{font-size:11px;color:#7b887f;line-height:1.6;margin:6px 0 12px}
      .fbl-hint code{background:#f2f5f2;padding:1.5px 5px;border-radius:5px;font-size:10.5px}
      .fbl-blank{font-size:11px;color:#8a958d;margin:10px 0 2px}
      .fbl-q{border-top:1px solid #eff2ef;padding-top:14px;margin-top:14px}
      .fbl-q:first-of-type{border-top:0;padding-top:8px;margin-top:4px}
      .fbl-q-head{display:flex;align-items:flex-start;gap:9px;justify-content:space-between}
      .fbl-q-head b{font-size:12px;line-height:1.5;color:#17231d}
      .fbl-q small{display:block;font-size:10px;color:#8b968e;margin-top:4px}
      .fbl-q.waiting{border-left:2px solid #e3a008;padding-left:12px;margin-left:-14px}
      .fbl-pill{font-size:9px;font-weight:800;letter-spacing:.4px;color:#6c7a71;background:#f2f5f2;padding:4px 8px;border-radius:999px;white-space:nowrap}
      .fbl-pill.urgent{color:#92400e;background:#fdf1dd}
      .fbl textarea,.fbl input[type=text],.fbl input:not([type]){display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:10px 11px;border:1px solid #dce5df;border-radius:9px;font:12px/1.55 inherit;color:#17231d;background:#fcfdfc;resize:vertical}
      .fbl textarea:focus,.fbl input:focus{outline:2px solid #b8d4c0;outline-offset:1px;border-color:#b8d4c0}
      .fbl-actions{display:flex;flex-wrap:wrap;align-items:center;gap:9px;margin-top:10px}
      .fbl-check{display:flex;align-items:center;gap:7px;font-size:11px;color:#7b887f;margin-right:auto}
      .fbl-note{display:flex;gap:10px;align-items:flex-start;border-top:1px solid #eff2ef;padding-top:12px;margin-top:12px}
      .fbl-note>div{flex:1;min-width:0}
      .fbl-note b{display:block;font-size:11.5px;font-weight:600;line-height:1.5}
      .fbl-note small{display:block;font-size:10px;color:#8b968e;margin-top:3px}
      .fbl-fold{padding:0}
      .fbl-fold summary{display:flex;align-items:center;gap:9px;padding:15px 18px;cursor:pointer;list-style:none}
      .fbl-fold summary::-webkit-details-marker{display:none}
      .fbl-fold summary::after{content:"▾";margin-left:auto;color:#9aa69e;font-size:11px}
      .fbl-fold[open] summary::after{content:"▴"}
      .fbl-fold summary:hover{background:#f9fbf9;border-radius:14px}
      .fbl-fold>:not(summary){padding:0 18px}
      .fbl-fold>:last-child{padding-bottom:17px}
      .fbl-label{display:block;font-size:10.5px;font-weight:800;color:#6c7a71;margin-top:12px}
      .fbl-unit{display:block;font-size:10px;color:#9aa69e;margin-top:5px}
      .fbl-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px}
      .fbl-chips{display:flex;flex-wrap:wrap;gap:7px;padding-bottom:4px}
      .fbl-chips span{font-size:10.5px;color:#334155;background:#f4f7f5;border:1px solid #e4eae5;border-radius:999px;padding:5px 10px}
      .fbl-chips i{font-style:normal;opacity:.55;margin-left:5px}
      .fbl-upsell{font-size:11px;color:#7b887f;line-height:1.6;background:#fff;border:1px dashed #dde6df;border-radius:12px;padding:13px 16px;margin:0}
      .fbl-error{color:#b42318;font-size:11.5px;margin-top:12px}
      /* Bookings calendar. The only colour that means anything here is status. */
      .fbb-split{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:12px;align-items:start}
      .fbb-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
      .fbb-head b{font-size:13px;color:#24382b}
      .fbb-nav{width:28px;height:28px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;color:#476;cursor:pointer;font-size:15px;line-height:1}
      .fbb-nav:hover{border-color:#b8d4c0;background:#f9fbf9}
      .fbb-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}
      .fbb-dow{margin-bottom:5px}
      .fbb-dow span{font-size:9.5px;font-weight:800;letter-spacing:.06em;color:#9aa69e;text-align:center}
      .fbb-day{position:relative;aspect-ratio:1;border:1px solid #eef2ef;border-radius:10px;background:#fff;cursor:pointer;display:grid;place-items:center;padding:0}
      .fbb-day i{font-style:normal;font-size:12px;color:#5c6b63;font-variant-numeric:tabular-nums}
      .fbb-day.empty{border:0;background:transparent;cursor:default}
      .fbb-day:hover:not(.empty){border-color:#b8d4c0}
      .fbb-day.has{background:#eef6f0;border-color:#dceade}
      .fbb-day.has i{color:#17231d;font-weight:700}
      .fbb-day.has em{position:absolute;right:4px;top:3px;font-style:normal;font-size:8.5px;font-weight:800;color:#176b46;background:#fff;border-radius:999px;padding:1px 4px;border:1px solid #cfe6d8}
      .fbb-day.closed{background:#f4f6f5;border-color:#e8ecea}
      .fbb-day.closed i,.fbb-day.closed em{color:#9aa69e}
      .fbb-day.today{box-shadow:inset 0 0 0 1.5px #176b46}
      .fbb-day.picked{background:#176b46;border-color:#176b46}
      .fbb-day.picked i{color:#fff}
      .fbb-day.picked em{color:#176b46}
      .fbb-row{display:flex;gap:12px;align-items:flex-start;border-top:1px solid #eff2ef;padding:13px 0}
      .fbb-row:first-of-type{border-top:0}
      .fbb-when{width:52px;flex-shrink:0;font-size:12px;font-weight:800;color:#24382b;font-variant-numeric:tabular-nums;padding-top:2px}
      .fbb-row.off .fbb-when,.fbb-row.done .fbb-when{color:#9aa69e}
      .fbb-who{flex:1;min-width:0}
      .fbb-who b{display:block;font-size:12.5px}
      .fbb-who small{display:block;font-size:10.5px;color:#8b968e;margin-top:3px}
      .fbb-note{color:#7b887f !important;font-style:italic}
      .fbb-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}
      .fbb-actions select{padding:6px 8px;border:1px solid #dce5df;border-radius:8px;font:11.5px/1.3 inherit;background:#fff;color:#17231d;cursor:pointer}
      .fbl-pill.ok{color:#166534;background:#dcfce7}
      .fbl-pill.done{color:#3f6212;background:#ecfccb}
      .fbl-pill.off{color:#64748b;background:#f1f5f9}
      .fbl-pill.warn{color:#92400e;background:#fdf1dd}
      /* Bot wording. The English default is the label, so the owner translates what they read. */
      .fbw-lang{display:inline-flex;align-items:center;gap:5px;border:1px solid #e2e8f0;border-radius:9px;padding:4px 8px;background:#fff}
      .fbw-lang span{font-size:12px;opacity:.6}
      .fbw-lang select{border:0;background:none;font:12px/1.3 inherit;color:#25372c;cursor:pointer;outline:0;max-width:120px}
      .fbw-lang select:disabled{opacity:.5;cursor:progress}
      .fbt-search{width:100%;margin-top:12px;padding:9px 12px;border:1px solid #dce5df;border-radius:10px;font:12px/1.4 inherit;color:#17231d;background:#fff}
      .fbt-search:focus{outline:0;border-color:#b8d4c0}
      .fbt-row{border-top:1px solid #eff2ef;padding:13px 0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}
      .fbt-row:first-of-type{border-top:0}
      .fbt-default{display:block;font-size:11.5px;line-height:1.65;color:#6c7a71;white-space:pre-wrap}
      .fbt-default small{display:block;margin-top:4px;font-size:10px;color:#9aa69e;white-space:normal}
      .fbt-default .fbt-en{color:#b3bdb6;font-style:italic}
      .fbt-input{position:relative}
      .fbt-input textarea{width:100%;padding:9px 11px;border:1px solid #dce5df;border-radius:10px;font:12px/1.55 inherit;color:#17231d;background:#fff;resize:vertical}
      .fbt-input textarea:focus{outline:0;border-color:#b8d4c0}
      .fbt-reset{margin-top:5px;border:0;background:none;padding:0;font:10.5px/1.3 inherit;font-weight:700;color:#8a978e;cursor:pointer}
      .fbt-reset:hover{color:#176b46;text-decoration:underline}
      .fbt-save{display:flex;align-items:center;gap:12px;margin-top:4px}
      .fbt-ok{font-size:11px;color:#176b46}
      @media(max-width:720px){.fbt-row{grid-template-columns:minmax(0,1fr);gap:7px}}
      @media(max-width:900px){.fbb-split{grid-template-columns:minmax(0,1fr)}}
      @media(max-width:850px){.fbw-shell{grid-template-columns:66px minmax(0,1fr)}.fbw-sidebar{padding:17px 8px;align-items:center}.fbw-brand{padding:0}.fbw-brand>div,.fbw-nav-label,.fbw-nav-item:not(.active){font-size:0}.fbw-nav-group{width:100%}.fbw-nav-item{justify-content:center;padding:0}.fbw-nav-item span:first-child{font-size:17px}.fbw-nav-item span:last-child{display:none}.fbw-sidebar-foot{padding:12px 0 0}.fbw-user{display:none}.fbw-pagehead{padding:22px 20px 0}.fbw-page{padding:20px}.fbw-top{padding:0 18px}.fbw-grid{grid-template-columns:1fr}.fbw-grid-2{grid-template-columns:1fr}.fbw-orbit{display:none}.fbw-welcome{padding:25px}.fbw-welcome h2{font-size:23px}}
    `}</style>
    <aside className="fbw-sidebar">
      <div className="fbw-brand"><span className="fbw-brand-mark">F</span><div><b>FlowBot</b><small>WORKSPACE</small></div></div>
      {NAV.map(group => <div className="fbw-nav-group" key={group.group}><div className="fbw-nav-label">{group.group}</div>{group.items.map(([id, icon, label]) => <button key={id} className={"fbw-nav-item" + (page === id || (id === "analytics" && ["heatmap","broadcasts","data","ai-data","time-machine"].includes(page)) ? " active" : "")} onClick={() => go(id)}><span>{icon}</span><span>{label}</span></button>)}</div>)}
      <div className="fbw-sidebar-foot"><span className="fbw-avatar">{(user?.name || user?.email || "U").slice(0,1).toUpperCase()}</span><div className="fbw-user"><b>{user?.name || "Your account"}</b><small>{user?.email || "Guest workspace"}</small></div></div>
    </aside>
    <main className="fbw-main">
      <div className="fbw-top"><div className="fbw-crumb">FlowBot <span> / </span><b>{meta[0]}</b></div><div className="fbw-top-actions"><span style={{fontSize:11,color:"#849188"}}>{botName || "No bot selected"}</span>
        <label className="fbw-lang" title="The language your bot answers in on its own — menus, errors, cart lines">
          <span>🌐</span>
          <select value={botLanguage} onChange={(e) => { setLangBusy(true); Promise.resolve(onChangeBotLanguage?.(e.target.value)).finally(() => setLangBusy(false)); }} disabled={langBusy}>
            {BOT_LANGUAGES.map(([code, native]) => <option key={code} value={code}>{native}</option>)}
          </select>
        </label>
        <button className="fbw-secondary" onClick={onOpenBuilder}>Open builder</button></div></div>
      {page !== "builder" && <header className="fbw-pagehead"><h1>{meta[0]}</h1><p>{meta[1]}</p></header>}
      {pageBody()}
    </main>
  </div>;
}
