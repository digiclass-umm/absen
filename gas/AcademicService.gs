/** Academic master data and teaching workflow operations within a tenant. */
function tenantCreateRecord_(tenantId, sheetName, record, actor, permission) {
  requireTenantActorPermission_(actor,permission||"course.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), now=new Date().toISOString();
  const safe=Object.assign({},record); if(sheetName==="ClassSchedules")safe.timezone="Asia/Jayapura"; const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers;
  validateAcademicRecord_(sheetName,safe,headers,false);
  validateAcademicRelationships_(db,sheetName,safe);
  if(sheetName==="ClassSchedules")validateScheduleConflict_(db,safe,"");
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
  const safe=Object.assign({},patch); delete safe.created_at; delete safe.created_by; if(sheetName==="ClassSchedules")safe.timezone="Asia/Jayapura"; const db=getClassDatabaseForTenant_(tenantId);
  const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers; validateAcademicRecord_(sheetName,safe,headers,true);
  const currentRow=repositoryFindOne_(getRequiredSheet_(db,sheetName),key,keyValue);
  if(!currentRow)throw new Error("RESOURCE_NOT_AVAILABLE");
  const merged=Object.assign({},currentRow,safe);
  if(["AcademicEvents","AcademicHolidays"].indexOf(sheetName)>=0)validateAcademicRecord_(sheetName,merged,headers,false);
  validateAcademicRelationships_(db,sheetName,merged,keyValue);
  if(sheetName==="ClassSchedules")validateScheduleConflict_(db,merged,"schedule_id",keyValue);
  if(headers.indexOf("updated_at")>=0)safe.updated_at=new Date().toISOString(); repositoryWithLock_(function(){repositoryUpdateByKey_(getRequiredSheet_(db,sheetName),key,keyValue,safe);});
  writeTenantAudit_(db,actor.userId,"UPDATE_"+sheetName.toUpperCase(),key,keyValue,"success"); return {success:true};
}
function tenantListRecords_(tenantId,sheetName,filters,actor,permission,limit) {
  requireTenantActorPermission_(actor,permission||"course.read",tenantId);
  if(!CLASS_RECORD_KEYS_[sheetName]) throw new Error("ENTITY_NOT_SUPPORTED");
  const lecturerRows=listLecturerScopedAcademicRecords_(tenantId,sheetName,filters,actor,limit);
  if(lecturerRows!==null)return lecturerRows;
  return repositoryList_(getRequiredSheet_(getClassDatabaseForTenant_(tenantId),sheetName),filters||{},limit||500);
}
/**
 * Restrict generic academic reads for lecturer-only accounts to currently
 * assigned offerings. Browser filters are never used as an authorization rule.
 */
function listLecturerScopedAcademicRecords_(tenantId,sheetName,filters,actor,limit) {
  const userId=String(actor.userId||actor.user_id||"");
  const roles=mainRepositoryList_("RoleAssignments",{user_id:userId,assignment_status:"active"},1000)
    .filter(function(x){return isRoleAssignmentCurrentlyActive_(x,Date.now());});
  const lecturerOnly=roles.some(function(x){return x.role_code==="LECTURER"&&String(x.scope_type)==="tenant"&&String(x.scope_id)===String(tenantId);})&&
    !roles.some(function(x){return ["CLASS_ADMIN","SUPER_ADMIN","RECTORATE","DEAN"].indexOf(x.role_code)>=0;});
  if(!lecturerOnly)return null;
  const db=getClassDatabaseForTenant_(tenantId);
  const assignments=repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{lecturer_user_id:userId,assignment_status:"active"},5000)
    .filter(function(x){return (!x.valid_from||Date.parse(x.valid_from)<=Date.now())&&(!x.valid_until||Date.parse(x.valid_until)>=Date.now());});
  const offeringIds={};assignments.forEach(function(x){if(x.offering_id)offeringIds[String(x.offering_id)]=true;});
  const offerings=repositoryList_(getRequiredSheet_(db,"CourseOfferings"),{},5000)
    .filter(function(x){return !!offeringIds[String(x.offering_id)];});
  const courseIds={},groupIds={},periodIds={};
  offerings.forEach(function(x){if(x.course_id)courseIds[String(x.course_id)]=true;if(x.class_group_id)groupIds[String(x.class_group_id)]=true;if(x.period_id)periodIds[String(x.period_id)]=true;});
  const allowedBySheet={
    TeachingAssignments:function(x){return String(x.lecturer_user_id)===userId&&!!offeringIds[String(x.offering_id)];},
    CourseOfferings:function(x){return !!offeringIds[String(x.offering_id)];},
    ClassSchedules:function(x){return !!offeringIds[String(x.offering_id)];},
    ClassSessions:function(x){return !!offeringIds[String(x.offering_id)];},
    LearningMaterials:function(x){return !!offeringIds[String(x.offering_id)];},
    Assignments:function(x){return !!offeringIds[String(x.offering_id)];},
    Quizzes:function(x){return !!offeringIds[String(x.offering_id)];},
    Courses:function(x){return !!courseIds[String(x.course_id)];},
    ClassGroups:function(x){return !!groupIds[String(x.class_group_id)];},
    AcademicPeriods:function(x){return !!periodIds[String(x.period_id)];},
    Rooms:function(x){return repositoryList_(getRequiredSheet_(db,"ClassSchedules"),{room_id:x.room_id},5000).some(function(s){return !!offeringIds[String(s.offering_id)];});}
  };
  if(!allowedBySheet[sheetName])throw new Error("ACCESS_DENIED");
  const requested=filters&&typeof filters==="object"?filters:{};
  const rows=repositoryList_(getRequiredSheet_(db,sheetName),requested,10000).filter(allowedBySheet[sheetName]);
  return rows.slice(0,Math.max(1,Math.min(Number(limit)||500,1000)));
}
/**
 * Reject overlapping active schedules for the same room or offering.
 * Date boundaries are inclusive; recurring weekday and local-time windows
 * are evaluated in the institution's fixed Asia/Jayapura timezone.
 */
