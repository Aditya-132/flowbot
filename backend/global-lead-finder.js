// FlowBot Global Business Intelligence & Autonomous Lead Finder.
// Country-first agent: plans its own sources, records evidence, and never sends email without approval.
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const auth = require("./auth");
const store = require("./store");
const { buildGoogleMapsWorkbook } = require("./google-maps-export");
const { buildBuyerIntentWorkbook } = require("./buyer-intent-export");
const { buildLeadWorkbook } = require("./lead-export");

const COUNTRY_SOURCES = {
  ID: [["AHU Online — Legal Entity Administration", "https://ahu.go.id/", "company_registry"], ["OSS RBA — Business Licensing", "https://oss.go.id/", "license_registry"]],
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
    CREATE TABLE IF NOT EXISTS global_lead_usage (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lead_key TEXT NOT NULL,
      campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      lead_id TEXT NOT NULL REFERENCES global_leads(id) ON DELETE CASCADE,
      usage_date DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(user_id, lead_key)
    );
    CREATE INDEX IF NOT EXISTS global_lead_usage_day_idx ON global_lead_usage(user_id, usage_date);
    CREATE TABLE IF NOT EXISTS global_lead_usage_migrations (
      migration_key TEXT PRIMARY KEY,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS global_lead_credit_wallet (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
      total_purchased INTEGER NOT NULL DEFAULT 0 CHECK (total_purchased >= 0),
      total_used INTEGER NOT NULL DEFAULT 0 CHECK (total_used >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS global_lead_jobs (
      id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL UNIQUE REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'queued', tasks JSONB NOT NULL DEFAULT '[]',
      task_index INTEGER NOT NULL DEFAULT 0, task_attempts INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_until TIMESTAMPTZ, last_error TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS global_lead_jobs_ready_idx ON global_lead_jobs(status,next_attempt_at,created_at);
    CREATE TABLE IF NOT EXISTS global_lead_task_failures (
      id BIGSERIAL PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES global_lead_jobs(id) ON DELETE CASCADE,
      campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      task_index INTEGER NOT NULL,
      task JSONB NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 2,
      error TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'failed',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      retried_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS global_lead_task_failures_campaign_idx ON global_lead_task_failures(campaign_id,status,created_at DESC);
    CREATE TABLE IF NOT EXISTS global_maps_exports (
      id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workbook BYTEA NOT NULL, row_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS global_maps_exports_campaign_idx ON global_maps_exports(campaign_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS global_agent_events (
      id BIGSERIAL PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES global_lead_campaigns(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL, message TEXT NOT NULL, detail JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await store.pool.query(`
    DO $migration$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM global_lead_usage_migrations WHERE migration_key='seed_existing_leads_v1') THEN
        INSERT INTO global_lead_usage(user_id, lead_key, campaign_id, lead_id, usage_date)
        SELECT DISTINCT ON (c.user_id, keyed.lead_key)
          c.user_id, keyed.lead_key, l.campaign_id, l.id,
          ((l.created_at AT TIME ZONE 'UTC') + make_interval(mins => COALESCE(u.tz_offset_minutes,0)))::date
        FROM global_leads l
        JOIN global_lead_campaigns c ON c.id=l.campaign_id
        LEFT JOIN users u ON u.id=c.user_id
        CROSS JOIN LATERAL (
          SELECT CASE
            WHEN l.evidence->>'entityType'='individual_buyer_intent' THEN 'buyer:' || COALESCE(NULLIF(l.source_url,''), lower(l.country_code || ':' || l.business_name))
            WHEN NULLIF(l.website,'') IS NOT NULL THEN 'website:' || lower(regexp_replace(l.website, '^https?://(www\\.)?', '', 'i'))
            WHEN NULLIF(l.phone,'') IS NOT NULL THEN 'phone:' || regexp_replace(l.phone, '\\D', '', 'g')
            WHEN NULLIF(l.email,'') IS NOT NULL THEN 'email:' || lower(l.email)
            ELSE 'name:' || lower(l.country_code || ':' || l.business_name)
          END AS lead_key
        ) keyed
        WHERE (l.evidence->>'entityType'='business' AND l.evidence->>'validationStatus'='passed')
           OR (l.evidence->>'entityType'='individual_buyer_intent' AND l.score>=25)
        ORDER BY c.user_id, keyed.lead_key, l.created_at ASC
        ON CONFLICT(user_id, lead_key) DO NOTHING;
        INSERT INTO global_lead_usage_migrations(migration_key) VALUES('seed_existing_leads_v1')
        ON CONFLICT DO NOTHING;
      END IF;
    END $migration$;
  `);
}
async function event(campaignId, type, message, detail = {}) {
  await store.pool.query("INSERT INTO global_agent_events(campaign_id,event_type,message,detail) VALUES($1,$2,$3,$4)", [campaignId,type,message,JSON.stringify(detail)]);
}
function configuredAdminEmails() {
  return String(process.env.FLOWBOT_ADMIN_EMAILS||process.env.FLOWBOT_ADMIN_EMAIL||"")
    .split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
}
async function isAdminUserId(userId, db=store.pool) {
  const admins=configuredAdminEmails();
  if(!admins.length)return false;
  const result=await db.query("SELECT lower(email) AS email FROM users WHERE id=$1",[String(userId)]);
  return admins.includes(String(result.rows[0]?.email||"").trim().toLowerCase());
}
async function getLeadQuota(userId) {
  if(await isAdminUserId(userId)) {
    return {plan:"admin",used:0,limit:null,remaining:Number.MAX_SAFE_INTEGER,resetsDaily:false,unlimited:true};
  }
  await store.pool.query("INSERT INTO global_lead_credit_wallet(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",[String(userId)]);
  const result=await store.pool.query("SELECT balance,total_purchased,total_used FROM global_lead_credit_wallet WHERE user_id=$1",[String(userId)]);
  const wallet=result.rows[0]||{balance:0,total_purchased:0,total_used:0};
  return {plan:"prepaid",used:Number(wallet.total_used||0),limit:Number(wallet.total_purchased||0),remaining:Number(wallet.balance||0),resetsDaily:false,unlimited:false};
}
function leadIdentityKey({countryCode,businessName,website,email,phone,sourceUrl,evidence}) {
  if(evidence?.entityType==="individual_buyer_intent")return "buyer:"+(sourceUrl||("name:"+String(countryCode||"")+":"+String(businessName||"")));
  if (website) {
    try { return 'website:' + new URL(website).hostname.toLowerCase().replace(/^www\./,''); } catch {}
  }
  const digits=String(phone||'').replace(/\D/g,'');
  if(digits)return 'phone:'+digits;
  if(email)return 'email:'+String(email).trim().toLowerCase();
  return 'name:'+String(countryCode||'').toLowerCase()+':'+String(businessName||'').trim().toLowerCase().replace(/\s+/g,' ');
}
async function saveLeadWithinQuota(campaign, lead) {
  const client=await store.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[String(campaign.user_id)]);
    const isAdmin=await isAdminUserId(campaign.user_id,client);
    await client.query("INSERT INTO global_lead_credit_wallet(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",[String(campaign.user_id)]);
    const wr=await client.query("SELECT balance,total_purchased,total_used FROM global_lead_credit_wallet WHERE user_id=$1 FOR UPDATE",[String(campaign.user_id)]);
    const wallet=wr.rows[0]||{balance:0,total_purchased:0,total_used:0};
    const usageDate=new Date().toISOString().slice(0,10),leadKey=leadIdentityKey(lead);
    const prior=await client.query("SELECT 1 FROM global_lead_usage WHERE user_id=$1 AND lead_key=$2",[String(campaign.user_id),leadKey]);
    if(!isAdmin&&!prior.rowCount&&Number(wallet.balance)<=0){
      await client.query("COMMIT");
      return {saved:false,quotaReached:true,used:Number(wallet.total_used||0),limit:Number(wallet.total_purchased||0),remaining:0};
    }
    const inserted=await client.query(`
      INSERT INTO global_leads(id,campaign_id,country_code,business_name,website,email,phone,source_url,source_name,evidence,email_status,score)
      VALUES($1,$2,$3,$4,$5,$6,$12,$7,$8,$9,$10,$11)
      ON CONFLICT(campaign_id,country_code,business_name,website) DO UPDATE SET
        email=CASE WHEN global_leads.email='' THEN EXCLUDED.email ELSE global_leads.email END,
        phone=CASE WHEN global_leads.phone='' THEN EXCLUDED.phone ELSE global_leads.phone END,
        evidence=global_leads.evidence || EXCLUDED.evidence
      RETURNING id
    `,[id(),campaign.id,lead.countryCode,lead.businessName,lead.website,lead.email,lead.sourceUrl,lead.sourceName,JSON.stringify(lead.evidence),lead.emailStatus,lead.score,lead.phone]);
    const leadId=inserted.rows[0].id;
    const ledger=await client.query(`
      INSERT INTO global_lead_usage(user_id,lead_key,campaign_id,lead_id,usage_date)
      VALUES($1,$2,$3,$4,$5::date) ON CONFLICT(user_id,lead_key) DO NOTHING RETURNING lead_id
    `,[String(campaign.user_id),leadKey,campaign.id,leadId,usageDate]);
    const counted=ledger.rowCount===1;
    let balance=Number(wallet.balance||0),used=Number(wallet.total_used||0);
    if(counted){
      if(isAdmin) {
        used++;
      } else {
        const debit=await client.query(`
          UPDATE global_lead_credit_wallet SET balance=balance-1,total_used=total_used+1,updated_at=now()
          WHERE user_id=$1 AND balance>0 RETURNING balance,total_used
        `,[String(campaign.user_id)]);
        if(!debit.rowCount)throw new Error("Lead credits were exhausted while saving a lead.");
        balance=Number(debit.rows[0].balance);used=Number(debit.rows[0].total_used);
      }
    }
    await client.query("COMMIT");
    return {saved:true,counted,quotaReached:!isAdmin&&balance<=0,used,limit:isAdmin?null:Number(wallet.total_purchased||0),remaining:isAdmin?Number.MAX_SAFE_INTEGER:balance,unlimited:isAdmin};
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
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
  // Use FlowBot's shared Sarvam credential; provider/model are platform-managed.
  const key=String(process.env.SARVAM_API_KEY||"").trim();
  if(!key) return {mode:"rules-based-autonomy",reasoning:"SARVAM_API_KEY is not configured; deterministic country/SOP planning is active.",businessTypes:[],keywords:[],exclusions:[],countryQueries:{}};
  const input={sop,countries:countries.map(code=>({code,name:COUNTRY_NAMES[code]||code,knownOfficialSourceCandidates:(basePlan.countries.find(x=>x.code===code)?.selectedSources||[]).map(x=>({name:x.name,url:x.url,type:x.type}))})),output:{reasoningSummary:"short explanation of customer hypotheses",leadEntityType:"business|professional|individual|organization|mixed",targetAudiences:[{segment:"specific potential customer segment",whyNow:"why this segment may need the user service now",signals:["observable public signals"],sourceTypes:["official_registry","public_directory","professional_profile","community_post","business_website","job_or_education_announcement","marketplace"],searchQueriesByCountry:{"ISO2":["specific query"]},qualificationRules:["evidence needed"]}],sourceStrategies:[{sourceType:"...",sourceName:"...",sourceUrl:"known URL or empty",accessMethod:"official_api|open_dataset|public_page|search_reference|manual_review",permissionRequirement:"public_permitted|permission_required|manual_review",rationale:"why this source fits"}],businessTypes:["..."],keywords:["..."],exclusions:["..."],countryQueries:{"ISO2":["country-specific query"]},qualificationRules:["..."]},constraints:["Think from first principles about who would buy the user's product or service; do not assume the target is always a business.","Generate multiple non-obvious but evidence-based customer segments and explain why each may need the offer now.","Examples are inspiration, not fixed mappings: tuition may fit recent graduates or exam aspirants; CA services may fit newly registered startups or newly employed professionals for relevant services; a new clothing brand may fit newly opened boutiques and retailers.","Choose sources based on each audience and country, not a fixed registry list or Google-only strategy.","Never invent source URLs, people, contact details, or claim access that did not occur.","Only use permitted public information and authorized access; mark sources requiring permission and do not access them until approved.","Do not infer sensitive traits, private life events, or private financial details. Do not identify children or mine private school/admission records.","Collect personal contact details only when voluntarily published for contact or submitted with consent; never reverse-search identities or guess phone numbers/emails.","Respect local law, source terms, access controls, deletion requests and rate limits."]};
  const response=await fetch("https://api.sarvam.ai/v2/chat/completions",{method:"POST",headers:{"api-subscription-key":key,"Content-Type":"application/json"},body:JSON.stringify({model:"glm5.3-flash",temperature:0.2,max_tokens:4096,messages:[{role:"system",content:"You are FlowBot's autonomous global research planner. Analyze the SOP and independently design country-specific source and search strategies. Return strict JSON only."},{role:"user",content:JSON.stringify(input)}]}),signal:AbortSignal.timeout(45000)});
  if(!response.ok)throw new Error("Agent reasoning provider returned HTTP "+response.status);
  const data=await response.json(),raw=String(data.choices?.[0]?.message?.content||""),match=raw.match(/\{[\s\S]*\}/);
  if(!match)throw new Error("Agent reasoning model returned invalid JSON.");
  return {mode:"llm-autonomous",...JSON.parse(match[0])};
}
function countrySearchLocale(code){return ({ID:"id",IN:"in",US:"us",GB:"uk",CA:"ca",AU:"au",DE:"de",FR:"fr",SG:"sg",NZ:"nz",ZA:"za",BR:"br",AE:"ae",JP:"jp"})[code]||String(code||"us").toLowerCase();}
function looksOfficialPortal(item){
  try{const u=new URL(item.link),host=u.hostname.toLowerCase().replace(/^www\./,""),t=(String(item.title||"")+" "+String(item.snippet||"")).toLowerCase();
    return /(^|\.)gov(\.|$)|\.gouv\.|\.govt\.|\.go\.[a-z]{2,}$|(^|\.)europa\.eu$/i.test(host)&&/registr|company|business|enterprise|supplier|procurement|government|official|license|licen[cs]e|small business|msme/i.test(t);
  }catch{return false;}
}
async function buildAgentPlan(countries,sop,config){
  const plan=buildPlan(countries,sop,config);let brain;
  try{brain=await thinkIndependently(sop,countries,plan);}catch(error){brain={mode:"rules-based-fallback",reasoning:"LLM planning unavailable; deterministic planning retained.",warning:error.message};}
  plan.agentBrain=brain;plan.reasoningSummary=brain.reasoningSummary||brain.reasoning||"Generated customer hypotheses and matched them to country-specific discovery sources.";
  plan.leadEntityType=brain.leadEntityType||"mixed";
  plan.targetAudiences=Array.isArray(brain.targetAudiences)?brain.targetAudiences.slice(0,12):[];
  plan.sourceStrategies=Array.isArray(brain.sourceStrategies)?brain.sourceStrategies.slice(0,30):[];
  plan.businessTypes=Array.isArray(brain.businessTypes)?brain.businessTypes:[];plan.qualificationRules=Array.isArray(brain.qualificationRules)?brain.qualificationRules:[];
  plan.countries=plan.countries.map(country=>{const audienceQueries=plan.targetAudiences.flatMap(a=>Array.isArray(a.searchQueriesByCountry?.[country.code])?a.searchQueriesByCountry[country.code]:[]);const queries=[...(Array.isArray(brain.countryQueries?.[country.code])?brain.countryQueries[country.code]:[]),...audienceQueries];return {...country,searchQueries:[...new Set(queries.map(norm).filter(Boolean))].slice(0,18),keywords:Array.isArray(brain.keywords)?brain.keywords.slice(0,15):[]};});
  if(process.env.SERPER_API_KEY)for(const country of plan.countries){try{
    const found=(await serper(`official government company register MSME small business supplier procurement portal ${country.name}`,countrySearchLocale(country.code))).filter(looksOfficialPortal).slice(0,5);
    for(const item of found){const u=new URL(item.link),candidate={name:norm(item.title)||u.hostname,url:u.origin,type:"discovered_government_portal",reason:"Discovered through a country-specific official-source search; ownership and terms still require validation."};if(!country.selectedSources.some(s=>s.url===candidate.url))country.selectedSources.push(candidate);}
  }catch(error){country.sourceResearchWarning=error.message.slice(0,180);}}
  return plan;
}
function privateHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(host);
}
// Serper discovers candidates. Direct HTTP is cheapest; Bright Data is reserved for blocked pages by default.
const brightDataPageCache = new Map();
let brightDataActiveRequests = 0;
const brightDataWaiters = [];
const BRIGHTDATA_CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.BRIGHTDATA_MAX_CONCURRENT) || 3));
const PAGE_CACHE_TTL_MS = 5 * 60 * 1000;
const PAGE_CACHE_MAX_ENTRIES = Math.max(20, Math.min(500, Number(process.env.LEAD_PAGE_CACHE_ENTRIES) || 100));
async function withBrightDataSlot(task) {
  if (brightDataActiveRequests >= BRIGHTDATA_CONCURRENCY) {
    await new Promise(resolve => brightDataWaiters.push(resolve));
  } else {
    brightDataActiveRequests++;
  }
  try { return await task(); }
  finally {
    const next = brightDataWaiters.shift();
    if (next) next();
    else brightDataActiveRequests--;
  }
}
async function fetchLeadPage(url, countryCode) {
  let target;
  try { target = new URL(url); } catch { return {html:"",provider:"unavailable",error:"invalid_url"}; }
  if (!["http:","https:"].includes(target.protocol) || privateHost(target.hostname) || target.username || target.password) {
    return {html:"",provider:"unavailable",error:"unsafe_url"};
  }
  const cacheKey = target.href + "|" + String(countryCode || "").toUpperCase();
  const cached = brightDataPageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;
  if (cached) brightDataPageCache.delete(cacheKey);
  const pending = (async () => {
    const apiKey = process.env.BRIGHTDATA_API_KEY;
    const zone = process.env.BRIGHTDATA_UNLOCKER_ZONE;
    const alwaysUseBrightData = String(process.env.BRIGHTDATA_MODE || "on_demand").toLowerCase() === "always";
    let direct = null;
    if (!alwaysUseBrightData) {
      direct = await fetchDirectLeadPage(target);
      if (direct.html) return {...direct,provider:"direct",error:""};
    }
    if (apiKey && zone) {
      try {
        const response = await withBrightDataSlot(() => fetch("https://ub.api.brightdata.com/request", {
          method:"POST",
          headers:{"Authorization":"Bearer " + apiKey,"Content-Type":"application/json"},
          body:JSON.stringify({zone,url:target.href,format:"raw",...(countryCode ? {country:String(countryCode).toLowerCase()} : {})}),
          signal:AbortSignal.timeout(Math.max(10000,Math.min(45000,Number(process.env.BRIGHTDATA_TIMEOUT_MS)||30000)))
        }));
        if (!response.ok) throw new Error("Bright Data returned HTTP " + response.status);
        const html = (await response.text()).slice(0,700000);
        if (!html || !/<html|<!doctype html|<body/i.test(html)) throw new Error("Bright Data returned no usable HTML");
        return {html,provider:"brightdata_web_unlocker",error:""};
      } catch (error) {
        const fallback = direct || await fetchDirectLeadPage(target);
        return {...fallback,provider:fallback.html?"direct_fallback":"unavailable",brightDataError:String(error.message||error).slice(0,180)};
      }
    }
    const fallback = direct || await fetchDirectLeadPage(target);
    return {...fallback,provider:fallback.html?"direct":"unavailable",error:apiKey && !zone?"BRIGHTDATA_UNLOCKER_ZONE is not configured":fallback.error||""};
  })();
  brightDataPageCache.set(cacheKey,{promise:pending,expiresAt:Date.now()+PAGE_CACHE_TTL_MS});
  if (brightDataPageCache.size > PAGE_CACHE_MAX_ENTRIES) brightDataPageCache.delete(brightDataPageCache.keys().next().value);
  pending.catch(() => {
    const current=brightDataPageCache.get(cacheKey);
    if(current?.promise===pending)brightDataPageCache.delete(cacheKey);
  });
  return pending;
}
async function fetchDirectLeadPage(target) {
  try {
    const response = await fetch(target.href,{redirect:"manual",signal:AbortSignal.timeout(9000),headers:{"User-Agent":"FlowBotPublicResearch/1.0 (+https://flochatbot.com)"}});
    if (!response.ok || !/^text\/html/i.test(response.headers.get("content-type") || "")) return {html:"",provider:"unavailable",error:"direct_fetch_http_" + response.status};
    return {html:(await response.text()).slice(0,700000),provider:"direct",error:""};
  } catch (error) { return {html:"",provider:"unavailable",error:String(error.message||error).slice(0,180)}; }
}
function isGoogleMapsUrl(url) {
  try {
    const u=new URL(url),host=u.hostname.toLowerCase().replace(/^www\./,"");
    return host==="maps.app.goo.gl" || (host==="goo.gl" && /^\/maps(?:\/|$)/i.test(u.pathname)) ||
      ((/^maps\.google\.[a-z.]+$/i.test(host) || /^google\.[a-z.]+$/i.test(host)) && /\/maps(?:\/|$)/i.test(u.pathname));
  } catch { return false; }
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
function googleSearchUrl(query) {
  return "https://www.google.com/search?q=" + encodeURIComponent(String(query || "").trim());
}
function isLikelyDirectoryHost(host) {
  return /(^|\.)((yelp|tripadvisor|yellowpages|foursquare|justdial|sulekha|indiamart|tradeindia|mapquest|hotfrog|cylex|opendi|zomato|swiggy|ubereats|doordash)\.)/i.test(host) ||
    /(^|\.)(directory|businesslist|chamberofcommerce)\./i.test(host);
}
function extractSearchContacts(items) {
  const joined=(items||[]).map(x=>[x.title,x.snippet].filter(Boolean).join(" — ")).join(" | ").slice(0,12000);
  const emails=[...new Set((joined.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).map(x=>x.toLowerCase()))].slice(0,5);
  const phones=[...new Set((joined.match(/(?:\+?\d[\d().\s-]{6,}\d)/g)||[]).map(x=>x.trim().replace(/[.()\s-]/g,"")).filter(x=>/^\+?\d{7,15}$/.test(x)))].slice(0,5);
  const addresses=[...new Set((items||[]).map(x=>String(x.snippet||"")).filter(t=>/\b(address|located at|location|street|road|avenue|boulevard|postcode|postal code|zip code|alamat|jalan|jl\.?)\b|kecamatan|kelurahan|provinsi|kode pos/i.test(t)).map(t=>t.slice(0,500)))].slice(0,5);
  return {emails,phones,addresses};
}
async function enrichBusinessFromSearch(name,country,locale) {
  const query='"'+String(name||"").replace(/["\\\\]/g," ").trim()+'" "'+String(country||"").trim()+'" (email OR phone OR address OR contact)';
  const searchUrl=googleSearchUrl(String(name||"")+" "+String(country||""));
  const results=await serper(query,locale);
  return {searchUrl,query,contacts:extractSearchContacts(results),sources:results.slice(0,5).map(x=>({title:norm(x.title),url:String(x.link||""),snippet:String(x.snippet||"").slice(0,700)})).filter(x=>/^https?:\/\//i.test(x.url))};
}
function extractDecisionMakerCandidates(items, companyName) {
  const roles = [
    "Managing Director", "Chief Executive Officer", "Chief Operating Officer",
    "Chief Technology Officer", "Chief Financial Officer", "Operations Manager",
    "General Manager", "Managing Partner", "Co-Founder", "Founder", "Owner",
    "President", "Director", "CEO", "COO", "CTO", "CFO", "Partner"
  ];
  const rolePattern = new RegExp("\\b(" + roles.sort((a,b)=>b.length-a.length).join("|") + ")\\b", "gi");
  const namePattern = "[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'.-]{1,}(?:\\s+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'.-]{1,}){1,3}";
  const companyTokens = new Set(String(companyName||"").toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>2));
  const found = new Map();
  for (const item of (items||[]).slice(0,10)) {
    const title = norm(item.title), snippet = String(item.snippet||"").slice(0,1200);
    const text = [title,snippet].filter(Boolean).join(" — ");
    rolePattern.lastIndex = 0;
    let roleMatch;
    while ((roleMatch = rolePattern.exec(text))) {
      const role = roleMatch[1];
      const before = text.slice(Math.max(0,roleMatch.index-100),roleMatch.index);
      const after = text.slice(roleMatch.index+roleMatch[0].length,roleMatch.index+roleMatch[0].length+100);
      const beforeMatch = before.match(new RegExp("(" + namePattern + ")\\s*(?:[,|:–—-]\\s*)?$"));
      const afterMatch = after.match(new RegExp("^\\s*(?:is\\s+)?(?:[,|:–—-]\\s*)?(" + namePattern + ")(?=\\s+(?:at|of|for)\\b|[,|.;]|$)"));
      const candidate = (beforeMatch?.[1] || afterMatch?.[1] || "").trim();
      if (!candidate || candidate.length>90) continue;
      const tokens = candidate.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      if (tokens.some(token=>companyTokens.has(token))) continue;
      if (/^(the|our|their|company|business|group|team|board)$/i.test(candidate)) continue;
      const key = candidate.toLowerCase();
      if (!found.has(key)) {
        const emails=[...new Set((snippet.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi)||[]).map(value=>value.toLowerCase()))];
        const phones=[...new Set((snippet.match(/(?:\\+?\\d[\\d().\\s-]{6,}\\d)/g)||[]).map(value=>value.trim().replace(/[.()\\s-]/g,"")).filter(value=>/^\\+?\\d{7,15}$/.test(value)))];
        found.set(key,{
          name:candidate, title:role, sourceUrl:String(item.link||""),
          sourceTitle:title, evidence:snippet.slice(0,500),
          publicEmail:emails.length===1?emails[0]:"",
          publicPhone:phones.length===1?phones[0]:""
        });
      }
    }
  }
  return [...found.values()].slice(0,8);
}
async function discoverDecisionMakersFromSearch(name,country,locale) {
  const cleanName=String(name||"").replace(/["\\\\]/g," ").trim().slice(0,140);
  const query='"'+cleanName+'" "'+String(country||"").trim()+'" (director OR founder OR owner OR CEO OR "managing director" OR "general manager" OR "operations manager") (public email OR business phone OR contact)';
  const results=await serper(query,locale);
  return {
    query,
    decisionMakers:extractDecisionMakerCandidates(results,name),
    sources:results.slice(0,8).map(x=>({title:norm(x.title),url:String(x.link||""),snippet:String(x.snippet||"").slice(0,500)})).filter(x=>/^https?:\/\//i.test(x.url))
  };
}
// --- Stage 3: free public company-registry lookup (official, legally-filed officer names) ---
// UK Companies House is genuinely free (free API key signup, no paid tier) and is called
// directly over HTTP — it does not consume Serper credits, so this stage adds zero marginal cost.
// OpenCorporates was evaluated too but its officer-data API requires a paid plan, so it is not used here.
async function companiesHouseOfficers(companyName) {
  const key = process.env.COMPANIES_HOUSE_API_KEY;
  if (!key) return [];
  try {
    const auth = "Basic " + Buffer.from(key + ":").toString("base64");
    const searchRes = await fetch("https://api.company-information.service.gov.uk/search/companies?q=" + encodeURIComponent(companyName) + "&items_per_page=3",
      {headers:{Authorization:auth},signal:AbortSignal.timeout(8000)});
    if (!searchRes.ok) return [];
    const company = ((await searchRes.json()).items || [])[0];
    const companyNumber = company?.company_number;
    if (!companyNumber) return [];
    const officersRes = await fetch("https://api.company-information.service.gov.uk/company/" + encodeURIComponent(companyNumber) + "/officers",
      {headers:{Authorization:auth},signal:AbortSignal.timeout(8000)});
    if (!officersRes.ok) return [];
    const companyUrl = "https://find-and-update.company-information.service.gov.uk/company/" + companyNumber;
    return ((await officersRes.json()).items || [])
      .filter(o => !o.resigned_on && o.name)
      .slice(0,8)
      .map(o => ({
        name: norm(o.name).replace(/,\s*$/,""),
        title: norm(o.officer_role || "Director").replace(/-/g," ").replace(/\b\w/g,c=>c.toUpperCase()),
        source: "registry", registryName: "UK Companies House",
        sourceUrl: companyUrl, sourceTitle: "UK Companies House — " + (company.title || companyName),
        evidence: "Officially registered " + (o.officer_role || "officer") + (o.appointed_on ? (" since " + o.appointed_on) : "") + ".",
        publicEmail: "", publicPhone: ""
      }));
  } catch { return []; }
}
async function discoverDecisionMakersFromRegistry(name, countryCode) {
  if (countryCode !== "GB") return [];
  const officers = await companiesHouseOfficers(name);
  const byKey = new Map();
  for (const o of officers) byKey.set(o.name.toLowerCase(), o);
  return [...byKey.values()];
}
// --- Stage 4: cross-source consensus — merge candidates from search snippets + registries and score confidence ---
function normalizePersonName(name) {
  return String(name || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g,"")
    .replace(/[^a-z\s]/g," ").replace(/\s+/g," ").trim();
}
function personNameTokens(name) { return normalizePersonName(name).split(" ").filter(Boolean); }
function samePerson(nameA, nameB) {
  const a = personNameTokens(nameA), b = personNameTokens(nameB);
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  if (a[a.length-1] !== b[b.length-1]) return false; // surname must match
  const aGiven = a.slice(0,-1), bGiven = b.slice(0,-1);
  if (!aGiven.length || !bGiven.length) return aGiven.length === bGiven.length; // both bare surname, else too ambiguous
  const [a0,b0] = [aGiven[0], bGiven[0]];
  return a0 === b0 || (a0.length === 1 && b0[0] === a0) || (b0.length === 1 && a0[0] === b0);
}
// Evidence-based only: attaches a personal email ALREADY found on the business's own public pages —
// never invents an address. Keeps the existing "no guessed contacts" policy intact.
function matchEmailToPerson(personName, emails) {
  const tokens = personNameTokens(personName);
  if (tokens.length < 2) return "";
  const first = tokens[0], last = tokens[tokens.length-1];
  for (const email of emails || []) {
    const localPart = String(email).split("@")[0].toLowerCase();
    if (localPart.includes(first) && localPart.includes(last)) return email;
    if (localPart.includes(first[0] + last) || localPart.includes(first + last[0])) return email;
  }
  return "";
}
// Same evidence-based rule as matchEmailToPerson: only matches a LinkedIn/Instagram link that was
// ALREADY found on the business's own public pages — never a new paid search per lead.
function matchSocialToPerson(personName, socials) {
  const tokens = personNameTokens(personName);
  if (tokens.length < 2) return "";
  const first = tokens[0], last = tokens[tokens.length-1];
  for (const url of socials || []) {
    if (!/linkedin\.com|instagram\.com/i.test(String(url))) continue;
    const path = String(url).toLowerCase().replace(/[^a-z0-9]+/g," ");
    if (path.includes(first) && path.includes(last)) return url;
  }
  return "";
}
const DECISION_MAKER_SOURCE_WEIGHTS = { registry: 3, generic_search: 1 };
function mergeDecisionMakerSources(sourceLists, knownEmails, knownSocials) {
  const merged = [];
  for (const {source, candidates} of sourceLists) {
    for (const cand of (candidates || [])) {
      if (!cand?.name) continue;
      let entry = merged.find(m => samePerson(m.name, cand.name));
      if (!entry) {
        entry = {name:cand.name,title:"",publicEmail:"",publicPhone:"",confidenceScore:0,sourcesSeen:new Set(),corroboratingSources:[]};
        merged.push(entry);
      }
      if (!entry.sourcesSeen.has(source)) {
        entry.sourcesSeen.add(source);
        entry.confidenceScore += DECISION_MAKER_SOURCE_WEIGHTS[source] || 1;
      }
      entry.corroboratingSources.push({source,registryName:cand.registryName||"",sourceUrl:cand.sourceUrl||"",evidence:cand.evidence||""});
      if (cand.title && (!entry.title || source === "registry")) entry.title = cand.title;
      if (!entry.publicEmail && cand.publicEmail) entry.publicEmail = cand.publicEmail;
      if (!entry.publicPhone && cand.publicPhone) entry.publicPhone = cand.publicPhone;
    }
  }
  for (const entry of merged) {
    if (!entry.publicEmail) {
      const found = matchEmailToPerson(entry.name, knownEmails);
      if (found) { entry.publicEmail = found; entry.emailEvidence = "matched to a personal address already published on the business's own website"; }
    }
    entry.socialProfile = matchSocialToPerson(entry.name, knownSocials);
  }
  return merged
    .map(entry => ({
      name: entry.name, title: entry.title, publicEmail: entry.publicEmail, publicPhone: entry.publicPhone,
      emailEvidence: entry.emailEvidence || "",
      socialProfile: entry.socialProfile || "",
      confidenceScore: entry.confidenceScore,
      confidenceLabel: entry.confidenceScore >= 4 ? "verified" : entry.confidenceScore >= 2 ? "likely" : "unconfirmed",
      sources: [...entry.sourcesSeen],
      corroboratingSources: entry.corroboratingSources.slice(0,4)
    }))
    .sort((a,b) => b.confidenceScore - a.confidenceScore)
    .slice(0,8);
}
function scanHtmlForContacts(html, host) {
  const foundEmails = html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  const emails=[...new Set(foundEmails.map(x=>x.toLowerCase()).filter(x=>! /\.(png|jpe?g|gif|svg|webp)$/i.test(x) && x.length < 255 && x.split("@")[1] !== "example.com"))]
    .filter(email => email.split("@")[1] === host || email.split("@")[1].endsWith("." + host)).slice(0,8);
  const phones=[...new Set([...html.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)].map(m=>decodeURIComponent(m[1]).replace(/[^+\d]/g,"")).filter(x=>/^\+?\d{7,15}$/.test(x)))].slice(0,5);
  const socials=[...new Set([...html.matchAll(/href\s*=\s*["'](https?:\/\/[^"'\s]+)["']/gi)].map(m=>m[1]).filter(link=>/(linkedin\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|youtube\.com|tiktok\.com)/i.test(link) && !/(sharer\.php|sharing\/share-offsite|intent\/tweet|cws\/share|favicon|\/s\/desktop\/)/i.test(link)))].slice(0,8);
  return {emails,phones,socials};
}
// A business's leadership/contact details are usually on a dedicated subpage, not the homepage.
// Follow the single most likely link (About/Team/Leadership/Contact) on the same domain —
// one bounded extra fetch, reusing the existing direct-first/Bright-Data-fallback cache, so this
// adds no new paid API cost, only a little more page-fetch time (covered by the task time budget).
function findAboutOrTeamLink(html, origin) {
  const links = [...html.matchAll(/href\s*=\s*["']([^"'#]+)["'][^>]*>([^<]{0,80})/gi)];
  const scored = links.map(([,href,text]) => {
    const lower = (href + " " + text).toLowerCase();
    if (/\b(about|team|leadership|management|our-story|who-we-are|contact)\b/.test(lower)) {
      try {
        const resolved = new URL(href, origin);
        if (resolved.origin !== origin) return null;
        const rank = /team|leadership|management/.test(lower) ? 2 : /about|our-story|who-we-are/.test(lower) ? 1 : 0;
        return {url: resolved.href, rank};
      } catch { return null; }
    }
    return null;
  }).filter(Boolean);
  scored.sort((a,b) => b.rank - a.rank);
  return scored[0]?.url || "";
}
async function extractPublicContacts(url, countryCode) {
  try {
    const u = new URL(url);
    if (!["http:","https:"].includes(u.protocol) || privateHost(u.hostname) || u.username || u.password) return {emails:[],phones:[],socials:[],provider:"unavailable"};
    const page = await fetchLeadPage(u.href,countryCode);
    if (!page.html) return {emails:[],phones:[],socials:[],provider:page.provider,error:page.error||page.brightDataError||""};
    const host = u.hostname.toLowerCase().replace(/^www\./,"");
    let combined = scanHtmlForContacts(page.html, host);
    const subpageUrl = findAboutOrTeamLink(page.html, u.origin);
    if (subpageUrl) {
      try {
        const subpage = await fetchLeadPage(subpageUrl, countryCode);
        if (subpage.html) {
          const extra = scanHtmlForContacts(subpage.html, host);
          combined = {
            emails: [...new Set([...combined.emails, ...extra.emails])].slice(0,8),
            phones: [...new Set([...combined.phones, ...extra.phones])].slice(0,5),
            socials: [...new Set([...combined.socials, ...extra.socials])].slice(0,8),
          };
        }
      } catch { /* subpage fetch is best-effort; homepage data still stands */ }
    }
    return {...combined,provider:page.provider,error:page.brightDataError||page.error||""};
  } catch { return {emails:[],phones:[],socials:[],provider:"unavailable"}; }
}
const DEFAULT_SMALL_BUSINESS_TYPES = [
  "restaurants", "cafes", "bakeries", "salons", "barbershops", "gyms",
  "dental clinics", "medical clinics", "travel agencies", "hotels",
  "retail shops", "grocery stores", "auto repair shops", "plumbers",
  "electricians", "cleaning services", "accounting firms", "real estate agencies"
];
const INDONESIA_PRIORITY_CITIES = ["Jakarta","Surabaya","Bandung","Medan","Semarang","Yogyakarta","Denpasar","Makassar","Malang","Tangerang","Bekasi","Bogor","Depok","Palembang","Batam"];
const INDONESIA_PROVINCES = ["Aceh","Sumatera Utara","Sumatera Barat","Riau","Kepulauan Riau","Jambi","Sumatera Selatan","Kepulauan Bangka Belitung","Bengkulu","Lampung","DKI Jakarta","Banten","Jawa Barat","Jawa Tengah","DI Yogyakarta","Jawa Timur","Bali","Nusa Tenggara Barat","Nusa Tenggara Timur","Kalimantan Barat","Kalimantan Tengah","Kalimantan Selatan","Kalimantan Timur","Kalimantan Utara","Sulawesi Utara","Gorontalo","Sulawesi Tengah","Sulawesi Barat","Sulawesi Selatan","Sulawesi Tenggara","Maluku","Maluku Utara","Papua Barat","Papua Barat Daya","Papua","Papua Tengah","Papua Pegunungan","Papua Selatan"];
function businessDiscoveryQueries(sop, country, plan) {
  if (country.code === "ID") {
    const categories = ["klinik gigi dental clinic","klinik kesehatan fisioterapi medical clinic","salon kecantikan barbershop beauty salon","restoran rumah makan cafe bakery catering","bengkel mobil motor service AC repair","jasa plumbing listrik cleaning pest control","gym fitness yoga tempat les kursus","agen travel rental mobil tour operator"];
    const cityTasks = INDONESIA_PRIORITY_CITIES.flatMap(city => categories.map(category => ({
      query: "\"" + category + "\" \"" + city + "\" Indonesia (kontak OR WhatsApp OR telepon OR alamat OR booking) -software -aplikasi -app -template -lowongan -jobs -blog -news",
      businessType: category, location: city, audience: "Indonesia priority-city SMB discovery",
      audienceReason: "Find actual local businesses in a priority city from the Indonesia SOP.",
      sourceTypes: ["business_website","public_business_directory"]
    })));
    const provinceTasks = INDONESIA_PROVINCES.map(province => ({
      query: "(klinik OR salon OR restoran OR bengkel OR \"jasa service\" OR gym OR travel) \"" + province + "\" Indonesia (kontak OR WhatsApp OR telepon OR alamat) -software -aplikasi -lowongan -jobs -blog -news",
      businessType: "", location: province, audience: "Indonesia province-wide SMB expansion",
      audienceReason: "Expand beyond the 15 priority cities to other cities and districts across every Indonesian province.",
      sourceTypes: ["business_website","public_business_directory"]
    }));
    return [...cityTasks,...provinceTasks];
  }
  const text=String(sop||"").toLowerCase();
  const explicit=DEFAULT_SMALL_BUSINESS_TYPES.filter(type=>type.split(/\s+/).some(word=>word.length>3&&text.includes(word.replace(/s$/,""))));
  const planned=(Array.isArray(plan.businessTypes)?plan.businessTypes:[]).map(x=>norm(x).toLowerCase()).filter(x=>x&&x.length<50);
  const broad=/small businesses|small business|local businesses|all industries|worldwide|globally/i.test(text);
  const types=[...new Set([...(broad?DEFAULT_SMALL_BUSINESS_TYPES:explicit),...planned,...(!broad&&!explicit.length&&!planned.length?DEFAULT_SMALL_BUSINESS_TYPES:[])])].slice(0,18);
  return types.map(type=>({query:"\""+type+"\" \""+country.name+"\" (contact OR website OR address OR booking OR menu) -blog -news -guide -research -report -template -course -jobs -careers",businessType:type,audience:"Actual small business discovery",audienceReason:"Find individual operating businesses and their official business pages.",sourceTypes:["business_website","public_business_directory"]}));
}
function isNonBusinessResource(item, url) {
  const title = String(item.title || "").toLowerCase();
  const snippet = String(item.snippet || "").toLowerCase();
  const path = String(url.pathname || "").toLowerCase();
  const host = String(url.hostname || "").toLowerCase().replace(/^www\./, "");
  if (/how to|what is|guide|tips|template|sop|research|study|report|whitepaper|webinar|course|podcast|press release|small business.*(adopt|ai|trend|strategy)|\b(blog|news|article)\b/.test(title)) return true;
  if (/\b(software|application|mobile app|billing app|pos system|crm|saas|download)\b/.test(title)) return true;
  if (/\/(blog|news|research|resources?|guides?|articles?|press|insights)\//.test(path)) return true;
  if (/youtube\.com$|youtu\.be$|facebook\.com$|linkedin\.com$|instagram\.com$|tiktok\.com$|x\.com$|twitter\.com$/.test(host)) return true;
  if (/(^|\.)(apps\.apple\.com|play\.google\.com|capterra\.com|g2\.com|producthunt\.com|getapp\.com|softwareadvice\.com|google\.com|google\.co\.id|bing\.com)$/.test(host)) return true;
  if (/sharer\.php|sharing\/share-offsite|intent\/tweet|cws\/share|favicon|\/s\/desktop\//i.test(url.href)) return true;
  if (/research|university|\.edu$|\.ac\./.test(host) && !/restaurant|cafe|salon|shop|clinic|hotel|gym/.test(title + " " + snippet)) return true;
  return false;
}
function isBusinessPageEvidence(item, pageEvidence, businessType, location) {
  const title=String(item.title||"").toLowerCase();
  const text=(title+" "+String(item.snippet||"")+" "+String(pageEvidence||"")).toLowerCase();
  if(!text.trim())return false;
  if(/how to|what is|guide|template|research paper|case study|market report|industry report|webinar|course|whitepaper|\b(software|mobile app|billing app|pos system|pos|billing|app|application|platform|crm|saas)\b/.test(title))return false;
  const operational=/opening hours|business hours|contact us|call us|visit us|our location|find us|book (now|an appointment|a table)|make a reservation|menu|order online|our services|our products|shop now|directions|\btel:|\baddress\b|\bphone\b|\bappointments?\b|\breservations?\b|hubungi|kontak|telepon|alamat|reservasi|pesan sekarang|jadwalkan|layanan|jam operasional|lokasi|whatsapp/;
  const category=String(businessType||"").toLowerCase().replace(/s$/,"");
  const categoryWords=category.split(/\s+/).filter(x=>x.length>3);
  const categoryMatch=categoryWords.length?categoryWords.some(word=>text.includes(word)):/restaurant|cafe|bakery|salon|barber|gym|clinic|dentist|hotel|shop|store|agency|plumb|electric|clean|repair|account|studio|boutique|business|klinik|dokter|fisioterapi|rumah makan|restoran|bengkel|jasa|toko|kecantikan|wisata|travel|kursus|les/.test(text);
  const place=String(location||"").toLowerCase().trim();
  const locationMatch=!place||text.includes(place)||/\bindonesia\b/.test(text);
  return categoryMatch&&operational.test(text)&&locationMatch;
}
function isBuyerIntentCampaign(sop) {
  return /\b(flat|flats|apartment|apartments|2bhk|3bhk|property|properties|home buyer|house buyer|buy a home|buying a home|purchase a flat|real estate buyer)\b/i.test(String(sop||""));
}
function buyerIntentQueries(sop, country) {
  const location=(String(sop||"").match(/\b(?:in|near|around)\s+([a-z][a-z\s,-]{2,60})/i)||[])[1]?.trim().replace(/[.,]+$/,"")||"";
  const place=location||country.name||"India";
  return [
    {query:`("looking to buy" OR "want to buy" OR "need a flat") (flat OR apartment OR 2BHK OR 3BHK) "${place}"`,audience:"Explicit property buyer",audienceReason:"Search for first-person, explicit buying requirements in the requested locality.",sourceTypes:["public_classified","community_post"]},
    {query:`site:reddit.com/r/hyderabad "${place}" (flat OR apartment OR 2BHK) (buy OR buying OR looking)`,audience:"Community buyer discussion",audienceReason:"Public community discussions may contain volunteered purchase requirements.",sourceTypes:["community_post"]},
    {query:`"${place}" "buyer requirement" OR "property wanted" flat`,audience:"Property wanted advertisements",audienceReason:"Find public wanted ads rather than seller inventory.",sourceTypes:["public_classified"]},
    {query:`"${place}" "looking for a 2BHK" OR "looking for a 3BHK" buy`,audience:"Specific BHK requirement",audienceReason:"Find posts with concrete home requirements.",sourceTypes:["community_post","public_classified"]},
    {query:`site:quikr.com "${place}" (wanted OR buyer OR requirement) flat`,audience:"Classified buyer requirement",audienceReason:"Search publicly indexed wanted advertisements.",sourceTypes:["public_classified"]},
    {query:`"${place}" "flat for purchase" budget OR "want to purchase"`,audience:"Budget-qualified buyer",audienceReason:"Find explicit budget and purchase-intent signals.",sourceTypes:["community_post","public_classified"]}
  ];
}
async function readPublicPageEvidence(url, countryCode) {
  try {
    const u=new URL(url);
    if(!["http:","https:"].includes(u.protocol)||privateHost(u.hostname)||u.username||u.password)return "";
    const page=await fetchLeadPage(u.href,countryCode);
    if(!page.html)return "";
    const html=page.html.slice(0,500000);
    return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi," ").replace(/<[^>]+>/g," ")
      .replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
      .replace(/\s+/g," ").trim().slice(0,6000);
  } catch { return ""; }
}
function scoreBuyerIntent(text) {
  const s=String(text||"").toLowerCase();
  const signals=[
    [/looking to buy|want to buy|willing to buy|planning to buy|need to buy|searching for.*(flat|house|home|property)/,30],
    [/looking for.*(flat|apartment|2bhk|3bhk|house|home)|need.*(flat|apartment|2bhk|3bhk)/,25],
    [/buyer requirement|property wanted|flat wanted|want to purchase|purchase a flat|buy a flat/,25],
    [/\b(budget|\d+\s*(lakh|lac|cr|crore))\b/,12],
    [/\b(lb nagar|hyderabad|2bhk|3bhk|gated community|ready to move)\b/,10],
    [/for sale|owner selling|rent|rental|broker|agent|advertisement|property listing/, -20]
  ];
  return Math.max(0,Math.min(100,signals.reduce((score,[pattern,weight])=>score+(pattern.test(s)?weight:0),0)));
}
function campaignTasks(campaign, plan) {
  const tasks=[];
  const buyerMode=isBuyerIntentCampaign(campaign.sop);
  for(const country of plan.countries||[]){
    const audienceTasks=(plan.targetAudiences||[]).flatMap(a=>(Array.isArray(a.searchQueriesByCountry?.[country.code])?a.searchQueriesByCountry[country.code]:[]).map(query=>({query,audience:a.segment,audienceReason:a.whyNow,qualificationRules:a.qualificationRules||[],sourceTypes:a.sourceTypes||[]})));
    const plannedQueries=(Array.isArray(country.searchQueries)?country.searchQueries:[]).map(query=>({query,audience:"SOP-wide discovery",audienceReason:"Agent-generated country research query",qualificationRules:plan.qualificationRules||[],sourceTypes:[]}));
    const targetedQueries=buyerMode&&country.code==="IN"?buyerIntentQueries(campaign.sop,country):[];
    const businessQueries=buyerMode?[]:businessDiscoveryQueries(campaign.sop,country,plan);
    const tasksForCountry=[...targetedQueries,...businessQueries,...audienceTasks,...plannedQueries];
    if(!tasksForCountry.length)tasksForCountry.push({query:businessSearchQuery(campaign.sop,country.name),audience:"Fallback discovery",audienceReason:"No audience-specific query was returned by the planner.",qualificationRules:plan.qualificationRules||[],sourceTypes:[]});
    const seen=new Set();
    for(const item of tasksForCountry){const query=norm(item.query);if(!query||seen.has(query))continue;seen.add(query);tasks.push({countryCode:country.code,countryName:country.name,query,locale:countrySearchLocale(country.code),audience:item.audience,audienceReason:item.audienceReason,qualificationRules:item.qualificationRules,sourceTypes:item.sourceTypes,businessType:item.businessType||"",buyerIntent:buyerMode});}
  }
  return tasks.slice(0,180);
}
async function autoQueueOneDraft() {
  if (!process.env.SERPER_API_KEY) return {queued:false,reason:"missing_serper_api_key"};
  const claimed = await store.pool.query(`UPDATE global_lead_campaigns
    SET status='planning',updated_at=now()
    WHERE id=(SELECT c.id FROM global_lead_campaigns c
      WHERE (c.status='draft' OR (c.status='planning' AND c.updated_at < now()-interval '5 minutes'))
        AND NOT EXISTS (SELECT 1 FROM global_lead_jobs j WHERE j.campaign_id=c.id)
      ORDER BY c.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING *`);
  const campaign=claimed.rows[0];
  if(!campaign)return {queued:false,reason:"no_draft_campaign"};
  try {
    const countries=safeJson(campaign.countries,[]);
    const plan=await buildAgentPlan(countries,campaign.sop,safeJson(campaign.config,{}));
    plan.agentBrain={...(plan.agentBrain||{}),autoQueued:true,reasoning:plan.reasoningSummary||"Automatically recovered a draft and generated its autonomous customer/source strategy."};
    const tasks=campaignTasks(campaign,plan);
    if(!tasks.length)throw new Error("No research tasks could be generated for this draft campaign.");
    await store.pool.query("UPDATE global_lead_campaigns SET plan=$2,status='planned',updated_at=now() WHERE id=$1",[campaign.id,JSON.stringify(plan)]);
    for(const country of plan.countries) for(const source of country.selectedSources||[]) {
      await store.pool.query("INSERT INTO global_lead_sources(id,campaign_id,country_code,name,url,source_type,evidence) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(campaign_id,country_code,url) DO NOTHING",
        [id(),campaign.id,country.code,source.name,source.url,source.type,JSON.stringify({selectionReason:source.reason,officialCandidate:true,autoRecoveredDraft:true})]);
    }
    const jobId=id();
    await store.pool.query(`INSERT INTO global_lead_jobs(id,campaign_id,status,tasks,task_index,task_attempts,attempts,next_attempt_at)
      VALUES($1,$2,'queued',$3,0,0,0,now()) ON CONFLICT(campaign_id) DO NOTHING`,
      [jobId,campaign.id,JSON.stringify(tasks)]);
    const job=await store.pool.query("SELECT id,status FROM global_lead_jobs WHERE campaign_id=$1",[campaign.id]);
    if(!job.rows[0]||job.rows[0].status!=="queued")throw new Error("A background job could not be queued for this draft campaign.");
    await store.pool.query("UPDATE global_lead_campaigns SET status='queued',error='',progress=$2,updated_at=now() WHERE id=$1",
      [campaign.id,JSON.stringify({completedTasks:0,totalTasks:tasks.length,autoRecoveredDraft:true})]);
    await event(campaign.id,"draft_auto_queued","Existing draft automatically converted into a background research job.",{jobId:job.rows[0].id,tasks:tasks.length});
    return {queued:true,campaignId:campaign.id,jobId:job.rows[0].id,totalTasks:tasks.length};
  } catch(error) {
    await store.pool.query("UPDATE global_lead_campaigns SET status='draft',error=$2,updated_at=now() WHERE id=$1",
      [campaign.id,String(error.message||error).slice(0,500)]);
    throw error;
  }
}
const TASK_TIME_BUDGET_MS = 45000; // headroom under Vercel's 60s function limit; a task that runs long saves progress and lets the next cron tick pick up the rest
async function processLeadTask(campaign, task) {
  const taskStartedAt = Date.now();
  const results=await serper(task.query,task.locale);
  const candidates=[];
  for(const item of results.slice(0,10)){
    const title=norm(item.title),link=String(item.link||"");if(!title||!link)continue;
    let u;try{u=new URL(link);}catch{continue;}
    const host=u.hostname.toLowerCase().replace(/^www\./,"");
    if(privateHost(host)||!/^https?:$/.test(u.protocol)||isGoogleMapsUrl(link)||isNonBusinessResource(item,u))continue;
    const isGov=/\.gov\.|\.gov$|\.gov\.[a-z]{2,}$|\.gouv\.|\.govt\.|\.go\.[a-z]{2,}$/i.test(host);
    if(isGov)continue;
    candidates.push({item,title,link,origin:u.origin});
  }
  const buyerMode=!!task.buyerIntent;
  const enriched=await Promise.all(candidates.map(async x=>buyerMode
    ?({...x,pageEvidence:await readPublicPageEvidence(x.link,task.countryCode),contacts:{emails:[],phones:[],socials:[],provider:"not_extracted"}})
    :({...x,pageEvidence:await readPublicPageEvidence(x.link,task.countryCode),contacts:await extractPublicContacts(x.link,task.countryCode)})));
  let found=0,quotaReached=false;
  for(const x of enriched){
    if(Date.now()-taskStartedAt>TASK_TIME_BUDGET_MS)break; // ran low on time this invocation; leads found so far are already saved
    const jobControl=await store.pool.query("SELECT status FROM global_lead_jobs WHERE campaign_id=$1",[campaign.id]);
    if(["paused","cancelled"].includes(jobControl.rows[0]?.status)){
      return {found,results:candidates.length,paused:jobControl.rows[0].status==="paused",cancelled:jobControl.rows[0].status==="cancelled"};
    }
    if(!buyerMode&&!isBusinessPageEvidence(x.item,x.pageEvidence,task.businessType,task.location))continue;
    const combinedEvidence=[x.title,String(x.item.snippet||""),x.pageEvidence||""].join(" ");
    const intentScore=buyerMode?scoreBuyerIntent(combinedEvidence):0;
    if(buyerMode&&intentScore<25)continue;
    const businessName=(buyerMode?"Buyer enquiry — ":"")+x.title.replace(/\s*[|–-].*$/,"").slice(0,160);
    const directory=isLikelyDirectoryHost(new URL(x.link).hostname);
    let searchEnrichment={searchUrl:googleSearchUrl(businessName+" "+task.countryName),contacts:{emails:[],phones:[],addresses:[]},sources:[],query:""};
    if(!buyerMode&&(!x.contacts.emails.length||!x.contacts.phones.length||!x.pageEvidence||directory)){
      try{searchEnrichment=await enrichBusinessFromSearch(businessName,task.countryName,task.locale);}
      catch(error){searchEnrichment.error=String(error.message||error).slice(0,180);}
    }
    let decisionMakerResearch={query:"",decisionMakers:[],sources:[]};
    let registryOfficers=[];
    if(!buyerMode){
      try{decisionMakerResearch=await discoverDecisionMakersFromSearch(businessName,task.countryName,task.locale);}
      catch(error){decisionMakerResearch.error=String(error.message||error).slice(0,180);}
      try{registryOfficers=await discoverDecisionMakersFromRegistry(businessName,task.countryCode);}
      catch(error){decisionMakerResearch.registryError=String(error.message||error).slice(0,180);}
      const knownEmails=[...x.contacts.emails,...searchEnrichment.contacts.emails];
      const knownSocials=x.contacts.socials||[];
      decisionMakerResearch.decisionMakers=mergeDecisionMakerSources(
        [{source:"generic_search",candidates:decisionMakerResearch.decisionMakers},{source:"registry",candidates:registryOfficers}],
        knownEmails,knownSocials
      );
      decisionMakerResearch.registrySources=registryOfficers.map(o=>({registryName:o.registryName,url:o.sourceUrl}));
    }
    const email=x.contacts.emails[0]||searchEnrichment.contacts.emails[0]||"";
    const phone=x.contacts.phones[0]||searchEnrichment.contacts.phones[0]||"";
    const addressEvidence=searchEnrichment.contacts.addresses;
    const pageFetchMeta=await fetchLeadPage(x.link,task.countryCode);
    const website=directory?"":x.origin;
    const googleLink=website?"":searchEnrichment.searchUrl;
    const evidence={entityType:buyerMode?"individual_buyer_intent":"business",validationStatus:buyerMode?"not_applicable":"passed",title:x.title,snippet:String(x.item.snippet||"").slice(0,900),pageEvidence:(x.pageEvidence||"").slice(0,3000),query:task.query,audience:task.audience||"",audienceReason:task.audienceReason||"",qualificationRules:task.qualificationRules||[],sourceTypes:task.sourceTypes||[],buyerIntentScore:intentScore,discoveredAt:new Date().toISOString(),emailEvidence:buyerMode?"not collected":(x.contacts.emails.length?"official website HTML":email?"Google Search result snippet":"not found"),phoneEvidence:buyerMode?"not collected":(x.contacts.phones.length?"website tel link":phone?"Google Search result snippet":"not found"),addressEvidence,decisionMakers:decisionMakerResearch.decisionMakers,decisionMakerSearchSources:decisionMakerResearch.sources,decisionMakerSearchQuery:decisionMakerResearch.query,decisionMakerSearchError:decisionMakerResearch.error||"",decisionMakerRegistrySources:decisionMakerResearch.registrySources||[],decisionMakerRegistryError:decisionMakerResearch.registryError||"",contactSearchSources:searchEnrichment.sources,contactSearchQuery:searchEnrichment.query,googleSearchUrl:googleLink||searchEnrichment.searchUrl,websiteStatus:website?"website_found":"no_official_website_found",socials:buyerMode?[]:x.contacts.socials,pageFetchProvider:pageFetchMeta.provider||"unavailable",pageFetchError:pageFetchMeta.brightDataError||pageFetchMeta.error||x.contacts.error||"",contactProvenance:{method:buyerMode?"public search evidence":"Serper discovery plus direct-first page extraction; Bright Data Web Unlocker is used on demand when direct access fails",emailSource:x.contacts.emails.length?x.link:(email?(searchEnrichment.sources.find(y=>y.snippet.toLowerCase().includes(email))?.url||"Google Search result"):""),phoneSource:x.contacts.phones.length?x.link:(phone?(searchEnrichment.sources.find(y=>y.snippet.replace(/\D/g,"").includes(phone.replace(/\\D/g,"")))?.url||"Google Search result"):""),addressSource:addressEvidence.length?"Google Search result snippets":"",personalContactPolicy:"Only publicly published business contact details are retained; no guessed contacts. Decision-maker names are cross-checked against free public company registries (UK Companies House) where available and scored by how many independent sources agree."}};
    const leadRecord={countryCode:task.countryCode,businessName,website,email,phone:buyerMode?"":phone,
      sourceUrl:googleLink||x.link,sourceName:googleLink?"Google Search":"Public web search",evidence,
      emailStatus:buyerMode?"not_collected":(email?(x.contacts.emails.length?"public_on_website":"public_on_search"):"not_found"),
      score:buyerMode?intentScore:(email?70:phone?60:35)};
    leadRecord.sourceUrl=buyerMode?x.link:leadRecord.sourceUrl;
    const saved=await saveLeadWithinQuota(campaign,leadRecord);
    if(saved.saved)found++;
    if(saved.quotaReached){quotaReached=true;break;}
  }
  return {found,results:candidates.length,quotaReached};
}
async function runWorkerOnce() {
  await ensureTables();
  let autoQueue={queued:false,reason:"not_checked"};
  try { autoQueue=await autoQueueOneDraft(); } catch(error) { console.error("[global-leads] draft auto-queue failed:",error.message); autoQueue={queued:false,error:error.message}; }
  const abandoned=await store.pool.query(`
    UPDATE global_lead_jobs
       SET task_index=task_index+1,task_attempts=0,status='queued',lease_until=NULL,
           last_error='Skipped after worker stopped during the second attempt.',updated_at=now()
     WHERE status='running' AND lease_until < now()
     RETURNING id,campaign_id,task_index,tasks,last_error
  `);
  for(const row of abandoned.rows){
    const failedIndex=Number(row.task_index)-1,failedTask=safeJson(row.tasks,[])[failedIndex];
    if(failedTask)await store.pool.query(
      "INSERT INTO global_lead_task_failures(job_id,campaign_id,task_index,task,attempts,error) VALUES($1,$2,$3,$4,2,$5)",
      [row.id,row.campaign_id,failedIndex,JSON.stringify(failedTask),row.last_error||"Worker stopped during second attempt."]
    );
    await event(row.campaign_id,"task_skipped","Skipped a research task after the worker stopped during its second attempt.",{taskIndex:failedIndex});
  }
  const claimed=await store.pool.query(`WITH candidate AS (
    SELECT id FROM global_lead_jobs
    WHERE status='queued' AND next_attempt_at <= now()
    ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE global_lead_jobs j SET status='running',lease_until=now()+interval '10 minutes',
    task_attempts=task_attempts+1,attempts=attempts+1,updated_at=now()
  FROM candidate WHERE j.id=candidate.id RETURNING j.*`);
  const job=claimed.rows[0];
  if(!job){
    const queue=await store.pool.query("SELECT status,count(*)::int AS count FROM global_lead_jobs GROUP BY status");
    return {worked:false,reason:"no_due_job",queue:queue.rows,autoQueue};
  }
  const campaignResult=await store.pool.query("SELECT * FROM global_lead_campaigns WHERE id=$1",[job.campaign_id]);
  const campaign=campaignResult.rows[0];
  if(!campaign){await store.pool.query("UPDATE global_lead_jobs SET status='cancelled',lease_until=NULL WHERE id=$1",[job.id]);return {worked:true,jobId:job.id,campaignId:job.campaign_id,cancelled:true};}
  const tasks=safeJson(job.tasks,[]),index=Number(job.task_index)||0;
  const campaignConfig=safeJson(campaign.config,{});
  const targetCount=Math.max(1,Math.min(10000,Number(campaignConfig.targetCount)||100));
  const leadCountResult=await store.pool.query("SELECT count(*)::int AS count FROM global_leads WHERE campaign_id=$1 AND ((evidence->>'entityType'='business' AND evidence->>'validationStatus'='passed') OR (evidence->>'entityType'='individual_buyer_intent' AND score>=25))",[campaign.id]);
  const savedLeadCount=Number(leadCountResult.rows[0]?.count||0);
  if(savedLeadCount>=targetCount){
    await store.pool.query("UPDATE global_lead_jobs SET status='completed',lease_until=NULL,updated_at=now() WHERE id=$1",[job.id]);
    await store.pool.query("UPDATE global_lead_campaigns SET status='completed',updated_at=now(),progress=$2 WHERE id=$1",[campaign.id,JSON.stringify({leadCount:savedLeadCount,targetCount,completedTasks:index,totalTasks:tasks.length})]);
    await event(campaign.id,"agent_completed","Target number of unique business leads reached.",{leadCount:savedLeadCount,targetCount});
    return {worked:true,jobId:job.id,completed:true,campaignId:campaign.id,leadCount:savedLeadCount,targetCount};
  }
  if(index>=tasks.length){
    const finalStatus="partial";
    await store.pool.query("UPDATE global_lead_jobs SET status=$2,lease_until=NULL,updated_at=now() WHERE id=$1",[job.id,finalStatus]);
    await store.pool.query("UPDATE global_lead_campaigns SET status=$2,updated_at=now(),progress=$3 WHERE id=$1",[campaign.id,finalStatus,JSON.stringify({leadCount:savedLeadCount,targetCount,completedTasks:tasks.length,totalTasks:tasks.length})]);
    await event(campaign.id,"target_not_reached","Research sources exhausted: saved "+savedLeadCount+" of "+targetCount+" requested businesses. Campaign is partial, not completed.",{leadCount:savedLeadCount,targetCount,tasks:tasks.length});
    return {worked:true,jobId:job.id,completed:false,partial:true,campaignId:campaign.id,totalTasks:tasks.length,leadCount:savedLeadCount,targetCount};
  }
  const quota=await getLeadQuota(campaign.user_id);
  if(quota.remaining<=0){
    const control=await store.pool.query("UPDATE global_lead_jobs SET status='paused',task_attempts=0,lease_until=NULL,updated_at=now() WHERE id=$1 AND status='running' RETURNING id",[job.id]);
    if(control.rowCount){
      await store.pool.query("UPDATE global_lead_campaigns SET status='paused',updated_at=now() WHERE id=$1",[campaign.id]);
      await event(campaign.id,"quota_exhausted","Research paused because the account's Global Lead Finder quota is exhausted.",quota);
      return {worked:true,jobId:job.id,campaignId:campaign.id,paused:true,quota};
    }
    const latest=await store.pool.query("SELECT status FROM global_lead_jobs WHERE id=$1",[job.id]);
    return {worked:true,jobId:job.id,campaignId:campaign.id,paused:latest.rows[0]?.status==="paused",cancelled:latest.rows[0]?.status==="cancelled",quota};
  }
  const task=tasks[index];
  try{
    const outcome=await processLeadTask(campaign,task);
    const current=await store.pool.query("SELECT status FROM global_lead_jobs WHERE id=$1",[job.id]);
    if(current.rows[0]?.status==="paused"||current.rows[0]?.status==="cancelled")return {worked:true,jobId:job.id,campaignId:campaign.id,paused:current.rows[0].status==="paused",cancelled:current.rows[0].status==="cancelled"};
    if(outcome.quotaReached){
      const controlClient=await store.pool.connect();
      let paused=false;
      try{
        await controlClient.query("BEGIN");
        const state=await controlClient.query("SELECT status FROM global_lead_jobs WHERE id=$1 FOR UPDATE",[job.id]);
        if(state.rows[0]?.status==="running"){
          await controlClient.query("UPDATE global_lead_jobs SET status='paused',task_attempts=0,lease_until=NULL,updated_at=now() WHERE id=$1",[job.id]);
          await controlClient.query("UPDATE global_lead_campaigns SET status='paused',progress=$2,updated_at=now() WHERE id=$1",
            [campaign.id,JSON.stringify({completedTasks:index+1,totalTasks:tasks.length,quotaExhausted:true})]);
          paused=true;
        }
        await controlClient.query("COMMIT");
      }catch(error){await controlClient.query("ROLLBACK");throw error;}
      finally{controlClient.release();}
      const latestQuota=await getLeadQuota(campaign.user_id);
      if(paused)await event(campaign.id,"quota_exhausted","Research paused automatically after reaching the account's Global Lead Finder quota.",latestQuota);
      const state=await store.pool.query("SELECT status FROM global_lead_jobs WHERE id=$1",[job.id]);
      return {worked:true,jobId:job.id,campaignId:campaign.id,paused:state.rows[0]?.status==="paused",cancelled:state.rows[0]?.status==="cancelled",quota:latestQuota,...outcome};
    }
    const next=index+1;
    const countResult=await store.pool.query("SELECT count(*)::int AS count FROM global_leads WHERE campaign_id=$1 AND ((evidence->>'entityType'='business' AND evidence->>'validationStatus'='passed') OR (evidence->>'entityType'='individual_buyer_intent' AND score>=25))",[campaign.id]);
    const leadCount=Number(countResult.rows[0]?.count||0);
    const targetReached=leadCount>=targetCount,exhausted=next>=tasks.length,done=targetReached||exhausted;
    const finalStatus=targetReached?"completed":(exhausted?"partial":"running");
    const checkpointClient=await store.pool.connect();
    try{
      await checkpointClient.query("BEGIN");
      const state=await checkpointClient.query("SELECT status FROM global_lead_jobs WHERE id=$1 FOR UPDATE",[job.id]);
      if(state.rows[0]?.status!=="running"){
        await checkpointClient.query("ROLLBACK");
        return {worked:true,jobId:job.id,campaignId:campaign.id,paused:state.rows[0]?.status==="paused",cancelled:state.rows[0]?.status==="cancelled"};
      }
      await checkpointClient.query("UPDATE global_lead_jobs SET task_index=$2,task_attempts=0,status=$3,lease_until=NULL,last_error='',updated_at=now() WHERE id=$1",[job.id,next,done?finalStatus:"queued"]);
      await checkpointClient.query("UPDATE global_lead_campaigns SET status=$2,progress=$3,updated_at=now() WHERE id=$1",
        [campaign.id,finalStatus,JSON.stringify({completedTasks:next,totalTasks:tasks.length,currentCountry:task.countryCode,lastTaskAt:new Date().toISOString(),leadCount,targetCount})]);
      await checkpointClient.query("COMMIT");
    }catch(error){await checkpointClient.query("ROLLBACK");throw error;}
    finally{checkpointClient.release();}
    await event(campaign.id,"task_completed","Researched "+task.countryName+": "+outcome.found+" business candidates saved.",{taskIndex:index,query:task.query,...outcome,leadCount,targetCount});
    if(targetReached)await event(campaign.id,"agent_completed","Requested unique business lead target reached.",{leadCount,targetCount});
    else if(exhausted)await event(campaign.id,"target_not_reached","Research tasks exhausted: saved "+leadCount+" of "+targetCount+" requested businesses. Campaign is partial, not completed.",{leadCount,targetCount});
    return {worked:true,jobId:job.id,campaignId:campaign.id,taskIndex:index+1,totalTasks:tasks.length,...outcome,completed:targetReached,partial:exhausted&&!targetReached,leadCount,targetCount,autoQueue};
    }catch(error){
    const attempts=Number(job.task_attempts||1),skip=attempts>=2;
    if(skip){
      await store.pool.query(
        "INSERT INTO global_lead_task_failures(job_id,campaign_id,task_index,task,attempts,error) VALUES($1,$2,$3,$4,$5,$6)",
        [job.id,campaign.id,index,JSON.stringify(task),attempts,String(error.message||error).slice(0,500)]
      );
      const next=index+1,done=next>=tasks.length;
      if(done){
        const config=safeJson(campaign.config,{});
        const target=Math.max(1,Math.min(10000,Number(config.targetCount)||100));
        const countResult=await store.pool.query("SELECT count(*)::int AS count FROM global_leads WHERE campaign_id=$1 AND ((evidence->>'entityType'='business' AND evidence->>'validationStatus'='passed') OR (evidence->>'entityType'='individual_buyer_intent' AND score>=25))",[campaign.id]);
        const leadCount=Number(countResult.rows[0]?.count||0),reached=leadCount>=target,status=reached?"completed":"partial";
        await store.pool.query("UPDATE global_lead_jobs SET task_index=$2,task_attempts=0,status=$3,lease_until=NULL,last_error=$4,updated_at=now() WHERE id=$1",[job.id,next,status,String(error.message||error).slice(0,500)]);
        await store.pool.query("UPDATE global_lead_campaigns SET status=$2,progress=$3,updated_at=now() WHERE id=$1",[campaign.id,status,JSON.stringify({completedTasks:next,totalTasks:tasks.length,leadCount,targetCount:target})]);
        await event(campaign.id,reached?"agent_completed":"target_not_reached",reached?"Requested lead target reached.":"Research tasks exhausted after retries: saved "+leadCount+" of "+target+" requested businesses.",{leadCount,targetCount:target});
      }else{
        await store.pool.query("UPDATE global_lead_jobs SET task_index=$2,task_attempts=0,status='queued',lease_until=NULL,last_error=$3,updated_at=now() WHERE id=$1",[job.id,next,String(error.message||error).slice(0,500)]);
      }
      await event(campaign.id,"task_skipped","Skipped a research query after two total attempts in "+task.countryName+"; the agent will continue.",{query:task.query,error:String(error.message||error).slice(0,300)});
    }else{
      const delay=[30,120][attempts-1]||120;
      await store.pool.query("UPDATE global_lead_jobs SET status='queued',task_attempts=$2,lease_until=NULL,next_attempt_at=now()+($3 * interval '1 second'),last_error=$4,updated_at=now() WHERE id=$1",[job.id,attempts,delay,String(error.message||error).slice(0,500)]);
      await event(campaign.id,"task_retry",`Temporary research failure in ${task.countryName}; retry scheduled.`,{attempt:attempts,retryInSeconds:delay,error:String(error.message||error).slice(0,240)});
    }
    return {worked:true,jobId:job.id,campaignId:campaign.id,taskIndex:index+1,totalTasks:tasks.length,retry:!skip,skipped:skip,error:String(error.message||error).slice(0,240)};
  }
}
async function getCampaign(campaignId, userId) {
  const r = await store.pool.query("SELECT * FROM global_lead_campaigns WHERE id=$1 AND user_id=$2", [campaignId,userId]);
  return r.rows[0] || null;
}

router.use(auth.requireAuth);
router.get("/campaigns", async (req,res,next) => {
  try {
    await ensureTables();
    const [r,quota]=await Promise.all([
      store.pool.query("SELECT id,name,sop,countries,status,progress,created_at,updated_at FROM global_lead_campaigns WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50",[req.user.id]),
      getLeadQuota(req.user.id)
    ]);
    res.json({campaigns:r.rows,quota});
  } catch(e){next(e);}
});
router.post("/campaigns", async (req,res,next) => {
  try {
    await ensureTables();
    const quota=await getLeadQuota(req.user.id);
    if(quota.remaining<=0)return res.status(403).json({error:"You are out of lead credits. Purchase more leads to continue.",code:"GLOBAL_LEAD_QUOTA_REACHED",quota});
    const sop=norm(req.body?.sop);
    const countries=normalizeCountries(req.body?.countries);
    if (/\bTarget Country\b[\s:*]*Indonesia|\bIndonesia only\b|Excluded Countries[^\n]*Indonesia/i.test(sop)) countries.splice(0,countries.length,"ID");
    if(sop.length<12) return res.status(400).json({error:"Describe the business or lead you want to find in the SOP (at least 12 characters)."});
    if(!countries.length) return res.status(400).json({error:"Enter at least one country using its name or ISO-2 code."});
    const requestedTarget=Math.max(1,Math.min(10000,Math.floor(Number(req.body?.targetCount)||1)));
    const config={targetCount:requestedTarget,industry:req.body?.industry||"",maxBudget:Number(req.body?.maxBudget)||0};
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
    const quota=await getLeadQuota(req.user.id);
    if(quota.remaining<=0)return res.status(403).json({error:"You are out of lead credits. Purchase more leads to continue.",code:"GLOBAL_LEAD_QUOTA_REACHED",quota});
    const countries=safeJson(c.countries,[]), config=safeJson(c.config,{});
    config.targetCount=Math.max(1,Math.min(10000,Number(config.targetCount)||100));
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
    const campaign=await getCampaign(req.params.id,req.user.id);if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const quota=await getLeadQuota(req.user.id);
    if(quota.remaining<=0)return res.status(403).json({error:"You are out of lead credits. Purchase more leads to continue.",code:"GLOBAL_LEAD_QUOTA_REACHED",quota});
    const existingJob=await store.pool.query("SELECT status FROM global_lead_jobs WHERE campaign_id=$1",[campaign.id]);
    if(existingJob.rows[0]?.status==="paused")return res.status(409).json({error:"This job is paused. Use Resume to continue from its checkpoint."});
    const plan=safeJson(campaign.plan,{});if(!plan.countries?.length)return res.status(409).json({error:"Create the agent's country plan before running discovery."});
    if(!process.env.SERPER_API_KEY)return res.status(503).json({error:"Live discovery needs SERPER_API_KEY. The plan is saved; no fake leads will be generated."});
    const tasks=campaignTasks(campaign,plan);if(!tasks.length)return res.status(409).json({error:"No research tasks were generated for this campaign."});
    const jobId=id();
    await store.pool.query(`INSERT INTO global_lead_jobs(id,campaign_id,status,tasks,task_index,task_attempts,attempts,next_attempt_at)
      VALUES($1,$2,'queued',$3,0,0,0,now())
      ON CONFLICT(campaign_id) DO UPDATE SET status='queued',tasks=EXCLUDED.tasks,task_index=0,task_attempts=0,attempts=0,next_attempt_at=now(),lease_until=NULL,last_error=''
      WHERE global_lead_jobs.status NOT IN ('queued','running')`,[jobId,campaign.id,JSON.stringify(tasks)]);
    const job=await store.pool.query("SELECT id,status,task_index,tasks FROM global_lead_jobs WHERE campaign_id=$1",[campaign.id]);
    if(!job.rows[0])return res.status(409).json({error:"This campaign already has an active background job."});
    await store.pool.query("UPDATE global_lead_campaigns SET status='queued',error='',progress=$2,updated_at=now() WHERE id=$1",[campaign.id,JSON.stringify({completedTasks:job.rows[0].task_index,totalTasks:tasks.length})]);
    await event(campaign.id,"agent_queued","Research job saved to the persistent background queue. You can close this page; progress is stored in PostgreSQL.",{tasks:tasks.length,jobId:job.rows[0].id});
    res.status(202).json({status:job.rows[0].status,job:{id:job.rows[0].id,status:job.rows[0].status,completedTasks:job.rows[0].task_index,totalTasks:tasks.length}});
  }catch(e){next(e);}
});
router.post("/campaigns/:id/pause",async(req,res,next)=>{
  try{await ensureTables();const c=await getCampaign(req.params.id,req.user.id);if(!c)return res.status(404).json({error:"Campaign not found."});
    const r=await store.pool.query("UPDATE global_lead_jobs SET status='paused',lease_until=NULL,updated_at=now() WHERE campaign_id=$1 AND status IN ('queued','running') RETURNING id",[c.id]);
    if(!r.rowCount)return res.status(409).json({error:"No active job to pause."});
    await store.pool.query("UPDATE global_lead_campaigns SET status='paused',updated_at=now() WHERE id=$1",[c.id]);await event(c.id,"agent_paused","Background research paused. Its checkpoint is preserved.",{});res.json({status:"paused"});
  }catch(e){next(e);}
});
router.post("/campaigns/:id/resume",async(req,res,next)=>{
  try{await ensureTables();const c=await getCampaign(req.params.id,req.user.id);if(!c)return res.status(404).json({error:"Campaign not found."});
    const r=await store.pool.query("UPDATE global_lead_jobs SET status='queued',lease_until=NULL,next_attempt_at=now(),updated_at=now() WHERE campaign_id=$1 AND status='paused' RETURNING id,task_index,tasks",[c.id]);
    if(!r.rowCount)return res.status(409).json({error:"No paused job to resume."});
    await store.pool.query("UPDATE global_lead_campaigns SET status='queued',updated_at=now() WHERE id=$1",[c.id]);await event(c.id,"agent_resumed","Background research resumed from its saved checkpoint.",{});res.json({status:"queued",completedTasks:r.rows[0].task_index,totalTasks:safeJson(r.rows[0].tasks,[]).length});
  }catch(e){next(e);}
});
router.post("/campaigns/:id/cancel",async(req,res,next)=>{
  try{await ensureTables();const c=await getCampaign(req.params.id,req.user.id);if(!c)return res.status(404).json({error:"Campaign not found."});
    const r=await store.pool.query("UPDATE global_lead_jobs SET status='cancelled',lease_until=NULL,updated_at=now() WHERE campaign_id=$1 AND status IN ('queued','running','paused') RETURNING id",[c.id]);
    if(!r.rowCount)return res.status(409).json({error:"No active job to cancel."});
    await store.pool.query("UPDATE global_lead_campaigns SET status='cancelled',updated_at=now() WHERE id=$1",[c.id]);await event(c.id,"agent_cancelled","Background research cancelled. Already saved leads remain available.",{});res.json({status:"cancelled"});
  }catch(e){next(e);}
});
router.post("/campaigns/:id/retry-failed",async(req,res,next)=>{
  const client=await store.pool.connect();
  try{
    await ensureTables();
    const owners=String(process.env.FLOWBOT_ADMIN_EMAILS||process.env.FLOWBOT_ADMIN_EMAIL||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
    if(!owners.length)return res.status(503).json({error:"Admin access is not configured.",code:"ADMIN_NOT_CONFIGURED"});
    if(!owners.includes(String(req.user.email||"").trim().toLowerCase()))return res.status(403).json({error:"Only a FlowBot owner can retry failed research tasks.",code:"ADMIN_FORBIDDEN"});
    const campaignResult=await store.pool.query("SELECT * FROM global_lead_campaigns WHERE id=$1",[req.params.id]);
    const campaign=campaignResult.rows[0];
    if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const quota=await getLeadQuota(campaign.user_id);
    if(quota.remaining<=0)return res.status(403).json({error:"The campaign owner has no remaining lead credits.",code:"GLOBAL_LEAD_QUOTA_REACHED",quota});
    await client.query("BEGIN");
    const jobResult=await client.query("SELECT * FROM global_lead_jobs WHERE campaign_id=$1 FOR UPDATE",[campaign.id]);
    const job=jobResult.rows[0];
    if(!job){await client.query("ROLLBACK");return res.status(404).json({error:"No research job exists for this campaign."});}
    if(!["partial","failed"].includes(job.status)){await client.query("ROLLBACK");return res.status(409).json({error:"Only a finished partial job can have a failed task retried."});}
    const failureResult=await client.query("SELECT * FROM global_lead_task_failures WHERE campaign_id=$1 AND status='failed' ORDER BY created_at DESC LIMIT 1 FOR UPDATE",[campaign.id]);
    const failure=failureResult.rows[0];
    if(!failure){await client.query("ROLLBACK");return res.status(404).json({error:"No failed task is available for manual retry."});}
    const tasks=safeJson(job.tasks,[]),insertAt=Math.max(0,Math.min(tasks.length,Number(job.task_index)||0));
    tasks.splice(insertAt,safeJson(failure.task,{}));
    await client.query("UPDATE global_lead_jobs SET tasks=$2,task_index=$3,task_attempts=0,status='queued',next_attempt_at=now(),lease_until=NULL,last_error='',updated_at=now() WHERE id=$1",
      [job.id,JSON.stringify(tasks),insertAt]);
    await client.query("UPDATE global_lead_task_failures SET status='retried',retried_at=now() WHERE id=$1",[failure.id]);
    await client.query("UPDATE global_lead_campaigns SET status='queued',updated_at=now() WHERE id=$1",[campaign.id]);
    await client.query("COMMIT");
    await event(campaign.id,"admin_task_retry","A FlowBot owner manually requeued a failed research task.",{taskIndex:failure.task_index,admin:req.user.email});
    res.json({status:"queued",taskIndex:insertAt,message:"Failed task requeued for one manual retry."});
  }catch(error){await client.query("ROLLBACK");next(error);}
  finally{client.release();}
});
router.post("/campaigns/:id/maps-export", async (req,res,next) => {
  try {
    await ensureTables();
    const campaign=await getCampaign(req.params.id,req.user.id);
    if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const rows=Array.isArray(req.body?.rows)?req.body.rows:[];
    if(!rows.length)return res.status(400).json({error:"No Google Maps results were provided for the Excel export."});
    if(rows.length>5000)return res.status(413).json({error:"Export is limited to 5,000 business rows per workbook."});
    const allowed=["name","category","phone","email","website","address","delivery","openingDate","sourceUrl","evidence","collectedAt"];
    const cleanRows=rows.map(row=>{
      const clean={};
      for(const key of allowed)clean[key]=norm(row?.[key]).slice(0,4000);
      return clean;
    });
    const {buffer,rowCount}=buildGoogleMapsWorkbook(cleanRows);
    const exportId=id();
    // Only the finished workbook is retained. Google Maps observations are not
    // inserted into global_leads or stored as individual database records.
    await store.pool.query("DELETE FROM global_maps_exports WHERE campaign_id=$1",[campaign.id]);
    await store.pool.query(
      "INSERT INTO global_maps_exports(id,campaign_id,user_id,workbook,row_count) VALUES($1,$2,$3,$4,$5)",
      [exportId,campaign.id,req.user.id,buffer,rowCount]
    );
    await event(campaign.id,"maps_excel_created","Google Maps research was exported to an Excel workbook; individual Maps rows were not added to the lead database.",{exportId,rowCount});
    res.status(201).json({exportId,rowCount,format:"xlsx"});
  } catch(e){next(e);}
});
router.get("/campaigns/:id/maps-export", async (req,res,next) => {
  try {
    await ensureTables();
    const campaign=await getCampaign(req.params.id,req.user.id);
    if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const result=await store.pool.query(
      "SELECT id,workbook,row_count,created_at FROM global_maps_exports WHERE campaign_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 1",
      [campaign.id,req.user.id]
    );
    const item=result.rows[0];
    if(!item)return res.status(404).json({error:"No Google Maps Excel export is available yet."});
    const filename=("flowbot-google-maps-"+campaign.id.slice(0,8)+".xlsx").replace(/[^a-zA-Z0-9._-]/g,"");
    res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition",'attachment; filename="'+filename+'"');
    res.setHeader("X-Export-Row-Count",String(item.row_count));
    res.send(item.workbook);
  } catch(e){next(e);}
});
router.get("/campaigns/:id/leads-export", async (req,res,next) => {
  try {
    await ensureTables();
    const campaign=await getCampaign(req.params.id,req.user.id);
    if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const result=await store.pool.query(
      "SELECT business_name,country_code,website,email,phone,source_name,source_url,evidence,score,created_at FROM global_leads WHERE campaign_id=$1 ORDER BY score DESC,created_at DESC LIMIT 5000",
      [campaign.id]
    );
    const rows=result.rows.flatMap(row=>{
      const evidence=safeJson(row.evidence,{});
      const decisionMakers=Array.isArray(evidence.decisionMakers)?evidence.decisionMakers:[];
      // Keep every company and its decision makers together in one worksheet.
      // A company without a verified public decision-maker still gets one row.
      return (decisionMakers.length?decisionMakers:[null]).map(person=>({
        businessName:row.business_name,country:row.country_code,website:row.website,email:row.email,
        phone:row.phone,decisionMakerName:person?.name||"",decisionMakerTitle:person?.title||"",
        decisionMakerEmail:person?.publicEmail||"",decisionMakerPhone:person?.publicPhone||"",
        decisionMakerSourceUrl:person?.sourceUrl||"",decisionMakerEvidence:person?.evidence||"",
        sourceName:row.source_name,sourceUrl:row.source_url,
        addressEvidence:evidence.addressEvidence||[],socialProfiles:evidence.socials||[],
        evidence:evidence,score:row.score,createdAt:row.created_at
      }));
    });
    const workbook=buildLeadWorkbook(rows);
    const filename=("flowbot-leads-"+campaign.id.slice(0,8)+".xlsx").replace(/[^a-zA-Z0-9._-]/g,"");
    res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition",'attachment; filename="'+filename+'"');
    res.setHeader("X-Export-Row-Count",String(workbook.rowCount));
    res.send(workbook.buffer);
  } catch(error) { next(error); }
});
router.get("/campaigns/:id/buyer-export", async (req,res,next) => {
  try {
    await ensureTables();
    const campaign=await getCampaign(req.params.id,req.user.id);
    if(!campaign)return res.status(404).json({error:"Campaign not found."});
    const result=await store.pool.query("SELECT * FROM global_leads WHERE campaign_id=$1 AND evidence->>'entityType'='individual_buyer_intent' ORDER BY score DESC,created_at DESC LIMIT 5000",[campaign.id]);
    const rows=result.rows.map(row=>{
      const evidence=safeJson(row.evidence,{});
      return {name:row.business_name,score:row.score,country:row.country_code,title:evidence.title||"",sourceUrl:row.source_url,
        snippet:evidence.snippet||"",pageEvidence:evidence.pageEvidence||"",query:evidence.query||"",audience:evidence.audience||"",discoveredAt:evidence.discoveredAt||row.created_at};
    });
    const workbook=buildBuyerIntentWorkbook(rows);
    res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition",'attachment; filename="flowbot-buyer-intent.xlsx"');
    res.setHeader("X-Export-Row-Count",String(workbook.rowCount));
    res.send(workbook.buffer);
  } catch(error) { next(error); }
});
router.get("/campaigns/:id", async (req,res,next) => {
  try {
    await ensureTables(); const c=await getCampaign(req.params.id,req.user.id); if(!c)return res.status(404).json({error:"Campaign not found."});
    const page=Math.max(1,Math.min(1000,Number.parseInt(req.query.page,10)||1));
    const pageSize=200;
    const offset=(page-1)*pageSize;
    const [sources,leads,leadCount,events,mapsExport,quota]=await Promise.all([
      store.pool.query("SELECT * FROM global_lead_sources WHERE campaign_id=$1 ORDER BY country_code,name",[c.id]),
      store.pool.query("SELECT * FROM global_leads WHERE campaign_id=$1 ORDER BY score DESC,created_at DESC LIMIT $2 OFFSET $3",[c.id,pageSize,offset]),
      store.pool.query("SELECT count(*)::int AS count FROM global_leads WHERE campaign_id=$1",[c.id]),
      store.pool.query("SELECT event_type,message,detail,created_at FROM global_agent_events WHERE campaign_id=$1 ORDER BY id DESC LIMIT 30",[c.id]),
      store.pool.query("SELECT id,row_count,created_at FROM global_maps_exports WHERE campaign_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 1",[c.id,req.user.id]),
      getLeadQuota(req.user.id)
    ]);
    res.json({campaign:{...c,countries:safeJson(c.countries,[]),config:safeJson(c.config,{}),plan:safeJson(c.plan,{}),progress:safeJson(c.progress,{})},sources:sources.rows,leads:leads.rows,leadCount:leadCount.rows[0]?.count||0,leadPage:page,leadPageSize:pageSize,events:events.rows,mapsExport:mapsExport.rows[0]||null,quota});
  } catch(e){next(e);}
});
router.get("/countries", (_req,res) => res.json({countries:Object.entries(COUNTRY_NAMES).map(([code,name])=>({code,name,hasSeededSources:!!COUNTRY_SOURCES[code]})),note:"The agent can research other countries too; seeded portals are starting points, not a country allowlist."}));

router.runWorkerOnce = runWorkerOnce;
module.exports = router;
