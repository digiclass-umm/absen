/**
 * Two-stage login pre-authentication.
 * A password/PIN never creates a full session until one server-verified assignment is selected.
 */
const LOGIN_PREAUTH_TTL_SECONDS_ = 120;
const LOGIN_PREAUTH_MAX_ATTEMPTS_ = 3;

function beginLoginPreAuth_(identifier, secret, selectedRole, context) {
  let normalizedIdentifier;
  try { normalizedIdentifier = normalizeLoginIdentifier_(identifier); }
  catch (_error) { return {success:false,error:"AUTH_INVALID_CREDENTIALS"}; }
  let reservation;
  try {
    reservation = reserveAuthAttempt_(normalizedIdentifier);
  } catch (error) {
    const code = String(error && error.message || "");
    if (code === "AUTH_RATE_LIMITED" || code === "RATE_LIMIT_BUSY" || code === "AUTH_RATE_STORAGE_CAPACITY") {
      return {success:false,error:"AUTH_TEMPORARILY_UNAVAILABLE"};
    }
    throw error;
  }
  if (typeof secret !== "string" || !secret || secret.length > 512) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_INVALID","");
    return {success:false,error:"AUTH_INVALID_CREDENTIALS"};
  }

  const resolved = resolveLoginIdentityForRole_(normalizedIdentifier,selectedRole);
  if (!resolved) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_INVALID","");
    return {success:false,error:"AUTH_INVALID_CREDENTIALS"};
  }
  resolved.assignments = resolved.assignments.filter(function(item) {
    return isAssignmentScopeActiveForSession_(item);
  });
  if (!resolved.assignments.length) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_INVALID","");
    return {success:false,error:"AUTH_INVALID_CREDENTIALS"};
  }
  const userId = resolved.identity.user.user_id;
  const security = mainRepositoryFind_("AccountSecurity","user_id",userId);
  if (security && security.locked_until && Date.parse(security.locked_until) > Date.now()) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_ACCOUNT_LOCKED",userId);
    return {success:false,error:"AUTH_TEMPORARILY_UNAVAILABLE"};
  }

  let verification;
  try { verification = verifyCredentialSecret_(userId,secret); }
  catch (_error) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_VERIFICATION_UNAVAILABLE",userId);
    return {success:false,error:"AUTH_TEMPORARILY_UNAVAILABLE"};
  }
  if (!verification || verification.verified !== true) {
    finalizeAuthAttempt_(reservation,"failure","LOGIN_INVALID",userId);
    return {success:false,error:"AUTH_INVALID_CREDENTIALS"};
  }

  let challenge;
  try {
    challenge = issueLoginPreAuthChallenge_(resolved,verification.credential,context || {});
    finalizeAuthAttempt_(reservation,"success","LOGIN_PREAUTH_VERIFIED",userId);
  } catch (error) {
    try { finalizeAuthAttempt_(reservation,"failure","LOGIN_PREAUTH_FAILED",userId); } catch (_ignored) {}
    if (challenge && challenge.challengeId) revokeLoginPreAuthChallenge_(challenge.challengeId,"preauth_issue_failed");
    const code = String(error && error.message || "");
    if (code === "RATE_LIMIT_BUSY" || code === "AUTH_ROLE_ASSIGNMENT_CHANGED_RETRY") {
      return {success:false,error:"AUTH_TEMPORARILY_UNAVAILABLE"};
    }
    throw error;
  }

  return {
    success:true,
    preAuthToken:challenge.token,
    expiresAt:challenge.expiresAt,
    roleCode:resolved.roleCode,
    assignments:challenge.assignments,
    mustChangeAtNextLogin:verification.mustChangeAtNextLogin === true
  };
}

