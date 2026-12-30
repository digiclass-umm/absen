/** Scoped reporting projections. Never expose credentials, session hashes, or raw GPS coordinates. */
function getAttendanceReport_(tenantId,sessionId,actor) {
  requireTenantActorPermission_(actor,"report.read",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), session=repositoryFindOne_(getRequiredSheet_(db,"ClassSessions"),"session_id",sessionId);
  if(!session) throw new Error("SESSION_NOT_FOUND");
  assertAttendanceReportAccess_(db,session,tenantId,actor.userId);
  const rows=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{session_id:sessionId},5000);
  const students=repositoryList_(getRequiredSheet_(db,"Students"),{},5000);
  const studentByUser={};
  students.forEach(function(student){studentByUser[String(student.user_id)]=student;});
  const users=mainRepositoryList_("Users",{});
  const userById={};
  users.forEach(function(user){userById[String(user.user_id)]=user;});
  return rows.map(function(r){
    const student=studentByUser[String(r.student_user_id)]||{};
    const user=userById[String(r.student_user_id)]||{};
    return {
      attendanceId:r.attendance_id,
      studentUserId:r.student_user_id,
      studentName:user.preferred_name||user.full_name||"",
      studentNumber:student.student_number||"",
      status:r.attendance_status,
      submittedAt:r.submitted_at,
      validationMethod:r.validation_method,
      locationValidation:r.location_validation,
      distanceMeters:r.distance_from_room_m
    };
  });
}
function getMyAttendanceHistory_(tenantId,actor) {
  requireTenantActorPermission_(actor,"attendance.read_own",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,user_id:actor.userId,membership_status:"active"},1)[0];
  if(!membership) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const rows=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{student_user_id:actor.userId},5000);
  const sessions=repositoryList_(getRequiredSheet_(db,"ClassSessions"),{},5000);
  const sessionById={};
  sessions.forEach(function(session){sessionById[String(session.session_id)]=session;});
  return rows.map(function(r){
    const session=sessionById[String(r.session_id)]||{};
    return {
      attendanceId:r.attendance_id,
      sessionId:r.session_id,
      sessionTitle:session.session_title||session.session_name||"",
      status:r.attendance_status,
      submittedAt:r.submitted_at
    };
  }).sort(function(a,b){
    return (Date.parse(b.submittedAt||"")||0)-(Date.parse(a.submittedAt||"")||0);
  });
}
function exportAttendanceSummary_(tenantId,sessionId,actor) {
  requireTenantActorPermission_(actor,"report.export",tenantId);
  const report=getAttendanceReport_(tenantId,sessionId,actor);
  const csv=["attendance_id,student_user_id,status,submitted_at,validation_method"].concat(report.map(function(r){return [r.attendanceId,r.studentUserId,r.status,r.submittedAt,r.validationMethod].map(csvCell_).join(",");})).join("\n");
  return {fileName:"attendance-"+sessionId+".csv",mimeType:"text/csv",content:csv};
}
function csvCell_(value) { const s=String(value==null?"":value); return '"' + s.replace(/"/g,'""') + '"'; }
/** Admin Kelas may view tenant reports; lecturers are limited to assigned offerings. */
function assertAttendanceReportAccess_(db,session,tenantId,userId) {
  const snapshot = getUserAuthorizationSnapshot_(userId);
  const tenant = mainRepositoryFind_("TenantDirectory", "tenant_id", tenantId);
  const facultyId = tenant ? resolveTenantFacultyScopeId_(tenant) : "";
  const broadReadScope = snapshot.assignments.some(function(assignment) {
    if (assignment.role_code === "CLASS_ADMIN" && assignment.scope_type === "tenant" &&
        String(assignment.scope_id) === String(tenantId)) return true;
    if ((assignment.role_code === "SUPER_ADMIN" || assignment.role_code === "RECTORATE") &&
        assignment.scope_type === "institution" && tenant &&
        String(assignment.scope_id) === String(tenant.institution_id)) return true;
    if (assignment.role_code === "DEAN" && assignment.scope_type === "faculty" &&
        facultyId && String(assignment.scope_id) === String(facultyId)) return true;
    return false;
  });
  if (!broadReadScope) assertLecturerAssignedToSession_(db, session, userId);
}
