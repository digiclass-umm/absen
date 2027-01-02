/** Central lecturer affiliation history, linked to a Program Studi organizational unit. */
function listLecturerAffiliations_(input, actor) {
  input=input||{};
  const institutionId=cleanText_(input.institutionId,1,120);
  requireActorPermission_(actor,"organization.read","institution",institutionId);
  const filters={institution_id:institutionId};
  if(input.programStudyId)filters.organizational_unit_id=cleanText_(input.programStudyId,1,120);
  if(input.userId)filters.user_id=cleanText_(input.userId,1,120);
  const rows=mainRepositoryList_("LecturerAffiliations",filters,5000);
  const users=mainRepositoryList_("Users",{},5000);
  const units=mainRepositoryList_("OrganizationalUnits",{institution_id:institutionId},5000);
  const userById={},unitById={};
  users.forEach(function(row){userById[String(row.user_id)]=row;});
  units.forEach(function(row){unitById[String(row.unit_id)]=row;});
  return rows.map(function(row){
    return {
      affiliationId:row.affiliation_id,userId:row.user_id,
      fullName:(userById[String(row.user_id)]||{}).full_name||"",
      programStudyId:row.organizational_unit_id,
      programStudyName:(unitById[String(row.organizational_unit_id)]||{}).unit_name||"",
      affiliationType:row.affiliation_type,status:row.status,
      validFrom:row.valid_from,validUntil:row.valid_until||""
    };
  });
}

function createLecturerAffiliation_(input, actor) {
  input=input||{};
  const institutionId=cleanText_(input.institutionId,1,120);
  requireActorPermission_(actor,"assignment.create","institution",institutionId);
  const userId=cleanText_(input.userId,1,120);
  const programStudyId=cleanText_(input.programStudyId,1,120);
  const type=String(input.affiliationType||"").trim().toLowerCase();
  const allowed=["homebase","permanent","non_permanent","teaching","coordinator"];
  if(allowed.indexOf(type)<0)throw new Error("LECTURER_AFFILIATION_TYPE_INVALID");
  const user=mainRepositoryFind_("Users","user_id",userId);
  if(!user)throw new Error("USER_NOT_FOUND");
  const identifiers=mainRepositoryList_("UserIdentifiers",{user_id:userId,institution_id:institutionId,status:"active"},1);
  if(!identifiers.length)throw new Error("USER_NOT_IN_INSTITUTION");
  const program=mainRepositoryFind_("OrganizationalUnits","unit_id",programStudyId);
  if(!program||program.institution_id!==institutionId||program.unit_type!=="program_study"||program.status!=="active")throw new Error("PROGRAM_STUDY_NOT_AVAILABLE");
  const dates=validateLecturerAffiliationDates_(input.validFrom,input.validUntil);
  const now=new Date().toISOString();
  const record={
    affiliation_id:Utilities.getUuid(),user_id:userId,institution_id:institutionId,
    organizational_unit_id:programStudyId,tenant_id:"",
    affiliation_type:type,status:"active",valid_from:dates.from,valid_until:dates.until,
    assigned_by:actor.userId,created_at:now,updated_at:now
  };
  const roleAssignment=assignUserRole_({
    institutionId:institutionId,userId:userId,roleCode:"LECTURER",
    scopeType:"program_study",scopeId:programStudyId,
    validFrom:dates.from,validUntil:dates.until,
    reason:"Penugasan Dosen pada Program Studi"
  },actor);
  const inserted=mainRepositoryInsertBatchIfUnique_("LecturerAffiliations",{
    user_id:userId,institution_id:institutionId,organizational_unit_id:programStudyId,
    affiliation_type:type,status:"active"
  },[{sheetName:"LecturerAffiliations",record:record}]);
  if(!inserted.inserted)throw new Error("LECTURER_AFFILIATION_EXISTS");
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"LECTURER_AFFILIATION_CREATED",
    targetType:"lecturer_affiliation",targetId:record.affiliation_id,outcome:"success",
    detail:{userId:userId,programStudyId:programStudyId,affiliationType:type}
  });
  return {affiliationId:record.affiliation_id,status:"active",roleAssignmentId:roleAssignment.assignmentId};
}

function updateLecturerAffiliation_(input, actor) {
  input=input||{};
  const institutionId=cleanText_(input.institutionId,1,120);
  const affiliationId=cleanText_(input.affiliationId,1,120);
  requireActorPermission_(actor,"assignment.update","institution",institutionId);
  const row=mainRepositoryFind_("LecturerAffiliations","affiliation_id",affiliationId);
  if(!row||row.institution_id!==institutionId)throw new Error("LECTURER_AFFILIATION_NOT_FOUND");
  const patch={updated_at:new Date().toISOString()};
  if(input.validUntil!==undefined){
    const dates=validateLecturerAffiliationDates_(row.valid_from,input.validUntil);
    patch.valid_until=dates.until;
  }
  if(input.status!==undefined){
    const status=String(input.status).toLowerCase();
    if(["active","inactive","revoked"].indexOf(status)<0)throw new Error("LECTURER_AFFILIATION_STATUS_INVALID");
    patch.status=status;
  }
  mainRepositoryUpdate_("LecturerAffiliations","affiliation_id",affiliationId,patch);
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"LECTURER_AFFILIATION_UPDATED",
    targetType:"lecturer_affiliation",targetId:affiliationId,outcome:"success",
    detail:{changedFields:Object.keys(patch)}
  });
  return {success:true,affiliationId:affiliationId};
}

function validateLecturerAffiliationDates_(fromValue,untilValue) {
  const from=String(fromValue||"").trim();
  const until=String(untilValue||"").trim();
  const pattern=/^\d{4}-\d{2}-\d{2}$/;
  if(!pattern.test(from)||(until&&!pattern.test(until))||
     isNaN(Date.parse(from+"T00:00:00Z"))||(until&&isNaN(Date.parse(until+"T00:00:00Z")))||
     (until&&until<from))throw new Error("LECTURER_AFFILIATION_DATE_INVALID");
  return {from:from,until:until};
}
