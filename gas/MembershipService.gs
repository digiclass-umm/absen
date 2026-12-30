/** Student self-registration and retry-safe membership approval. */
function submitStudentRegistration_(input) {
  input=input||{};
  const tenantId=cleanText_(input.tenantId,3,100);
  const fullName=cleanText_(input.fullName,2,120);
  const studentNo=cleanText_(input.studentNumber,3,40);
  const email=String(input.email||"").trim().toLowerCase();
  if(email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new Error("VALIDATION_EMAIL");
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!tenant||tenant.tenant_status!=="active") throw new Error("TENANT_NOT_AVAILABLE");
  const tenantDb=getClassDatabaseForTenant_(tenantId);
  const setting=repositoryFindOne_(getRequiredSheet_(tenantDb,"TenantSettings"),"setting_key","student_self_registration");
  if(!setting||String(setting.setting_value).toLowerCase()!=="true") throw new Error("REGISTRATION_DISABLED");
  const identifier=normalizeLoginIdentifier_(studentNo||email);
  enforceStudentRegistrationRateLimit_(tenantId,identifier);
  const duplicate=mainRepositoryList_("UserIdentifiers",{institution_id:tenant.institution_id,normalized_value:identifier,status:"active"},1);
  const pending=mainRepositoryList_("MembershipRequests",{tenant_id:tenantId},5000).some(function(r){return r.normalized_identifier===identifier&&["pending","provisioning","needs_reconciliation","approved"].indexOf(r.request_status)>=0;});
  if(email) enforceStudentRegistrationRateLimit_(tenantId,email);
  const emailDuplicate=email?mainRepositoryList_("UserIdentifiers",{institution_id:tenant.institution_id,normalized_value:normalizeLoginIdentifier_(email),status:"active"},1):[];
  if(duplicate.length||pending||emailDuplicate.length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  const now=new Date().toISOString(), requestId=Utilities.getUuid();
  mainRepositoryInsert_("MembershipRequests",{request_id:requestId,tenant_id:tenantId,institution_id:tenant.institution_id,organizational_unit_id:tenant.organizational_unit_id,full_name:fullName,student_number:studentNo,email:email,normalized_identifier:identifier,user_id:"",membership_id:"",student_record_id:"",request_status:"pending",reviewed_by:"",reviewed_at:"",review_note:"",created_at:now,updated_at:now});
  return {requestId:requestId,status:"pending"};
}

function reviewStudentMembership_(requestId,decision,tenantId,actor,note) {
  if(["approved","rejected"].indexOf(decision)<0) throw new Error("INVALID_REVIEW_DECISION");
  requireTenantActorPermission_(actor,decision==="approved"?"membership.approve":"membership.reject",tenantId);
  const reservation=repositoryWithLock_(function(){
    const sheet=getRequiredSheet_(getMainDatabase_(),"MembershipRequests");
    const request=repositoryFindOne_(sheet,"request_id",requestId);
    if(!request||request.tenant_id!==tenantId) throw new Error("REQUEST_NOT_REVIEWABLE");
    if(request.request_status==="approved") return {alreadyApproved:true,request:request};
    if(decision==="rejected") {
      if(request.request_status!=="pending") throw new Error("REQUEST_NOT_REVIEWABLE");
      repositoryUpdateByKey_(sheet,"request_id",requestId,{request_status:"rejected",reviewed_by:actor.userId,reviewed_at:new Date().toISOString(),review_note:cleanText_(note||"rejected",2,500),updated_at:new Date().toISOString()});
      return {rejected:true,request:request};
    }
    if(request.request_status==="provisioning") {
      const age=Date.now()-Date.parse(request.updated_at||request.reviewed_at||"");
      if(isFinite(age)&&age<5*60*1000) throw new Error("OPERATION_IN_PROGRESS");
    } else if(["pending","needs_reconciliation"].indexOf(request.request_status)<0) {
      throw new Error("REQUEST_NOT_REVIEWABLE");
    }
    const ids={
      user_id:request.user_id||Utilities.getUuid(),
      membership_id:request.membership_id||Utilities.getUuid(),
      student_record_id:request.student_record_id||Utilities.getUuid()
    };
    const now=new Date().toISOString();
    repositoryUpdateByKey_(sheet,"request_id",requestId,Object.assign({},ids,{
      request_status:"provisioning",reviewed_by:actor.userId,reviewed_at:now,
      review_note:cleanText_(note||"approved",2,500),updated_at:now
    }));
    return {request:Object.assign({},request,ids),ids:ids};
  });
  if(reservation.alreadyApproved) return {success:true,status:"approved",userId:reservation.request.user_id};
  if(reservation.rejected) {
    writeAuditEvent_({actorUserId:actor.userId,actionCode:"STUDENT_REGISTRATION_REJECTED",targetType:"membership_request",targetId:requestId,outcome:"success"});
    return {success:true,status:"rejected"};
  }
  const request=reservation.request, ids=reservation.ids, now=new Date().toISOString();
  try {
    const existingIdentifier=mainRepositoryList_("UserIdentifiers",{institution_id:request.institution_id,normalized_value:request.normalized_identifier,status:"active"},2);
    if(existingIdentifier.some(function(x){return x.user_id!==ids.user_id;})) throw new Error("IDENTIFIER_ALREADY_EXISTS");
    if(!mainRepositoryFind_("Users","user_id",ids.user_id)) {
      mainRepositoryInsert_("Users",{user_id:ids.user_id,full_name:request.full_name,preferred_name:request.full_name,primary_email:request.email||"",phone_number:"",account_status:"pending_activation",profile_version:1,email_verified_at:"",phone_verified_at:"",last_profile_update_at:now,created_at:now,updated_at:now,created_by:actor.userId,updated_by:actor.userId});
    }
    if(!existingIdentifier.length) {
      mainRepositoryInsert_("UserIdentifiers",{identifier_id:Utilities.getUuid(),user_id:ids.user_id,institution_id:request.institution_id,identifier_type:"NIM",identifier_value:request.student_number,normalized_value:request.normalized_identifier,is_login_identifier:true,is_primary:true,verification_status:"unverified",verified_at:"",valid_from:now,valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:""});
    }
    if(request.email) {
      const emailId=normalizeLoginIdentifier_(request.email);
      const emailMatches=mainRepositoryList_("UserIdentifiers",{institution_id:request.institution_id,normalized_value:emailId,status:"active"},2);
      if(emailMatches.some(function(x){return x.user_id!==ids.user_id;})) throw new Error("IDENTIFIER_ALREADY_EXISTS");
      if(!emailMatches.length) mainRepositoryInsert_("UserIdentifiers",{identifier_id:Utilities.getUuid(),user_id:ids.user_id,institution_id:request.institution_id,identifier_type:"EMAIL",identifier_value:request.email,normalized_value:emailId,is_login_identifier:false,is_primary:false,verification_status:"unverified",verified_at:"",valid_from:now,valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:""});
    }
    const roleAssignments=mainRepositoryList_("RoleAssignments",{user_id:ids.user_id,role_code:"STUDENT",scope_type:"tenant",scope_id:tenantId,assignment_status:"active"},2);
    if(!roleAssignments.length) mainRepositoryInsert_("RoleAssignments",{assignment_id:Utilities.getUuid(),user_id:ids.user_id,role_code:"STUDENT",scope_type:"tenant",scope_id:tenantId,institution_id:request.institution_id,assignment_status:"active",valid_from:now,valid_until:"",granted_by:actor.userId,grant_reason:"approved student registration",revoked_at:"",revoked_by:"",created_at:now,updated_at:now});
    const db=getClassDatabaseForTenant_(tenantId);
    const membershipSheet=getRequiredSheet_(db,"Memberships");
    const membership=repositoryFindOne_(membershipSheet,"membership_id",ids.membership_id);
    if(!membership) repositoryAppend_(membershipSheet,{membership_id:ids.membership_id,tenant_id:tenantId,user_id:ids.user_id,membership_type:"student",membership_status:"active",joined_at:now,ended_at:"",source_request_id:requestId,profile_version:1,created_at:now,updated_at:now,approved_by:actor.userId,approved_at:now});
    else if(membership.user_id!==ids.user_id||membership.tenant_id!==tenantId) throw new Error("MEMBERSHIP_LINK_CONFLICT");
    const studentSheet=getRequiredSheet_(db,"Students");
    const student=repositoryFindOne_(studentSheet,"student_record_id",ids.student_record_id);
    if(!student) repositoryAppend_(studentSheet,{student_record_id:ids.student_record_id,user_id:ids.user_id,membership_id:ids.membership_id,student_number:request.student_number,class_group_id:"",enrollment_status:"active",enrollment_date:now.slice(0,10),graduation_date:"",academic_notes:"",created_at:now,updated_at:now,created_by:actor.userId});
    else if(student.user_id!==ids.user_id||student.membership_id!==ids.membership_id) throw new Error("STUDENT_LINK_CONFLICT");
    mainRepositoryUpdate_("MembershipRequests","request_id",requestId,{request_status:"approved",updated_at:new Date().toISOString()});
    writeAuditEvent_({actorUserId:actor.userId,actionCode:"STUDENT_REGISTRATION_APPROVED",targetType:"membership_request",targetId:requestId,outcome:"success"});
    try {
      createUserNotification_(tenantId,ids.user_id,"membership_approved","Pendaftaran mahasiswa disetujui",
        "Pendaftaran Anda telah disetujui. Silakan masuk ke DIGICLASS setelah akun diaktifkan.",
        "membership_request",requestId);
    } catch(notificationError) {}
    return {success:true,status:"approved",userId:ids.user_id};
  } catch(error) {
    try { mainRepositoryUpdate_("MembershipRequests","request_id",requestId,{request_status:"needs_reconciliation",review_note:String(error&&error.message||"provisioning failure").slice(0,500),updated_at:new Date().toISOString()}); } catch(ignored) {}
    throw new Error("MEMBERSHIP_APPROVAL_NEEDS_RECONCILIATION");
  }
}


/** Return only reviewable membership request fields inside the caller's tenant. */
function listMembershipRequests_(tenantId, actor) {
  requireTenantActorPermission_(actor, "membership.read", tenantId);
  const rows = mainRepositoryList_("MembershipRequests", {tenant_id:tenantId}, 5000);
  return rows.filter(function(row) {
    return ["pending","provisioning","needs_reconciliation"].indexOf(String(row.request_status || "")) >= 0;
  }).map(function(row) {
    return {
      requestId:row.request_id,
      fullName:row.full_name,
      studentNumber:row.student_number,
      email:row.email,
      status:row.request_status,
      createdAt:row.created_at,
      updatedAt:row.updated_at
    };
  }).sort(function(a,b) {
    return (Date.parse(a.createdAt || "") || 0) - (Date.parse(b.createdAt || "") || 0);
  });
}
