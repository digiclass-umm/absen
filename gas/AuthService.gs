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
    profile: {
      userId: identity.user.user_id,
      fullName: identity.user.full_name,
      email: identity.user.primary_email || "",
      mustChangeAtNextLogin: verification.mustChangeAtNextLogin === true
    }
  };
}

function verifyCredentialSecret_(userId, secret) {
  const credentials = mainRepositoryList_("Credentials", {
    user_id: userId,
    credential_status: "active"
  }, 2);
  if (credentials.length !== 1 || credentials[0].verifier !== "FIREBASE_AUTH") {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  const providerResult = callCredentialBroker_("verify", { uid: userId, secret: secret });
  return {
    verified: providerResult.verified === true && providerResult.uid === userId,
    mustChangeAtNextLogin: String(credentials[0].must_change_at_next_login).toLowerCase() === "true"
  };
}

function logoutCurrentSession_(sessionToken) {
  const context = validateAuthSession_(sessionToken);
  if (!context) return { success: true };
  revokeAuthSession_(context.sessionId, "user_logout");
  return { success: true };
}

function isCredentialChangeRequired_(userId) {
  const credentials = mainRepositoryList_("Credentials", {
    user_id: userId,
    credential_status: "active"
  }, 2);
  if (credentials.length !== 1 || credentials[0].verifier !== "FIREBASE_AUTH") {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  return String(credentials[0].must_change_at_next_login).toLowerCase() === "true";
}

function changeOwnCredentialSecret_(currentSecret, newSecret, actor) {
  if (!actor || !actor.userId) throw new Error("AUTH_REQUIRED");
  const credentials = mainRepositoryList_("Credentials", {
    user_id: actor.userId,
    credential_status: "active"
  }, 2);
  if (credentials.length !== 1 || credentials[0].verifier !== "FIREBASE_AUTH") {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  const type = String(credentials[0].credential_type || "password").toLowerCase();
  if (typeof currentSecret !== "string" || currentSecret.length < 6 || currentSecret.length > 512) {
    throw new Error("AUTH_INVALID_CREDENTIALS");
  }
  if (typeof newSecret !== "string" || newSecret.length > 128) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  if (type === "pin") {
    if (!/^\d{6,12}$/.test(newSecret)) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  } else if (newSecret.length < 12) {
    throw new Error("VALIDATION_CREDENTIAL_SECRET");
  }

  const result = callCredentialBroker_("rotate", {
    uid: actor.userId,
    currentSecret: currentSecret,
    newSecret: newSecret
  });
  if (result.rotated !== true || result.uid !== actor.userId) throw new Error("AUTH_PROVIDER_UNAVAILABLE");

  const now = new Date().toISOString();
  mainRepositoryUpdate_("Credentials", "credential_id", credentials[0].credential_id, {
    must_change_at_next_login: false,
    updated_at: now
  });
  const security = mainRepositoryFind_("AccountSecurity", "user_id", actor.userId);
  if (security) mainRepositoryUpdate_("AccountSecurity", "user_id", actor.userId, {
    last_password_change_at: now,
    updated_at: now
  });
  revokeAllUserSessions_(actor.userId, "credential_changed");
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "CREDENTIAL_CHANGED",
    targetType: "user",
    targetId: actor.userId,
    outcome: "success",
    detail: { credentialType: type, provider: "firebase_auth" }
  });
  return { success: true, reauthenticate: true };
}