function validateScheduleConflict_(db,candidate,excludeField,excludeValue) {
  if(String(candidate.schedule_status||"active")!=="active")return;
  const day=Number(candidate.day_of_week),start=String(candidate.start_time_local||""),end=String(candidate.end_time_local||"");
  if(!day||!start||!end)return;
  const startMinute=Number(start.slice(0,2))*60+Number(start.slice(3,5));
  const endMinute=Number(end.slice(0,2))*60+Number(end.slice(3,5));
  if(endMinute<=startMinute)throw new Error("SCHEDULE_TIME_INVALID");
  const from=candidate.effective_from?String(candidate.effective_from).slice(0,10):"0000-01-01";
  const until=candidate.effective_until?String(candidate.effective_until).slice(0,10):"9999-12-31";
  if(from>until)throw new Error("SCHEDULE_DATE_INVALID");
  const schedules=repositoryList_(getRequiredSheet_(db,"ClassSchedules"),{schedule_status:"active"},10000);
  const conflict=schedules.some(function(row){
    if(excludeField&&String(row[excludeField])===String(excludeValue))return false;
    if(Number(row.day_of_week)!==day)return false;
    const rowFrom=row.effective_from?String(row.effective_from).slice(0,10):"0000-01-01";
    const rowUntil=row.effective_until?String(row.effective_until).slice(0,10):"9999-12-31";
    if(from>rowUntil||rowFrom>until)return false;
    const rowStart=Number(String(row.start_time_local||"00:00").slice(0,2))*60+Number(String(row.start_time_local||"00:00").slice(3,5));
    const rowEnd=Number(String(row.end_time_local||"00:00").slice(0,2))*60+Number(String(row.end_time_local||"00:00").slice(3,5));
    if(startMinute>=rowEnd||rowStart>=endMinute)return false;
    return (candidate.room_id&&String(candidate.room_id)===String(row.room_id))||
      (candidate.offering_id&&String(candidate.offering_id)===String(row.offering_id));
  });
  if(conflict)throw new Error("SCHEDULE_CONFLICT");
}
const CLASS_RECORD_KEYS_={AcademicPeriods:"period_id",ClassGroups:"class_group_id",Students:"student_record_id",Lecturers:"lecturer_record_id",Courses:"course_id",CourseOfferings:"offering_id",TeachingAssignments:"teaching_assignment_id",Rooms:"room_id",ClassSchedules:"schedule_id",ClassSessions:"session_id",LearningMaterials:"material_id",Assignments:"assignment_id",Quizzes:"quiz_id",Announcements:"announcement_id",ClassNotes:"note_id",AcademicEvents:"event_id",AcademicHolidays:"holiday_id"};
function writeTenantAudit_(db,actorId,action,entityType,entityId,outcome) {
  repositoryAppend_(getRequiredSheet_(db,"TenantAuditLog"),{audit_id:Utilities.getUuid(),occurred_at:new Date().toISOString(),actor_user_id:actorId,actor_role_snapshot:"",action_code:action,entity_type:entityType,entity_id:String(entityId),outcome:outcome,reason_code:"",correlation_id:Utilities.getUuid(),source_component:"AcademicService",detail_json:""});
}
/**
 * Enforce tenant-local foreign keys and cross-database identity/role invariants.
 * Every parent lookup is resolved inside the trusted tenant database; central
 * role and account state remain authoritative for global users.
 */
