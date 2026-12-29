/**
 * DigiClass UMM - Absen | Authentication orchestration.
 * Credential verification deliberately fails closed until a production-grade verifier/IdP is configured.
 */
function normalizeLoginIdentifier_(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized || normalized.length > 190) throw new Error("AUTH_INVALID_IDENTIFIER");
  return normalized;
}

function resolveLoginIdentity_(identifier) {
  const normalized = normalizeLoginIdentifier_(identifier);
  const candidates = mainRepositoryList_("UserIdentifiers", { normalized_value: normalized, is_login_identifier: true, status: "active" }, 2);
  if (candidates.length !== 1) return null;
  const user = mainRepositoryFind_("Users", "user_id", candidates[0].user_id);
  if (!user || user.account_status !== "active") return null;
  return { user: user, identifier: candidates[0] };
}

function authenticateWithSecret_(identifier, secret, context) {
  // This endpoint is not wired to the public router yet. Do not accept plaintext credentials
  // until a reviewed KDF or trusted identity-provider adapter is implemented.
  if (typeof secret !== "string" || !secret || secret.length > 512) {
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }
  let normalizedIdentifier;
  try { normalizedIdentifier = normalizeLoginIdentifier_(identifier); } catch (error) {
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }
  if (isAuthIdentifierRateLimited_(normalizedIdentifier)) {
    return { success: false, error: "AUTH_TEMPORARILY_UNAVAILABLE" };
  }
  const identity = resolveLoginIdentity_(normalizedIdentifier);
  if (!identity) {
    recordAuthRateEvent_(normalizedIdentifier, "failure", "LOGIN_INVALID");
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }
  const accountSecurity = mainRepositoryFind_("AccountSecurity", "user_id", identity.user.user_id);
  if (accountSecurity && accountSecurity.locked_until && Date.parse(accountSecurity.locked_until) > Date.now()) {
    return { success: false, error: "AUTH_TEMPORARILY_UNAVAILABLE" };
  }
  const verification = verifyCredentialSecret_(identity.user.user_id, secret);
  if (!verification || verification.verified !== true) {
    recordAuthRateEvent_(normalizedIdentifier, "failure", "LOGIN_INVALID");
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }
  recordAuthRateEvent_(normalizedIdentifier, "success", "LOGIN_SUCCESS");
  const session = createAuthSession_(identity.user.user_id, context || {});
  return {
    success: true,
    session: session,
    profile: { userId: identity.user.user_id, fullName: identity.user.full_name, email: identity.user.primary_email || "" }
  };
}

function verifyCredentialSecret_(userId, secret) {
  // Security gate: never substitute SHA-256/HMAC for a password KDF.
  // Implement only after selecting and testing a secure KDF or external IdP.
  throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
}

function logoutCurrentSession_(sessionToken) {
  const context = validateAuthSession_(sessionToken);
  if (!context) return { success: true };
  revokeAuthSession_(context.sessionId, "user_logout");
  return { success: true };
}