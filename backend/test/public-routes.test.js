const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Every route that answers without a login, listed on purpose.
//
// Found on a live site: the AI Builder and the Chaos Test took anyone's request —
// one of them fetching a URL the caller chose — and the broadcast cron ran for
// anyone at all when CRON_SECRET happened to be unset. A route is public when
// someone decided it should be, not when a guard was forgotten, so this list is
// the decision and the test is the reminder.
const PUBLIC = new Set([
  // Providers call these; they have no session to carry.
  "POST /payments/webhook/:flowId/:provider",
  "POST /whatsapp/:id",
  "GET /meta/webhook/:id", "POST /meta/webhook/:id",
  "POST /green/webhook/:id", "POST /whapi/webhook/:id",
  "POST /whinta/webhook/:id", "POST /wasender/webhook/:id",
  "GET /payments/thanks", "GET /payments/simulated/:id",
  // Scheduled jobs, each behind CRON_SECRET and closed when it is unset.
  "GET /api/cron/global-leads", "POST /api/cron/global-leads", "GET /api/cron/broadcasts",
  // The widget and share links: the key in the URL is the credential.
  "POST /api/public/:key/chat", "GET /api/public/:key/updates",
  "GET /api/share/:key/flow", "GET /widget.js", "GET /chat/:key", "GET /share/:key",
  // Uptime, crawlers and the HTML shells, which hold nothing until the app logs in.
  "GET /api/health", "GET /api/healthz",
  "GET /robots.txt", "GET /sitemap.xml", "GET /llms.txt",
  "GET /app", "GET /admin", "GET /billing", "GET /Emailtracking",
]);

function routes() {
  const source = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const lines = source.split("\n");
  const guardedPrefixes = [...source.matchAll(/app\.use\(\s*"([^"]+)"\s*,\s*[^)]*requireAuth/g)].map((m) => m[1]);
  const found = [];
  lines.forEach((line, index) => {
    const match = /^\s*app\.(get|post|put|patch|delete)\(\s*"([^"]+)"\s*,/.exec(line);
    if (!match) return;
    const [, method, route] = match;
    const window = lines.slice(index, index + 3).join("\n");
    const guarded = /requireAuth|requireAdmin/.test(window) || guardedPrefixes.some((prefix) => route.startsWith(prefix));
    if (!guarded) found.push(`${method.toUpperCase()} ${route}`);
  });
  return found;
}

test("no route answers without a login unless it was meant to", () => {
  const unexpected = routes().filter((route) => !PUBLIC.has(route));
  assert.deepEqual(unexpected, [], `these routes have no auth guard:\n  ${unexpected.join("\n  ")}`);
});

test("the list has not rotted — every route on it still exists", () => {
  const open = new Set(routes());
  const gone = [...PUBLIC].filter((route) => !open.has(route));
  assert.deepEqual(gone, [], `listed as public but no longer open:\n  ${gone.join("\n  ")}`);
});

test("a cron endpoint with no secret configured is closed, not open", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  for (const name of ["/api/cron/broadcasts", "/api/cron/global-leads"]) {
    // The handler, not the first comment that happens to mention the path.
    const at = source.search(new RegExp(`(app\\.(get|post)\\(\\s*"${name.replace(/\//g, "\\/")}"|CronHandler\\s*\\()`));
    assert.ok(at >= 0, `${name} has no handler`);
    const body = source.slice(name.includes("global-leads") ? 0 : at, at + 900);
    assert.match(body, /CRON_SECRET/, `${name} must check the secret`);
    assert.match(body, /if\s*\(!secret\)\s*return res\.status\(503\)/, `${name} must refuse when it is unset`);
    assert.match(body, /timingSafeEqual/, `${name} must compare it in constant time`);
  }
});
