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
- `SERPER_API_KEY`: required for live web discovery, candidate discovery, public-contact search and decision-maker search.
- `BRIGHTDATA_API_KEY` and `BRIGHTDATA_UNLOCKER_ZONE`: optional but recommended together. When both are configured, Bright Data Web Unlocker fetches each discovered public page for deeper HTML extraction; Serper remains responsible for discovery and search-result enrichment.
- `BRIGHTDATA_TIMEOUT_MS`: optional request timeout (default 30 seconds, clamped to 10–45 seconds).
- `BRIGHTDATA_MODE`: defaults to `on_demand`: try inexpensive direct HTTP first and use Bright Data when direct access is blocked or fails. Set to `always` only when you explicitly want every page fetched through Bright Data.
- `BRIGHTDATA_MAX_CONCURRENT`: per-worker Bright Data concurrency (default 3, bounded 1–8).
- `LEAD_PAGE_CACHE_ENTRIES`: per-worker in-memory page cache size (default 100; five-minute TTL).

Without the LLM key, the planner uses deterministic SOP keyword rules and country-specific source selection. Without the search key, the user can still create and inspect plans, but live discovery is disabled and no synthetic leads are generated.

## Government portal source registry

The initial curated source catalogue includes official-source candidates for India, United States, United Kingdom, Canada, Australia, Germany, France, Singapore, New Zealand, South Africa, Brazil, United Arab Emirates and Japan. Country names and ISO-2 codes are accepted for the wider ISO country list; countries without a curated entry are still eligible for agent-led source research.

A portal in a plan is a **candidate**, not proof that FlowBot can query its records. Each portal needs a verified access method before production use: official API, open-data download, licensed provider or permitted search interface. Some registries require API credentials, paid access, manual account access or prohibit automated collection. The first version records candidate sources and uses search-provider discovery; it does not yet ship bespoke authenticated API adapters for every national registry.

## Durable background worker

Discovery is persisted in `global_lead_jobs` in PostgreSQL. A job stores its task list, current task index, retry count, next retry time and lease expiry. The worker claims work with PostgreSQL row locking (`FOR UPDATE SKIP LOCKED`), processes one country/query task per tick, and checkpoints successful tasks. If a process exits while holding a job, its lease expires and another worker can reclaim it. Lead writes are idempotent through the campaign/country/business/website unique key.

### Running the worker

For a persistent Node host (recommended when the app is deployed serverlessly), run a separate backend process with the same `DATABASE_URL` and provider environment:

```bash
npm run worker --prefix backend
```

The worker polls PostgreSQL, processes queued work, retries temporary provider failures with backoff, and exits cleanly on SIGINT/SIGTERM. Run one or more worker instances; PostgreSQL row locking prevents two workers from claiming the same available job.

A Vercel Cron endpoint is also configured at `/api/cron/global-leads` as a once-daily fallback (compatible with Vercel Hobby limits). Set `CRON_SECRET` in the Vercel project environment; Vercel sends it as a Bearer token. Each invocation processes one task. The dedicated persistent worker is required for continuous multi-task progress; deploy it on a long-running Node host with the same PostgreSQL database and environment variables.

### Job controls

The campaign API and UI support **Pause**, **Resume** and **Stop**. Pause prevents the worker from taking more candidates/tasks and preserves the current task checkpoint; Resume continues the paused job; Stop permanently cancels that job while keeping already saved leads. A Stop cannot be resumed; starting again requires a new run.

Failed research tasks get at most **two total attempts** (the initial attempt plus one retry). Attempt counts are persisted before work starts. If a worker process restarts while a task is in progress, the expired lease is recorded as a failed task and skipped; the system does not automatically retry abandoned work after a restart. A FlowBot owner can manually requeue a failed task.

### Subscription quotas

Global Lead Finder quota is enforced on the backend and shared across all campaigns for the account:

| Plan | Allowance | Reset |
| --- | ---: | --- |
| Free | 20 unique qualified leads | Lifetime |
| Starter | 500 unique qualified leads | Daily |
| Scale | 1,500 unique qualified leads | Daily |

Only successfully saved, unique, qualified leads count. This includes validated business records and buyer-intent records that meet the campaign's qualification score. A PostgreSQL account lock and usage ledger prevent concurrent campaigns/workers from exceeding the allowance. Starter/Scale daily usage resets using the account's saved timezone offset. When the allowance is exhausted, running research is automatically paused; after the daily reset or a plan upgrade, the user can resume.

## Data quality and safety

- Business records keep their country, source URL, source label, discovery query, search snippet and discovery timestamp.
- Email addresses are extracted only from the same public website domain. A found address is labelled `public_on_website`, not "verified" or "deliverable".
- Missing email stays missing. No guessed email is presented as found.
- Government portal pages are not supposed to be treated as proof of a registered business.
- The current discovery pass is a candidate-finding workflow, not a complete national registry export. Coverage varies by country, provider, query and source access.
- Respect website terms, robots policies, rate limits, privacy and anti-spam requirements. Public availability does not equal marketing consent.
- No outbound email is sent by this module. Email sending, OAuth/SMTP sender connections, opt-out/suppression management, bounce handling and approval gates are a separate integration phase.

## Current implementation limits

- Each discovery task performs a bounded Serper search pass and a single-page same-domain email extraction. By default, a low-cost direct HTTP fetch is attempted first; Bright Data Web Unlocker is used when the direct fetch is blocked or fails. Set `BRIGHTDATA_MODE=always` to prioritize Bright Data for every page. Bright Data failures fall back to direct HTTP.
- Bright Data concurrency is bounded per worker process (default three; configurable from one to eight). A five-minute in-memory cache coalesces duplicate in-flight requests and shares fetched pages between evidence and contact extraction.
- The lead evidence records whether the page came from Bright Data, direct fetch, or direct fallback, plus a bounded error message when applicable. Serper remains in use for initial discovery, contact enrichment snippets and decision-maker searches.
- The PostgreSQL job queue, task checkpoints, lease recovery, pause/resume/cancel controls and bounded retries are implemented. Continuous progress requires the separate long-running Node worker described above; Vercel Hobby cron is only a once-daily fallback and is not a substitute for that worker.
- The current queue does not enforce a provider-spend budget or guarantee that the requested target lead count will be reached. Treat the target as a planning goal, not a guaranteed result count.
- Government portal entries are curated/discovered candidates; direct portal-specific API adapters must be added country by country after verifying official API documentation and access terms.
- Email syntax/DNS/MX verification is not implemented; public website extraction is not mailbox verification.
- Automatic recurring campaign schedules are not included.

## Recommended next implementation milestones

1. Country adapter SDK with official API connectors and per-source terms/rate-limit metadata.
2. Provider-spend budgets, target-count enforcement and more precise progress reporting.
3. Better global deduplication, business entity resolution, phone extraction and country-specific validation.
4. Email verification providers and evidence-based lead scoring.
5. Gmail/Google Workspace OAuth, Microsoft 365 OAuth and SMTP sender profiles; human approval, suppression lists, opt-out and bounce handling before sending.
