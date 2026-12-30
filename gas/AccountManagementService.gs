/** Central account provisioning and role assignment. All calls require a trusted actor context. */
function createManagedAccount_(input, actor) {
  input = input || {};
  requireActorPermission_(actor, "account.create", "institution", input.institutionId);
  const name = cleanText_(input.fullName, 2, 120);
  const identifier = normalizeLoginIdentifier_(input.identifier);
  const type = String(input.identifierType || "").toUpperCase();
  if (["EMAIL", "NIM", "NIDN", "USERNAME"].indexOf(type) < 0) throw new Error("VALIDATION_IDENTIFIER_TYPE");

  const now = new Date().toISOString();
  const userId = Utilities.getUuid();
  const user = {
    user_id: userId,
    full_name: name,
    preferred_name: cleanText_(input.preferredName || name, 1, 80),
    primary_email: type === "EMAIL" ? identifier : "",
    phone_number: "",
    account_status: "pending_activation",
    profile_version: 1,
    email_verified_at: "",
    phone_verified_at: "",
    last_profile_update_at: now,
    created_at: now,
    updated_at: now,
    created_by: actor.userId,
    updated_by: actor.userId
  };
  const identifierRecord = {
    identifier_id: Utilities.getUuid(),
    user_id: userId,
    institution_id: input.institutionId,
    identifier_type: type,
    identifier_value: String(input.identifier).trim(),
    normalized_value: identifier,
    is_login_identifier: true,
    is_primary: true,
    verification_status: "unverified",
    verified_at: "",
    valid_from: now,
    valid_until: "",
    status: "active",
    created_at: now,
    updated_at: now,
    verified_by: ""
  };
  const accountSecurity = {
    user_id: userId,
    failed_attempt_count: 0,
    first_failed_at: "",
    last_failed_at: "",
    locked_until: "",
    security_status: "normal",
    last_successful_login_at: "",
    last_password_change_at: "",
    last_security_review_at: "",
    updated_at: now
  };

  const inserted = mainRepositoryInsertBatchIfUnique_("UserIdentifiers", {
    normalized_value: identifier,
    institution_id: input.institutionId,
    status: "active"
  }, [
    { sheetName: "Users", record: user },
    { sheetName: "UserIdentifiers", record: identifierRecord },
    { sheetName: "AccountSecurity", record: accountSecurity }
  ]);
  if (!inserted.inserted) throw new Error("IDENTIFIER_ALREADY_EXISTS");

  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "ACCOUNT_CREATED",
    targetType: "user",
    targetId: userId,
    outcome: "success",
    detail: { identifierType: type }
  });
  return { userId: userId, accountStatus: "pending_activation" };
}

