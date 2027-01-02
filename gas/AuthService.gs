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
  if (candidates.length !== 1 || !isLoginIdentifierCurrentlyValid_(candidates[0],Date.now())) return null;
  const user = mainRepositoryFind_("Users", "user_id", candidates[0].user_id);
  if (!user || user.account_status !== "active") return null;
  return { user: user, identifier: candidates[0] };
}

function isLoginIdentifierCurrentlyValid_(identifier, nowMs) {
  if (!identifier || identifier.status !== "active" ||
      String(identifier.is_login_identifier).toLowerCase() !== "true") return false;
  const type = String(identifier.identifier_type || "").toUpperCase();
  if (type === "EMAIL" && String(identifier.verification_status || "").toLowerCase() !== "verified") return false;
  if (identifier.valid_from) {
    const validFrom = Date.parse(identifier.valid_from);
    if (!isFinite(validFrom) || nowMs < validFrom) return false;
  }
  if (identifier.valid_until) {
    const validUntil = Date.parse(identifier.valid_until);
    if (!isFinite(validUntil) || nowMs > validUntil) return false;
  }
  return true;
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

function authenticateWithSecret_(identifier, secret, selectedRole, context) {
  return beginLoginPreAuth_(identifier,secret,selectedRole,context || {});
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
