/** Academic master data and teaching workflow operations within a tenant. */
function tenantCreateRecord_(tenantId, sheetName, record, actor, permission) {
  requireActorPermission_(actor,permission||"course.manage","tenant",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), now=new Date().toISOString();
  const safe=Object.assign({},record); const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers; if(headers.indexOf("created_at")>=0)safe.created_at=now; if(headers.indexOf("updated_at")>=0)safe.updated_at=now; if(headers.indexOf("created_by")>=0)safe.created_by=actor.userId;
  const keyField=CLASS_RECORD_KEYS_[sheetName]; if(!keyField) throw new Error("ENTITY_NOT_SUPPORTED");
  safe[keyField]=safe[keyField]||Utilities.getUuid();
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,sheetName),safe);});
  writeTenantAudit_(db,actor.userId,"CREATE_"+sheetName.toUpperCase(),keyField,safe[keyField],"success");
  return {id:safe[keyField]};
}
function tenantUpdateRecord_(tenantId,sheetName,keyValue,patch,actor,permission) {
  requireActorPermission_(actor,permission||"course.manage","tenant",tenantId);
  const key=CLASS_RECORD_KEYS_[sheetName]; if(!key) throw new Error("ENTITY_NOT_SUPPORTED");
  const safe=Object.assign({},patch); delete safe.created_at; delete safe.created_by; const db=getClassDatabaseForTenant_(tenantId); if(repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers.indexOf("updated_at")>=0)safe.updated_at=new Date().toISOString(); repositoryWithLock_(function(){repositoryUpdateByKey_(getRequiredSheet_(db,sheetName),key,keyValue,safe);});
  writeTenantAudit_(db,actor.userId,"UPDATE_"+sheetName.toUpperCase(),key,keyValue,"success"); return {success:true};
}
function tenantListRecords_(tenantId,sheetName,filters,actor,permission,limit) {
  requireActorPermission_(actor,permission||"course.read","tenant",tenantId);
  if(!CLASS_RECORD_KEYS_[sheetName]) throw new Error("ENTITY_NOT_SUPPORTED");
  return repositoryList_(getRequiredSheet_(getClassDatabaseForTenant_(tenantId),sheetName),filters||{},limit||500);
}
const CLASS_RECORD_KEYS_={AcademicPeriods:"period_id",ClassGroups:"class_group_id",Students:"student_record_id",Lecturers:"lecturer_record_id",Courses:"course_id",CourseOfferings:"offering_id",TeachingAssignments:"teaching_assignment_id",Rooms:"room_id",ClassSchedules:"schedule_id",ClassSessions:"session_id",LearningMaterials:"material_id",Assignments:"assignment_id",Quizzes:"quiz_id",Announcements:"announcement_id",ClassNotes:"note_id"};
function writeTenantAudit_(db,actorId,action,entityType,entityId,outcome) {
  repositoryAppend_(getRequiredSheet_(db,"TenantAuditLog"),{audit_id:Utilities.getUuid(),occurred_at:new Date().toISOString(),actor_user_id:actorId,actor_role_snapshot:"",action_code:action,entity_type:entityType,entity_id:String(entityId),outcome:outcome,reason_code:"",correlation_id:Utilities.getUuid(),source_component:"AcademicService",detail_json:""});
}