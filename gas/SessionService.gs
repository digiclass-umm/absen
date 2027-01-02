/**
 * DigiClass UMM - Absen | Role-bound server-side session lifecycle.
 * Session records store only a hash of the bearer token and a verified assignment snapshot.
 */
const AUTH_SESSION_DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60;
const AUTH_SESSION_MAX_TTL_SECONDS = 30 * 24 * 60 * 60;
const AUTH_SESSION_SECRET_PROPERTY = "DIGICLASS_SESSION_PEPPER_V1";
const AUTH_ROLE_SCOPE_TYPES_ = Object.freeze({
  SUPER_ADMIN:"institution",CLASS_ADMIN:"tenant",LECTURER:"tenant",
  STUDENT:"tenant",DEAN:"faculty",RECTORATE:"institution"
});

function createAuthSession_(userId, options, expectedCredential, expectedAssignment) {
  options = options || {};
  if (!userId || !expectedAssignment || !expectedAssignment.assignment_id) {
    throw new Error("AUTH_ROLE_ASSIGNMENT_REQUIRED");
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    return createAuthSessionUnderLock_(userId, options, expectedCredential, expectedAssignment);
  } finally {
    lock.releaseLock();
  }
}

/** Caller must hold the project ScriptLock; used by atomic pre-auth finalization. */
function createAuthSessionUnderLock_(userId, options, expectedCredential, expectedAssignment) {
  options = options || {};
  if (!userId || !expectedAssignment || !expectedAssignment.assignment_id) {
    throw new Error("AUTH_ROLE_ASSIGNMENT_REQUIRED");
  }
  const user = mainRepositoryFind_("Users", "user_id", userId);
  if (!user || user.account_status !== "active") throw new Error("AUTH_ACCOUNT_UNAVAILABLE");

  const credentials = mainRepositoryList_("Credentials", {user_id:userId,credential_status:"active"}, 2);
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_ || !credentials[0].verifier) {
    throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  }
  const currentCredential = credentials[0];
  if (!expectedCredential || !credentialSnapshotMatches_(currentCredential, expectedCredential)) {
    throw new Error("AUTH_CREDENTIAL_CHANGED_RETRY");
  }

  const assignment = mainRepositoryFind_("RoleAssignments", "assignment_id", expectedAssignment.assignment_id);
  if (!assignment || assignment.user_id !== userId ||
      assignment.role_code !== expectedAssignment.role_code ||
      assignment.scope_type !== expectedAssignment.scope_type ||
      String(assignment.scope_id) !== String(expectedAssignment.scope_id) ||
      String(assignment.institution_id) !== String(expectedAssignment.institution_id) ||
      String(assignment.updated_at || "") !== String(expectedAssignment.updated_at || "") ||
      !isRoleAssignmentCurrentlyActive_(assignment, Date.now()) ||
      !isAssignmentScopeActiveForSession_(assignment)) {
    throw new Error("AUTH_ROLE_ASSIGNMENT_CHANGED_RETRY");
  }
  if (!assignment.updated_at || !assignment.institution_id || !assignment.scope_id) {
    throw new Error("AUTH_ROLE_ASSIGNMENT_INVALID");
  }

  const token = createSessionBearerToken_();
  const issuedAt = new Date();
  const ttl = Math.max(300, Math.min(Number(options.ttlSeconds) || AUTH_SESSION_DEFAULT_TTL_SECONDS, AUTH_SESSION_MAX_TTL_SECONDS));
  const expiresAt = new Date(issuedAt.getTime() + ttl * 1000);
  const sessionId = Utilities.getUuid();
  repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "AuthSessions"), {
    session_id:sessionId, user_id:userId, session_token_hash:hashSessionToken_(token),
    token_version:1, session_status:"active", issued_at:issuedAt.toISOString(),
    expires_at:expiresAt.toISOString(), last_seen_at:issuedAt.toISOString(),
    revoked_at:"", revoked_reason:"", device_label:String(options.deviceLabel || "").slice(0,120),
    client_context_hash:String(options.clientContextHash || ""), created_at:issuedAt.toISOString(),
    assignment_id:assignment.assignment_id, role_code:assignment.role_code,
    scope_type:assignment.scope_type, scope_id:assignment.scope_id,
    institution_id:assignment.institution_id, assignment_updated_at:assignment.updated_at,
    credential_id:currentCredential.credential_id, credential_updated_at:currentCredential.updated_at
  });
  return {
    sessionId:sessionId, sessionToken:token, expiresAt:expiresAt.toISOString(),
    assignmentId:assignment.assignment_id, roleCode:assignment.role_code,
    scopeType:assignment.scope_type, scopeId:assignment.scope_id,
    institutionId:assignment.institution_id
  };
}

