/** Academic master data and teaching workflow operations within a tenant. */
function tenantCreateRecord_(tenantId, sheetName, record, actor, permission) {
  requireTenantActorPermission_(actor,permission||"course.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), now=new Date().toISOString();
  const safe=Object.assign({},record); const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers;
  validateAcademicRecord_(sheetName,safe,headers,false);
  if(sheetName==="TeachingAssignments"){
    const lecturer=repositoryFindOne_(getRequiredSheet_(db,"Lecturers"),"lecturer_record_id",safe.lecturer_record_id);
    if(!lecturer||String(lecturer.user_id)!==String(safe.lecturer_user_id))throw new Error("LECTURER_NOT_IN_TENANT");
    if(!repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",safe.offering_id))throw new Error("RESOURCE_NOT_AVAILABLE");
    if(String(safe.assignment_status)==="active"&&repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{offering_id:safe.offering_id,lecturer_user_id:safe.lecturer_user_id,assignment_status:"active"},2).length)throw new Error("DUPLICATE_TEACHING_ASSIGNMENT");
    safe.assigned_by=actor.userId;
  }
  if(headers.indexOf("created_at")>=0)safe.created_at=now; if(headers.indexOf("updated_at")>=0)safe.updated_at=now; if(headers.indexOf("created_by")>=0)safe.created_by=actor.userId;
  const keyField=CLASS_RECORD_KEYS_[sheetName]; if(!keyField) throw new Error("ENTITY_NOT_SUPPORTED");
  safe[keyField]=safe[keyField]||Utilities.getUuid();
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,sheetName),safe);});
  writeTenantAudit_(db,actor.userId,"CREATE_"+sheetName.toUpperCase(),keyField,safe[keyField],"success");
  return {id:safe[keyField]};
}
function tenantUpdateRecord_(tenantId,sheetName,keyValue,patch,actor,permission) {
  requireTenantActorPermission_(actor,permission||"course.manage",tenantId);
  const key=CLASS_RECORD_KEYS_[sheetName]; if(!key) throw new Error("ENTITY_NOT_SUPPORTED");
  const safe=Object.assign({},patch); delete safe.created_at; delete safe.created_by; const db=getClassDatabaseForTenant_(tenantId);
  const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers; validateAcademicRecord_(sheetName,safe,headers,true);
  if(headers.indexOf("updated_at")>=0)safe.updated_at=new Date().toISOString(); repositoryWithLock_(function(){repositoryUpdateByKey_(getRequiredSheet_(db,sheetName),key,keyValue,safe);});
  writeTenantAudit_(db,actor.userId,"UPDATE_"+sheetName.toUpperCase(),key,keyValue,"success"); return {success:true};
}
function tenantListRecords_(tenantId,sheetName,filters,actor,permission,limit) {
  requireTenantActorPermission_(actor,permission||"course.read",tenantId);
  if(!CLASS_RECORD_KEYS_[sheetName]) throw new Error("ENTITY_NOT_SUPPORTED");
  return repositoryList_(getRequiredSheet_(getClassDatabaseForTenant_(tenantId),sheetName),filters||{},limit||500);
}
const CLASS_RECORD_KEYS_={AcademicPeriods:"period_id",ClassGroups:"class_group_id",Students:"student_record_id",Lecturers:"lecturer_record_id",Courses:"course_id",CourseOfferings:"offering_id",TeachingAssignments:"teaching_assignment_id",Rooms:"room_id",ClassSchedules:"schedule_id",ClassSessions:"session_id",LearningMaterials:"material_id",Assignments:"assignment_id",Quizzes:"quiz_id",Announcements:"announcement_id",ClassNotes:"note_id"};
function writeTenantAudit_(db,actorId,action,entityType,entityId,outcome) {
  repositoryAppend_(getRequiredSheet_(db,"TenantAuditLog"),{audit_id:Utilities.getUuid(),occurred_at:new Date().toISOString(),actor_user_id:actorId,actor_role_snapshot:"",action_code:action,entity_type:entityType,entity_id:String(entityId),outcome:outcome,reason_code:"",correlation_id:Utilities.getUuid(),source_component:"AcademicService",detail_json:""});
}
/** Server-side allowlist and basic type validation for browser-supplied academic records. */
function validateAcademicRecord_(sheetName,record,headers,isPatch) {
  if(!record||typeof record!=="object"||Array.isArray(record))throw new Error("VALIDATION_FAILED");
  Object.keys(record).forEach(function(field){
    if(headers.indexOf(field)<0)throw new Error("INVALID_ACADEMIC_FIELD");
    if(["created_at","created_by","updated_at","updated_by"].indexOf(field)>=0)throw new Error("INVALID_ACADEMIC_FIELD");
  });
  const required={
    AcademicPeriods:["period_code","period_name","academic_year","semester_type","start_date","end_date","period_status"],
    ClassGroups:["period_id","group_code","group_name","study_level","capacity","group_status"],
    Courses:["course_code","course_name","credits","course_status"],
    CourseOfferings:["course_id","period_id","class_group_id","offering_code","offering_name","planned_meetings","offering_status"],
    TeachingAssignments:["offering_id","lecturer_user_id","lecturer_record_id","teaching_role","assignment_status"],
    Rooms:["room_code","room_name","room_type","room_status"],
    ClassSchedules:["offering_id","room_id","day_of_week","start_time_local","end_time_local","timezone","schedule_status"],
    ClassSessions:["offering_id","session_number","session_title","planned_start_at","session_status"]
  };
  (required[sheetName]||[]).forEach(function(field){
    if(!isPatch&&(record[field]===undefined||record[field]===null||String(record[field]).trim()===""))throw new Error("ACADEMIC_FIELD_REQUIRED");
  });
  const numeric=["credits","capacity","planned_meetings","day_of_week","session_number","latitude","longitude","geofence_radius_m","location_accuracy_limit_m"];
  numeric.forEach(function(field){
    if(record[field]!==undefined&&record[field]!==""&&(!isFinite(Number(record[field]))||Number(record[field])<0))throw new Error("VALIDATION_FAILED");
  });
  if(record.day_of_week!==undefined&&record.day_of_week!==""&&(Number(record.day_of_week)<1||Number(record.day_of_week)>7))throw new Error("VALIDATION_FAILED");
  if(record.latitude!==undefined&&record.latitude!==""&&Math.abs(Number(record.latitude))>90)throw new Error("VALIDATION_FAILED");
  if(record.longitude!==undefined&&record.longitude!==""&&Math.abs(Number(record.longitude))>180)throw new Error("VALIDATION_FAILED");
  ["start_date","end_date","registration_start","registration_end","effective_from","effective_until","valid_from","valid_until"].forEach(function(field){
    if(record[field]&&isNaN(Date.parse(record[field])))throw new Error("VALIDATION_DATE");
  });
  ["start_time_local","end_time_local"].forEach(function(field){
    if(record[field]&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(record[field])))throw new Error("VALIDATION_FAILED");
  });
  if(record.meeting_url&&!/^https?:\/\//i.test(String(record.meeting_url)))throw new Error("VALIDATION_FAILED");
}

/** Tenant-scoped lecturer choices for academic assignment forms. */
function listTenantLecturers_(tenantId,actor) {
  requireTenantActorPermission_(actor,"course.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const lecturers=repositoryList_(getRequiredSheet_(db,"Lecturers"),{lecturer_status:"active"},1000);
  const users=mainRepositoryList_("Users",{});
  const byId={};users.forEach(function(user){byId[String(user.user_id)]=user;});
  return lecturers.map(function(row){
    const user=byId[String(row.user_id)]||{};
    return {lecturerRecordId:row.lecturer_record_id,userId:row.user_id,
      name:user.preferred_name||user.full_name||row.lecturer_code||"Dosen",lecturerCode:row.lecturer_code||""};
  });
}