function issueLoginPreAuthChallenge_(resolved, expectedCredential, context) {
  if (!resolved || !resolved.identity || !resolved.identity.user || !expectedCredential ||
      !Array.isArray(resolved.assignments) || !resolved.assignments.length) {
    throw new Error("AUTH_PREAUTH_CONTEXT_INVALID");
  }
  const token = createLoginPreAuthToken_();
  const challengeHash = hashLoginPreAuthToken_(token);
  const contextFingerprint = createLoginContextFingerprint_(context);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOGIN_PREAUTH_TTL_SECONDS_ * 1000);
  const assignmentSnapshots = resolved.assignments.map(function(item) {
    return {assignment_id:String(item.assignment_id),updated_at:String(item.updated_at || "")};
  });
  if (assignmentSnapshots.some(function(item){return !item.assignment_id || !item.updated_at;})) {
    throw new Error("AUTH_ROLE_ASSIGNMENT_INVALID");
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  let challengeId = "";
  try {
    const user = mainRepositoryFind_("Users","user_id",resolved.identity.user.user_id);
    if (!user || user.account_status !== "active") throw new Error("AUTH_ACCOUNT_UNAVAILABLE");
    const credentials = mainRepositoryList_("Credentials",{user_id:user.user_id,credential_status:"active"},2);
    if (credentials.length !== 1 || !credentialSnapshotMatches_(credentials[0],expectedCredential)) {
      throw new Error("AUTH_CREDENTIAL_CHANGED_RETRY");
    }
    const currentAssignments = mainRepositoryList_("RoleAssignments",{
      user_id:user.user_id,role_code:resolved.roleCode,assignment_status:"active"
    },5000).filter(function(item){
      return isRoleAssignmentCurrentlyActive_(item,Date.now()) && isAssignmentScopeActiveForSession_(item);
    });
    const currentSnapshots = currentAssignments.map(function(item) {
      return {assignment_id:String(item.assignment_id),updated_at:String(item.updated_at || "")};
    }).sort(function(a,b){return a.assignment_id.localeCompare(b.assignment_id);});
    const expectedSnapshots = assignmentSnapshots.slice().sort(function(a,b){return a.assignment_id.localeCompare(b.assignment_id);});
    if (currentSnapshots.length !== expectedSnapshots.length ||
        currentSnapshots.some(function(item,index){
          return item.assignment_id !== expectedSnapshots[index].assignment_id ||
            item.updated_at !== expectedSnapshots[index].updated_at;
        })) {
      throw new Error("AUTH_ROLE_ASSIGNMENT_CHANGED_RETRY");
    }

    const challengeSheet = getRequiredSheet_(getMainDatabase_(),"SecurityChallenges");
    const previous = mainRepositoryList_("SecurityChallenges",{
      user_id:user.user_id,purpose:"login_pre_auth",challenge_status:"pending"
    },5000);
    previous.forEach(function(item) {
      repositoryUpdateByKey_(challengeSheet,"challenge_id",item.challenge_id,{
        challenge_status:"revoked",revoked_at:now.toISOString()
      });
    });

    challengeId = Utilities.getUuid();
    repositoryAppend_(challengeSheet,{
      challenge_id:challengeId,user_id:user.user_id,identifier_id:resolved.identity.identifier.identifier_id,
      challenge_type:"login_pre_auth",challenge_hash:challengeHash,challenge_status:"pending",
      expires_at:expiresAt.toISOString(),attempt_count:0,max_attempts:LOGIN_PREAUTH_MAX_ATTEMPTS_,
      issued_at:now.toISOString(),verified_at:now.toISOString(),consumed_at:"",revoked_at:"",
      created_by:"SYSTEM",purpose:"login_pre_auth",role_code:resolved.roleCode,
      assignment_ids_json:JSON.stringify(assignmentSnapshots),selected_assignment_id:"",
      credential_id:credentials[0].credential_id,credential_updated_at:credentials[0].updated_at,
      context_fingerprint:contextFingerprint
    });
  } finally {
    lock.releaseLock();
  }

  return {
    challengeId:challengeId,token:token,expiresAt:expiresAt.toISOString(),
    assignments:resolved.assignments.map(function(item){return buildLoginAssignmentChoice_(item);})
  };
}