function validateAcademicRelationships_(db,sheetName,row,excludeId) {
  const tenantId=getTenantIdFromDatabase_(db);
  const get=function(name,key,value){return repositoryFindOne_(getRequiredSheet_(db,name),key,value);};
  const requireRow=function(value,code){if(!value)throw new Error(code||"RESOURCE_NOT_AVAILABLE");return value;};
  if(sheetName==="AcademicEvents"){
    if(row.target_type==="class_group")requireRow(get("ClassGroups","class_group_id",row.target_id),"CLASS_GROUP_NOT_FOUND");
    if(row.target_type==="role"&&["ALL","STUDENT","LECTURER","CLASS_ADMIN","DEAN","RECTORATE"].indexOf(String(row.target_id||""))<0)throw new Error("VALIDATION_FAILED");
  }
  if(sheetName==="ClassGroups"){
    requireRow(get("AcademicPeriods","period_id",row.period_id),"ACADEMIC_PERIOD_NOT_FOUND");
    if(row.homeroom_lecturer_user_id){
      const lecturer=requireRow(get("Lecturers","user_id",row.homeroom_lecturer_user_id),"LECTURER_NOT_IN_TENANT");
      const membership=requireRow(get("Memberships","membership_id",lecturer.membership_id),"MEMBERSHIP_NOT_FOUND");
      if(lecturer.lecturer_status!=="active"||membership.membership_status!=="active"||membership.membership_type!=="lecturer"||String(membership.tenant_id)!==tenantId||String(membership.user_id)!==String(lecturer.user_id))throw new Error("LECTURER_MEMBERSHIP_INVALID");
    }
  }
  if(sheetName==="Students"){
    const membership=requireRow(get("Memberships","membership_id",row.membership_id),"MEMBERSHIP_NOT_FOUND");
    if(String(membership.tenant_id)!==tenantId||String(membership.user_id)!==String(row.user_id)||membership.membership_type!=="student"||membership.membership_status!=="active")throw new Error("STUDENT_MEMBERSHIP_INVALID");
    if(row.class_group_id){requireRow(get("ClassGroups","class_group_id",row.class_group_id),"CLASS_GROUP_NOT_FOUND");}
  }
  if(sheetName==="Lecturers"){
    const membership=requireRow(get("Memberships","membership_id",row.membership_id),"MEMBERSHIP_NOT_FOUND");
    if(String(membership.tenant_id)!==tenantId||String(membership.user_id)!==String(row.user_id)||membership.membership_type!=="lecturer"||membership.membership_status!=="active")throw new Error("LECTURER_MEMBERSHIP_INVALID");
  }
  if(sheetName==="CourseOfferings"){
    requireRow(get("Courses","course_id",row.course_id),"COURSE_NOT_FOUND");
    requireRow(get("AcademicPeriods","period_id",row.period_id),"ACADEMIC_PERIOD_NOT_FOUND");
    if(row.class_group_id){
      const group=requireRow(get("ClassGroups","class_group_id",row.class_group_id),"CLASS_GROUP_NOT_FOUND");
      if(String(group.period_id)!==String(row.period_id))throw new Error("CLASS_GROUP_PERIOD_MISMATCH");
    }
  }
  if(sheetName==="TeachingAssignments"){
    const offering=requireRow(get("CourseOfferings","offering_id",row.offering_id),"OFFERING_NOT_FOUND");
    const lecturer=requireRow(get("Lecturers","lecturer_record_id",row.lecturer_record_id),"LECTURER_NOT_IN_TENANT");
    const membership=requireRow(get("Memberships","membership_id",lecturer.membership_id),"MEMBERSHIP_NOT_FOUND");
    if(String(membership.tenant_id)!==tenantId||String(lecturer.user_id)!==String(row.lecturer_user_id)||String(membership.user_id)!==String(row.lecturer_user_id)||membership.membership_type!=="lecturer"||membership.membership_status!=="active"||lecturer.lecturer_status!=="active")throw new Error("LECTURER_MEMBERSHIP_INVALID");
    const user=mainRepositoryFind_("Users","user_id",row.lecturer_user_id);
    const centralMembership=mainRepositoryList_("LecturerAffiliations",{user_id:row.lecturer_user_id,tenant_id:tenantId,status:"active"},2);
    if(!user||user.account_status!=="active"||!centralMembership.length)throw new Error("LECTURER_NOT_AUTHORIZED");
    const roles=mainRepositoryList_("RoleAssignments",{user_id:row.lecturer_user_id,role_code:"LECTURER",scope_type:"tenant",scope_id:tenantId,assignment_status:"active"},10)
      .filter(function(x){return isRoleAssignmentCurrentlyActive_(x,Date.now());});
    if(!roles.length)throw new Error("LECTURER_NOT_AUTHORIZED");
    if(row.valid_from&&isNaN(Date.parse(row.valid_from)))throw new Error("VALIDATION_DATE");
    if(row.valid_until&&(!isFinite(Date.parse(row.valid_until))||(row.valid_from&&Date.parse(row.valid_until)<Date.parse(row.valid_from))))throw new Error("VALIDATION_DATE");
    if(String(offering.offering_status)==="cancelled")throw new Error("OFFERING_NOT_AVAILABLE");
  }
  if(sheetName==="ClassSchedules"){
    requireRow(get("CourseOfferings","offering_id",row.offering_id),"OFFERING_NOT_FOUND");
    if(row.room_id){const room=requireRow(get("Rooms","room_id",row.room_id),"ROOM_NOT_FOUND");if(room.room_status!=="active")throw new Error("ROOM_NOT_ACTIVE");}
  }
  if(sheetName==="ClassSessions"){
    const offering=requireRow(get("CourseOfferings","offering_id",row.offering_id),"OFFERING_NOT_FOUND");
    if(row.schedule_id){const schedule=requireRow(get("ClassSchedules","schedule_id",row.schedule_id),"SCHEDULE_NOT_FOUND");if(String(schedule.offering_id)!==String(row.offering_id))throw new Error("SESSION_SCHEDULE_MISMATCH");if(row.room_id&&schedule.room_id&&String(row.room_id)!==String(schedule.room_id))throw new Error("SESSION_ROOM_MISMATCH");}
    if(row.room_id){const room=requireRow(get("Rooms","room_id",row.room_id),"ROOM_NOT_FOUND");if(room.room_status!=="active")throw new Error("ROOM_NOT_ACTIVE");}
    const sessions=repositoryList_(getRequiredSheet_(db,"ClassSessions"),{offering_id:row.offering_id},10000);
    if(sessions.some(function(x){return String(x.session_number)===String(row.session_number)&&String(x.session_id)!==String(excludeId||"");}))throw new Error("DUPLICATE_SESSION_NUMBER");
    if(String(offering.offering_status)==="cancelled")throw new Error("OFFERING_NOT_AVAILABLE");
  }
  if(["LearningMaterials","Assignments","Quizzes"].indexOf(sheetName)>=0){
    requireRow(get("CourseOfferings","offering_id",row.offering_id),"OFFERING_NOT_FOUND");
    if(row.session_id){const session=requireRow(get("ClassSessions","session_id",row.session_id),"SESSION_NOT_FOUND");if(String(session.offering_id)!==String(row.offering_id))throw new Error("SESSION_OFFERING_MISMATCH");}
  }
  if(sheetName==="ClassNotes"){
    const session=requireRow(get("ClassSessions","session_id",row.session_id),"SESSION_NOT_FOUND");
    if(String(session.offering_id)!==String(row.offering_id))throw new Error("SESSION_OFFERING_MISMATCH");
  }
}
function getTenantIdFromDatabase_(db) {
  const metadata=repositoryList_(getRequiredSheet_(db,"TenantMetadata"),{},2);
  if(metadata.length!==1||!metadata[0].tenant_id)throw new Error("TENANT_METADATA_INVALID");
  return String(metadata[0].tenant_id);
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
    ClassSessions:["offering_id","session_number","session_title","planned_start_at","session_status"],
    AcademicEvents:["title","event_type","start_date","end_date","publication_status"],
    AcademicHolidays:["name","start_date","end_date","holiday_type","publication_status"]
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
  if(["AcademicEvents","AcademicHolidays"].indexOf(sheetName)>=0){
    const start=String(record.start_date||""),end=String(record.end_date||"");
    if(start&&(!/^\d{4}-\d{2}-\d{2}$/.test(start)||isNaN(Date.parse(start+"T00:00:00+09:00"))))throw new Error("VALIDATION_DATE");
    if(end&&(!/^\d{4}-\d{2}-\d{2}$/.test(end)||isNaN(Date.parse(end+"T00:00:00+09:00"))))throw new Error("VALIDATION_DATE");
    if(start&&end&&end<start)throw new Error("SCHEDULE_DATE_INVALID");
    if(record.publication_status&&["draft","published","cancelled"].indexOf(String(record.publication_status))<0)throw new Error("VALIDATION_PUBLICATION_STATUS");
  }
  if(sheetName==="AcademicEvents"){
    if(record.event_type&&["academic","registration","examination","orientation","meeting","ceremony","other"].indexOf(String(record.event_type))<0)throw new Error("VALIDATION_FAILED");
    if(record.target_type&&["tenant","class_group","role"].indexOf(String(record.target_type))<0)throw new Error("VALIDATION_FAILED");
    if(record.target_type==="class_group"&&!record.target_id)throw new Error("VALIDATION_FAILED");
    ["start_time_local","end_time_local"].forEach(function(field){if(record[field]&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(record[field])))throw new Error("VALIDATION_FAILED");});
    if(record.start_time_local&&record.end_time_local&&record.end_time_local<=record.start_time_local)throw new Error("VALIDATION_FAILED");
    if(record.all_day!==undefined&&["true","false",true,false].indexOf(record.all_day)<0)throw new Error("VALIDATION_FAILED");
    if(String(record.all_day)==="false"&&!record.start_time_local)throw new Error("VALIDATION_FAILED");
  }
  if(sheetName==="AcademicHolidays"&&record.holiday_type&&["national","regional","institutional","academic"].indexOf(String(record.holiday_type))<0)throw new Error("VALIDATION_FAILED");

}


