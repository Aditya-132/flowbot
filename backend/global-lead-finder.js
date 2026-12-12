// FlowBot Global Business Intelligence & Autonomous Lead Finder.
// Country-first agent: plans its own sources, records evidence, and never sends email without approval.
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const auth = require("./auth");
const store = require("./store");

const COUNTRY_SOURCES = {
  IN: [
    ["Udyam Registration", "https://udyamregistration.gov.in/", "msme_registry"],
    ["MCA Company/LLP Master Data", "https://www.mca.gov.in/", "company_registry"],
    ["Government e-Marketplace", "https://gem.gov.in/", "procurement"],
    ["Startup India", "https://www.startupindia.gov.in/", "startup_registry"],
  ],
  US: [
    ["SAM.gov", "https://sam.gov/", "federal_contractors"],
    ["SBA Small Business Search", "https://search.certifications.sba.gov/", "small_business"],
    ["SEC EDGAR", "https://www.sec.gov/edgar/search/", "public_company_filings"],
  ],
  GB: [
    ["Companies House", "https://find-and-update.company-information.service.gov.uk/", "company_registry"],
    ["Contracts Finder", "https://www.contractsfinder.service.gov.uk/", "procurement"],
  ],
  CA: [
    ["Canada Business Registries", "https://ised-isde.canada.ca/cbr-rec/en", "company_registry"],
    ["CanadaBuys", "https://canadabuys.canada.ca/", "procurement"],
  ],
  AU: [
    ["ABN Lookup", "https://abr.business.gov.au/", "business_registry"],
    ["ASIC Registers", "https://asic.gov.au/", "company_registry"],
    ["AusTender", "https://www.tenders.gov.au/", "procurement"],
  ],
  DE: [
    ["Unternehmensregister", "https://www.unternehmensregister.de/", "company_registry"],
    ["Handelsregister", "https://www.handelsregister.de/", "company_registry"],
    ["eVergabe", "https://www.evergabe-online.de/", "procurement"],
  ],
  FR: [
    ["Annuaire des Entreprises", "https://annuaire-entreprises.data.gouv.fr/", "business_registry"],
    ["BOAMP", "https://www.boamp.fr/", "procurement"],
  ],
  SG: [
    ["ACRA BizFile", "https://www.bizfile.gov.sg/", "company_registry"],
    ["GeBIZ", "https://www.gebiz.gov.sg/", "procurement"],
  ],
  NZ: [
    ["NZ Companies Register", "https://companies-register.companiesoffice.govt.nz/", "company_registry"],
    ["GETS", "https://www.gets.govt.nz/", "procurement"],
  ],
  ZA: [
    ["CIPC", "https://www.cipc.co.za/", "company_registry"],
    ["eTenders", "https://www.etenders.gov.za/", "procurement"],
  ],
  BR: [
    ["REDESIM", "https://www.gov.br/empresas-e-negocios/pt-br/redesim", "business_registry"],
    ["Compras.gov.br", "https://www.gov.br/compras/pt-br", "procurement"],
  ],
  AE: [
    ["UAE Ministry of Economy", "https://www.moec.gov.ae/", "business_registry"],
    ["Federal Supplier Register", "https://mof.gov.ae/", "procurement"],
  ],
  JP: [
    ["National Tax Agency Corporate Number Publication Site", "https://www.houjin-bangou.nta.go.jp/en/", "company_registry"],
    ["Japan Procurement", "https://www.p-portal.go.jp/", "procurement"],
  ],
};
const COUNTRY_NAMES = {
  IN:"India", US:"United States", GB:"United Kingdom", CA:"Canada", AU:"Australia",
  DE:"Germany", FR:"France", SG:"Singapore", NZ:"New Zealand", ZA:"South Africa",
  BR:"Brazil", AE:"United Arab Emirates", JP:"Japan",
};
const ISO2_CODES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GI GL GM GN GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
for (const code of ISO2_CODES) if (!COUNTRY_NAMES[code]) COUNTRY_NAMES[code] = regionNames.of(code) || code;
const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").slice(0, 500);
const id = () => crypto.randomUUID();
const safeJson = (v, fallback) => { try { return typeof v === "string" ? JSON.parse(v) : (v ?? fallback); } catch { return fallback; } };

