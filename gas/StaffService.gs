/** Staff identity registry. NIDN is an optional secondary identifier; username remains the login fallback. */
function createStaffIdentity_(input, actor) {
  input = input || {};
  const institutionId = cleanText_(input.institutionId,1,120);
  requireActorPermission_(actor,"account.create","institution",institutionId);
  const category = String(input.staffType||"").toUpperCase();
  if (["LECTURER","DEAN","RECTORATE"].indexOf(category)<0) throw new Error("STAFF_TYPE_INVALID");
  if (category === "DEAN") {
    const faculty = mainRepositoryFind_("OrganizationalUnits","unit_id",input.facultyId);
    if (!faculty || faculty.institution_id !== institutionId || faculty.unit_type !== "faculty" || faculty.status !== "active") {
      throw new Error("ORGANIZATION_PARENT_INVALID");
    }
    resolveRoleAssignmentScope_("faculty",input.facultyId);
  }
  if (input.nidn) {
    const nidn = String(input.nidn).trim();
    if (!/^\d{10}$/.test(nidn)) throw new Error("STAFF_NIDN_INVALID");
    const existingNidn = mainRepositoryList_("UserIdentifiers",{institution_id:institutionId,identifier_type:"NIDN",normalized_value:normalizeLoginIdentifier_(nidn),status:"active"},1);
    if (existingNidn.length) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  }
  const username = cleanText_(input.username,3,60);
  const created = createManagedAccount_({
    institutionId:institutionId,
    fullName:input.fullName,
    preferredName:input.preferredName,
    identifier:username,
    identifierType:"USERNAME"
  },actor);
  if (input.nidn) addStaffIdentifier_({
    institutionId:institutionId,userId:created.userId,
    identifierType:"NIDN",identifier:input.nidn
  },actor);
  let roleAssignment = null;
  if (category === "DEAN" || category === "RECTORATE") {
    const scopeType = category === "DEAN" ? "faculty" : "institution";
    const scopeId = category === "DEAN" ? input.facultyId : institutionId;
    roleAssignment = assignUserRole_({
      institutionId:institutionId,userId:created.userId,
      roleCode:category,scopeType:scopeType,scopeId:scopeId,
      reason:"Penetapan pimpinan melalui direktori SDM Admin Utama"
    },actor);
  }
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"STAFF_IDENTITY_REGISTERED",
    targetType:"user",targetId:created.userId,outcome:"success",
    detail:{staffType:category,nidnProvided:Boolean(input.nidn),roleAssignmentId:roleAssignment&&roleAssignment.assignmentId||""}
  });
  return {userId:created.userId,staffType:category,accountStatus:created.accountStatus,
    nidnProvided:Boolean(input.nidn),roleAssignment:roleAssignment};
}

function addStaffIdentifier_(input, actor) {
  input = input || {};
  const institutionId = cleanText_(input.institutionId,1,120);
  const userId = cleanText_(input.userId,1,120);
  requireActorPermission_(actor,"account.update","institution",institutionId);
  const type = String(input.identifierType||"").toUpperCase();
  if (["NIDN","EMAIL"].indexOf(type)<0) throw new Error("STAFF_IDENTIFIER_TYPE_INVALID");
  const value = cleanText_(input.identifier, 5, 160);
  if (type === "NIDN" && !/^\d{10}$/.test(value)) throw new Error("STAFF_NIDN_INVALID");
  const normalized = normalizeLoginIdentifier_(value);
  const user = mainRepositoryFind_("Users","user_id",userId);
  if (!user) throw new Error("USER_NOT_FOUND");
  const membership = mainRepositoryList_("UserIdentifiers",{user_id:userId,institution_id:institutionId,status:"active"},1);
  if (!membership.length) throw new Error("USER_NOT_IN_INSTITUTION");
  const now = new Date().toISOString();
  const record = {
    identifier_id:Utilities.getUuid(),user_id:userId,institution_id:institutionId,
    identifier_type:type,identifier_value:value,normalized_value:normalized,
    is_login_identifier:false,is_primary:false,verification_status:"unverified",
    verified_at:"",valid_from:now,valid_until:"",status:"active",
    created_at:now,updated_at:now,verified_by:""
  };
  const inserted = mainRepositoryInsertBatchIfUnique_("UserIdentifiers",{
    institution_id:institutionId,identifier_type:type,normalized_value:normalized,status:"active"
  },[{sheetName:"UserIdentifiers",record:record}]);
  if (!inserted.inserted) throw new Error("IDENTIFIER_ALREADY_EXISTS");
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"STAFF_IDENTIFIER_ADDED",
    targetType:"user_identifier",targetId:record.identifier_id,outcome:"success",
    detail:{userId:userId,identifierType:type}
  });
  return {identifierId:record.identifier_id,identifierType:type};
}

function listStaffDirectory_(institutionId, actor) {
  institutionId = cleanText_(institutionId,1,120);
  requireActorPermission_(actor,"account.read","institution",institutionId);
  const identifiers = mainRepositoryList_("UserIdentifiers",{institution_id:institutionId,status:"active"},5000);
  const users = mainRepositoryList_("Users",{},5000);
  const assignments = mainRepositoryList_("RoleAssignments",{institution_id:institutionId,assignment_status:"active"},5000);
  const tenantRequests = mainRepositoryList_("TenantRequests",{institution_id:institutionId},5000);
  const pendingClassAdminIds = {};
  tenantRequests.forEach(function(request){if(["pending","approved"].indexOf(String(request.request_status))>=0)pendingClassAdminIds[String(request.requested_by)]=true;});
  const userById = {};
  users.forEach(function(user){userById[String(user.user_id)]=user;});
  const byUser = {};
  identifiers.forEach(function(identifier){
    const key=String(identifier.user_id);
    if(!byUser[key])byUser[key]={userId:key,fullName:(userById[key]||{}).full_name||"",accountStatus:(userById[key]||{}).account_status||"unknown",username:"",nidn:"",email:"",roles:[],pendingClassAdmin:!!pendingClassAdminIds[key]};
    if(identifier.identifier_type==="USERNAME")byUser[key].username=identifier.identifier_value;
    if(identifier.identifier_type==="NIDN")byUser[key].nidn=identifier.identifier_value;
    if(identifier.identifier_type==="EMAIL")byUser[key].email=identifier.identifier_value;
  });
  assignments.forEach(function(item){
    const row=byUser[String(item.user_id)];
    if(row)row.roles.push({roleCode:item.role_code,scopeType:item.scope_type,scopeId:item.scope_id,status:item.assignment_status});
  });
  return Object.keys(byUser).map(function(key){return byUser[key];});
}