function completeLoginPreAuth_(preAuthToken, selectedAssignmentId, context) {
  if (typeof preAuthToken !== "string" || preAuthToken.length < 40 || preAuthToken.length > 512 ||
      typeof selectedAssignmentId !== "string" || !selectedAssignmentId) {
    return {success:false,error:"AUTH_INVALID_PREAUTH"};
  }
  const challengeHash = hashLoginPreAuthToken_(preAuthToken);
  const contextFingerprint = createLoginContextFingerprint_(context || {});
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return {success:false,error:"AUTH_TEMPORARILY_UNAVAILABLE"};
  try {
    const matches = mainRepositoryList_("SecurityChallenges",{challenge_hash:challengeHash},2);
    if (matches.length !== 1) return {success:false,error:"AUTH_INVALID_PREAUTH"};
    const challenge = matches[0];
    if (challenge.purpose !== "login_pre_auth" || challenge.challenge_type !== "login_pre_auth" ||
        challenge.challenge_status !== "pending") return {success:false,error:"AUTH_INVALID_PREAUTH"};

    const challengeSheet = getRequiredSheet_(getMainDatabase_(),"SecurityChallenges");
    const now = new Date();
    if (!challenge.expires_at || Date.parse(challenge.expires_at) <= now.getTime()) {
      repositoryUpdateByKey_(challengeSheet,"challenge_id",challenge.challenge_id,{
        challenge_status:"expired",revoked_at:now.toISOString()
      });
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }
    if (Number(challenge.attempt_count) >= Number(challenge.max_attempts || LOGIN_PREAUTH_MAX_ATTEMPTS_)) {
      repositoryUpdateByKey_(challengeSheet,"challenge_id",challenge.challenge_id,{
        challenge_status:"locked",revoked_at:now.toISOString()
      });
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }
    if (challenge.context_fingerprint && challenge.context_fingerprint !== contextFingerprint) {
      incrementLoginPreAuthAttempt_(challenge,challengeSheet,now);
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }

    let assignmentSnapshots;
    try { assignmentSnapshots = JSON.parse(String(challenge.assignment_ids_json || "[]")); }
    catch (_error) { assignmentSnapshots = []; }
    if (!Array.isArray(assignmentSnapshots) || !assignmentSnapshots.some(function(item) {
      return item && String(item.assignment_id) === selectedAssignmentId;
    })) {
      incrementLoginPreAuthAttempt_(challenge,challengeSheet,now);
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }

    const user = mainRepositoryFind_("Users","user_id",challenge.user_id);
    if (!user || user.account_status !== "active") {
      repositoryUpdateByKey_(challengeSheet,"challenge_id",challenge.challenge_id,{
        challenge_status:"revoked",revoked_at:now.toISOString()
      });
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }
    const credentials = mainRepositoryList_("Credentials",{user_id:challenge.user_id,credential_status:"active"},2);
    if (credentials.length !== 1 || credentials[0].credential_id !== challenge.credential_id ||
        String(credentials[0].updated_at || "") !== String(challenge.credential_updated_at || "") ||
        credentials[0].algorithm !== CREDENTIAL_KDF_ALGORITHM_) {
      repositoryUpdateByKey_(challengeSheet,"challenge_id",challenge.challenge_id,{
        challenge_status:"revoked",revoked_at:now.toISOString()
      });
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }

    const assignment = mainRepositoryFind_("RoleAssignments","assignment_id",selectedAssignmentId);
    const snapshot = assignmentSnapshots.find(function(item){return String(item.assignment_id) === selectedAssignmentId;});
    if (!assignment || !snapshot || assignment.user_id !== challenge.user_id ||
        assignment.role_code !== challenge.role_code ||
        String(assignment.updated_at || "") !== String(snapshot.updated_at || "") ||
        !isRoleAssignmentCurrentlyActive_(assignment,now.getTime()) ||
        !isAssignmentScopeActiveForSession_(assignment)) {
      incrementLoginPreAuthAttempt_(challenge,challengeSheet,now);
      return {success:false,error:"AUTH_INVALID_PREAUTH"};
    }

    repositoryUpdateByKey_(challengeSheet,"challenge_id",challenge.challenge_id,{
      challenge_status:"consumed",selected_assignment_id:selectedAssignmentId,consumed_at:now.toISOString()
    });
    const session = createAuthSessionUnderLock_(challenge.user_id,{
      deviceLabel:String(context && context.deviceLabel || ""),
      clientContextHash:contextFingerprint
    },credentials[0],assignment);
    return {
      success:true,session:session,
      profile:{userId:user.user_id,fullName:user.full_name,email:user.primary_email || "",
        mustChangeAtNextLogin:isCredentialChangeRequired_(user.user_id)},
      authorization:{roleCode:assignment.role_code,assignmentId:assignment.assignment_id,
        scopeType:assignment.scope_type,scopeId:assignment.scope_id,institutionId:assignment.institution_id}
    };
  } finally {
    lock.releaseLock();
  }
}