/**
 * Build a tenant-scoped academic calendar from existing periods, recurring
 * schedules and planned class sessions. Dates are interpreted in Asia/Jayapura.
 */
function getAcademicCalendar_(tenantId,filters,actor) {
  const f=filters||{}, userId=String(actor.userId||actor.user_id||"");
  const roles=mainRepositoryList_("RoleAssignments",{user_id:userId,assignment_status:"active"},1000)
    .filter(function(x){return isRoleAssignmentCurrentlyActive_(x,Date.now());});
  const tenantDirectory=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId)||{};
  const hasTenantRole=function(code){return roles.some(function(x){return x.role_code===code&&x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId);});};
  const hasRoleAudience=function(code){return roles.some(function(x){return x.role_code===code&&((x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId))||(String(x.institution_id||"")===String(tenantDirectory.institution_id||"")&&["faculty","institution"].indexOf(String(x.scope_type))>=0));});};
  const lecturer=hasTenantRole("LECTURER"),student=hasTenantRole("STUDENT"),classAdmin=hasTenantRole("CLASS_ADMIN");
  const dean=roles.some(function(x){return x.role_code==="DEAN"&&x.scope_type==="faculty";});
  const lecturerScope=lecturer&&!classAdmin&&!dean;
  const studentScope=student&&!classAdmin&&!dean&&!lecturer;
  if(dean&&!classAdmin&&!lecturer&&!student)requireTenantActorPermission_(actor,"class.read",tenantId);
  else requireTenantActorPermission_(actor,"course.read",tenantId);
  const from=String(f.startDate||"").slice(0,10),until=String(f.endDate||"").slice(0,10);
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(until&&!/^\d{4}-\d{2}-\d{2}$/.test(until))||(from&&isNaN(Date.parse(from+"T00:00:00+09:00")))||(until&&isNaN(Date.parse(until+"T00:00:00+09:00")))||(from&&until&&from>until))throw new Error("VALIDATION_DATE");
  const db=getClassDatabaseForTenant_(tenantId);
  const periods=repositoryList_(getRequiredSheet_(db,"AcademicPeriods"),{},2000);
  const groups=repositoryList_(getRequiredSheet_(db,"ClassGroups"),{},3000);
  const courses=repositoryList_(getRequiredSheet_(db,"Courses"),{},3000);
  const rooms=repositoryList_(getRequiredSheet_(db,"Rooms"),{},2000);
  const offerings=repositoryList_(getRequiredSheet_(db,"CourseOfferings"),{},5000);
  const assignments=repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{assignment_status:"active"},5000);
  const studentRow=studentScope?repositoryFindOne_(getRequiredSheet_(db,"Students"),"user_id",userId):null;
  if(studentScope){
    const membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,user_id:userId,membership_status:"active"},2);
    if(!studentRow||!studentRow.class_group_id||!membership.length)throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  }
  const assigned={};
  if(lecturerScope)assignments.forEach(function(x){
    if(String(x.lecturer_user_id)===userId&&(!x.valid_from||Date.parse(x.valid_from)<=Date.now())&&(!x.valid_until||Date.parse(x.valid_until)>=Date.now()))assigned[String(x.offering_id)]=true;
  });
  const selected=offerings.filter(function(x){
    if(f.periodId&&String(x.period_id)!==String(f.periodId))return false;
    if(lecturerScope&&!assigned[String(x.offering_id)])return false;
    if(studentScope&&String(x.class_group_id)!==String(studentRow.class_group_id))return false;
    return true;
  });
  const allowed={};selected.forEach(function(x){allowed[String(x.offering_id)]=true;});
  const courseById={},groupById={},roomById={},offeringById={};
  courses.forEach(function(x){courseById[String(x.course_id)]=x;});
  groups.forEach(function(x){groupById[String(x.class_group_id)]=x;});
  rooms.forEach(function(x){roomById[String(x.room_id)]=x;});
  selected.forEach(function(x){offeringById[String(x.offering_id)]=x;});
  const schedules=repositoryList_(getRequiredSheet_(db,"ClassSchedules"),{schedule_status:"active"},10000)
    .filter(function(x){
      if(!allowed[String(x.offering_id)])return false;
      const a=x.effective_from?String(x.effective_from).slice(0,10):"0000-01-01";
      const b=x.effective_until?String(x.effective_until).slice(0,10):"9999-12-31";
      return !(from&&b<from)&&!(until&&a>until);
    }).map(function(x){
      const o=offeringById[String(x.offering_id)]||{},c=courseById[String(o.course_id)]||{},g=groupById[String(o.class_group_id)]||{},r=roomById[String(x.room_id)]||{};
      return {scheduleId:x.schedule_id,offeringId:x.offering_id,offeringName:o.offering_name||o.offering_code||"",
        courseName:c.course_name||c.course_code||"",classGroupName:g.group_name||g.group_code||"",
        roomName:r.room_name||r.room_code||"",dayOfWeek:Number(x.day_of_week),startTime:x.start_time_local||"",
        endTime:x.end_time_local||"",effectiveFrom:x.effective_from||"",effectiveUntil:x.effective_until||""};
    });
  const sessions=repositoryList_(getRequiredSheet_(db,"ClassSessions"),{},10000).filter(function(x){
    if(!allowed[String(x.offering_id)]||!x.planned_start_at)return false;
    const stamp=Date.parse(x.planned_start_at);if(!isFinite(stamp))return false;
    const localDate=Utilities.formatDate(new Date(stamp),"Asia/Jayapura","yyyy-MM-dd");
    return (!from||localDate>=from)&&(!until||localDate<=until);
  }).map(function(x){
    const o=offeringById[String(x.offering_id)]||{},c=courseById[String(o.course_id)]||{},g=groupById[String(o.class_group_id)]||{},r=roomById[String(x.room_id)]||{};
    return {sessionId:x.session_id,offeringId:x.offering_id,sessionNumber:x.session_number,
      sessionTitle:x.session_title||"",plannedStartAt:x.planned_start_at,sessionStatus:x.session_status||"",
      offeringName:o.offering_name||o.offering_code||"",courseName:c.course_name||c.course_code||"",
      classGroupName:g.group_name||g.group_code||"",roomName:r.room_name||r.room_code||""};
  }).sort(function(a,b){return Date.parse(a.plannedStartAt)-Date.parse(b.plannedStartAt);});

  const calendarGroupScope={};selected.forEach(function(x){if(x.class_group_id)calendarGroupScope[String(x.class_group_id)]=true;});
  const calendarSheetReady=!!db.getSheetByName("AcademicEvents")&&!!db.getSheetByName("AcademicHolidays");
  const reminderSchemaReady=!!db.getSheetByName("AcademicEventReminders");
  const canManageCalendar=classAdmin||roles.some(function(x){return x.role_code==="SUPER_ADMIN"&&x.scope_type==="institution";});
  const events=calendarSheetReady?repositoryList_(getRequiredSheet_(db,"AcademicEvents"),{},5000).filter(function(x){
    if(x.publication_status!=="published"&&!(canManageCalendar&&x.publication_status==="draft"))return false;
    if(from&&String(x.end_date)<from)return false;if(until&&String(x.start_date)>until)return false;
    if(x.target_type==="class_group"&&studentScope&&String(x.target_id)!==String(studentRow.class_group_id))return false;
    if(x.target_type==="class_group"&&lecturerScope&&!calendarGroupScope[String(x.target_id)])return false;
    if(x.target_type==="role"&&String(x.target_id)!=="ALL"&&!hasRoleAudience(String(x.target_id)))return false;
    return true;
  }).map(function(x){return {eventId:x.event_id,title:x.title,description:x.description||"",eventType:x.event_type,
    startDate:String(x.start_date).slice(0,10),endDate:String(x.end_date).slice(0,10),allDay:String(x.all_day)==="true"||x.all_day===true,
    startTime:x.start_time_local||"",endTime:x.end_time_local||"",targetType:x.target_type||"tenant",publicationStatus:x.publication_status};}):[];
  const holidays=calendarSheetReady?repositoryList_(getRequiredSheet_(db,"AcademicHolidays"),{},3000).filter(function(x){
    return x.publication_status==="published"&&!(from&&String(x.end_date)<from)&&!(until&&String(x.start_date)>until);
  }).map(function(x){return {holidayId:x.holiday_id,name:x.name,description:x.description||"",startDate:String(x.start_date).slice(0,10),
    endDate:String(x.end_date).slice(0,10),holidayType:x.holiday_type,appliesTo:x.applies_to||"tenant"};}):[];
  return {timezone:"Asia/Jayapura",range:{startDate:from,endDate:until},
    periods:periods.map(function(x){
      return {periodId:x.period_id,name:x.period_name||x.period_code||"",startDate:x.start_date||"",endDate:x.end_date||"",status:x.period_status||""};
    }),
    schedules:schedules,sessions:sessions,events:events,holidays:holidays,calendarSchemaReady:calendarSheetReady,reminderSchemaReady:reminderSchemaReady,canManageCalendar:canManageCalendar};
}



