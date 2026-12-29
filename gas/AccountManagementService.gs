/** Central account provisioning and role assignment. All calls require a trusted actor context. */
function createManagedAccount_(input, actor) {
  requireActorPermission_(actor, "account.create", "institution", input.institutionId);
  const name = cleanText_(input.fullName, 2, 120);
  const identifier = normalizeLoginIdentifier_(input.identifier);
  const type = String(input.identifierType || "").toUpperCase();
  if (["EMAIL","NIM","NIDN","USERNAME"].indexOf(type)<0) throw new Error("VALIDATION_IDENTIFIER_TYPE");
  const existing = mainRepositoryList_("UserIdentifiers", { normalized_value: identifier, institution_id: input.institutionId, status: "active" }, 1);
  if (existing.length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  const now = new Date().toISOString(), userId = Utilities.getUuid();
  mainRepositoryInsert_("Users", { user_id:userId, full_name:name, preferred_name:cleanText_(input.preferredName || name,1,80), primary_email:type==="EMAIL"?identifier:"", phone_number:"", account_status:"pending_activation", profile_version:1, email_verified_at:"", phone_verified_at:"", last_profile_update_at:now, created_at:now, updated_at:now, created_by:actor.userId, updated_by:actor.userId });
  mainRepositoryInsert_("UserIdentifiers", { identifier_id:Utilities.getUuid(), user_id:userId, institution_id:input.institutionId, identifier_type:type, identifier_value:String(input.identifier).trim(), normalized_value:identifier, is_login_identifier:true, is_primary:true, verification_status:"unverified", verified_at:"", valid_from:now, valid_until:"", status:"active", created_at:now, updated_at:now, verified_by:"" });
  mainRepositoryInsert_("AccountSecurity", { user_id:userId, failed_attempt_count:0, first_failed_at:"", last_failed_at:"", locked_until:"", security_status:"normal", last_successful_login_at:"", last_password_change_at:"", last_security_review_at:"", updated_at:now });
  writeAuditEvent_({actorUserId:actor.userId, actionCode:"ACCOUNT_CREATED", targetType:"user", targetId:userId, outcome:"success", detail:{identifierType:type}});
  return {userId:userId, accountStatus:"pending_activation"};
}
function assignUserRole_(input, actor) {
  requireActorPermission_(actor, "role.assign", input.scopeType, input.scopeId);
  const allowed = ["CLASS_ADMIN","LECTURER","STUDENT","RECTORATE","DEAN"];
  if (allowed.indexOf(input.roleCode)<0) throw new Error("ROLE_NOT_ASSIGNABLE");
  if (!mainRepositoryFind_("Users","user_id",input.userId)) throw new Error("USER_NOT_FOUND");
  const now = new Date().toISOString();
  const assignment = {assignment_id:Utilities.getUuid(),user_id:input.userId,role_code:input.roleCode,scope_type:input.scopeType,scope_id:input.scopeId,institution_id:input.institutionId,assignment_status:"active",valid_from:input.validFrom||now,valid_until:input.validUntil||"",granted_by:actor.userId,grant_reason:cleanText_(input.reason||"administrative assignment",3,300),revoked_at:"",revoked_by:"",created_at:now,updated_at:now};
  mainRepositoryInsert_("RoleAssignments",assignment);
  writeAuditEvent_({actorUserId:actor.userId,actionCode:"ROLE_ASSIGNED",targetType:"role_assignment",targetId:assignment.assignment_id,outcome:"success",detail:{roleCode:input.roleCode,scopeType:input.scopeType,scopeId:input.scopeId}});
  return {assignmentId:assignment.assignment_id};
}
function setManagedAccountStatus_(userId, status, actor, institutionId, reason) {
  requireActorPermission_(actor, "account.update", "institution", institutionId);
  const identifiers=mainRepositoryList_("UserIdentifiers",{user_id:userId,institution_id:institutionId,status:"active"},1);
  if(!identifiers.length) throw new Error("USER_NOT_IN_INSTITUTION");
  if (["active","suspended","disabled"].indexOf(status)<0) throw new Error("INVALID_ACCOUNT_STATUS");
  mainRepositoryUpdate_("Users","user_id",userId,{account_status:status,updated_at:new Date().toISOString(),updated_by:actor.userId});
  if (status!=="active") revokeAllUserSessions_(userId,"account_"+status);
  writeAuditEvent_({actorUserId:actor.userId,actionCode:"ACCOUNT_STATUS_CHANGED",targetType:"user",targetId:userId,outcome:"success",reasonCode:reason||status});
  return {success:true};
}
function requireActorPermission_(actor, permission, scopeType, scopeId) {
  const userId = actor && (actor.userId || actor.user_id);
  if (!userId) throw new Error("AUTH_REQUIRED");
  if (authorizeAction_(userId, permission, scopeType, scopeId) !== true) throw new Error("ACCESS_DENIED");
}
function cleanText_(value,min,max) { const s=String(value||"").trim(); if(s.length<min||s.length>max) throw new Error("VALIDATION_TEXT"); return s; }