function incrementLoginPreAuthAttempt_(challenge, sheet, now) {
  const next = Number(challenge.attempt_count || 0) + 1;
  repositoryUpdateByKey_(sheet,"challenge_id",challenge.challenge_id,{
    attempt_count:next,
    challenge_status:next >= Number(challenge.max_attempts || LOGIN_PREAUTH_MAX_ATTEMPTS_) ? "locked" : "pending",
    revoked_at:next >= Number(challenge.max_attempts || LOGIN_PREAUTH_MAX_ATTEMPTS_) ? now.toISOString() : ""
  });
}

function revokeLoginPreAuthChallenge_(challengeId, reason) {
  if (!challengeId) return false;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const sheet = getRequiredSheet_(getMainDatabase_(),"SecurityChallenges");
    const challenge = mainRepositoryFind_("SecurityChallenges","challenge_id",challengeId);
    if (!challenge || challenge.challenge_status !== "pending") return false;
    repositoryUpdateByKey_(sheet,"challenge_id",challengeId,{
      challenge_status:"revoked",revoked_at:new Date().toISOString()
    });
    return true;
  } finally {
    lock.releaseLock();
  }
}

function createLoginPreAuthToken_() {
  return [Utilities.getUuid(),Utilities.getUuid(),Utilities.getUuid(),Utilities.getUuid()].join("").replace(/-/g,"");
}

function hashLoginPreAuthToken_(token) {
  const secret = getSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature("login-preauth:" + token,secret,Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g,"");
}

function createLoginContextFingerprint_(context) {
  context = context || {};
  const normalized = {
    deviceLabel:String(context.deviceLabel || "").trim().slice(0,80),
    userAgent:String(context.userAgent || "").trim().slice(0,200)
  };
  if (!normalized.deviceLabel && !normalized.userAgent) return "";
  const secret = getSessionPepper_();
  const bytes = Utilities.computeHmacSha256Signature(JSON.stringify(normalized),secret,Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g,"");
}

function buildLoginAssignmentChoice_(assignment) {
  let label = "";
  if (assignment.scope_type === "tenant") {
    const tenant = mainRepositoryFind_("TenantDirectory","tenant_id",assignment.scope_id);
    label = tenant && tenant.tenant_name || "Ruang kelas";
  } else if (assignment.scope_type === "faculty") {
    const unit = mainRepositoryFind_("OrganizationalUnits","unit_id",assignment.scope_id);
    label = unit && unit.unit_name || "Fakultas";
  } else if (assignment.scope_type === "institution") {
    const institution = mainRepositoryFind_("Institutions","institution_id",assignment.scope_id);
    label = institution && institution.institution_name || "Institusi";
  }
  return {
    assignmentId:assignment.assignment_id,roleCode:assignment.role_code,
    scopeType:assignment.scope_type,scopeId:assignment.scope_id,
    institutionId:assignment.institution_id,label:label
  };
}