function isValidAcademicCalendarDate_(value) {
  const date=String(value||"");
  if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date))return false;
  const parsed=new Date(date+"T00:00:00+09:00");
  return isFinite(parsed.getTime())&&Utilities.formatDate(parsed,"Asia/Jayapura","yyyy-MM-dd")===date;
}
/** Explicit non-destructive tenant migration for academic calendar entities. */
function initializeAcademicCalendarSchema_(tenantId,actor) {
  requireTenantActorPermission_(actor,"calendar.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  return repositoryWithLock_(function(){
    const result=ensureSchemaSheets_(db,CLASS_DATABASE_SCHEMA);
    const metadata=getRequiredSheet_(db,"TenantMetadata"),meta=repositoryFindOne_(metadata,"tenant_id",tenantId);
    if(meta&&String(meta.schema_version||"")<"1.3.0")repositoryUpdateByKey_(metadata,"tenant_id",tenantId,{schema_version:"1.3.0",updated_at:new Date().toISOString()});
    const migrations=getRequiredSheet_(db,"TenantSchemaMigrations");
    const existing=repositoryList_(migrations,{tenant_id:tenantId,schema_name:"AcademicCalendar"},10);
    if(!existing.some(function(x){return x.migration_status==="completed"&&x.to_version==="1.3.0";})){
      repositoryAppend_(migrations,{migration_id:Utilities.getUuid(),schema_name:"AcademicCalendar",tenant_id:tenantId,
        from_version:String(meta&&meta.schema_version||"1.2.0"),to_version:"1.4.0",migration_status:"completed",checksum:"academic-calendar-v2",
        started_at:new Date().toISOString(),completed_at:new Date().toISOString(),executed_by:actor.userId,
        result_summary:"Added AcademicEventReminders without modifying existing records.",created_at:new Date().toISOString()});
    }
    writeTenantAudit_(db,actor.userId,"MIGRATE_ACADEMIC_CALENDAR","AcademicCalendar",tenantId,"success");
    return {schemaVersion:"1.2.0",createdSheets:result.createdSheets||[],ready:true};
  });
}
function createAcademicCalendarRecord_(tenantId,recordType,record,actor) {
  requireTenantActorPermission_(actor,"calendar.manage",tenantId);
  const sheet=recordType==="event"?"AcademicEvents":recordType==="holiday"?"AcademicHolidays":"";
  if(!sheet)throw new Error("ENTITY_NOT_SUPPORTED");
  if(!getClassDatabaseForTenant_(tenantId).getSheetByName(sheet))throw new Error("CALENDAR_SCHEMA_NOT_READY");
  const created=tenantCreateRecord_(tenantId,sheet,record,actor,"calendar.manage");
  if(String(record.publication_status||"draft")==="published"){
    const db=getClassDatabaseForTenant_(tenantId);
    const key=recordType==="event"?"event_id":"holiday_id";
    const row=repositoryFindOne_(getRequiredSheet_(db,sheet),key,created.id);
    if(row)try { notifyAcademicPublication_(tenantId,row,recordType); } catch(notificationError) {}
  }
  return created;
}
function updateAcademicCalendarRecord_(tenantId,recordType,keyValue,patch,actor) {
  requireTenantActorPermission_(actor,"calendar.manage",tenantId);
  const sheet=recordType==="event"?"AcademicEvents":recordType==="holiday"?"AcademicHolidays":"";
  if(!sheet)throw new Error("ENTITY_NOT_SUPPORTED");
  if(!getClassDatabaseForTenant_(tenantId).getSheetByName(sheet))throw new Error("CALENDAR_SCHEMA_NOT_READY");
  const db=getClassDatabaseForTenant_(tenantId);
  const key=recordType==="event"?"event_id":"holiday_id";
  const before=repositoryFindOne_(getRequiredSheet_(db,sheet),key,keyValue);
  const updated=tenantUpdateRecord_(tenantId,sheet,keyValue,patch,actor,"calendar.manage");
  const nextStatus=String(patch.publication_status||before&&before.publication_status||"draft");
  if(before&&before.publication_status!=="published"&&nextStatus==="published"){
    const row=repositoryFindOne_(getRequiredSheet_(db,sheet),key,keyValue);
    if(row)try { notifyAcademicPublication_(tenantId,row,recordType); } catch(notificationError) {}
  }
  return updated;
}


