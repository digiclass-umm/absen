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