// Thin client for the FlowBot backend REST API.
const TOKEN_KEY = "flowbot_token";
let volatileToken = null;

// Storage can be unavailable in privacy-restricted, embedded, or sandboxed
// browser contexts. Keep the current session usable without crashing.
const readStorage = (key) => {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
};

export const getToken = () => readStorage(TOKEN_KEY) || readStorage("token") || volatileToken;

export const setToken = (t) => {
  volatileToken = t || null;
  try {
    if (t) window.localStorage.setItem(TOKEN_KEY, t);
    else {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem("token");
    }
  } catch { /* Storage is optional; keep the token in memory for this page session. */ }
  try { window.dispatchEvent(new Event("flowbot-auth-change")); } catch { /* non-browser test context */ }
};

function showPlanLimitWarning(message) {
  if (typeof window === "undefined" || window.location.pathname === "/billing") return;
  if (window.__flowbotLimitRedirectPending) return;
  window.__flowbotLimitRedirectPending = true;
  const toast = document.createElement("div");
  toast.setAttribute("role", "alert");
  Object.assign(toast.style, {
    position: "fixed", left: "50%", top: "18px", transform: "translateX(-50%)",
    zIndex: "2147483647", width: "min(560px, calc(100vw - 32px))", boxSizing: "border-box",
    padding: "14px 18px", borderRadius: "12px", background: "#fff7ed",
    border: "1px solid #fb923c", color: "#9a3412", boxShadow: "0 12px 32px rgba(15,23,42,.2)",
    font: "600 14px/1.5 system-ui, sans-serif", textAlign: "center"
  });
  const messageText = document.createElement("div");
  messageText.textContent = message || "Your current plan limit has been reached.";
  const upgrade = document.createElement("button");
  upgrade.type = "button";
  upgrade.textContent = "Please upgrade for more usage";
  Object.assign(upgrade.style, {
    display: "inline-block", marginTop: "10px", padding: "9px 16px",
    border: "0", borderRadius: "8px", background: "#c2410c", color: "#fff",
    font: "700 13px system-ui, sans-serif", cursor: "pointer"
  });
  upgrade.addEventListener("click", () => window.location.assign("/billing"));
  toast.append(messageText, upgrade);
  document.body.appendChild(toast);
  window.setTimeout(() => { window.location.assign("/billing"); }, 5000);
}

const j = async (r) => {
  let data;
  try { data = await r.json(); }
  catch { data = {}; }
  if (!r.ok) {
    const error = new Error(data.error || r.statusText || "Request failed.");
    error.code = data.code || null;
    error.status = r.status;
    if (data.code === "PLAN_LIMIT_REACHED" || data.code === "PLAN_FEATURE_REQUIRED") {
      showPlanLimitWarning(data.error);
    }
    throw error;
  }
  return data;
};