/** Management list includes draft and cancelled records; read permission is enforced server-side. */
function listAcademicCalendarManagement_(tenantId,actor) {
  requireTenantActorPermission_(actor,"calendar.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const events=repositoryList_(getRequiredSheet_(db,"AcademicEvents"),{},1000).map(function(x){
    return {id:x.event_id,title:x.title,description:x.description||"",eventType:x.event_type,startDate:String(x.start_date||"").slice(0,10),
      endDate:String(x.end_date||"").slice(0,10),allDay:String(x.all_day)==="true"||x.all_day===true,startTime:x.start_time_local||"",
      endTime:x.end_time_local||"",targetType:x.target_type||"tenant",targetId:x.target_id||"",status:x.publication_status||"draft"};
  }).sort(function(a,b){return a.startDate.localeCompare(b.startDate);});
  const holidays=repositoryList_(getRequiredSheet_(db,"AcademicHolidays"),{},1000).map(function(x){
    return {id:x.holiday_id,name:x.name,description:x.description||"",startDate:String(x.start_date||"").slice(0,10),
      endDate:String(x.end_date||"").slice(0,10),holidayType:x.holiday_type,appliesTo:x.applies_to||"tenant",status:x.publication_status||"draft"};
  }).sort(function(a,b){return a.startDate.localeCompare(b.startDate);});
  return {events:events,holidays:holidays,timezone:"Asia/Jayapura"};
}

