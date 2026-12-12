# Global Business Intelligence & Lead Finder

FlowBot's country-first lead research workspace. A user supplies a country list and a standard operating procedure (SOP); FlowBot creates a separate research strategy for each country, selects relevant official-source candidates, searches public business information, extracts same-domain business email addresses from public websites, and stores evidence.

## User workflow

1. Create a mission with country names or ISO-2 codes, an SOP, and a lead target.
2. Build the country plan. Seeded official portals are matched to the SOP; when configured, the agent also searches for additional government portals and uses an LLM planner to create country-specific search queries and qualification rules.
3. Review the candidate portals and the agent's rationale.
4. Run a discovery pass. The search provider returns public web results; FlowBot records business candidates, source URLs, snippets, timestamps, and any same-domain email address found in the result website HTML.
5. Review leads and evidence before any outreach.

## Autonomous planning

The planner uses the SOP to select source categories (company/business registers, MSME/small-business registers, procurement, trade, startup, licensing and industry registers). It can use an OpenAI-compatible reasoning endpoint to produce independent business-type, keyword, exclusion, qualification and country-specific query strategies.

Configuration:
- `GLOBAL_AGENT_LLM_API_KEY`: optional LLM key for the planner.
- `GLOBAL_AGENT_LLM_BASE_URL`: optional OpenAI-compatible base URL; defaults to `https://api.z.ai/api/paas/v4`.
- `GLOBAL_AGENT_LLM_MODEL`: optional model; defaults to `glm-4.7-flash`.
- `SERPER_API_KEY`: required for live web discovery and dynamic government-portal candidate research.

Without the LLM key, the planner uses deterministic SOP keyword rules and country-specific source selection. Without the search key, the user can still create and inspect plans, but live discovery is disabled and no synthetic leads are generated.

## Government portal source registry

The initial curated source catalogue includes official-source candidates for India, United States, United Kingdom, Canada, Australia, Germany, France, Singapore, New Zealand, South Africa, Brazil, United Arab Emirates and Japan. Country names and ISO-2 codes are accepted for the wider ISO country list; countries without a curated entry are still eligible for agent-led source research.

A portal in a plan is a **candidate**, not proof that FlowBot can query its records. Each portal needs a verified access method before production use: official API, open-data download, licensed provider or permitted search interface. Some registries require API credentials, paid access, manual account access or prohibit automated collection. The first version records candidate sources and uses search-provider discovery; it does not yet ship bespoke authenticated API adapters for every national registry.

## Data quality and safety

- Business records keep their country, source URL, source label, discovery query, search snippet and discovery timestamp.
- Email addresses are extracted only from the same public website domain. A found address is labelled `public_on_website`, not "verified" or "deliverable".
- Missing email stays missing. No guessed email is presented as found.
- Government portal pages are not supposed to be treated as proof of a registered business.
- The current discovery pass is a candidate-finding workflow, not a complete national registry export. Coverage varies by country, provider, query and source access.
- Respect website terms, robots policies, rate limits, privacy and anti-spam requirements. Public availability does not equal marketing consent.
- No outbound email is sent by this module. Email sending, OAuth/SMTP sender connections, opt-out/suppression management, bounce handling and approval gates are a separate integration phase.

## Current implementation limits

- The first release performs a bounded web-search pass and one-page same-domain email extraction. It does not crawl entire sites or bypass login/captcha/paywalls.
- Government portal entries are curated/discovered candidates; direct portal-specific API adapters must be added country by country after verifying official API documentation and access terms.
- Search is synchronous and bounded by the hosting request timeout. A durable multi-hour autonomous worker/queue, pause/resume scheduling and automatic recurring runs are not included yet.
- Email syntax/DNS/MX verification is not implemented; public website extraction is not mailbox verification.

## Recommended next implementation milestones

1. Durable job queue with checkpoint/resume, pause, cancel, budget enforcement and a worker/cron runner.
2. Country adapter SDK with official API connectors and per-source terms/rate-limit metadata.
3. Better global deduplication, business entity resolution, phone extraction and country-specific validation.
4. Email verification providers and evidence-based lead scoring.
5. Gmail/Google Workspace OAuth, Microsoft 365 OAuth and SMTP sender profiles; human approval, suppression lists, opt-out and bounce handling before sending.
