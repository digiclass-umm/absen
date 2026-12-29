/** Scoped reporting projections. Never expose credentials, session hashes, or raw GPS coordinates. */
function getAttendanceReport_(tenantId,sessionId,actor) {
  requireActorPermission_(actor,"report.read","tenant",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), session=repositoryFindOne_(getRequiredSheet_(db,"ClassSessions"),"session_id",sessionId);
  if(!session) throw new Error("SESSION_NOT_FOUND");
  assertAttendanceReportAccess_(db,session,tenantId,actor.userId);
  const rows=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{session_id:sessionId},5000);
  return rows.map(function(r){return {attendanceId:r.attendance_id,studentUserId:r.student_user_id,status:r.attendance_status,submittedAt:r.submitted_at,validationMethod:r.validation_method,locationValidation:r.location_validation,distanceMeters:r.distance_from_room_m};});
}
function getMyAttendanceHistory_(tenantId,actor) {
  if(!actor||!actor.userId) throw new Error("AUTH_REQUIRED");
  const db=getClassDatabaseForTenant_(tenantId), membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,user_id:actor.userId,membership_status:"active"},1)[0];
  if(!membership) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const rows=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{student_user_id:actor.userId},5000);
  return rows.map(function(r){return {attendanceId:r.attendance_id,sessionId:r.session_id,status:r.attendance_status,submittedAt:r.submitted_at};});
}
function exportAttendanceSummary_(tenantId,sessionId,actor) {
  requireActorPermission_(actor,"report.export","tenant",tenantId);
  const report=getAttendanceReport_(tenantId,sessionId,actor);
  const csv=["attendance_id,student_user_id,status,submitted_at,validation_method"].concat(report.map(function(r){return [r.attendanceId,r.studentUserId,r.status,r.submittedAt,r.validationMethod].map(csvCell_).join(",");})).join("\n");
  return {fileName:"attendance-"+sessionId+".csv",mimeType:"text/csv",content:csv};
}
function csvCell_(value) { const s=String(value==null?"":value); return '"' + s.replace(/"/g,'""') + '"'; }
/** Admin Kelas may view tenant reports; lecturers are limited to assigned offerings. */
function assertAttendanceReportAccess_(db,session,tenantId,userId) {
  const snapshot=getUserAuthorizationSnapshot_(userId);
  const tenantAdmin=snapshot.assignments.some(function(a) {
    return a.role_code==="CLASS_ADMIN" && a.scope_type==="tenant" && String(a.scope_id)===String(tenantId);
  });
  if(!tenantAdmin) assertLecturerAssignedToSession_(db,session,userId);
}
