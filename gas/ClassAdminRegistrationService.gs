/** Admin Utama registers a future tenant administrator and queues the tenant request. */
function registerClassAdminAndRequestTenant_(input, actor) {
  input=input||{};
  const institutionId=cleanText_(input.institutionId,1,120);
  requireActorPermission_(actor,"account.create","institution",institutionId);
  requireActorPermission_(actor,"class.provision","institution",institutionId);
  const unitId=cleanText_(input.programStudyId,1,120);
  const unit=mainRepositoryFind_("OrganizationalUnits","unit_id",unitId);
  if(!unit||unit.institution_id!==institutionId||unit.unit_type!=="program_study"||unit.status!=="active")throw new Error("PROGRAM_STUDY_NOT_AVAILABLE");
  const tenantCode=cleanText_(input.tenantCode,2,30).toUpperCase().replace(/\s+/g,"-");
  const tenantName=cleanText_(input.tenantName,2,160);
  if(mainRepositoryList_("TenantRequests",{institution_id:institutionId,requested_tenant_code:tenantCode},1).length ||
     mainRepositoryList_("TenantDirectory",{institution_id:institutionId,tenant_code:tenantCode},1).length)throw new Error("TENANT_CODE_ALREADY_EXISTS");
  const account=createManagedAccount_({
    institutionId:institutionId,fullName:input.fullName,preferredName:input.preferredName,
    identifier:input.username,identifierType:"USERNAME"
  },actor);
  const now=new Date().toISOString();
  const request={
    request_id:Utilities.getUuid(),institution_id:institutionId,
    organizational_unit_id:unitId,requested_tenant_code:tenantCode,
    requested_tenant_name:tenantName,requested_by:account.userId,
    request_reason:String(input.reason||"Pendaftaran Admin Kelas melalui Admin Utama").trim().slice(0,500),
    request_status:"pending",reviewed_by:"",reviewed_at:"",review_note:"",
    approved_at:"",created_at:now,updated_at:now
  };
  const inserted=mainRepositoryInsertBatchIfUnique_("TenantRequests",{
    institution_id:institutionId,requested_tenant_code:tenantCode
  },[{sheetName:"TenantRequests",record:request}]);
  if(!inserted.inserted)throw new Error("TENANT_CODE_ALREADY_EXISTS");
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"CLASS_ADMIN_REGISTERED",
    targetType:"tenant_request",targetId:request.request_id,outcome:"success",
    detail:{adminUserId:account.userId,organizationalUnitId:unitId,tenantCode:tenantCode}
  });
  return {userId:account.userId,requestId:request.request_id,accountStatus:account.accountStatus,requestStatus:"pending"};
}

function assignClassAdminToTenant_(input,actor) {
  input=input||{};
  const institutionId=cleanText_(input.institutionId,1,120);
  requireActorPermission_(actor,"role.assign","institution",institutionId);
  const tenantId=cleanText_(input.tenantId,1,120);
  const userId=cleanText_(input.userId,1,120);
  const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
  if(!tenant||tenant.institution_id!==institutionId||tenant.tenant_status!=="active")throw new Error("TENANT_NOT_AVAILABLE");
  const result=assignUserRole_({
    institutionId:institutionId,userId:userId,roleCode:"CLASS_ADMIN",
    scopeType:"tenant",scopeId:tenantId,
    reason:"Admin Kelas penanggung jawab Database Kelas"
  },actor);
  return {userId:userId,tenantId:tenantId,assignmentId:result.assignmentId,alreadyAssigned:result.alreadyAssigned};
}
