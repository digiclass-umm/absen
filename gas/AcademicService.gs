/** Academic master data and teaching workflow operations within a tenant. */
function tenantCreateRecord_(tenantId, sheetName, record, actor, permission) {
  requireTenantActorPermission_(actor,permission||"course.manage",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), now=new Date().toISOString();
  const safe=Object.assign({},record); if(sheetName==="ClassSchedules")safe.timezone="Asia/Jayapura"; const headers=repositoryReadTable_(getRequiredSheet_(db,sheetName)).headers;
  validateAcademicRecord_(sheetName,safe,headers,false);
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
  if(sheetName==="ClassSchedules"){const current=repositoryFindOne_(getRequiredSheet_(db,sheetName),"schedule_id",keyValue)||{};validateScheduleConflict_(db,Object.assign({},current,safe),"schedule_id",keyValue);}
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
