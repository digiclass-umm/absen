/** Authentication rate-limit primitives. Fingerprints are keyed and never store raw identifiers. */
const AUTH_RATE_WINDOW_SECONDS_ = 15 * 60;
const AUTH_RATE_MAX_FAILURES_ = 8;
function createAuthIdentifierFingerprint_(identifier) {
  const normalized = normalizeLoginIdentifier_(identifier);
  const secret = getOrCreateSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature("login:" + normalized, secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, "");
}
function recordAuthRateEvent_(identifier, outcome, policyCode) {
  const now = new Date();
  const fingerprint = createAuthIdentifierFingerprint_(identifier);
  const record = {
    event_id: Utilities.getUuid(), event_type: "login", user_id: "",
    identifier_fingerprint: fingerprint, source_fingerprint: "",
    occurred_at: now.toISOString(), outcome: outcome === "success" ? "success" : "failure",
    policy_code: String(policyCode || "LOGIN_DEFAULT").slice(0, 80), correlation_id: Utilities.getUuid()
  };
  mainRepositoryInsert_("AuthRateEvents", record);
  return getRecentAuthFailureCount_(fingerprint, now);
}
function getRecentAuthFailureCount_(fingerprint, now) {
  now = now || new Date();
  const cutoff = now.getTime() - AUTH_RATE_WINDOW_SECONDS_ * 1000;
  const events = mainRepositoryList_("AuthRateEvents", { identifier_fingerprint: fingerprint }, 5000);
  return events.filter(function(event) {
    return event.outcome === "failure" && Date.parse(event.occurred_at) >= cutoff;
  }).length;
}
function isAuthIdentifierRateLimited_(identifier) {
  const fingerprint = createAuthIdentifierFingerprint_(identifier);
  return getRecentAuthFailureCount_(fingerprint, new Date()) >= AUTH_RATE_MAX_FAILURES_;
}

/** Public student-registration limiter. Stores only keyed fingerprints in Script Cache. */
function enforceStudentRegistrationRateLimit_(tenantId, identifier) {
  const normalized=normalizeLoginIdentifier_(identifier);
  const secret=getOrCreateSessionPepper_();
  const raw="registration:"+String(tenantId)+":"+normalized;
  const digest=Utilities.computeHmacSha256Signature(raw,secret,Utilities.Charset.UTF_8);
  const key="reg_"+Utilities.base64EncodeWebSafe(digest).replace(/[^A-Za-z0-9_-]/g,"").slice(0,40);
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(5000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const cache=CacheService.getScriptCache(), count=Number(cache.get(key)||0);
    if(count>=5) throw new Error("REGISTRATION_RATE_LIMITED");
    cache.put(key,String(count+1),900);
  } finally { lock.releaseLock(); }
}