function assignUserRole_(input, actor) {
  input = input || {};
  const roleCode = String(input.roleCode || "").toUpperCase();
  const scopeType = String(input.scopeType || "").toLowerCase();
  const scopeId = cleanText_(input.scopeId, 1, 120);
  const institutionId = cleanText_(input.institutionId, 1, 120);
  requireActorPermission_(actor, "role.assign", "institution", institutionId);

  const allowedScopes = {
    CLASS_ADMIN: "tenant",
    LECTURER: "tenant",
    STUDENT: "tenant",
    RECTORATE: "institution",
    DEAN: "faculty"
  };
  if (!allowedScopes[roleCode]) throw new Error("ROLE_NOT_ASSIGNABLE");
  if (allowedScopes[roleCode] !== scopeType) throw new Error("ROLE_SCOPE_MISMATCH");
  if (!mainRepositoryFind_("Users", "user_id", input.userId)) throw new Error("USER_NOT_FOUND");

  const scope = resolveRoleAssignmentScope_(scopeType, scopeId);
  if (String(scope.institution_id) !== institutionId) throw new Error("ROLE_SCOPE_INSTITUTION_MISMATCH");
  const identifiers = mainRepositoryList_("UserIdentifiers", {
    user_id: input.userId,
    institution_id: institutionId,
    status: "active"
  }, 2);
  if (!identifiers.length) throw new Error("USER_NOT_IN_INSTITUTION");

  const existing = mainRepositoryList_("RoleAssignments", {
    user_id: input.userId,
    role_code: roleCode,
    scope_type: scopeType,
    scope_id: scopeId,
    assignment_status: "active"
  }, 2);
  if (existing.length > 1) throw new Error("DUPLICATE_ROLE_ASSIGNMENT");
  if (existing.length === 1) {
    if(roleCode==="LECTURER") ensureLecturerTenantRecord_(scopeId,input.userId,actor);
    return { assignmentId: existing[0].assignment_id, alreadyAssigned: true };
  }

  const now = new Date().toISOString();
  const validFrom = input.validFrom ? new Date(input.validFrom) : new Date(now);
  const validUntil = input.validUntil ? new Date(input.validUntil) : null;
  if (!isFinite(validFrom.getTime()) || (validUntil && !isFinite(validUntil.getTime())) ||
      (validUntil && validUntil.getTime() <= validFrom.getTime())) throw new Error("VALIDATION_ROLE_DATES");

  const assignment = {
    assignment_id: Utilities.getUuid(),
    user_id: input.userId,
    role_code: roleCode,
    scope_type: scopeType,
    scope_id: scopeId,
    institution_id: institutionId,
    assignment_status: "active",
    valid_from: validFrom.toISOString(),
    valid_until: validUntil ? validUntil.toISOString() : "",
    granted_by: actor.userId,
    grant_reason: cleanText_(input.reason || "administrative assignment", 3, 300),
    revoked_at: "",
    revoked_by: "",
    created_at: now,
    updated_at: now
  };
  const roleInsert = mainRepositoryInsertBatchIfUnique_("RoleAssignments", {
    user_id: input.userId,
    role_code: roleCode,
    scope_type: scopeType,
    scope_id: scopeId,
    assignment_status: "active"
  }, [{ sheetName: "RoleAssignments", record: assignment }]);
  if (!roleInsert.inserted) {
    return { assignmentId: roleInsert.existing.assignment_id, alreadyAssigned: true };
  }
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "ROLE_ASSIGNED",
    targetType: "role_assignment",
    targetId: assignment.assignment_id,
    outcome: "success",
    detail: { roleCode: roleCode, scopeType: scopeType, scopeId: scopeId }
  });
  if(roleCode==="LECTURER") ensureLecturerTenantRecord_(scopeId,input.userId,actor);
  return { assignmentId: assignment.assignment_id, alreadyAssigned: false };
}

/** Idempotently creates the tenant-side lecturer record needed by teaching assignments. */
function ensureLecturerTenantRecord_(tenantId,userId,actor) {
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!tenant||tenant.tenant_status!=="active")throw new Error("ROLE_SCOPE_NOT_AVAILABLE");
  const db=getClassDatabaseForTenant_(tenantId);
  const lecturers=getRequiredSheet_(db,"Lecturers");
  let saved=repositoryFindOne_(lecturers,"user_id",userId);
  const created=!saved;
  const membershipSheet=getRequiredSheet_(db,"Memberships");
  let membership=repositoryList_(membershipSheet,{tenant_id:tenantId,user_id:userId,membership_type:"lecturer"},5)
    .find(function(x){return ["active","pending"].indexOf(String(x.membership_status))>=0;});
  const now=new Date().toISOString();
  if(!membership){
    membership={membership_id:Utilities.getUuid(),tenant_id:tenantId,user_id:userId,membership_type:"lecturer",
      membership_status:"active",joined_at:now,ended_at:"",source_request_id:"",profile_version:1,
      created_at:now,updated_at:now,approved_by:actor.userId||actor.user_id,approved_at:now};
    repositoryWithLock_(function(){
      const current=repositoryList_(membershipSheet,{tenant_id:tenantId,user_id:userId,membership_type:"lecturer"},5)
        .find(function(x){return ["active","pending"].indexOf(String(x.membership_status))>=0;});
      if(!current)repositoryAppend_(membershipSheet,membership);else membership=current;
    });
  }
  if(String(membership.membership_status)!=="active")throw new Error("LECTURER_MEMBERSHIP_NOT_ACTIVE");
  if(!saved){
    const identifiers=mainRepositoryList_("UserIdentifiers",{user_id:userId,institution_id:tenant.institution_id,status:"active"},10);
    const nidn=identifiers.find(function(x){return String(x.identifier_type).toUpperCase()==="NIDN";});
    const fallback=identifiers.find(function(x){return x.is_primary===true;})||identifiers[0]||{};
    const row={
      lecturer_record_id:Utilities.getUuid(),user_id:userId,membership_id:membership.membership_id,
      lecturer_code:String(nidn?nidn.identifier_value:(fallback.identifier_value||userId)),
      home_unit_id:tenant.organizational_unit_id||"",lecturer_status:"active",profile_version:1,
      created_at:now,updated_at:now
    };
    repositoryWithLock_(function(){
      const current=repositoryFindOne_(lecturers,"user_id",userId);
      if(!current)repositoryAppend_(lecturers,row);
    });
    saved=repositoryFindOne_(lecturers,"user_id",userId);
  } else if(!saved.membership_id){
    repositoryWithLock_(function(){repositoryUpdateByKey_(lecturers,"lecturer_record_id",saved.lecturer_record_id,{membership_id:membership.membership_id,updated_at:now});});
    saved=repositoryFindOne_(lecturers,"lecturer_record_id",saved.lecturer_record_id);
  } else if(String(saved.membership_id)!==String(membership.membership_id)){
    throw new Error("LECTURER_MEMBERSHIP_LINK_CONFLICT");
  }
  const affiliation=mainRepositoryList_("LecturerAffiliations",{user_id:userId,tenant_id:tenantId,status:"active"},2);
  if(!affiliation.length){
    mainRepositoryInsertBatchIfUnique_("LecturerAffiliations",{user_id:userId,tenant_id:tenantId,status:"active"},[{
      sheetName:"LecturerAffiliations",record:{
        affiliation_id:Utilities.getUuid(),user_id:userId,institution_id:tenant.institution_id,
        organizational_unit_id:tenant.organizational_unit_id||"",tenant_id:tenantId,
        affiliation_type:"teaching",status:"active",valid_from:now,valid_until:"",
        assigned_by:actor.userId||actor.user_id,created_at:now,updated_at:now
      }
    }]);
  }
  return {lecturerRecordId:saved&&saved.lecturer_record_id,created:created};
}

