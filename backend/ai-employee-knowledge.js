"use strict";

// Low-cost, deterministic retrieval from the bot's existing structured flow JSON.
// This keeps prices, address, FAQs and configured offers available even without a PDF.
const TYPO_ALIASES = {
  adress: "address", addres: "address", adddress: "address",
  treatmenst: "treatments", treatmnt: "treatment", tretment: "treatment",
  servic: "service", servces: "services", offeres: "offers",
  promocion: "promotion", promtion: "promotion", adresss: "address",
};
const SYNONYMS = {
  deals: "offer", deal: "offer", offers: "offer", offeres: "offer",
  promotions: "offer", promotion: "offer", specials: "offer", special: "offer",
  discount: "offer", discounts: "offer", sale: "offer",
  treatments: "treatment", procedures: "treatment", services: "service",
  located: "location", directions: "address", map: "address",
  difference: "compare", versus: "compare",
};

// Address/location questions use varied wording across clinic PDFs. Expand the
// query terms so "clinic locations", "our branches", and "where are you?" can
// retrieve the same address passages even when the PDF uses different labels.
const LOCATION_QUERY_EXPANSIONS = [
  "location", "locations", "address", "addresses", "clinic", "clinics",
  "branch", "branches", "centre", "centres", "center", "centers",
  "directions", "map"
];