function validateAuthSession_(token) {
  if (typeof token !== "string" || token.length < 40 || token.length > 512) return null;
  const tokenHash = hashSessionToken_(token);
  const matches = mainRepositoryList_("AuthSessions", {session_token_hash:tokenHash}, 2);
  if (matches.length !== 1) return null;
  const session = matches[0];
  if (session.session_status !== "active" || !session.expires_at ||
      Date.parse(session.expires_at) <= Date.now() || session.revoked_at) return null;

  const requiredBinding = ["assignment_id","role_code","scope_type","scope_id","institution_id",
    "assignment_updated_at","credential_id","credential_updated_at"];
  if (requiredBinding.some(function(field){return !session[field];})) return null;

  const user = mainRepositoryFind_("Users", "user_id", session.user_id);
  if (!user || user.account_status !== "active") return null;
  const assignment = mainRepositoryFind_("RoleAssignments", "assignment_id", session.assignment_id);
  if (!assignment || assignment.user_id !== session.user_id ||
      assignment.role_code !== session.role_code ||
      assignment.scope_type !== session.scope_type ||
      String(assignment.scope_id) !== String(session.scope_id) ||
      String(assignment.institution_id) !== String(session.institution_id) ||
      String(assignment.updated_at || "") !== String(session.assignment_updated_at) ||
      !isRoleAssignmentCurrentlyActive_(assignment, Date.now()) ||
      !isAssignmentScopeActiveForSession_(assignment)) return null;

  const credentials = mainRepositoryList_("Credentials", {user_id:session.user_id,credential_status:"active"}, 2);
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_ ||
      !credentials[0].verifier || credentials[0].credential_id !== session.credential_id ||
      String(credentials[0].updated_at || "") !== String(session.credential_updated_at)) return null;

  const sessionIssuedAt = Date.parse(session.issued_at);
  const credentialUpdatedAt = Date.parse(credentials[0].updated_at);
  if (!isFinite(credentialUpdatedAt) || !isFinite(sessionIssuedAt) || credentialUpdatedAt > sessionIssuedAt) return null;
  return {
    sessionId:session.session_id, userId:session.user_id, issuedAt:session.issued_at,
    expiresAt:session.expires_at, assignmentId:assignment.assignment_id,
    roleCode:assignment.role_code, scopeType:assignment.scope_type,
    scopeId:assignment.scope_id, institutionId:assignment.institution_id
  };
}

function isAssignmentScopeActiveForSession_(assignment) {
  if (!assignment || !assignment.scope_type || !assignment.scope_id || !assignment.institution_id) return false;
  if (AUTH_ROLE_SCOPE_TYPES_[String(assignment.role_code || "")] !== assignment.scope_type) return false;
  if (assignment.scope_type === "institution") {
    const institution = mainRepositoryFind_("Institutions", "institution_id", assignment.scope_id);
    return !!institution && institution.status === "active" &&
      String(institution.institution_id) === String(assignment.institution_id);
  }
  if (assignment.scope_type === "faculty") {
    const faculty = mainRepositoryFind_("OrganizationalUnits", "unit_id", assignment.scope_id);
    return !!faculty && faculty.status === "active" && faculty.unit_type === "faculty" &&
      String(faculty.institution_id) === String(assignment.institution_id);
  }
  if (assignment.scope_type === "tenant") {
    const tenant = mainRepositoryFind_("TenantDirectory", "tenant_id", assignment.scope_id);
    if (!tenant || tenant.tenant_status !== "active" ||
        String(tenant.institution_id) !== String(assignment.institution_id) ||
        !tenant.organizational_unit_id) return false;
    const unit = mainRepositoryFind_("OrganizationalUnits","unit_id",tenant.organizational_unit_id);
    return !!unit && unit.status === "active" &&
      String(unit.institution_id) === String(assignment.institution_id);
  }
  return false;
}

function revokeAuthSession_(sessionId, reason) {
  if (!sessionId) throw new Error("AUTH_SESSION_REQUIRED");
  const session = mainRepositoryFind_("AuthSessions", "session_id", sessionId);
  if (!session) return false;
  if (session.session_status === "revoked") return true;
  mainRepositoryUpdate_("AuthSessions", "session_id", sessionId, {
    session_status:"revoked", revoked_at:new Date().toISOString(),
    revoked_reason:String(reason || "logout").slice(0,120)
  });
  return true;
}

function revokeAllUserSessions_(userId, reason) {
  if (!userId) throw new Error("AUTH_INVALID_USER");
  const sessions = mainRepositoryList_("AuthSessions", {user_id:userId,session_status:"active"}, 5000);
  sessions.forEach(function(session){revokeAuthSession_(session.session_id,reason || "security_event");});
  return sessions.length;
}

function createSessionBearerToken_() {
  return [Utilities.getUuid(),Utilities.getUuid(),Utilities.getUuid(),Utilities.getUuid()].join("").replace(/-/g,"");
}

function hashSessionToken_(token) {
  const secret = getSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature(token,secret,Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g,"");
}

/** Initialize the session pepper only during operator-controlled Admin bootstrap. */
function ensureSessionPepper_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const props = PropertiesService.getScriptProperties();
    let secret = props.getProperty(AUTH_SESSION_SECRET_PROPERTY);
    if (!secret) {
      secret = [Utilities.getUuid(),Utilities.getUuid(),Utilities.getUuid()].join("");
      props.setProperty(AUTH_SESSION_SECRET_PROPERTY,secret);
    }
    if (String(secret).length < 64) throw new Error("AUTH_SESSION_PEPPER_INVALID");
    return secret;
  } finally {
    lock.releaseLock();
  }
}

/** Runtime reads fail closed; requests must never silently rotate a missing pepper. */
function getSessionPepper_() {
  const secret = PropertiesService.getScriptProperties().getProperty(AUTH_SESSION_SECRET_PROPERTY);
  if (!secret) throw new Error("AUTH_SESSION_PEPPER_MISSING");
  if (String(secret).length < 64) throw new Error("AUTH_SESSION_PEPPER_INVALID");
  return secret;
}