function resolveRoleAssignmentScope_(scopeType, scopeId) {
  if (scopeType === "institution") {
    const institution = mainRepositoryFind_("Institutions", "institution_id", scopeId);
    if (!institution || institution.status !== "active") throw new Error("ROLE_SCOPE_NOT_AVAILABLE");
    return { institution_id: institution.institution_id };
  }
  if (scopeType === "faculty" || scopeType === "department") {
    const unit = mainRepositoryFind_("OrganizationalUnits", "unit_id", scopeId);
    if (!unit || unit.status !== "active" || unit.unit_type !== scopeType) {
      throw new Error("ROLE_SCOPE_NOT_AVAILABLE");
    }
    return { institution_id: unit.institution_id };
  }
  if (scopeType === "tenant") {
    const tenant = mainRepositoryFind_("TenantDirectory", "tenant_id", scopeId);
    if (!tenant || tenant.tenant_status !== "active") throw new Error("ROLE_SCOPE_NOT_AVAILABLE");
    return { institution_id: tenant.institution_id };
  }
  throw new Error("ROLE_SCOPE_NOT_AVAILABLE");
}

function setManagedAccountStatus_(userId, status, actor, institutionId, reason) {
  requireActorPermission_(actor, "account.update", "institution", institutionId);
  const identifiers = mainRepositoryList_("UserIdentifiers", {
    user_id: userId,
    institution_id: institutionId,
    status: "active"
  }, 1);
  if (!identifiers.length) throw new Error("USER_NOT_IN_INSTITUTION");
  if (["active", "suspended", "disabled"].indexOf(status) < 0) throw new Error("INVALID_ACCOUNT_STATUS");
  if (status === "active") {
    const credentials = mainRepositoryList_("Credentials", { user_id: userId, credential_status: "active" }, 2);
    const assignments = mainRepositoryList_("RoleAssignments", { user_id: userId, assignment_status: "active" }, 20);
    const currentAssignments = assignments.filter(function(item) {
      return isRoleAssignmentCurrentlyActive_(item, Date.now());
    });
    if (credentials.length !== 1) throw new Error("ACCOUNT_CREDENTIAL_REQUIRED");
    if (!currentAssignments.length) throw new Error("ACCOUNT_ROLE_ASSIGNMENT_REQUIRED");
  }
  mainRepositoryUpdate_("Users", "user_id", userId, {
    account_status: status,
    updated_at: new Date().toISOString(),
    updated_by: actor.userId
  });
  if (status !== "active") revokeAllUserSessions_(userId, "account_" + status);
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "ACCOUNT_STATUS_CHANGED",
    targetType: "user",
    targetId: userId,
    outcome: "success",
    reasonCode: reason || status
  });
  return { success: true };
}

function requireActorPermission_(actor, permission, scopeType, scopeId) {
  const userId = actor && (actor.userId || actor.user_id);
  if (!userId) throw new Error("AUTH_REQUIRED");
  if (authorizeAction_(userId, permission, scopeType, scopeId) !== true) throw new Error("ACCESS_DENIED");
}

