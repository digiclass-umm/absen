import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/AuthRateLimitService.gs", import.meta.url), "utf8");
let events = [];
let uuid = 0;
let lockAvailable = true;

function runtime() {
  const rateSheet = {};
  const sandbox = {
    Date, String, Array, Object, Error, isFinite,
    normalizeLoginIdentifier_(value) {
      const normalized = String(value || "").trim().toLowerCase();
      if (!normalized || normalized.length > 190) throw new Error("AUTH_INVALID_IDENTIFIER");
      return normalized;
    },
    getSessionPepper_() { return "p".repeat(64); },
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      computeHmacSha256Signature(value) { return Array.from(value).map((char) => char.charCodeAt(0)); },
      base64EncodeWebSafe(bytes) { return bytes.join("-"); },
      getUuid() { uuid++; return "uuid-" + uuid; }
    },
    LockService: {
      getScriptLock() {
        return { tryLock() { return lockAvailable; }, releaseLock() {} };
      }
    },
    getMainDatabase_() { return {}; },
    getRequiredSheet_() { return rateSheet; },
    mainRepositoryList_(sheetName, filters) {
      assert.equal(sheetName, "AuthRateEvents");
      return events.filter((event) => Object.entries(filters || {}).every(([key, value]) =>
        String(event[key]) === String(value)
      ));
    },
    repositoryAppend_(_sheet, record) { events.push({ ...record }); return record; }
  };
  vm.runInNewContext(source, sandbox, { filename: "AuthRateLimitService.gs" });
  return sandbox;
}

function reset() { events = []; uuid = 0; lockAvailable = true; }

test("authentication attempt is reserved before verification and eight pending attempts block the next", () => {
  reset();
  const api = runtime();
  for (let i = 0; i < 8; i++) api.reserveAuthAttempt_("User@example.com");
  assert.throws(() => api.reserveAuthAttempt_("user@example.com"), /AUTH_RATE_LIMITED/);
  assert.equal(events.filter((event) => event.event_type === "login_attempt_reserved").length, 8);
  assert.equal(events.at(-1).event_type, "login_attempt_throttled");
  assert.ok(events.every((event) => !JSON.stringify(event).includes("User@example.com")));
});

test("failed attempts count while successful attempts do not erase failure history", () => {
  reset();
  const api = runtime();
  for (let i = 0; i < 7; i++) {
    const reservation = api.reserveAuthAttempt_("user@example.com");
    api.finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID");
  }
  const successful = api.reserveAuthAttempt_("user@example.com");
  api.finalizeAuthAttempt_(successful, "success", "LOGIN_SUCCESS", "user-1");
  const eighth = api.reserveAuthAttempt_("user@example.com");
  assert.ok(eighth.correlationId);
  assert.throws(() => api.reserveAuthAttempt_("user@example.com"), /AUTH_RATE_LIMITED/);
});

test("attempt finalization is idempotent and cannot change a terminal outcome", () => {
  reset();
  const api = runtime();
  const reservation = api.reserveAuthAttempt_("user@example.com");
  assert.equal(api.finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID"), true);
  assert.equal(api.finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID"), true);
  assert.throws(
    () => api.finalizeAuthAttempt_(reservation, "success", "LOGIN_SUCCESS"),
    /AUTH_RATE_RESERVATION_ALREADY_FINALIZED/
  );
  assert.equal(events.filter((event) => event.event_type === "login_failed").length, 1);
});

test("legacy failure events remain counted during the event-format compatibility window", () => {
  reset();
  const api = runtime();
  events.push({
    event_id: "legacy-1", event_type: "login", outcome: "failure",
    identifier_fingerprint: api.createAuthIdentifierFingerprint_("user@example.com"),
    occurred_at: new Date().toISOString(), correlation_id: "legacy-correlation"
  });
  assert.equal(api.isAuthIdentifierRateLimited_("user@example.com"), false);
  assert.equal(api.getRecentAuthFailureCount_(api.createAuthIdentifierFingerprint_("user@example.com")), 1);
});

test("rate limiting fails closed when the shared lock cannot be acquired", () => {
  reset();
  const api = runtime();
  lockAvailable = false;
  assert.throws(() => api.reserveAuthAttempt_("user@example.com"), /RATE_LIMIT_BUSY/);
  assert.equal(events.length, 0);
});