async function ensureTables() {
  await store.ready();
  await store.pool.query(`
    CREATE TABLE IF NOT EXISTS global_lead_campaigns (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, sop TEXT NOT NULL, countries JSONB NOT NULL DEFAULT '[]',
      config JSONB NOT NULL DEFAULT '{}', plan JSONB NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'draft', progress JSONB NOT NULL DEFAULT '{}',
      error TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS global_lead_campaigns_user_idx ON global_lead_campaigns(user_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS global_lead_sources (
      id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, source_type TEXT NOT NULL,
      access_method TEXT NOT NULL DEFAULT 'official-site-review', status TEXT NOT NULL DEFAULT 'candidate',
      evidence JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(campaign_id, country_code, url)
    );
    CREATE TABLE IF NOT EXISTS global_leads (
      id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL, business_name TEXT NOT NULL, website TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '',
      source_name TEXT NOT NULL DEFAULT '', evidence JSONB NOT NULL DEFAULT '{}',
      email_status TEXT NOT NULL DEFAULT 'unknown', score INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(campaign_id, country_code, business_name, website)
    );
    CREATE INDEX IF NOT EXISTS global_leads_campaign_idx ON global_leads(campaign_id, country_code);
    CREATE TABLE IF NOT EXISTS global_agent_events (
      id BIGSERIAL PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL, message TEXT NOT NULL, detail JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}
async function event(campaignId, type, message, detail = {}) {
  await store.pool.query("INSERT INTO global_agent_events(campaign_id,event_type,message,detail) VALUES($1,$2,$3,$4)", [campaignId,type,message,JSON.stringify(detail)]);
}
function normalizeCountries(input) {
  const aliases = { india:"IN", "united states":"US", usa:"US", america:"US", "united kingdom":"GB", uk:"GB", britain:"GB", canada:"CA", australia:"AU", germany:"DE", france:"FR", singapore:"SG", "new zealand":"NZ", "south africa":"ZA", brazil:"BR", "united arab emirates":"AE", uae:"AE", japan:"JP" };
  return [...new Set((Array.isArray(input) ? input : String(input || "").split(/[,;\n]/)).map((x) => {
    const v = norm(x); const byName = Object.entries(COUNTRY_NAMES).find(([,name]) => String(name).toLowerCase() === v.toLowerCase())?.[0]; return aliases[v.toLowerCase()] || byName || (/^[a-z]{2}$/i.test(v) ? v.toUpperCase() : "");
  }).filter(Boolean))].slice(0, 30);
}
function chooseSourceTypes(sop) {
  const s = String(sop).toLowerCase();
  const types = ["company_registry","business_registry","msme_registry","small_business"];
  if (/supplier|vendor|contract|tender|government|procurement/.test(s)) types.push("procurement","federal_contractors");
  if (/startup|funding|saas/.test(s)) types.push("startup_registry","public_company_filings");
  if (/export|import|manufacturer|manufacturing/.test(s)) types.push("trade_registry");
  if (/clinic|medical|pharmacy|doctor|construction|electrician|plumber|restaurant|salon/.test(s)) types.push("license_registry","industry_registry");
  return [...new Set(types)];
}
function buildPlan(countries, sop, config) {
  const wanted = chooseSourceTypes(sop);
  return {
    strategy: "country-first-autonomous",
    objective: norm(sop),
    targetCount: Math.max(1, Math.min(10000, Number(config.targetCount) || 100)),
    countries: countries.map(code => {
      const sources = (COUNTRY_SOURCES[code] || []).filter(x => wanted.includes(x[2]) || x[2] === "company_registry" || x[2] === "business_registry");
      return { code, name: COUNTRY_NAMES[code] || code, researchRequired: true,
        selectedSources: sources.map(([name,url,type]) => ({name,url,type,reason:"Relevant official registry/procurement source for the requested business discovery."})),
        fallback: ["authorized national open-data catalogues","regional/state business registries","official industry licensing registers","permitted local business directories","business websites"],
        executionOrder: ["official_open_data_or_api","official_search_interface_if_permitted","regional_registry","public_business_websites"],
      };
    }),
    sourceSelectionRules: ["Match source coverage to the SOP and business type.","Prefer official APIs and downloadable open data.","Check portal terms, robots policy, authentication and rate limits before access.","Skip restricted sources and record why; never bypass access controls."],
    autonomy: { canResearch:true, canChooseSources:true, canReplan:true, canDeduplicate:true, canEnrichPublicBusinessContacts:true, canSpendWithoutApproval:false, canSendEmailWithoutApproval:false },
  };
}
async function thinkIndependently(sop, countries, basePlan) {
  const key=String(process.env.GLOBAL_AGENT_LLM_API_KEY||"").trim();
  if(!key) return {mode:"rules-based-autonomy",reasoning:"No GLOBAL_AGENT_LLM_API_KEY configured; deterministic country/SOP planning is active.",businessTypes:[],keywords:[],exclusions:[],countryQueries:{}};
  const base=String(process.env.GLOBAL_AGENT_LLM_BASE_URL||"https://api.z.ai/api/paas/v4").replace(/\\/+$/,"");
  const model=String(process.env.GLOBAL_AGENT_LLM_MODEL||"glm-4.7-flash");
  const input={sop,countries:countries.map(code=>({code,name:COUNTRY_NAMES[code]||code,knownOfficialSourceCandidates:(basePlan.countries.find(x=>x.code===code)?.selectedSources||[]).map(x=>({name:x.name,url:x.url,type:x.type}))})),output:{reasoningSummary:"short",businessTypes:["..."],keywords:["..."],exclusions:["..."],prioritySourceTypes:["company_registry","msme_registry","procurement","license_registry","industry_registry","trade_registry"],countryQueries:{"ISO2":["country-specific search query"]},qualificationRules:["..."]},constraints:["Never invent source URLs or claim access.","Prioritize SMEs/local businesses when the SOP asks for them.","Prefer official registries, procurement, licensing and open data before web directories.","Focus on public business contact details, not personal data.","Respect local law, source terms, access controls and rate limits."]};
  const response=await fetch(base+"/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:0.2,max_tokens:1800,messages:[{role:"system",content:"You are FlowBot's autonomous global research planner. Analyze the SOP and independently design country-specific source and search strategies. Return strict JSON only."},{role:"user",content:JSON.stringify(input)}]}),signal:AbortSignal.timeout(45000)});
  if(!response.ok)throw new Error("Agent reasoning provider returned HTTP "+response.status);
  const data=await response.json(),raw=String(data.choices?.[0]?.message?.content||""),match=raw.match(/\\{[\\s\\S]*\\}/);
  if(!match)throw new Error("Agent reasoning model returned invalid JSON.");
  return {mode:"llm-autonomous",...JSON.parse(match[0])};
}
function countrySearchLocale(code){return ({IN:"in",US:"us",GB:"uk",CA:"ca",AU:"au",DE:"de",FR:"fr",SG:"sg",NZ:"nz",ZA:"za",BR:"br",AE:"ae",JP:"jp"})[code]||String(code||"us").toLowerCase();}
function looksOfficialPortal(item){
  try{const u=new URL(item.link),host=u.hostname.toLowerCase().replace(/^www\\./,""),t=(String(item.title||"")+" "+String(item.snippet||"")).toLowerCase();
    return /(^|\\.)gov(\\.|$)|\\.gouv\\.|\\.govt\\.|\\.go\\.[a-z]{2,}$|(^|\\.)europa\\.eu$/i.test(host)&&/registr|company|business|enterprise|supplier|procurement|government|official|license|licen[cs]e|small business|msme/i.test(t);
  }catch{return false;}
}
async function buildAgentPlan(countries,sop,config){
  const plan=buildPlan(countries,sop,config);let brain;
  try{brain=await thinkIndependently(sop,countries,plan);}catch(error){brain={mode:"rules-based-fallback",reasoning:"LLM planning unavailable; deterministic planning retained.",warning:error.message};}
  plan.agentBrain=brain;plan.reasoningSummary=brain.reasoningSummary||brain.reasoning||"Matched SOP requirements against available country source categories.";
  plan.businessTypes=Array.isArray(brain.businessTypes)?brain.businessTypes:[];plan.qualificationRules=Array.isArray(brain.qualificationRules)?brain.qualificationRules:[];
  plan.countries=plan.countries.map(country=>({...country,searchQueries:Array.isArray(brain.countryQueries?.[country.code])?brain.countryQueries[country.code].slice(0,5):[],keywords:Array.isArray(brain.keywords)?brain.keywords.slice(0,15):[]}));
  if(process.env.SERPER_API_KEY)for(const country of plan.countries){try{
    const found=(await serper(`official government company register MSME small business supplier procurement portal ${country.name}`,countrySearchLocale(country.code))).filter(looksOfficialPortal).slice(0,5);
    for(const item of found){const u=new URL(item.link),candidate={name:norm(item.title)||u.hostname,url:u.origin,type:"discovered_government_portal",reason:"Discovered through a country-specific official-source search; ownership and terms still require validation."};if(!country.selectedSources.some(s=>s.url===candidate.url))country.selectedSources.push(candidate);}
  }catch(error){country.sourceResearchWarning=error.message.slice(0,180);}}
  return plan;
}
function privateHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(host);
}
async function serper(query, gl) {
  const key = process.env.SERPER_API_KEY;
  if (!key) throw new Error("SERPER_API_KEY is not configured. Add it to the backend environment to enable live web discovery.");
  const response = await fetch("https://google.serper.dev/search", {
    method:"POST", headers:{"X-API-KEY":key,"Content-Type":"application/json"},
    body:JSON.stringify({q:query,gl:gl||"us",num:10}), signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Search provider returned HTTP " + response.status);
  return (await response.json()).organic || [];
}
async function extractEmails(url) {
  try {
    const u = new URL(url);
    if (!["http:","https:"].includes(u.protocol) || privateHost(u.hostname) || u.username || u.password) return [];
    const response = await fetch(u.href, {redirect:"manual",signal:AbortSignal.timeout(8000),headers:{"User-Agent":"FlowBotLeadResearch/1.0 (+https://flochatbot.com)"}});
    if (!response.ok || !/^text\/html/i.test(response.headers.get("content-type") || "")) return [];
    const html = (await response.text()).slice(0, 700000);
    const found = html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    const host = u.hostname.toLowerCase().replace(/^www\./,"");
    return [...new Set(found.map(x=>x.toLowerCase()).filter(x=>! /\.(png|jpe?g|gif|svg|webp)$/i.test(x) && x.length < 255 && x.split("@")[1] !== "example.com"))]
      .filter(email => email.split("@")[1] === host || email.split("@")[1].endsWith("." + host)).slice(0,8);
  } catch { return []; }
}
function businessSearchQuery(sop, country) {
  const short = norm(sop).slice(0,220);
  return `${short} businesses companies ${country} official website contact email`;
}
async function getCampaign(campaignId, userId) {
  const r = await store.pool.query("SELECT * FROM global_lead_campaigns WHERE id=$1 AND user_id=$2", [campaignId,userId]);
  return r.rows[0] || null;
}

router.use(auth.requireAuth);
router.get("/campaigns", async (req,res,next) => {
  try { await ensureTables(); const r=await store.pool.query("SELECT id,name,sop,countries,status,progress,created_at,updated_at FROM global_lead_campaigns WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50",[req.user.id]); res.json({campaigns:r.rows}); } catch(e){next(e);}
});
router.post("/campaigns", async (req,res,next) => {
  try {
    await ensureTables();
    const sop=norm(req.body?.sop);
    const countries=normalizeCountries(req.body?.countries);
    if(sop.length<12) return res.status(400).json({error:"Describe the business or lead you want to find in the SOP (at least 12 characters)."});
    if(!countries.length) return res.status(400).json({error:"Enter at least one country using its name or ISO-2 code."});
    const config={targetCount:req.body?.targetCount,industry:req.body?.industry||"",maxBudget:Number(req.body?.maxBudget)||0};
    const campaignId=id(), name=norm(req.body?.name)||sop.slice(0,72);
    await store.pool.query("INSERT INTO global_lead_campaigns(id,user_id,name,sop,countries,config) VALUES($1,$2,$3,$4,$5,$6)",[campaignId,req.user.id,name,sop,JSON.stringify(countries),JSON.stringify(config)]);
    await event(campaignId,"created","Campaign created. The agent will research each selected country independently.",{countries});
    res.status(201).json({campaign:{id:campaignId,name,sop,countries,config,status:"draft"}});
  } catch(e){next(e);}
});
router.post("/campaigns/:id/plan", async (req,res,next) => {
  try {
    await ensureTables();
    const c=await getCampaign(req.params.id,req.user.id); if(!c)return res.status(404).json({error:"Campaign not found."});
    const countries=safeJson(c.countries,[]), config=safeJson(c.config,{});
    const plan=await buildAgentPlan(countries,c.sop,config);
    await store.pool.query("UPDATE global_lead_campaigns SET plan=$2,status='planned',updated_at=now() WHERE id=$1",[c.id,JSON.stringify(plan)]);
    for(const country of plan.countries) for(const s of country.selectedSources) {
      await store.pool.query("INSERT INTO global_lead_sources(id,campaign_id,country_code,name,url,source_type,evidence) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(campaign_id,country_code,url) DO NOTHING",[id(),c.id,country.code,s.name,s.url,s.type,JSON.stringify({selectionReason:s.reason,officialCandidate:true})]);
    }
    await event(c.id,"plan_created","Autonomous country plan created. Official sources are candidates until live access and terms are checked.",{countries:plan.countries.length,sources:plan.countries.reduce((n,x)=>n+x.selectedSources.length,0)});
    res.json({plan});
  } catch(e){next(e);}
});
router.post("/campaigns/:id/run", async (req,res,next) => {
  try {
    await ensureTables();
    const c=await getCampaign(req.params.id,req.user.id); if(!c)return res.status(404).json({error:"Campaign not found."});
    const plan=safeJson(c.plan,{}); if(!plan.countries?.length)return res.status(409).json({error:"Create the agent's country plan before running discovery."});
    if(!process.env.SERPER_API_KEY)return res.status(503).json({error:"Live discovery needs SERPER_API_KEY in the backend environment. Your country plan is saved; no fake leads will be generated."});
    await store.pool.query("UPDATE global_lead_campaigns SET status='running',error='',updated_at=now() WHERE id=$1",[c.id]);
    await event(c.id,"agent_started","Autonomous research started. The agent will work country by country.",{});
    const summary=[];
    for(const country of plan.countries) {
      const gl=countrySearchLocale(country.code);
      const queries=[...(Array.isArray(country.searchQueries)?country.searchQueries:[]),
        businessSearchQuery(c.sop,country.name),
        `${norm(c.sop).slice(0,120)} small local businesses ${country.name} official company website`
      ].filter((q,i,a)=>q&&a.indexOf(q)===i).slice(0,7);
      let countryFound=0;
      for(const query of queries) {
        try {
          const results=await serper(query,gl);
          for(const item of results) {
            const title=norm(item.title), link=String(item.link||"");
            if(!title||!link)continue;
            let u; try{u=new URL(link);}catch{continue;}
            const host=u.hostname.replace(/^www\./,"");
            if(privateHost(host)||!/^https?:$/.test(u.protocol))continue;
            const isGov=/\.gov\.|\.gov$|\.gov\.[a-z]{2,}$|\.gouv\.|\.govt\.|\.go\.[a-z]{2,}$/i.test(host);
            if(isGov) continue; // registry and department pages are sources, not business entities
            const businessName=title.replace(/\s*[|–-].*$/,"").slice(0,180);
            const emails=await extractEmails(link);
            const sourceName=isGov?"Government portal / public register":"Public web search";
            const leadId=id();
            await store.pool.query(`INSERT INTO global_leads(id,campaign_id,country_code,business_name,website,email,source_url,source_name,evidence,email_status,score)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
              ON CONFLICT(campaign_id,country_code,business_name,website) DO UPDATE SET
              email=CASE WHEN global_leads.email='' THEN EXCLUDED.email ELSE global_leads.email END,
              evidence=global_leads.evidence || EXCLUDED.evidence`,
              [leadId,c.id,country.code,businessName,u.origin,emails[0]||"",link,sourceName,
                JSON.stringify({title,snippet:String(item.snippet||"").slice(0,900),query,discoveredAt:new Date().toISOString(),emailEvidence:emails.length?"same-domain website HTML":"no public email found"}),
                emails.length?"public_on_website":"not_found",emails.length?70:35]);
            countryFound++;
          }
        } catch(error) {
          await event(c.id,"source_warning",`A search step failed for ${country.name}; the agent will continue with other sources.`,{error:error.message.slice(0,240)});
        }
      }
      summary.push({country:country.code,found:countryFound});
      await event(c.id,"country_completed",`Finished initial discovery pass for ${country.name}.`,{found:countryFound});
    }
    const totals=await store.pool.query("SELECT COUNT(*)::int AS leads,COUNT(*) FILTER(WHERE email<>'')::int AS with_email,COUNT(DISTINCT country_code)::int AS countries FROM global_leads WHERE campaign_id=$1",[c.id]);
    const progress={summary,totals:totals.rows[0],lastRunAt:new Date().toISOString()};
    await store.pool.query("UPDATE global_lead_campaigns SET status='completed',progress=$2,updated_at=now() WHERE id=$1",[c.id,JSON.stringify(progress)]);
    await event(c.id,"agent_completed","Discovery pass completed. Review evidence and verify email addresses before outreach.",progress);
    res.json({status:"completed",progress});
  } catch(e) {
    try { await store.pool.query("UPDATE global_lead_campaigns SET status='failed',error=$2,updated_at=now() WHERE id=$1",[req.params.id,String(e.message||e).slice(0,500)]); } catch {}
    next(e);
  }
});
router.get("/campaigns/:id", async (req,res,next) => {
  try {
    await ensureTables(); const c=await getCampaign(req.params.id,req.user.id); if(!c)return res.status(404).json({error:"Campaign not found."});
    const [sources,leads,events]=await Promise.all([
      store.pool.query("SELECT * FROM global_lead_sources WHERE campaign_id=$1 ORDER BY country_code,name",[c.id]),
      store.pool.query("SELECT * FROM global_leads WHERE campaign_id=$1 ORDER BY score DESC,created_at DESC LIMIT 1000",[c.id]),
      store.pool.query("SELECT event_type,message,detail,created_at FROM global_agent_events WHERE campaign_id=$1 ORDER BY id DESC LIMIT 100",[c.id])
    ]);
    res.json({campaign:{...c,countries:safeJson(c.countries,[]),config:safeJson(c.config,{}),plan:safeJson(c.plan,{}),progress:safeJson(c.progress,{})},sources:sources.rows,leads:leads.rows,events:events.rows});
  } catch(e){next(e);}
});
router.get("/countries", (_req,res) => res.json({countries:Object.entries(COUNTRY_NAMES).map(([code,name])=>({code,name,hasSeededSources:!!COUNTRY_SOURCES[code]})),note:"The agent can research other countries too; seeded portals are starting points, not a country allowlist."}));

module.exports = router;