function cleanText_(value, min, max) {
  const text = String(value || "").trim();
  if (text.length < min || text.length > max) throw new Error("VALIDATION_TEXT");
  return text;
}


/**
 * Provision an initial external credential after an account has been created.
 * The raw secret is forwarded once to the broker and is never written to Sheets.
 */
function provisionManagedCredential_(userId, initialSecret, credentialType, actor, institutionId) {
  requireActorPermission_(actor, "account.create", "institution", institutionId);
  if (typeof initialSecret !== "string" || initialSecret.length < 6 || initialSecret.length > 512) {
    throw new Error("VALIDATION_CREDENTIAL_SECRET");
  }
  const type = String(credentialType || "PASSWORD").toUpperCase();
  if (["PASSWORD", "PIN"].indexOf(type) < 0) throw new Error("VALIDATION_CREDENTIAL_TYPE");
  if (type === "PIN" && !/^\d{6,12}$/.test(initialSecret)) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  if (type === "PASSWORD" && initialSecret.length < 12) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  if (!isCredentialBrokerConfigured_()) throw new Error("AUTH_BROKER_NOT_CONFIGURED");

  const user = mainRepositoryFind_("Users", "user_id", userId);
  if (!user || user.account_status !== "pending_activation") throw new Error("USER_NOT_FOUND");
  const identifiers = mainRepositoryList_("UserIdentifiers", {
    user_id: userId,
    institution_id: institutionId,
    status: "active"
  }, 2);
  if (!identifiers.length) throw new Error("USER_NOT_IN_INSTITUTION");

  // Reserve a credential row under a short lock before calling the external provider.
  // A retry can resume a reserved row after an uncertain network outcome.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  let credential;
  try {
    const existing = mainRepositoryList_("Credentials", { user_id: userId }, 2);
    if (existing.length > 1) throw new Error("CREDENTIAL_CONFIGURATION_INVALID");
    if (existing.length === 1) {
      credential = existing[0];
      if (credential.credential_status !== "reset_required" ||
          credential.verifier !== "FIREBASE_AUTH_PROVISIONING" ||
          String(credential.credential_type).toUpperCase() !== type) {
        throw new Error("CREDENTIAL_ALREADY_PROVISIONED");
      }
    } else {
      const now = new Date().toISOString();
      credential = {
        credential_id: Utilities.getUuid(),
        user_id: userId,
        credential_type: type.toLowerCase(),
        verifier: "FIREBASE_AUTH_PROVISIONING",
        salt: "",
        algorithm: "EXTERNAL",
        parameters_json: JSON.stringify({ provider: "firebase_auth", uid: userId, version: 1 }),
        pepper_version: "",
        credential_status: "reset_required",
        must_change_at_next_login: true,
        created_at: now,
        updated_at: now,
        expires_at: "",
        revoked_at: "",
        created_by: actor.userId
      };
      repositoryAppend_(getRequiredSheet_(getMainDatabase_(), "Credentials"), credential);
    }
  } finally {
    lock.releaseLock();
  }

  // Provider provisioning is idempotent by stable user UUID.
  const provider = callCredentialBroker_("provision", { uid: userId, secret: initialSecret });
  if (provider.provisioned !== true || provider.uid !== userId) {
    throw new Error("AUTH_PROVIDER_UNAVAILABLE");
  }

  const now = new Date().toISOString();
  mainRepositoryUpdate_("Credentials", "credential_id", credential.credential_id, {
    verifier: "FIREBASE_AUTH",
    credential_status: "active",
    must_change_at_next_login: true,
    updated_at: now
  });
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "ACCOUNT_CREDENTIAL_PROVISIONED",
    targetType: "user",
    targetId: userId,
    outcome: "success",
    detail: { credentialType: type, provider: "firebase_auth", mustChangeAtNextLogin: true }
  });
  return { success: true, userId: userId, mustChangeAtNextLogin: true };
}


/**
 * Privileged account recovery. The Admin Utama supplies a one-time temporary
 * PIN/password through the authenticated server RPC; it is never returned.
 * The operator must deliver it to the account holder through a separate trusted
 * channel. Recovery forces a credential change and invalidates all DigiClass sessions.
 */
