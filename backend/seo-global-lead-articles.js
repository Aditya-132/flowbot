// Original, research-backed editorial guides for FlowBot Global Lead Finder.
// External research is cited inline; explanations and examples are original.
// These pages describe FlowBot as a research workflow, not a guaranteed contact database.

const ARTICLE_CSS = `<style>
.glf-article{max-width:900px;margin:0 auto;color:#233b2c}
.glf-article .article-hero{background:linear-gradient(125deg,#092d1d,#08794c);color:#fff;padding:clamp(28px,5vw,54px);border-radius:18px;margin:24px 0}
.glf-article .eyebrow{font-size:12px;letter-spacing:1.2px;text-transform:uppercase;font-weight:800;color:#c7f5d9}
.glf-article h1{font-size:clamp(30px,4.5vw,46px);line-height:1.13;color:#fff;margin:12px 0}
.glf-article .dek{font-size:18px;line-height:1.75;color:#e4f5e9;margin:0}
.glf-article h2{font-size:clamp(23px,3vw,30px);line-height:1.25;margin:38px 0 12px;color:#102d1d}
.glf-article h3{font-size:19px;margin:24px 0 8px;color:#17452d}
.glf-article p,.glf-article li{font-size:16.5px;line-height:1.8;color:#3e5948}
.glf-article li{margin:7px 0}
.glf-article a{color:#08794c;text-decoration:underline;text-underline-offset:3px}
.glf-article .callout{background:#eef8f1;border-left:4px solid #16834f;padding:16px 20px;border-radius:8px;margin:20px 0}
.glf-article .callout p{margin:4px 0}
.glf-article table{border-collapse:collapse;width:100%;margin:18px 0;background:#fff;font-size:14px}
.glf-article th,.glf-article td{border:1px solid #dce9df;padding:11px 13px;text-align:left;vertical-align:top}
.glf-article th{background:#edf7f0;color:#163b27}
.glf-article .table-wrap{overflow-x:auto}
.glf-article .source-list li{font-size:14px}
.glf-article .article-cta{background:#092d1d;color:#fff;padding:26px;border-radius:16px;margin:36px 0}
.glf-article .article-cta h2{color:#fff;margin:0 0 8px}
.glf-article .article-cta p{color:#d7eee0;margin:0 0 16px}
.glf-article .article-cta a{display:inline-block;background:#25d366;color:#082616;font-weight:800;padding:11px 18px;border-radius:9px;text-decoration:none}
.glf-article .small-note{font-size:13px;color:#647b6b}
</style>`;

const CTA = `<div class="article-cta"><h2>Turn this process into a repeatable research campaign</h2><p>Give FlowBot your target customer profile, countries, exclusions and evidence requirements. Review the discovered businesses and export the campaign results.</p><a href="/app#lead-finder">Open FlowBot Global Lead Finder →</a></div>`;

const SOURCES = {
  hubspotProspecting: '<a href="https://blog.hubspot.com/sales/prospecting" target="_blank" rel="noopener noreferrer">HubSpot: Lead prospecting — how to find, qualify and reach potential buyers</a>',
  hubspotLeadManagement: '<a href="https://blog.hubspot.com/sales/improve-lead-management-process-hubspot" target="_blank" rel="noopener noreferrer">HubSpot: How to improve your lead management process</a>',
  linkedinPlaybook: '<a href="https://business.linkedin.com/sell/resources/b2b-sales-playbook" target="_blank" rel="noopener noreferrer">LinkedIn: B2B Sales Playbook</a>',
  linkedinBuyerNeeds: '<a href="https://www.linkedin.com/business/sales/blog/b2b-sales/how-to-do-sales-research-tactics-from-great-sellers-what-to-look-for" target="_blank" rel="noopener noreferrer">LinkedIn: Sales research tactics from experienced sellers</a>',
  salesforceProspecting: '<a href="https://www.salesforce.com/sales/prospecting/b2b/" target="_blank" rel="noopener noreferrer">Salesforce: B2B sales prospecting</a>',
  apolloData: '<a href="https://knowledge.apollo.io/hc/en-us/articles/45824429846669-Apollo-Data-Overview" target="_blank" rel="noopener noreferrer">Apollo: Data overview</a>',
  apolloSearch: '<a href="https://knowledge.apollo.io/hc/en-us/articles/4412665755661-Use-Search-Filters-to-Find-Prospects" target="_blank" rel="noopener noreferrer">Apollo: Search filters for finding prospects</a>',
  hunterSources: '<a href="https://help.hunter.io/en/articles/1922677-how-does-hunter-find-email-addresses" target="_blank" rel="noopener noreferrer">Hunter: How email addresses are found and verified</a>',
  hunterDomain: '<a href="https://help.hunter.io/en/articles/1830792-domain-search-find-emails-from-companies" target="_blank" rel="noopener noreferrer">Hunter: Domain Search and source details</a>'
};