const headers = (extra = {}) => {
  const token = getToken();
  return { ...extra, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

const get = (url) => fetch(url, { headers: headers() });
const send = (url, method, body) =>
  fetch(url, { method, headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) });

export const api = {
  signup: (body) => send("/api/auth/signup", "POST", body).then(j),
  login: (body) => send("/api/auth/login", "POST", body).then(j),
  googleLogin: (body) => send("/api/auth/google", "POST", body).then(j),
  updatePhone: (body) => send("/api/auth/phone", "PUT", body).then(j),
  logout: () => send("/api/auth/logout", "POST", {}).then(j),
  me: () => get("/api/auth/me").then(j),
  requestAccountDeletion: () => send("/api/auth/delete-account", "POST", {}).then(j),
  uploadMiniStoreImage: (file) =>
    fetch("/api/mini-store/upload", {
      method: "POST",
      headers: headers({
        "Content-Type": "application/octet-stream",
        "X-File-Type": file.type,
      }),
      body: file,
    }).then(j),
  getAiEmployeePdf: (flowId, nodeId) => get(`/api/ai-employee/${encodeURIComponent(flowId)}/${encodeURIComponent(nodeId)}/pdf`).then(j),
  aiEmployeeSettings: (flowId,nodeId) => get(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/settings`).then(j),
  saveAiEmployeeSettings: (flowId,nodeId,body) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/settings`, "PUT", body).then(j),
  aiEmployeeRecords: (flowId,nodeId) => get(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/records`).then(j),
  aiEmployeeRecordHistory: (flowId,nodeId,recordId) => get(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/records/${encodeURIComponent(recordId)}/history`).then(j),
  systemMessages: (flowId) => get(`/api/flows/${encodeURIComponent(flowId)}/system-messages`).then(j),
  saveSystemMessages: (flowId, overrides) => send(`/api/flows/${encodeURIComponent(flowId)}/system-messages`, "PUT", { overrides }).then(j),
  saveBotLanguage: (flowId, language) => send(`/api/flows/${encodeURIComponent(flowId)}/system-messages`, "PUT", { language }).then(j),
  bookings: (from, to) => get(`/api/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).then(j),
  setBookingStatus: (id, status) => send(`/api/bookings/${encodeURIComponent(id)}`, "PATCH", { status }).then(j),
  catalogProducts: () => get("/api/catalog/products").then(j),
  addCatalogProduct: (product) => send("/api/catalog/products", "POST", product).then(j),
  updateCatalogProduct: (id, product) => send(`/api/catalog/products/${encodeURIComponent(id)}`, "PUT", product).then(j),
  deleteCatalogProduct: (id) => send(`/api/catalog/products/${encodeURIComponent(id)}`, "DELETE", {}).then(j),
  aiEmployeeUpdates: (flowId,nodeId) => get(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/updates`).then(j),
  addAiEmployeeUpdate: (flowId,nodeId,body,hours) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/updates`, "POST", {body,hours}).then(j),
  deleteAiEmployeeUpdate: (flowId,nodeId,updateId) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/updates/${encodeURIComponent(updateId)}`, "DELETE", {}).then(j),
  aiEmployeeLearning: (flowId,nodeId) => get(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/learning`).then(j),
  approveAiEmployeeLearning: (flowId,nodeId,questionId,answer) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/learning/${encodeURIComponent(questionId)}/approve`, "POST", {answer}).then(j),
  updateAiEmployeeKnowledge: (flowId,nodeId,knowledgeId,answer) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/learning/knowledge/${encodeURIComponent(knowledgeId)}`, "PUT", {answer}).then(j),
  retireAiEmployeeKnowledge: (flowId,nodeId,knowledgeId) => send(`/api/flows/${encodeURIComponent(flowId)}/ai-employee/${encodeURIComponent(nodeId)}/learning/knowledge/${encodeURIComponent(knowledgeId)}/retire`, "POST", {}).then(j),
  uploadAiEmployeePdf: (flowId, nodeId, file) =>
    fetch(`/api/ai-employee/${encodeURIComponent(flowId)}/${encodeURIComponent(nodeId)}/pdf`, {
      method: "POST",
      headers: headers({
        "Content-Type": "application/pdf",
        "X-File-Name": encodeURIComponent(file.name || "business-knowledge.pdf"),
      }),
      body: file,
    }).then(j),

  globalLeadCountries: () => get("/api/global-leads/countries").then(j),
  createGlobalLeadCreditOrder: (packageId) => send("/api/global-leads/credits/order", "POST", { packageId }).then(j),
  verifyGlobalLeadCreditPayment: (body) => send("/api/global-leads/credits/verify", "POST", body).then(j),
  globalLeadCampaigns: () => get("/api/global-leads/campaigns").then(j),
  createGlobalLeadCampaign: (body) => send("/api/global-leads/campaigns", "POST", body).then(j),
  planGlobalLeadCampaign: (id) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/plan`, "POST", {}).then(j),
  runGlobalLeadCampaign: (id) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/run`, "POST", {}).then(j),
  pauseGlobalLeadCampaign: (id) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/pause`, "POST", {}).then(j),
  resumeGlobalLeadCampaign: (id) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/resume`, "POST", {}).then(j),
  cancelGlobalLeadCampaign: (id) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/cancel`, "POST", {}).then(j),
  globalLeadCampaign: (id, page = 1) => get(`/api/global-leads/campaigns/${encodeURIComponent(id)}?page=${Math.max(1, Number(page) || 1)}`).then(j),
  downloadGlobalLeadExcel: (id) => get(`/api/global-leads/campaigns/${encodeURIComponent(id)}/leads-export`).then(async (response) => {
    if (!response.ok) { let data={}; try { data=await response.json(); } catch {} throw new Error(data.error || response.statusText || "Lead Excel download failed."); }
    return response.blob();
  }),
  downloadBuyerIntentExcel: (id) => get(`/api/global-leads/campaigns/${encodeURIComponent(id)}/buyer-export`).then(async (response) => {
    if (!response.ok) { let data={}; try { data=await response.json(); } catch {} throw new Error(data.error || response.statusText || "Buyer Excel download failed."); }
    return response.blob();
  }),
  saveGoogleMapsExcel: (id, rows) => send(`/api/global-leads/campaigns/${encodeURIComponent(id)}/maps-export`, "POST", { rows }).then(j),
  downloadGoogleMapsExcel: (id) => get(`/api/global-leads/campaigns/${encodeURIComponent(id)}/maps-export`).then(async (response) => {
    if (!response.ok) { let data={}; try { data=await response.json(); } catch {} throw new Error(data.error || response.statusText || "Excel download failed."); }
    return response.blob();
  }),

  assistant: (body) => send("/api/assistant", "POST", body).then(j),

  listBlocks: () => get("/api/blocks").then(j),
  createBlock: (body) => send("/api/blocks", "POST", body).then(j),
  updateBlock: (id, body) => send(`/api/blocks/${id}`, "PUT", body).then(j),
  deleteBlock: (id) => fetch(`/api/blocks/${id}`, { method: "DELETE", headers: headers() }).then(j),

  listFlows: () => get("/api/flows").then(j),
  getFlow: (id) => get(`/api/flows/${id}`).then(j),
  createFlow: (body) => send("/api/flows", "POST", body).then(j),
  updateFlow: (id, body) => send(`/api/flows/${id}`, "PUT", body).then(j),
  deleteFlow: (id) => fetch(`/api/flows/${id}`, { method: "DELETE", headers: headers() }).then(j),
  activate: (id, creds) => send(`/api/flows/${id}/activate`, "POST", creds).then(j),
  deactivate: (id) => send(`/api/flows/${id}/deactivate`, "POST", {}).then(j),
  publish: (id, body) => send(`/api/flows/${id}/publish`, "POST", body).then(j),
  analytics: (id) => get(`/api/flows/${id}/analytics`).then(j),
  funnel: (id) => get(`/api/flows/${id}/funnel`).then(j),
  replay: (id, key) => get(`/api/flows/${id}/replay?key=${encodeURIComponent(key)}`).then(j),
  timeMachine: (id, body) => send(`/api/flows/${id}/timemachine`, "POST", body).then(j),
  chaos: (body) => send("/api/chaos", "POST", body).then(j),
  inbox: (id) => get(`/api/flows/${id}/inbox`).then(j),
  inboxThread: (id, key) => get(`/api/flows/${id}/inbox/thread?key=${encodeURIComponent(key)}`).then(j),
  inboxAgent: (id, key, on) => send(`/api/flows/${id}/inbox/agent`, "POST", { key, on }).then(j),
  inboxSend: (id, key, message) => send(`/api/flows/${id}/inbox/send`, "POST", { key, message }).then(j),
  broadcasts: (id) => get(`/api/flows/${id}/broadcasts`).then(j),
  botData: (id) => get(`/api/flows/${id}/data`).then(j),
  setDataShare: (id, body) => send(`/api/flows/${id}/data/share`, "POST", body).then(j),
  sharedData: (key) => get(`/api/data/${encodeURIComponent(key)}`).then(j),
  createBroadcast: (id, message) => send(`/api/flows/${id}/broadcasts`, "POST", { message }).then(j),
  getSharedFlow: (key) => fetch(`/api/share/${key}/flow`).then(j),
  simulate: (id, payload) => {
    // Some UI paths may pass the selected flow record instead of its ID.
    // Never stringify an object into "/api/flows/[object Object]/simulate".
    const flowId = typeof id === "string" || typeof id === "number"
      ? String(id)
      : id?.id ?? id?.flowId ?? id?.flow?.id;
    if (flowId == null || String(flowId).trim() === "") {
      return Promise.reject(new Error("Cannot simulate: flow ID is missing."));
    }
    return send(`/api/flows/${encodeURIComponent(String(flowId))}/simulate`, "POST", payload).then(j);
  },
  simulateVoice: (id, audioBlob, mimeType = "audio/webm") => {
    const flowId = typeof id === "string" || typeof id === "number"
      ? String(id)
      : id?.id ?? id?.flowId ?? id?.flow?.id;
    if (flowId == null || String(flowId).trim() === "") {
      return Promise.reject(new Error("Cannot simulate voice: flow ID is missing."));
    }
    return fetch(`/api/flows/${encodeURIComponent(String(flowId))}/simulate-voice`, {
      method: "POST",
      headers: headers({ "Content-Type": mimeType }),
      body: audioBlob,
    }).then(j);
  },
  simulateImage: (id, file, caption = "") => {
    const flowId = typeof id === "string" || typeof id === "number"
      ? String(id)
      : id?.id ?? id?.flowId ?? id?.flow?.id;
    if (flowId == null || String(flowId).trim() === "") {
      return Promise.reject(new Error("Cannot send a photo: flow ID is missing."));
    }
    const query = caption ? `?caption=${encodeURIComponent(caption)}` : "";
    return fetch(`/api/flows/${encodeURIComponent(String(flowId))}/simulate-image${query}`, {
      method: "POST",
      headers: headers({ "Content-Type": file.type || "image/jpeg" }),
      body: file,
    }).then(j);
  },
  billingPlans: () => get("/api/billing/plans").then(j),
  currentSubscription: () => get("/api/billing/current").then(j),
  aiUsage: () => get("/api/ai/usage").then(j),
  createOrder: (body) => send("/api/create-order", "POST", body).then(j),
  verifyPayment: (body) => send("/api/verify-payment", "POST", body).then(j),
  paymentSettings: (id) => get(`/api/flows/${id}/payments/settings`).then(j),
  savePaymentSettings: (id, body) => send(`/api/flows/${id}/payments/settings`, "PUT", body).then(j),
  clearPaymentProvider: (id, provider) => fetch(`/api/flows/${id}/payments/settings/${provider}`, { method: "DELETE", headers: headers() }).then(j),
  testPayment: (id, body) => send(`/api/flows/${id}/payments/test`, "POST", body).then(j),
  paymentStatus: (id, pid) => get(`/api/flows/${id}/payments/${pid}`).then(j),
  simulatePayment: (id, outcome) => send(`/api/flows/${id}/payments/simulate`, "POST", { from: "simulator", outcome }).then(j),
  getCode: (id) => get(`/api/flows/${id}/code`).then((r) => r.text()),
  getCodeZip: (id) =>
    get(`/api/flows/${id}/code.zip`).then((r) => {
      if (!r.ok) return Promise.reject(new Error(r.statusText));
      return r.blob();
    }),
};
