/**
 * DigiClass UMM - Absen | GAS-native authentication orchestration.
 * Login remains disabled at the public router until verifier/runtime and session transport gates pass.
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

/**
 * Resolve the requested login path against the actual identifier type and
 * currently valid role assignments. This does not create a session.
 */
function resolveLoginIdentityForRole_(identifier, selectedRole) {
  const roleCode = String(selectedRole || "").trim().toUpperCase();
  if (!LOGIN_IDENTIFIER_TYPES_BY_ROLE_[roleCode]) return null;
  const identity = resolveLoginIdentity_(identifier);
  if (!identity || !isLoginIdentifierTypeAllowedForRole_(roleCode, identity.identifier.identifier_type)) return null;
  const assignments = mainRepositoryList_("RoleAssignments", {
    user_id: identity.user.user_id,
    role_code: roleCode,
    assignment_status: "active"
  }, 5000);
  const now = Date.now();
  const activeAssignments = assignments.filter(function(item) {
    return isRoleAssignmentCurrentlyActive_(item, now);
  });
  if (!activeAssignments.length) return null;
  return { identity: identity, roleCode: roleCode, assignments: activeAssignments };
}

function authenticateWithSecret_(identifier, secret, context) {
  let normalizedIdentifier;
  try { normalizedIdentifier = normalizeLoginIdentifier_(identifier); }
  catch (_error) { return { success: false, error: "AUTH_INVALID_CREDENTIALS" }; }

  // Reserve the attempt atomically before identity lookup or expensive KDF work.
  let reservation;
  try {
    reservation = reserveAuthAttempt_(normalizedIdentifier);
  } catch (error) {
    const code = String(error && error.message || "");
    if (code === "AUTH_RATE_LIMITED" || code === "RATE_LIMIT_BUSY" ||
        code === "AUTH_RATE_STORAGE_CAPACITY") {
      return { success: false, error: "AUTH_TEMPORARILY_UNAVAILABLE" };
    }
    throw error;
  }

  if (typeof secret !== "string" || !secret || secret.length > 512) {
    finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID", "");
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }

  const identity = resolveLoginIdentity_(normalizedIdentifier);
  if (!identity) {
    finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID", "");
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }

  const accountSecurity = mainRepositoryFind_("AccountSecurity", "user_id", identity.user.user_id);
  if (accountSecurity && accountSecurity.locked_until && Date.parse(accountSecurity.locked_until) > Date.now()) {
    finalizeAuthAttempt_(reservation, "failure", "LOGIN_ACCOUNT_LOCKED", identity.user.user_id);
    return { success: false, error: "AUTH_TEMPORARILY_UNAVAILABLE" };
  }

  let verification;
  try {
    verification = verifyCredentialSecret_(identity.user.user_id, secret);
  } catch (_error) {
    finalizeAuthAttempt_(reservation, "failure", "LOGIN_VERIFICATION_UNAVAILABLE", identity.user.user_id);
    return { success: false, error: "AUTH_TEMPORARILY_UNAVAILABLE" };
  }
  if (!verification || verification.verified !== true) {
    finalizeAuthAttempt_(reservation, "failure", "LOGIN_INVALID", identity.user.user_id);
    return { success: false, error: "AUTH_INVALID_CREDENTIALS" };
  }

  let session = null;
  try {
    session = createAuthSession_(identity.user.user_id, context || {}, verification.credential);
    finalizeAuthAttempt_(reservation, "success", "LOGIN_SUCCESS", identity.user.user_id);
  } catch (error) {
    // If the terminal rate event cannot be committed, do not leave a usable session.
    if (session && session.sessionId) revokeAuthSession_(session.sessionId, "auth_rate_event_failed");
    throw error;
  }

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
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_) {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  return {
    verified: verifyCredentialRecord_(credentials[0], secret),
    mustChangeAtNextLogin: String(credentials[0].must_change_at_next_login).toLowerCase() === "true",
    credential: credentials[0]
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
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_ ||
      !credentials[0].verifier) return true;
  return String(credentials[0].must_change_at_next_login).toLowerCase() === "true";
}

function changeOwnCredentialSecret_(currentSecret, newSecret, actor) {
  if (!actor || !actor.userId) throw new Error("AUTH_REQUIRED");
  const credentials = mainRepositoryList_("Credentials", {
    user_id: actor.userId,
    credential_status: "active"
  }, 2);
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_) {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  const current = credentials[0];
  if (!verifyCredentialRecord_(current, currentSecret)) throw new Error("AUTH_INVALID_CREDENTIALS");
  const replacement = createCredentialRecord_(actor.userId, newSecret, current.credential_type, actor.userId, false);
  const now = new Date().toISOString();
  // Revoke existing sessions before the compare-and-update. A concurrent login
  // using the old verifier is rejected by createAuthSession_ after this update.
  revokeAllUserSessions_(actor.userId, "credential_changed");
  try {
    mainRepositoryUpdateIfUnchanged_("Credentials", "credential_id", current.credential_id,
      credentialSnapshotExpectedValues_(current), {
        verifier: replacement.verifier,
        salt: replacement.salt,
        algorithm: replacement.algorithm,
        parameters_json: replacement.parameters_json,
        pepper_version: replacement.pepper_version,
        must_change_at_next_login: false,
        updated_at: now
      });
  } catch (error) {
    if (String(error && error.message) === "REPOSITORY_CONFLICT") throw new Error("AUTH_CREDENTIAL_CHANGED_RETRY");
    throw error;
  }
  const security = mainRepositoryFind_("AccountSecurity", "user_id", actor.userId);
  if (security) mainRepositoryUpdate_("AccountSecurity", "user_id", actor.userId, {
    last_password_change_at: now,
    updated_at: now
  });
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "CREDENTIAL_CHANGED",
    targetType: "user",
    targetId: actor.userId,
    outcome: "success",
    detail: { credentialType: current.credential_type, verifier: CREDENTIAL_KDF_ALGORITHM_ }
  });
  return { success: true, reauthenticate: true };
}