const articles = [
{
  path: "/b2b-lead-generation-playbook",
  crumb: "B2B Lead Generation Playbook",
  title: "B2B Lead Generation: A Practical Research-First Playbook | FlowBot",
  desc: "Learn to define an ideal customer profile, discover relevant companies, qualify evidence, score prospects and build a repeatable B2B lead generation workflow.",
  h1: "A practical, research-first B2B lead generation playbook",
  body: `${ARTICLE_CSS}<article class="glf-article">
<header class="article-hero"><div class="eyebrow">B2B LEAD GENERATION GUIDE</div><h1>A practical, research-first B2B lead generation playbook</h1><p class="dek">A useful lead list is not simply a large spreadsheet. It is a set of relevant companies, supported by evidence, prioritized against a clear customer profile and ready for a human to review.</p></header>

<p>Many teams start lead generation by searching for a list of companies or buying a contact export. That can be useful when the target market is already clear. But if the offer, market or ideal customer is poorly defined, a bigger list often creates more sorting work rather than more qualified opportunities.</p>

<p>HubSpot's prospecting guidance recommends defining an ideal customer profile (ICP) before sourcing prospects, using firmographic and behavioral attributes such as industry, company size, geography, growth stage and relevant roles. Salesforce similarly emphasizes aligning prospecting with the ICP and qualifying a lead rather than treating contact discovery as the finish line. See the original guidance from ${SOURCES.hubspotProspecting} and ${SOURCES.salesforceProspecting}.</p>

<h2>1. Start with the problem you solve, not a keyword</h2>
<p>Write one sentence describing the customer problem your product solves. Then identify the organizations that experience that problem, the conditions that make it urgent and the evidence that would indicate a fit.</p>
<div class="callout"><strong>Example — fictional web-development agency</strong><p>Offer: ecommerce website rebuilds for retailers whose online store is slow or difficult to maintain.</p><p>Possible ICP: independent and mid-sized retailers in selected countries, with an active ecommerce website and visible signs of catalogue growth, outdated storefront technology or multiple sales channels.</p><p>Possible exclusions: marketplaces, businesses without an identifiable operating website, agencies selling the same service and companies outside the supported service area.</p></div>
<p>This is much more actionable than asking a researcher to “find 500 businesses”. A specific brief tells the researcher what to include, what to ignore and what evidence to save.</p>

<h2>2. Turn the ICP into observable rules</h2>
<p>Separate your criteria into four groups:</p>
<ul><li><strong>Firmographic fit:</strong> industry, company type, size, location and business model.</li><li><strong>Need:</strong> a problem your offer can realistically solve.</li><li><strong>Timing:</strong> a public trigger such as a new location, hiring activity, product launch or expansion announcement.</li><li><strong>Reachability:</strong> a legitimate public business contact channel, where available and appropriate.</li></ul>
<p>HubSpot's lead-management guidance makes a similar distinction between a vague target market and qualification criteria that a sales representative can actually verify. Read ${SOURCES.hubspotLeadManagement}.</p>

<h2>3. Discover companies from more than one source category</h2>
<p>Build a source plan around the target country and industry. Useful source categories can include official company websites, business registries, industry associations, exhibitor directories, procurement portals, public announcements and search results that lead back to original evidence.</p>
<p>Do not treat every search snippet as proof. Open the source where possible, confirm the organization identity and capture the page URL that supports the relevant fact. Check access rules and the source's terms before automating collection.</p>
<p>LinkedIn's B2B Sales Playbook recommends prioritizing high-potential accounts, understanding buyer relationships and gathering timely context before outreach. The lesson is not “collect more names”; it is “understand why this account is relevant”. See ${SOURCES.linkedinPlaybook}.</p>

<h2>4. Keep evidence with the lead</h2>
<p>A spreadsheet row should make it possible for another team member to understand why the company was included. A practical record can contain:</p>
<div class="table-wrap"><table><thead><tr><th>Field</th><th>What to record</th><th>Quality check</th></tr></thead><tbody>
<tr><td>Company</td><td>Business name and country</td><td>Confirm it is the intended entity, not a similarly named business.</td></tr>
<tr><td>Website</td><td>Official domain</td><td>Check that the domain belongs to the company.</td></tr>
<tr><td>Fit reason</td><td>Industry, offer fit and qualifying signal</td><td>Explain the reason in one or two specific sentences.</td></tr>
<tr><td>Contact channel</td><td>Public business email or phone, if published</td><td>Do not invent missing details or assume an address is deliverable.</td></tr>
<tr><td>Evidence</td><td>Source name, URL and short note</td><td>Open the source and verify that it supports the claim.</td></tr>
<tr><td>Review status</td><td>Ready, needs review or disqualified</td><td>Flag stale, conflicting or incomplete information.</td></tr>
</tbody></table></div>

<h2>5. Score fit separately from data completeness</h2>
<p>A company should not receive a high priority score merely because an email address or phone number is present. Score the business against the campaign's criteria. For example:</p>
<ul><li>ICP and industry fit: 0–30 points.</li><li>Geography and company-type fit: 0–20 points.</li><li>Evidence of the problem your offer solves: 0–20 points.</li><li>Timely public trigger: 0–15 points.</li><li>Evidence quality and freshness: 0–15 points.</li></ul>
<p>Use the score to prioritize review, not to predict a guaranteed sale. Hard exclusions should override the score. A closed company or a business outside the permitted target market should not remain qualified because it scored well elsewhere.</p>

<h2>6. Deduplicate and run quality checks</h2>
<p>Normalize company domains, compare names and locations, and review subsidiaries or branches carefully. Two records with similar names are not always duplicates; two records with different names can still represent the same company. Keep a review trail when merging records.</p>
<p>Track qualified leads per hour, percentage that pass review, duplicate rate, source success rate and the share of records that need manual checking. These metrics help improve the process without rewarding raw volume at the expense of relevance.</p>

<h2>7. Where FlowBot fits</h2>
<p>FlowBot Global Lead Finder is designed around a research brief and campaign workflow. You describe the target business in an SOP, select countries, set a target, run a campaign, review discovered business records with available source context and export saved campaign leads to Excel.</p>
<p>That makes it useful when your team needs to research a specific niche, geography or offer and wants the criteria documented in one campaign. It is not a promise that every company will have an email or phone number, nor that every discovered record is verified for outreach. Review the evidence and validate contact details before acting.</p>
<p>For teams that already know the exact people they want and need a large pre-built contact database, a database-first provider may be a better fit. The right workflow depends on whether your bottleneck is discovering relevant companies, accessing known contacts, verifying email deliverability or managing outreach.</p>
${CTA}
<h2>Sources and further reading</h2><ul class="source-list"><li>${SOURCES.hubspotProspecting}</li><li>${SOURCES.hubspotLeadManagement}</li><li>${SOURCES.linkedinPlaybook}</li><li>${SOURCES.salesforceProspecting}</li></ul>
<p class="small-note">This guide is original editorial content informed by the linked sources. The sources are provided for further reading; FlowBot does not reproduce their articles.</p>
</article>`,
  ctaBand: '<div class="ctaband"><h2>Build your next lead research campaign</h2><p>Start with your offer, ICP, target countries and evidence rules.</p><a class="cta big" href="/app#lead-finder">Open Global Lead Finder</a></div>',
  priority: "0.8", changefreq: "monthly"
},
{
  path: "/how-to-find-b2b-leads-without-buying-a-database",
  crumb: "Find B2B Leads Without Buying a Database",
  title: "How to Find B2B Leads Without Buying a Contact Database | FlowBot",
  desc: "A practical guide to research-first B2B lead discovery, public-source evidence, qualification and when a database like Apollo or Hunter is the better option.",
  h1: "How to find B2B leads without starting with a contact database",
  body: `${ARTICLE_CSS}<article class="glf-article">
<header class="article-hero"><div class="eyebrow">B2B LEAD RESEARCH</div><h1>How to find B2B leads without starting with a contact database</h1><p class="dek">You do not always need a pre-built contact list. For niche markets, unusual ICPs and country-specific research, a source-led workflow can help you discover companies first and decide which contacts are worth validating.</p></header>

<p>There are two broad ways to approach prospecting. A <strong>database-first workflow</strong> starts with an indexed collection of company and contact records. A <strong>research-first workflow</strong> starts with your offer, defines the companies that could benefit and discovers candidates from relevant sources.</p>
<p>Neither approach is universally better. The best choice depends on whether you need known people and ready-to-use contact data, or whether you first need to identify a narrowly defined set of companies and understand why they fit.</p>

<h2>Database-first tools: what they are good at</h2>
<p>Apollo describes its platform as a continuously updated database of company and contact records, with search filters, enrichment and data-quality features. Its help documentation lists filters such as company size, industry, location, job title, email status, technologies and buying signals. See ${SOURCES.apolloData} and ${SOURCES.apolloSearch}.</p>
<p>Hunter focuses on professional email discovery. Its documentation explains that it distinguishes publicly found addresses from inferred addresses, displays sources and verification statuses, and supports domain search and email finding. See ${SOURCES.hunterSources} and ${SOURCES.hunterDomain}.</p>
<p>These are valuable capabilities. If your sales team needs to find a named decision-maker at a known company, retrieve a professional email and validate deliverability, a specialized contact-data product may be the more direct option.</p>

<h2>Research-first discovery: a different problem</h2>
<p>Imagine you sell industrial packaging machinery and want to identify food exporters in three countries that have recently expanded production. A generic list of “manufacturing contacts” may not tell you which businesses export food, whether they operate production facilities or why they might need your machinery.</p>
<p>A research-first workflow begins by writing those requirements down. It then searches relevant company websites, public registries, industry directories, trade-event listings and public business announcements. Each candidate is reviewed against the brief, and useful source links are kept with the record.</p>

<h2>How the approaches compare</h2>
<div class="table-wrap"><table><thead><tr><th>Need</th><th>Database-first tools</th><th>FlowBot research-first workflow</th></tr></thead><tbody>
<tr><td>Find a known person at a known company</td><td>Usually the stronger starting point when the provider has the record.</td><td>Can help research the company and its public context, but is not a dedicated people database.</td></tr>
<tr><td>Search a niche market using a custom brief</td><td>Strong when its filters and indexed fields cover the niche.</td><td>Designed for campaign-specific SOPs, target countries and custom inclusion/exclusion criteria.</td></tr>
<tr><td>Understand why a business fits</td><td>Firmographic filters and intent signals can help; depth depends on available data.</td><td>Campaign research can retain source URLs and evidence context for review.</td></tr>
<tr><td>Find public contact details</td><td>Specialized providers may offer richer contact records and email verification.</td><td>Can capture available public business contact fields; missing details remain missing and should be validated.</td></tr>
<tr><td>Country-specific discovery</td><td>Coverage depends on the provider's database and filters.</td><td>Campaigns can be built around selected countries and country-relevant source strategies.</td></tr>
<tr><td>Export and handoff</td><td>Depends on provider plan and integrations.</td><td>Saved campaign leads can be exported to an Excel workbook.</td></tr>
</tbody></table></div>

<h2>Where FlowBot can be the better fit</h2>
<ul>
<li><strong>Your target is unusually specific.</strong> You can describe the exact business type, geography, need, exclusions and evidence you want instead of relying only on a provider's predefined filters.</li>
<li><strong>You need research context, not just a contact row.</strong> Source names, URLs and evidence notes help a reviewer understand why a business appeared in the campaign.</li>
<li><strong>You want a repeatable SOP.</strong> The campaign brief can document the research rules so the team can reuse and refine its process.</li>
<li><strong>You want to start from companies.</strong> The workflow is useful when discovering the right organizations is the hard part and contact enrichment can happen later.</li>
<li><strong>You want a spreadsheet handoff.</strong> Export saved campaign leads for review, cleanup or import into another workflow.</li>
</ul>
<div class="callout"><strong>Honest limitation</strong><p>FlowBot is not a like-for-like replacement for Apollo's large contact database or Hunter's dedicated email-finding and verification features. It does not guarantee a verified email, direct phone number or a result for every company. Use a specialist provider when those are the primary requirements.</p></div>

<h2>A practical hybrid workflow</h2>
<ol>
<li>Use FlowBot to define your offer, ICP, target countries and exclusions.</li>
<li>Discover candidate businesses and review their source evidence.</li>
<li>Remove duplicates and disqualify poor-fit or unsupported records.</li>
<li>For the shortlisted companies, use an appropriate contact-data or email-verification provider if needed and permitted.</li>
<li>Verify current details and check applicable privacy, marketing and website terms before outreach.</li>
</ol>
<p>This hybrid approach avoids paying to enrich every company before you know whether it is relevant. It also avoids expecting a research tool to replace specialist contact verification.</p>

<h2>How to choose the right tool</h2>
<p>Choose a database-first platform when the primary job is to search a large indexed contact pool, find named people, enrich records or verify emails. Choose a research-first workflow when the primary job is to discover companies from a detailed brief, investigate a market and preserve evidence for human review. Use both when your process needs both jobs.</p>
${CTA}
<h2>Sources and further reading</h2><ul class="source-list"><li>${SOURCES.apolloData}</li><li>${SOURCES.apolloSearch}</li><li>${SOURCES.hunterSources}</li><li>${SOURCES.hunterDomain}</li></ul>
<p class="small-note">Product capabilities are summarized from the providers' own documentation. Features, availability and plan limits can change; check the provider's current documentation before purchasing.</p>
</article>`,
  ctaBand: '<div class="ctaband"><h2>Try a research-first lead campaign</h2><p>Define the exact companies you want before spending time enriching every contact.</p><a class="cta big" href="/app#lead-finder">Open FlowBot Global Lead Finder</a></div>',
  priority: "0.8", changefreq: "monthly"
},
{
  path: "/b2b-lead-research-sop-template",
  crumb: "B2B Lead Research SOP Template",
  title: "B2B Lead Research SOP Template: ICP, Sources and Quality Checks | FlowBot",
  desc: "Copy a practical B2B lead research SOP template covering ICP, country sources, search queries, evidence, scoring, deduplication and compliance checks.",
  h1: "A reusable B2B lead research SOP template",
  body: `${ARTICLE_CSS}<article class="glf-article">
<header class="article-hero"><div class="eyebrow">FREE WORKFLOW TEMPLATE</div><h1>A reusable B2B lead research SOP template</h1><p class="dek">Give every researcher the same definition of a good lead. This template turns a vague request into repeatable discovery, qualification, evidence capture and quality control.</p></header>

<p>A lead research SOP should be specific enough that two people working independently would make broadly similar decisions about which companies qualify. It should also leave room for human review when evidence is incomplete or contradictory.</p>
<p>HubSpot's prospecting guide recommends defining an ICP and turning it into observable qualification criteria before sourcing. LinkedIn's B2B sales guidance emphasizes understanding high-potential accounts and gathering relevant context. This template translates those principles into an operational checklist. Sources: ${SOURCES.hubspotProspecting} and ${SOURCES.linkedinPlaybook}.</p>

<h2>Copy this campaign brief</h2>
<div class="callout"><p><strong>1. Offer:</strong> What product or service are we selling, and what business problem does it solve?</p><p><strong>2. Ideal customer:</strong> Which industries, sub-industries, business models and company sizes are most likely to benefit?</p><p><strong>3. Geography:</strong> Which countries, states, cities or regions are included?</p><p><strong>4. Positive signals:</strong> What public facts suggest the company may need this offer?</p><p><strong>5. Exclusions:</strong> Which industries, company types, competitors, locations or inactive businesses must be excluded?</p><p><strong>6. Required fields:</strong> Which business details are essential, and which are optional?</p><p><strong>7. Evidence standard:</strong> Which source types are acceptable, and what must be recorded for each lead?</p><p><strong>8. Review:</strong> Which records require a human to approve before outreach?</p></div>

<h2>Define the research workflow</h2>
<ol>
<li><strong>Translate the brief into rules.</strong> Convert broad descriptions into testable inclusion and exclusion criteria. “Technology companies” is broad; “B2B software vendors with an active product website and customers in the target region” is more useful.</li>
<li><strong>Choose source categories by country.</strong> Identify official registries, company websites, industry associations, procurement portals, trade directories and relevant public announcements. Record source limitations and access requirements.</li>
<li><strong>Create diverse search queries.</strong> Combine industry, geography, business model, service need and trigger terms. Avoid producing dozens of near-identical queries that all return the same directories.</li>
<li><strong>Confirm the business identity.</strong> Check the company name, official domain, country and operating status. Do not merge branches or similarly named companies without checking.</li>
<li><strong>Capture evidence.</strong> Save the source URL and a short note explaining what it proves. A search-result snippet alone is not enough for a high-confidence qualification.</li>
<li><strong>Qualify and score.</strong> Apply the same rubric to every candidate. Keep evidence quality separate from contact completeness.</li>
<li><strong>Deduplicate and review.</strong> Normalize domains and phone numbers, inspect likely duplicates, and send uncertain records to manual review.</li>
<li><strong>Export and report.</strong> Hand off the approved records with source links, scores and review status. Track quality metrics for the next campaign.</li>
</ol>

<h2>Recommended spreadsheet columns</h2>
<div class="table-wrap"><table><thead><tr><th>Column</th><th>Purpose</th><th>Required?</th></tr></thead><tbody>
<tr><td>Business name</td><td>Identify the organization.</td><td>Yes</td></tr>
<tr><td>Country / region / city</td><td>Confirm geographic fit.</td><td>Yes, at least country</td></tr>
<tr><td>Industry / sub-industry</td><td>Map the company to the ICP.</td><td>Yes</td></tr>
<tr><td>Official website</td><td>Resolve company identity.</td><td>When available</td></tr>
<tr><td>Fit reason</td><td>Explain why the company qualifies.</td><td>Yes</td></tr>
<tr><td>Public email / phone</td><td>Record business contact details that are actually published.</td><td>No</td></tr>
<tr><td>Source name and URL</td><td>Make claims traceable.</td><td>Yes for material claims</td></tr>
<tr><td>Evidence note</td><td>Summarize the supporting fact.</td><td>Yes</td></tr>
<tr><td>Score and review status</td><td>Prioritize and flag uncertainty.</td><td>Yes</td></tr>
<tr><td>Date checked</td><td>Show when the information was reviewed.</td><td>Yes</td></tr>
</tbody></table></div>

<h2>Use a transparent 100-point score</h2>
<ul><li>ICP fit: 0–30.</li><li>Country, company type and size fit: 0–20.</li><li>Evidence of a relevant business need: 0–20.</li><li>Timely public trigger: 0–15.</li><li>Evidence quality and freshness: 0–15.</li></ul>
<p>Set hard disqualifiers separately. For example: outside target geography, inactive business, competitor, wrong business model or no credible evidence that the company exists. A high numerical score should never override a disqualifier.</p>

<h2>Quality-control checklist</h2>
<ul><li>Can a reviewer open the cited source?</li><li>Does the source support the specific claim in the lead record?</li><li>Is the website the company's official domain?</li><li>Is the company within the target country, industry and size?</li><li>Are contact details explicitly public and correctly attributed?</li><li>Are inferred or uncertain details clearly labelled?</li><li>Has the record been checked for duplicates?</li><li>Have website terms, access restrictions and applicable privacy/outreach rules been reviewed?</li></ul>

<h2>Metrics that improve the SOP</h2>
<p>Track qualified leads per hour, qualification pass rate, duplicate rate, public-contact availability, source success rate, manual-review rate and the percentage of records rejected for weak evidence. Do not optimize only for the number of rows produced. A smaller list that consistently matches the ICP can be more useful than a large list that requires extensive cleanup.</p>

<h2>Use the template in FlowBot</h2>
<p>FlowBot Global Lead Finder lets you provide an SOP-style brief, select target countries and a campaign target, then review discovered records and export saved leads to Excel. The workflow is intended to make the research criteria reusable. It does not remove the need to inspect evidence, validate contact details or apply your own compliance review.</p>
${CTA}
<h2>Sources and further reading</h2><ul class="source-list"><li>${SOURCES.hubspotProspecting}</li><li>${SOURCES.linkedinPlaybook}</li><li>${SOURCES.salesforceProspecting}</li></ul>
<p class="small-note">This is an original operational template, not legal advice. Check current local requirements and source terms before collecting or contacting business leads.</p>
</article>`,
  ctaBand: '<div class="ctaband"><h2>Put your SOP into a campaign</h2><p>Use your target criteria and countries to start a structured research workflow.</p><a class="cta big" href="/app#lead-finder">Open FlowBot Global Lead Finder</a></div>',
  priority: "0.8", changefreq: "monthly"
}
];

const pages = articles.map((article) => ({
  ...article,
  schema: [{
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.desc,
    mainEntityOfPage: "https://flochatbot.com" + article.path,
    author: { "@type": "Organization", name: "FlowBot" },
    publisher: { "@type": "Organization", name: "FlowBot", url: "https://flochatbot.com/" },
    datePublished: "2026-12-15",
    dateModified: "2026-12-15"
  }]
}));

module.exports = { pages };
