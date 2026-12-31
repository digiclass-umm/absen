/**
 * Authentication rate-limit primitives.
 * Attempt reservations and outcomes are append-only events serialized by ScriptLock.
 * Identifier fingerprints are keyed; raw identifiers are never persisted.
 */
const AUTH_RATE_WINDOW_SECONDS_ = 15 * 60;
const AUTH_RATE_MAX_FAILURES_ = 8;
const AUTH_RATE_MAX_EVENTS_PER_IDENTIFIER_ = 10000;

function createAuthIdentifierFingerprint_(identifier) {
  const normalized = normalizeLoginIdentifier_(identifier);
  const secret = getSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature("login:" + normalized, secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, "");
}

function listRecentAuthAttemptGroups_(fingerprint, now) {
  const cutoff = now.getTime() - AUTH_RATE_WINDOW_SECONDS_ * 1000;
  const events = mainRepositoryList_("AuthRateEvents", {identifier_fingerprint:fingerprint});
  if (events.length > AUTH_RATE_MAX_EVENTS_PER_IDENTIFIER_) throw new Error("AUTH_RATE_STORAGE_CAPACITY");
  const groups = Object.create(null);
  let legacyFailures = 0;
  events.forEach(function(event) {
    const occurredAt = Date.parse(event.occurred_at);
    if (!isFinite(occurredAt) || occurredAt < cutoff) return;
    // Read pre-v1.3 event values during the compatibility window.
    if (event.event_type === "login" && event.outcome === "failure") {
      legacyFailures++;
      return;
    }
    const correlationId = String(event.correlation_id || "");
    if (!correlationId) return;
    if (!groups[correlationId]) groups[correlationId] = {reserved:false, terminal:""};
    const group = groups[correlationId];
    if (event.event_type === "login_attempt_reserved" && event.outcome === "allowed") group.reserved = true;
    if (event.event_type === "login_failed" && event.outcome === "blocked") group.terminal = "failure";
    if (event.event_type === "login_succeeded" && event.outcome === "allowed" && group.terminal !== "failure") group.terminal = "success";
  });
  let count = legacyFailures;
  Object.keys(groups).forEach(function(key) {
    const group = groups[key];
    if (group.reserved && (!group.terminal || group.terminal === "failure")) count++;
  });
  return {count:count,events:events.length};
}

function reserveAuthAttempt_(identifier) {
  const fingerprint = createAuthIdentifierFingerprint_(identifier);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const now = new Date();
    const current = listRecentAuthAttemptGroups_(fingerprint, now);
    const correlationId = Utilities.getUuid();
    if (current.count >= AUTH_RATE_MAX_FAILURES_) {
      repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "AuthRateEvents"), {
        event_id:Utilities.getUuid(), event_type:"login_attempt_throttled", user_id:"",
        identifier_fingerprint:fingerprint, source_fingerprint:"", occurred_at:now.toISOString(),
        outcome:"throttled", policy_code:"LOGIN_IDENTIFIER_15M_8", correlation_id:correlationId
      });
      throw new Error("AUTH_RATE_LIMITED");
    }
    repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "AuthRateEvents"), {
      event_id:Utilities.getUuid(), event_type:"login_attempt_reserved", user_id:"",
      identifier_fingerprint:fingerprint, source_fingerprint:"", occurred_at:now.toISOString(),
      outcome:"allowed", policy_code:"LOGIN_ATTEMPT_RESERVATION", correlation_id:correlationId
    });
    return {fingerprint:fingerprint,correlationId:correlationId,reservedAt:now.toISOString()};
  } finally {
    lock.releaseLock();
  }
}

function finalizeAuthAttempt_(reservation, outcome, policyCode, userId) {
  if (!reservation || !reservation.fingerprint || !reservation.correlationId) {
    throw new Error("AUTH_RATE_RESERVATION_REQUIRED");
  }
  if (outcome !== "success" && outcome !== "failure") throw new Error("AUTH_RATE_OUTCOME_INVALID");
  const eventType = outcome === "success" ? "login_succeeded" : "login_failed";
  const eventOutcome = outcome === "success" ? "allowed" : "blocked";
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const existing = mainRepositoryList_("AuthRateEvents", {
      identifier_fingerprint:reservation.fingerprint,
      correlation_id:reservation.correlationId
    });
    const terminal = existing.filter(function(event) {
      return event.event_type === "login_failed" || event.event_type === "login_succeeded";
    });
    if (terminal.length) {
      if (terminal.length === 1 && terminal[0].event_type === eventType) return true;
      throw new Error("AUTH_RATE_RESERVATION_ALREADY_FINALIZED");
    }
    const reserved = existing.some(function(event) {
      return event.event_type === "login_attempt_reserved" && event.outcome === "allowed";
    });
    if (!reserved) throw new Error("AUTH_RATE_RESERVATION_NOT_FOUND");
    repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "AuthRateEvents"), {
      event_id:Utilities.getUuid(), event_type:eventType, user_id:String(userId || ""),
      identifier_fingerprint:reservation.fingerprint, source_fingerprint:"",
      occurred_at:new Date().toISOString(), outcome:eventOutcome,
      policy_code:String(policyCode || "LOGIN_DEFAULT").slice(0,80),
      correlation_id:reservation.correlationId
    });
    return true;
  } finally {
    lock.releaseLock();
  }
}

function getRecentAuthFailureCount_(fingerprint, now) {
  return listRecentAuthAttemptGroups_(fingerprint, now || new Date()).count;
}

function isAuthIdentifierRateLimited_(identifier) {
  const fingerprint = createAuthIdentifierFingerprint_(identifier);
  return getRecentAuthFailureCount_(fingerprint, new Date()) >= AUTH_RATE_MAX_FAILURES_;
}

/** Public student-registration limiter. Stores only keyed fingerprints in Script Cache. */
function enforceStudentRegistrationRateLimit_(tenantId, identifier) {
  const normalized = normalizeLoginIdentifier_(identifier);
  const secret = getSessionPepper_();
  const raw = "registration:" + String(tenantId) + ":" + normalized;
  const digest = Utilities.computeHmacSha256Signature(raw, secret, Utilities.Charset.UTF_8);
  const key = "reg_" + Utilities.base64EncodeWebSafe(digest).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const cache = CacheService.getScriptCache();
    const count = Number(cache.get(key) || 0);
    if (count >= 5) throw new Error("REGISTRATION_RATE_LIMITED");
    cache.put(key, String(count + 1), 900);
  } finally {
    lock.releaseLock();
  }
}
