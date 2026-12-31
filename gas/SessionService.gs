/**
 * DigiClass UMM - Absen | Server-side session lifecycle.
 * Session records live in Database Utama; raw bearer tokens are never stored there.
 */
const AUTH_SESSION_DEFAULT_TTL_SECONDS = 60 * 60 * 8;
const AUTH_SESSION_SECRET_PROPERTY = "DIGICLASS_SESSION_PEPPER_V1";

function createAuthSession_(userId, options, expectedCredential) {
  options = options || {};
  if (!userId) throw new Error("AUTH_INVALID_USER");

  // Serialize the final credential-version check with session creation.
  // Expensive password KDF work has already completed before this lock is acquired.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const user = mainRepositoryFind_("Users", "user_id", userId);
    if (!user || user.account_status !== "active") throw new Error("AUTH_ACCOUNT_UNAVAILABLE");
    const credentials = mainRepositoryList_("Credentials", { user_id: userId, credential_status: "active" }, 2);
    if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_ || !credentials[0].verifier) {
      throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
    }
    const currentCredential = credentials[0];
    if (expectedCredential && !credentialSnapshotMatches_(currentCredential, expectedCredential)) {
      throw new Error("AUTH_CREDENTIAL_CHANGED_RETRY");
    }

    const token = createSessionBearerToken_();
    const issuedAt = new Date();
    const ttl = Math.max(300, Math.min(Number(options.ttlSeconds) || AUTH_SESSION_DEFAULT_TTL_SECONDS, 86400));
    const expiresAt = new Date(issuedAt.getTime() + ttl * 1000);
    const sessionId = Utilities.getUuid();
    repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "AuthSessions"), {
      session_id: sessionId, user_id: userId, session_token_hash: hashSessionToken_(token),
      token_version: 1, session_status: "active", issued_at: issuedAt.toISOString(),
      expires_at: expiresAt.toISOString(), last_seen_at: issuedAt.toISOString(),
      revoked_at: "", revoked_reason: "", device_label: String(options.deviceLabel || "").slice(0, 120),
      client_context_hash: "", created_at: issuedAt.toISOString()
    });
    return { sessionId: sessionId, sessionToken: token, expiresAt: expiresAt.toISOString() };
  } finally {
    lock.releaseLock();
  }
}

function validateAuthSession_(token) {
  if (typeof token !== "string" || token.length < 40 || token.length > 512) return null;
  const tokenHash = hashSessionToken_(token);
  const matches = mainRepositoryList_("AuthSessions", { session_token_hash: tokenHash }, 2);
  if (matches.length !== 1) return null;
  const session = matches[0];
  if (session.session_status !== "active" || !session.expires_at || Date.parse(session.expires_at) <= Date.now() || session.revoked_at) return null;
  const user = mainRepositoryFind_("Users", "user_id", session.user_id);
  if (!user || user.account_status !== "active") return null;
  const credentials = mainRepositoryList_("Credentials", { user_id: session.user_id, credential_status: "active" }, 2);
  if (credentials.length !== 1 || credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_ || !credentials[0].verifier) return null;
  const credentialUpdatedAt = Date.parse(credentials[0].updated_at);
  const sessionIssuedAt = Date.parse(session.issued_at);
  if (!isFinite(credentialUpdatedAt) || !isFinite(sessionIssuedAt) || credentialUpdatedAt > sessionIssuedAt) return null;
  return { sessionId: session.session_id, userId: session.user_id, issuedAt: session.issued_at, expiresAt: session.expires_at };
}

function revokeAuthSession_(sessionId, reason) {
  if (!sessionId) throw new Error("AUTH_SESSION_REQUIRED");
  const session = mainRepositoryFind_("AuthSessions", "session_id", sessionId);
  if (!session) return false;
  if (session.session_status === "revoked") return true;
  mainRepositoryUpdate_("AuthSessions", "session_id", sessionId, {
    session_status: "revoked", revoked_at: new Date().toISOString(),
    revoked_reason: String(reason || "logout").slice(0, 120)
  });
  return true;
}

function revokeAllUserSessions_(userId, reason) {
  if (!userId) throw new Error("AUTH_INVALID_USER");
  const sessions = mainRepositoryList_("AuthSessions", { user_id: userId, session_status: "active" }, 5000);
  sessions.forEach(function(session) { revokeAuthSession_(session.session_id, reason || "security_event"); });
  return sessions.length;
}

function createSessionBearerToken_() {
  return [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid()].join("").replace(/-/g, "");
}

function hashSessionToken_(token) {
  const secret = getSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature(token, secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, "");
}

/** Initialize the session pepper only during operator-controlled Admin bootstrap. */
function ensureSessionPepper_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const props = PropertiesService.getScriptProperties();
    let secret = props.getProperty(AUTH_SESSION_SECRET_PROPERTY);
    if (!secret) {
      secret = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid()].join("");
      props.setProperty(AUTH_SESSION_SECRET_PROPERTY, secret);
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