function tokens(value) {
  return String(value || "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

function normalizeAiEmployeeSearchTerms(value) {
  const result = [];
  for (const raw of tokens(value)) {
    if (raw.length < 3) continue;
    const corrected = TYPO_ALIASES[raw] || raw;
    const term = SYNONYMS[corrected] || corrected;
    if (!result.includes(term)) result.push(term);
    const locationIntent = /^(location|locations|address|addresses|clinic|clinics|branch|branches|centre|centres|center|centers|directions|map)$/.test(corrected) ||
      /^(location|address)$/.test(term);
    if (locationIntent) {
      for (const related of LOCATION_QUERY_EXPANSIONS) {
        if (!result.includes(related)) result.push(related);
      }
    }
  }
  return result.slice(0, 16).filter((term) => /^[a-z0-9]+$/.test(term));
}

function getStructuredAiEmployeeKnowledge(nodes, nodeId, question) {
  const list = Array.isArray(nodes) ? nodes : [];
  const employee = list.find((node) => String(node?.id) === String(nodeId) && ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(node?.type));
  if (!employee) return [];
  const q = String(question || "").toLowerCase();
  const queryTerms = normalizeAiEmployeeSearchTerms(q);
  const hasAny = (...words) => words.some((word) => queryTerms.includes(word));
  const asksAddress = hasAny("address", "location", "clinic", "branch", "directions", "map") ||
    /where are you|where is (the|your) clinic|where are (the|your) clinics|clinic locations|your locations|your adress|your address|how do i get to (the )?clinic/.test(q);
  const asksAllTreatments = /\b(all|every|complete|full|entire|list|catalog|menu)\b/.test(q) && /\b(treatment|treatments|service|services|procedure|procedures|offer|offers|provide)\b/.test(q) ||
    /what do you (have|offer)|what are (all )?(your )?(treatments|services)|show me (all )?(your )?(treatments|services)|list (all )?(your )?(treatments|services)|all treatments|all services/.test(q) || hasAny("treatment", "service", "catalog") && /\b(what|which|show|list|offer)\b/.test(q);
  const asksOffers = hasAny("offer", "promotion") || /current offer|special offer|what offer/.test(q);
  const asksComparison = hasAny("compare") || /\bbetween\b|\bvs\b|\bversus\b|difference/.test(q);
  const out = [];

  const locationNodes = list.filter((node) => node?.type === "location" && node.config);
  if (asksAddress) {
    for (const node of locationNodes.slice(0, 3)) {
      const c = node.config;
      const facts = [
        c.title ? `Location: ${c.title}` : "",
        c.address ? `Address: ${c.address}` : "",
        c.mapsUrl ? `Map: ${c.mapsUrl}` : "",
      ].filter(Boolean);
      if (facts.length) out.push(`[Structured clinic location]\n${facts.join("\n")}`);
    }
  }

  const catalogues = list.filter((node) => node?.type === "catalog" && node.config);
  if (asksAllTreatments || asksOffers || asksComparison) {
    const selected = asksOffers
      ? catalogues.filter((node) => /offer|promo|sale|special|discount/i.test(String(node.config.title || "")) ||
          (node.config.items || []).some((item) => /offer|promo|sale|discount/i.test(JSON.stringify(item))))
      : catalogues;
    const source = selected.length ? selected : (asksAllTreatments || asksComparison ? catalogues : []);
    const comparisonTerms = queryTerms.filter((term) =>
      !["what", "which", "between", "difference", "compare", "treatment", "treatments", "service", "services", "better", "best", "versus", "vs", "the", "and"].includes(term)
    );
    const allItems = source.flatMap((node) => (Array.isArray(node.config.items) ? node.config.items : [])
      .map((item) => ({ node, item })));
    let comparisonItems = [];
    if (asksComparison && comparisonTerms.length) {
      comparisonItems = allItems.map((entry) => {
        const haystack = normalizeAiEmployeeSearchTerms([
          entry.item?.name, entry.item?.title, entry.item?.description, entry.item?.details,
          entry.item?.keywords, entry.node.config?.title
        ].filter(Boolean).join(" "));
        const score = comparisonTerms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
        return { ...entry, score };
      }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
    }
    if (asksComparison && comparisonItems.length) {
      for (const entry of comparisonItems) {
        const item = entry.item;
        const name = String(item?.name || item?.title || "").trim();
        const price = String(item?.price || item?.priceShown || "").trim();
        const details = String(item?.description || item?.details || "").trim();
        out.push(`[Structured treatment from ${String(entry.node.config.title || "Clinic catalogue")}]${name ? `\nTreatment: ${name}` : ""}${price ? `\nClinic price: ${price}` : ""}${details ? `\nConfigured details: ${details.slice(0, 300)}` : ""}`);
      }
    } else {
      for (const node of source.slice(0, 9)) {
        const c = node.config;
        const items = Array.isArray(c.items) ? c.items : [];
        const lines = items.slice(0, asksAllTreatments ? 160 : 60).map((item) => {
          const name = String(item?.name || item?.title || "").trim();
          const price = String(item?.price || item?.priceShown || "").trim();
          // Keep full treatment lists compact: names and prices answer the question.
          return [name, price ? `Price: ${price}` : ""].filter(Boolean).join(" — ");
        }).filter(Boolean);
        if (lines.length || c.title) {
          out.push(`[Structured clinic catalogue: ${String(c.title || "Treatments").slice(0, 120)}]\n${lines.join("\n")}`);
        }
      }
    }
  }

  const faqNodes = list.filter((node) => node?.type === "faq" && Array.isArray(node.config?.pairs));
  const scoredFaqs = [];
  for (const node of faqNodes) {
    for (const pair of node.config.pairs) {
      const key = String(pair?.k || "").trim();
      const answer = String(pair?.a || "").trim();
      if (!key || !answer) continue;
      const keyTerms = normalizeAiEmployeeSearchTerms(key);
      let score = keyTerms.reduce((sum, term) => sum + (queryTerms.includes(term) ? 3 : 0), 0);
      const answerTerms = normalizeAiEmployeeSearchTerms(answer.slice(0, 1000));
      score += answerTerms.reduce((sum, term) => sum + (queryTerms.includes(term) ? 0.25 : 0), 0);
      if (asksOffers && /offer|promo|sale|discount|special/i.test(key + " " + answer)) score += 5;
      if (asksAddress && /address|located|location|directions/i.test(key + " " + answer)) score += 5;
      if (asksAllTreatments && /treatment|service|facial|drip|laser/i.test(key + " " + answer)) score += 2;
      if (score > 0) scoredFaqs.push({ score, key, answer });
    }
  }
  scoredFaqs.sort((a, b) => b.score - a.score);
  for (const faq of scoredFaqs.slice(0, asksOffers ? 6 : 4)) {
    out.push(`[Existing bot FAQ — ${faq.key}]\n${faq.answer.slice(0, 1600)}`);
  }

  // Bound retrieved context so large clinic JSON/FAQ data cannot inflate every call.
  const selected = out.slice(0, asksAllTreatments ? 80 : 10);
  let remainingChars = asksAllTreatments ? 150000 : 7000;
  const bounded = [];
  for (const entry of selected) {
    if (remainingChars <= 0) break;
    const compact = String(entry).slice(0, remainingChars);
    if (compact) bounded.push(compact);
    remainingChars -= compact.length;
  }
  return bounded;
}

module.exports = { getStructuredAiEmployeeKnowledge, normalizeAiEmployeeSearchTerms };