/** One daily trigger per GAS project; the trigger runs at 08:00 WIT. */
function enableAcademicCalendarReminders_(tenantId,actor) {
  requireTenantActorPermission_(actor,"calendar.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  if(!db.getSheetByName("AcademicEventReminders"))throw new Error("CALENDAR_SCHEMA_NOT_READY");
  const userProperties=PropertiesService.getUserProperties();
  const propertyKey="DIGICLASS_CALENDAR_REMINDER_TENANTS";
  let tenantIds=[];try{tenantIds=JSON.parse(userProperties.getProperty(propertyKey)||"[]");}catch(ignore){tenantIds=[];}
  if(!Array.isArray(tenantIds))tenantIds=[];
  const alreadyEnabled=tenantIds.indexOf(String(tenantId))>=0;
  if(!alreadyEnabled){tenantIds.push(String(tenantId));userProperties.setProperty(propertyKey,JSON.stringify(tenantIds));}
  const triggers=ScriptApp.getProjectTriggers();
  const existing=triggers.some(function(t){return t.getHandlerFunction()==="sendAcademicCalendarReminders_";});
  if(!existing)ScriptApp.newTrigger("sendAcademicCalendarReminders_").timeBased().everyDays(1).atHour(8).inTimezone("Asia/Jayapura").create();
  writeTenantAudit_(db,actor.userId,"ENABLE_ACADEMIC_EVENT_REMINDERS","AcademicCalendar","daily-08-wit","success");
  return {enabled:true,alreadyEnabled:alreadyEnabled&&existing,schedule:"Setiap hari sekitar pukul 08.00 WIT",timezone:"Asia/Jayapura"};
}

/** Trigger worker: sends one email reminder the day before each published event. */
function sendAcademicCalendarReminders_() {
  const today=Utilities.formatDate(new Date(),"Asia/Jayapura","yyyy-MM-dd");
  const tomorrowDate=new Date(today+"T12:00:00+09:00");tomorrowDate.setDate(tomorrowDate.getDate()+1);
  const tomorrow=Utilities.formatDate(tomorrowDate,"Asia/Jayapura","yyyy-MM-dd");
  const userProperties=PropertiesService.getUserProperties();
  let tenantIds=[];try{tenantIds=JSON.parse(userProperties.getProperty("DIGICLASS_CALENDAR_REMINDER_TENANTS")||"[]");}catch(ignore){tenantIds=[];}
  if(!Array.isArray(tenantIds)||!tenantIds.length)return {tenants:0,events:0,holidays:0,sent:0,skipped:0,failed:0};
  const tenants=mainRepositoryList_("TenantDirectory",{tenant_status:"active"},5000).filter(function(t){return tenantIds.indexOf(String(t.tenant_id))>=0;});
  const summary={tenants:0,events:0,holidays:0,sent:0,skipped:0,failed:0};
  tenants.forEach(function(tenant){
    const tenantId=String(tenant.tenant_id||"");if(!tenantId)return;
    let db;try{db=getClassDatabaseForTenant_(tenantId);}catch(ignore){summary.skipped++;return;}
    const eventSheet=db.getSheetByName("AcademicEvents"),holidaySheet=db.getSheetByName("AcademicHolidays"),logSheet=db.getSheetByName("AcademicEventReminders");
    if(!eventSheet||!holidaySheet||!logSheet)return;
    summary.tenants++;
    repositoryList_(eventSheet,{publication_status:"published"},1000).filter(function(x){return String(x.start_date||"").slice(0,10)===tomorrow;})
      .forEach(function(record){summary.events++;deliverAcademicCalendarReminder_(tenantId,record,"event",record.event_id,tomorrow,logSheet,summary);});
    repositoryList_(holidaySheet,{publication_status:"published"},1000).filter(function(x){return String(x.start_date||"").slice(0,10)===tomorrow;})
      .forEach(function(record){summary.holidays++;deliverAcademicCalendarReminder_(tenantId,record,"holiday",record.holiday_id,tomorrow,logSheet,summary);});
  });
  return summary;
}

function deliverAcademicCalendarReminder_(tenantId,record,recordType,recordId,reminderDate,logSheet,summary) {
  const recipients=getAcademicEventReminderRecipients_(tenantId,record);
  recipients.forEach(function(user){
    const email=String(user.primary_email||"").trim();
    if(!email||!user.email_verified_at||user.account_status!=="active"){summary.skipped++;return;}
    try{
      const sent=repositoryWithLock_(function(){
        const exists=repositoryList_(logSheet,{record_type:recordType,record_id:recordId,user_id:user.user_id,
          reminder_date:reminderDate,delivery_status:"sent"},1);
        if(exists.length)return false;
        const dateLabel=Utilities.formatDate(new Date(reminderDate+"T12:00:00+09:00"),"Asia/Jayapura","dd MMMM yyyy");
        const allDay=recordType==="holiday"||record.all_day==="true"||record.all_day===true;
        const time=allDay?"Sepanjang hari":(record.start_time_local||"")+(record.end_time_local?"–"+record.end_time_local:"")+" WIT";
        const title=String(record.title||record.name||"Kegiatan akademik");
        const subject="Pengingat DIGICLASS: "+(recordType==="holiday"?"Hari libur - ":"")+title;
        const body="Halo "+String(user.preferred_name||user.full_name||"Pengguna DIGICLASS")+",\n\n"+
          "Ini pengingat bahwa "+(recordType==="holiday"?"hari libur":"kegiatan akademik")+" berikut akan berlangsung besok.\n\n"+
          (recordType==="holiday"?"Hari libur: ":"Kegiatan: ")+title+
          "\nTanggal: "+dateLabel+" (WIT)\nWaktu: "+time+
          (record.description?"\nKeterangan: "+String(record.description):"")+
          "\n\nSalam,\nDIGICLASS UMM";
        MailApp.sendEmail(email,subject,body);
        repositoryAppend_(logSheet,{reminder_id:Utilities.getUuid(),record_type:recordType,record_id:recordId,
          user_id:user.user_id,reminder_date:reminderDate,sent_at:new Date().toISOString(),delivery_status:"sent"});
        return true;
      });
      if(sent)summary.sent++;else summary.skipped++;
    }catch(error){summary.failed++;}
  });
}

function getAcademicEventReminderRecipients_(tenantId,event) {
  const db=getClassDatabaseForTenant_(tenantId),userIds={};
  if(event.target_type==="class_group"){
    const groupId=String(event.target_id||"");
    const students=repositoryList_(getRequiredSheet_(db,"Students"),{class_group_id:groupId,enrollment_status:"active"},3000);
    const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},5000);
    const activeMembers={};memberships.forEach(function(x){activeMembers[String(x.user_id)]=true;});
    students.forEach(function(x){if(activeMembers[String(x.user_id)])userIds[String(x.user_id)]=true;});
    const offerings=repositoryList_(getRequiredSheet_(db,"CourseOfferings"),{class_group_id:groupId},1000);
    const offeringIds={};offerings.forEach(function(x){offeringIds[String(x.offering_id)]=true;});
    repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{assignment_status:"active"},3000).forEach(function(x){
      if(offeringIds[String(x.offering_id)]&&(!x.valid_from||Date.parse(x.valid_from)<=Date.now())&&(!x.valid_until||Date.parse(x.valid_until)>=Date.now()))userIds[String(x.lecturer_user_id)]=true;
    });
  }else{
    const directory=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId)||{};
    const targetRole=String(event.target_id||"ALL");
    mainRepositoryList_("RoleAssignments",{assignment_status:"active"},10000)
      .filter(function(x){
        if(!isRoleAssignmentCurrentlyActive_(x,Date.now()))return false;
        if(event.target_type!=="role"||targetRole==="ALL")return x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId);
        if(x.role_code!==targetRole)return false;
        return (x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId))||
          (String(x.institution_id||"")===String(directory.institution_id||"")&&["faculty","institution"].indexOf(String(x.scope_type))>=0);
      }).forEach(function(x){userIds[String(x.user_id)]=true;});
  }
  const users=mainRepositoryList_("Users",{},10000),result=[];
  users.forEach(function(user){if(userIds[String(user.user_id)])result.push(user);});
  return result;
}

/** Tenant-scoped lecturer choices for academic assignment forms. */
function listTenantLecturers_(tenantId,actor) {
  requireTenantActorPermission_(actor,"course.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const lecturers=repositoryList_(getRequiredSheet_(db,"Lecturers"),{lecturer_status:"active"},1000);
  const users=mainRepositoryList_("Users",{});
  const byId={};users.forEach(function(user){byId[String(user.user_id)]=user;});
  return lecturers.filter(function(row){return byId[String(row.user_id)]&&byId[String(row.user_id)].account_status==="active";}).map(function(row){
    const user=byId[String(row.user_id)]||{};
    return {lecturerRecordId:row.lecturer_record_id,userId:row.user_id,
      name:user.preferred_name||user.full_name||row.lecturer_code||"Dosen",lecturerCode:row.lecturer_code||""};
  });
}


/** Tenant-scoped student and lecturer directory projections; no credential fields. */
function listTenantDirectory_(tenantId,kind,actor) {
  const type=String(kind||"students").toLowerCase();
  if(type==="students") {
    requireTenantActorPermission_(actor,"membership.read",tenantId);
    const db=getClassDatabaseForTenant_(tenantId);
    const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},5000);
    const students=repositoryList_(getRequiredSheet_(db,"Students"),{},5000);
    const users=mainRepositoryList_("Users",{});
    const studentByUser={};const userById={};
    students.forEach(function(row){studentByUser[String(row.user_id)]=row;});
    users.forEach(function(row){userById[String(row.user_id)]=row;});
    const groups=repositoryList_(getRequiredSheet_(db,"ClassGroups"),{},2000);
    const groupById={};groups.forEach(function(row){groupById[String(row.class_group_id)]=row;});
    return memberships.map(function(membership){
      const student=studentByUser[String(membership.user_id)]||{};
      const user=userById[String(membership.user_id)]||{};
      return {userId:membership.user_id,fullName:user.preferred_name||user.full_name||"Mahasiswa",
        studentNumber:student.student_number||"",classGroupId:student.class_group_id||"",
        classGroupName:(groupById[String(student.class_group_id)]||{}).group_name||"",
        enrollmentStatus:student.enrollment_status||"pending",membershipStatus:membership.membership_status};
    }).filter(function(row){return !!studentByUser[String(row.userId)]&&!!userById[String(row.userId)]&&userById[String(row.userId)].account_status==="active";})
      .sort(function(x,y){return String(x.fullName).localeCompare(String(y.fullName));});
  }
  if(type==="lecturers") {
    requireTenantActorPermission_(actor,"course.manage",tenantId);
    const rows=listTenantLecturers_(tenantId,actor);
    return rows.map(function(row){return {userId:row.userId,fullName:row.name,lecturerCode:row.lecturerCode,lecturerRecordId:row.lecturerRecordId};})
      .sort(function(x,y){return String(x.fullName).localeCompare(String(y.fullName));});
  }
  throw new Error("ENTITY_NOT_SUPPORTED");
}