function recoverManagedAccountCredential_(userId, temporarySecret, actor, institutionId) {
  requireActorPermission_(actor, "account.recover", "institution", institutionId);
  if (typeof temporarySecret !== "string" || temporarySecret.length < 6 || temporarySecret.length > 128) {
    throw new Error("VALIDATION_CREDENTIAL_SECRET");
  }
  const user = mainRepositoryFind_("Users", "user_id", userId);
  if (!user || ["active", "pending_activation"].indexOf(user.account_status) < 0) {
    throw new Error("USER_NOT_FOUND");
  }
  const identifiers = mainRepositoryList_("UserIdentifiers", {
    user_id: userId, institution_id: institutionId, status: "active"
  }, 2);
  if (identifiers.length !== 1) throw new Error("USER_NOT_IN_INSTITUTION");
  const credentials = mainRepositoryList_("Credentials", { user_id: userId }, 2);
  if (credentials.length !== 1 || credentials[0].credential_status !== "active" ||
      credentials[0].verifier !== "FIREBASE_AUTH") {
    throw new Error("CREDENTIAL_CONFIGURATION_INVALID");
  }
  const type = String(credentials[0].credential_type || "").toLowerCase();
  if (type === "pin" && !/^\d{6,12}$/.test(temporarySecret)) {
    throw new Error("VALIDATION_CREDENTIAL_SECRET");
  }
  if (type !== "pin" && temporarySecret.length < 12) {
    throw new Error("VALIDATION_CREDENTIAL_SECRET");
  }
  if (!isCredentialBrokerConfigured_()) throw new Error("AUTH_BROKER_NOT_CONFIGURED");

  // Revoke DigiClass sessions before changing the provider secret. If the
  // provider call or the following database write fails, the old sessions stay
  // revoked (fail-closed); the account holder can retry through the recovery path.
  revokeAllUserSessions_(userId, "credential_recovery_started");

  // Broker provisioning is idempotent by stable UID and updates the existing
  // Firebase credential. No raw secret is written to Sheets or returned.
  const provider = callCredentialBroker_("provision", { uid: userId, secret: temporarySecret });
  if (provider.provisioned !== true || provider.uid !== userId) throw new Error("AUTH_PROVIDER_UNAVAILABLE");

  const now = new Date().toISOString();
  mainRepositoryUpdate_("Credentials", "credential_id", credentials[0].credential_id, {
    verifier: "FIREBASE_AUTH",
    credential_status: "active",
    must_change_at_next_login: true,
    updated_at: now
  });
  writeAuditEvent_({
    actorUserId: actor.userId || actor.user_id,
    actionCode: "ACCOUNT_CREDENTIAL_RECOVERED",
    targetType: "user",
    targetId: userId,
    outcome: "success",
    detail: { credentialType: type, provider: "firebase_auth", mustChangeAtNextLogin: true }
  });
  return { success: true, userId: userId, mustChangeAtNextLogin: true, sessionsRevoked: true };
}


/** Institution-scoped account directory projection; credential material is never returned. */
function listManagedAccounts_(institutionId, actor) {
  requireActorPermission_(actor, "account.read", "institution", institutionId);
  const identifiers = mainRepositoryList_("UserIdentifiers", {institution_id:institutionId, status:"active"}, 5000);
  const users = mainRepositoryList_("Users", {}, 5000);
  const assignments = mainRepositoryList_("RoleAssignments", {}, 5000);
  const credentials = mainRepositoryList_("Credentials", {}, 5000);
  const credentialByUser = {};
  credentials.forEach(function(item) { credentialByUser[String(item.user_id)] = item; });
  const userById = {};
  const rolesByUser = {};
  users.forEach(function(user) { userById[String(user.user_id)] = user; });
  assignments.forEach(function(item) {
    if (item.assignment_status !== "active") return;
    const key = String(item.user_id);
    if (!rolesByUser[key]) rolesByUser[key] = [];
    rolesByUser[key].push({roleCode:item.role_code,scopeType:item.scope_type,scopeId:item.scope_id});
  });
  return identifiers.map(function(identifier) {
    const user = userById[String(identifier.user_id)] || {};
    return {
      userId:identifier.user_id,
      fullName:user.full_name || "",
      accountStatus:user.account_status || "unknown",
      credentialStatus:(credentialByUser[String(identifier.user_id)]||{}).credential_status||"not_provisioned",
      credentialType:(credentialByUser[String(identifier.user_id)]||{}).credential_type||"",
      identifierType:identifier.identifier_type,
      identifier:identifier.identifier_value,
      roles:rolesByUser[String(identifier.user_id)] || []
    };
  });
}
