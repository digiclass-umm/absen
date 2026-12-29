/** Student self-registration and scoped membership review. */
function submitStudentRegistration_(input) {
  const tenantId=cleanText_(input.tenantId,3,100), fullName=cleanText_(input.fullName,2,120), studentNo=cleanText_(input.studentNumber,3,40);
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!tenant||tenant.tenant_status!=="active") throw new Error("TENANT_NOT_AVAILABLE");
  const now=new Date().toISOString(), requestId=Utilities.getUuid();
  const identifier=normalizeLoginIdentifier_(input.email||studentNo);
  const duplicate=mainRepositoryList_("UserIdentifiers",{institution_id:tenant.institution_id,normalized_value:identifier,status:"active"},1);
  if(duplicate.length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  mainRepositoryInsert_("TenantRequests",{request_id:requestId,institution_id:tenant.institution_id,organizational_unit_id:tenant.organizational_unit_id,requested_tenant_code:tenant.tenant_code,requested_tenant_name:tenant.tenant_name,requested_by:"self_registration:"+identifier,request_reason:JSON.stringify({fullName:fullName,studentNumber:studentNo,email:String(input.email||"").trim()}),request_status:"pending",reviewed_by:"",reviewed_at:"",review_note:"",approved_at:"",created_at:now,updated_at:now});
  return {requestId:requestId,status:"pending"};
}
function reviewStudentMembership_(requestId, decision, tenantId, actor, note) {
  if(["approved","rejected"].indexOf(decision)<0) throw new Error("INVALID_REVIEW_DECISION");
  requireActorPermission_(actor,"membership.approve","class",tenantId);
  const request=mainRepositoryFind_("TenantRequests","request_id",requestId);
  if(!request||request.request_status!=="pending"||request.requested_tenant_code!==mainRepositoryFind_("TenantDirectory","tenant_id",tenantId).tenant_code) throw new Error("REQUEST_NOT_REVIEWABLE");
  const now=new Date().toISOString();
  mainRepositoryUpdate_("TenantRequests","request_id",requestId,{request_status:decision,reviewed_by:actor.userId,reviewed_at:now,review_note:cleanText_(note||decision,2,500),approved_at:decision==="approved"?now:"",updated_at:now});
  if(decision==="approved") {
    const payload=JSON.parse(request.request_reason||"{}");
    const userId=Utilities.getUuid(), identifier=normalizeLoginIdentifier_(payload.email||payload.studentNumber);
    mainRepositoryInsert_("Users",{user_id:userId,full_name:payload.fullName||"Mahasiswa",preferred_name:payload.fullName||"Mahasiswa",primary_email:payload.email||"",phone_number:"",account_status:"pending_activation",profile_version:1,email_verified_at:"",phone_verified_at:"",last_profile_update_at:now,created_at:now,updated_at:now,created_by:actor.userId,updated_by:actor.userId});
    mainRepositoryInsert_("UserIdentifiers",{identifier_id:Utilities.getUuid(),user_id:userId,institution_id:request.institution_id,identifier_type:payload.email?"EMAIL":"NIM",identifier_value:identifier,normalized_value:identifier,is_login_identifier:true,is_primary:true,verification_status:"unverified",verified_at:"",valid_from:now,valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:""});
    mainRepositoryInsert_("RoleAssignments",{assignment_id:Utilities.getUuid(),user_id:userId,role_code:"STUDENT",scope_type:"class",scope_id:tenantId,institution_id:request.institution_id,assignment_status:"active",valid_from:now,valid_until:"",granted_by:actor.userId,grant_reason:"approved student registration",revoked_at:"",revoked_by:"",created_at:now,updated_at:now});
    const db=getClassDatabaseForTenant_(tenantId); repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,"Memberships"),{membership_id:Utilities.getUuid(),tenant_id:tenantId,user_id:userId,membership_type:"STUDENT",membership_status:"active",joined_at:now,ended_at:"",source_request_id:requestId,profile_version:1,created_at:now,updated_at:now,approved_by:actor.userId,approved_at:now});});
  }
  writeAuditEvent_({actorUserId:actor.userId,actionCode:"STUDENT_REGISTRATION_"+decision.toUpperCase(),targetType:"tenant_request",targetId:requestId,outcome:"success"});
  return {success:true,status:decision};
}