/** Filterable academic and attendance summary for an authorized tenant. */
function getAcademicSummaryReport_(tenantId,filters,actor) {
  requireTenantActorPermission_(actor,"report.read",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), f=filters||{};
  const periods=repositoryList_(getRequiredSheet_(db,"AcademicPeriods"),{},2000);
  const groups=repositoryList_(getRequiredSheet_(db,"ClassGroups"),{},2000);
  const courses=repositoryList_(getRequiredSheet_(db,"Courses"),{},2000);
  const offerings=repositoryList_(getRequiredSheet_(db,"CourseOfferings"),{},5000);
  const assignments=repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{assignment_status:"active"},5000);
  const sessions=repositoryList_(getRequiredSheet_(db,"ClassSessions"),{},10000);
  const records=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{},20000);
  const students=repositoryList_(getRequiredSheet_(db,"Students"),{},10000);
  const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},10000);
  const activeStudentIds={};memberships.forEach(function(x){activeStudentIds[String(x.user_id)]=true;});
  const lecturers=repositoryList_(getRequiredSheet_(db,"Lecturers"),{},5000);
  const actorAssignments=mainRepositoryList_("RoleAssignments",{user_id:actor.userId,assignment_status:"active"},1000);
  const lecturerScope=actorAssignments.some(function(x){return x.role_code==="LECTURER"&&x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId)&&isRoleAssignmentCurrentlyActive_(x,Date.now());}) &&
    !actorAssignments.some(function(x){return x.role_code==="CLASS_ADMIN"&&x.scope_type==="tenant"&&String(x.scope_id)===String(tenantId)&&isRoleAssignmentCurrentlyActive_(x,Date.now());});
  const assignedOfferingIds={};
  if(lecturerScope)assignments.forEach(function(x){if(String(x.lecturer_user_id)===String(actor.userId)&&x.assignment_status==="active"&&(!x.valid_from||Date.parse(x.valid_from)<=Date.now())&&(!x.valid_until||Date.parse(x.valid_until)>=Date.now()))assignedOfferingIds[String(x.offering_id)]=true;});
  const selectedOfferings=offerings.filter(function(row){
    if(lecturerScope&&!assignedOfferingIds[String(row.offering_id)])return false;
    if(f.periodId&&String(row.period_id)!==String(f.periodId))return false;
    if(f.classGroupId&&String(row.class_group_id)!==String(f.classGroupId))return false;
    return true;
  });
  const offeringIds={};selectedOfferings.forEach(function(row){offeringIds[String(row.offering_id)]=true;});
  const selectedSessions=sessions.filter(function(row){return !!offeringIds[String(row.offering_id)];});
  const sessionIds={};selectedSessions.forEach(function(row){sessionIds[String(row.session_id)]=true;});
  const selectedAssignments=assignments.filter(function(row){return !!offeringIds[String(row.offering_id)]&&(!row.valid_from||Date.parse(row.valid_from)<=Date.now())&&(!row.valid_until||Date.parse(row.valid_until)>=Date.now());});
  const lecturerIds={};selectedAssignments.forEach(function(row){lecturerIds[String(row.lecturer_user_id)]=true;});
  const groupIds={};selectedOfferings.forEach(function(row){groupIds[String(row.class_group_id)]=true;});
  const courseIds={};selectedOfferings.forEach(function(row){courseIds[String(row.course_id)]=true;});
  const studentRows=students.filter(function(row){return !!activeStudentIds[String(row.user_id)]&&(!f.classGroupId||String(row.class_group_id)===String(f.classGroupId))&&(!lecturerScope||!!groupIds[String(row.class_group_id)]);});
  const attendance=records.filter(function(row){return !!sessionIds[String(row.session_id)];});
  const counts={present:0,late:0,excused:0,other:0};
  attendance.forEach(function(row){const status=String(row.attendance_status||"").toLowerCase();if(Object.prototype.hasOwnProperty.call(counts,status))counts[status]++;else counts.other++;});
  return {
    filters:{periodId:f.periodId||"",classGroupId:f.classGroupId||""},
    options:{periods:periods.map(function(x){return {id:x.period_id,label:x.period_name||x.period_code};}),
      groups:groups.map(function(x){return {id:x.class_group_id,label:x.group_name||x.group_code};})},
    totals:{students:studentRows.length,lecturers:Object.keys(lecturerIds).length,
      courses:Object.keys(courseIds).length,offerings:selectedOfferings.length,sessions:selectedSessions.length,
      attendanceRecords:attendance.length},
    attendance:counts,
    byOffering:selectedOfferings.map(function(offering){
      const course=courses.find(function(row){return String(row.course_id)===String(offering.course_id);})||{};
      const group=groups.find(function(row){return String(row.class_group_id)===String(offering.class_group_id);})||{};
      const sessionSet={};selectedSessions.filter(function(s){return String(s.offering_id)===String(offering.offering_id);}).forEach(function(s){sessionSet[String(s.session_id)]=true;});
      const rows=attendance.filter(function(r){return !!sessionSet[String(r.session_id)];});
      return {offeringId:offering.offering_id,offeringName:offering.offering_name||offering.offering_code,
        courseName:course.course_name||course.course_code||"",classGroupName:group.group_name||group.group_code||"",
        sessionCount:Object.keys(sessionSet).length,attendanceRecords:rows.length};
    })
  };
}
