/** Student self-registration and scoped membership review; separate from tenant provisioning requests. */
function submitStudentRegistration_(input) {
  input=input||{};
  const tenantId=cleanText_(input.tenantId,3,100);
  const fullName=cleanText_(input.fullName,2,120);
  const studentNo=cleanText_(input.studentNumber,3,40);
  const email=String(input.email||"").trim().toLowerCase();
  if(!email && !studentNo) throw new Error("VALIDATION_IDENTIFIER_TYPE");
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!tenant||tenant.tenant_status!=="active") throw new Error("TENANT_NOT_AVAILABLE");
  const settingDb=getClassDatabaseForTenant_(tenantId);
  const setting=repositoryFindOne_(getRequiredSheet_(settingDb,"TenantSettings"),"setting_key","student_self_registration");
  if(!setting || String(setting.setting_value).toLowerCase()!=="true") throw new Error("REGISTRATION_DISABLED");
  const identifier=normalizeLoginIdentifier_(email||studentNo);
  enforceStudentRegistrationRateLimit_(tenantId,identifier);
  const duplicate=mainRepositoryList_("UserIdentifiers",{institution_id:tenant.institution_id,normalized_value:identifier,status:"active"},1);
  const pending=mainRepositoryList_("MembershipRequests",{tenant_id:tenantId,normalized_identifier:identifier,request_status:"pending"},1);
  if(duplicate.length||pending.length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  const now=new Date().toISOString(), requestId=Utilities.getUuid();
  mainRepositoryInsert_("MembershipRequests",{request_id:requestId,tenant_id:tenantId,institution_id:tenant.institution_id,organizational_unit_id:tenant.organizational_unit_id,full_name:fullName,student_number:studentNo,email:email,normalized_identifier:identifier,request_status:"pending",reviewed_by:"",reviewed_at:"",review_note:"",created_at:now,updated_at:now});
  return {requestId:requestId,status:"pending"};
}
function reviewStudentMembership_(requestId,decision,tenantId,actor,note) {
  if(["approved","rejected"].indexOf(decision)<0) throw new Error("INVALID_REVIEW_DECISION");
  requireActorPermission_(actor,"membership.approve","class",tenantId);
  const request=mainRepositoryFind_("MembershipRequests","request_id",requestId);
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!request||!tenant||request.tenant_id!==tenantId||request.request_status!=="pending") throw new Error("REQUEST_NOT_REVIEWABLE");
  const now=new Date().toISOString();
  mainRepositoryUpdate_("MembershipRequests","request_id",requestId,{request_status:decision,reviewed_by:actor.userId,reviewed_at:now,review_note:cleanText_(note||decision,2,500),updated_at:now});
  if(decision!=="approved") { writeAuditEvent_({actorUserId:actor.userId,actionCode:"STUDENT_REGISTRATION_REJECTED",targetType:"membership_request",targetId:requestId,outcome:"success"}); return {success:true,status:decision}; }
    const identifier=request.normalized_identifier;
    if(mainRepositoryList_("UserIdentifiers",{institution_id:request.institution_id,normalized_value:identifier,status:"active"},1).length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
    const userId=Utilities.getUuid(), identifierType=request.email?"EMAIL":"NIM";
    mainRepositoryInsert_("Users",{user_id:userId,full_name:request.full_name,preferred_name:request.full_name,primary_email:request.email||"",phone_number:"",account_status:"pending_activation",profile_version:1,email_verified_at:"",phone_verified_at:"",last_profile_update_at:now,created_at:now,updated_at:now,created_by:actor.userId,updated_by:actor.userId});
    mainRepositoryInsert_("UserIdentifiers",{identifier_id:Utilities.getUuid(),user_id:userId,institution_id:request.institution_id,identifier_type:identifierType,identifier_value:identifier,normalized_value:identifier,is_login_identifier:true,is_primary:true,verification_status:"unverified",verified_at:"",valid_from:now,valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:""});
    mainRepositoryInsert_("RoleAssignments",{assignment_id:Utilities.getUuid(),user_id:userId,role_code:"STUDENT",scope_type:"class",scope_id:tenantId,institution_id:request.institution_id,assignment_status:"active",valid_from:now,valid_until:"",granted_by:actor.userId,grant_reason:"approved student registration",revoked_at:"",revoked_by:"",created_at:now,updated_at:now});
  const db=getClassDatabaseForTenant_(tenantId), membershipId=Utilities.getUuid();
  repositoryAppend_(getRequiredSheet_(db,"Memberships"),{membership_id:membershipId,tenant_id:tenantId,user_id:userId,membership_type:"STUDENT",membership_status:"active",joined_at:now,ended_at:"",source_request_id:requestId,profile_version:1,created_at:now,updated_at:now,approved_by:actor.userId,approved_at:now});
  repositoryAppend_(getRequiredSheet_(db,"Students"),{student_record_id:Utilities.getUuid(),user_id:userId,membership_id:membershipId,student_number:request.student_number,class_group_id:"",enrollment_status:"active",enrollment_date:now,graduation_date:"",academic_notes:"",created_at:now,updated_at:now,created_by:actor.userId});
  writeAuditEvent_({actorUserId:actor.userId,actionCode:"STUDENT_REGISTRATION_"+decision.toUpperCase(),targetType:"membership_request",targetId:requestId,outcome:"success"});
  return {success:true,status:decision};
}
