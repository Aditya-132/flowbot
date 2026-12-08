"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { configuredOwnerEmails, isOwnerEmail, requireOwner } = require("../admin");

function withEnv(values, fn) {
  const previous = {};
  for (const key of ["FLOWBOT_ADMIN_EMAILS", "FLOWBOT_ADMIN_EMAIL"]) {
    previous[key] = process.env[key];
    if (Object.prototype.hasOwnProperty.call(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
  try { fn(); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("owner allowlist parses and normalizes comma-separated emails", () => {
  withEnv({ FLOWBOT_ADMIN_EMAILS: " Owner@Example.com, second@example.com " }, () => {
    assert.deepEqual(configuredOwnerEmails(), ["owner@example.com", "second@example.com"]);
    assert.equal(isOwnerEmail("OWNER@example.com"), true);
    assert.equal(isOwnerEmail("other@example.com"), false);
  });
});

test("single owner email fallback works when the list is unset", () => {
  withEnv({ FLOWBOT_ADMIN_EMAIL: "owner@example.com" }, () => {
    assert.deepEqual(configuredOwnerEmails(), ["owner@example.com"]);
  });
});

test("owner middleware fails closed when no owner email is configured", () => {
  withEnv({}, () => {
    let statusCode = 0;
    let payload;
    let nextCalled = false;
    const res = {
      status(code) { statusCode = code; return this; },
      json(body) { payload = body; return this; },
    };
    requireOwner({ user: { email: "owner@example.com" } }, res, () => { nextCalled = true; });
    assert.equal(statusCode, 503);
    assert.equal(payload.code, "ADMIN_NOT_CONFIGURED");
    assert.equal(nextCalled, false);
  });
});

test("owner middleware rejects non-allowlisted users and accepts the owner", () => {
  withEnv({ FLOWBOT_ADMIN_EMAILS: "owner@example.com" }, () => {
    let statusCode = 0;
    let payload;
    const res = {
      status(code) { statusCode = code; return this; },
      json(body) { payload = body; return this; },
    };
    let nextCalled = false;
    requireOwner({ user: { email: "customer@example.com" } }, res, () => { nextCalled = true; });
    assert.equal(statusCode, 403);
    assert.equal(payload.code, "ADMIN_FORBIDDEN");
    assert.equal(nextCalled, false);
    requireOwner({ user: { email: "OWNER@example.com" } }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  });
});
