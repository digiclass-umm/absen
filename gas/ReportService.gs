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
/** Export the same server-scoped academic summary shown in the workspace. */
function exportAcademicSummary_(tenantId,filters,actor) {
  requireTenantActorPermission_(actor,"report.export",tenantId);
  const summary=getAcademicSummaryReport_(tenantId,filters,actor);
  const rows=[
    ["Jenis","Nama/Label","Jumlah","Keterangan"],
    ["Ringkasan","Mahasiswa aktif",summary.totals.students,""],
    ["Ringkasan","Dosen ditugaskan",summary.totals.lecturers,""],
    ["Ringkasan","Mata kuliah",summary.totals.courses,""],
    ["Ringkasan","Penawaran",summary.totals.offerings,""],
    ["Ringkasan","Sesi",summary.totals.sessions,""],
    ["Ringkasan","Presensi tercatat",summary.totals.attendanceRecords,""],
    ["Presensi","Hadir",summary.attendance.present,""],
    ["Presensi","Terlambat",summary.attendance.late,""],
    ["Presensi","Izin",summary.attendance.excused,""],
    ["Presensi","Status lain",summary.attendance.other,""],
    ["Penawaran","Nama penawaran","Jumlah sesi / presensi","Mata kuliah • Kelas"]
  ];
  (summary.byOffering||[]).forEach(function(item){
    rows.push(["Penawaran",item.offeringName,String(item.sessionCount)+" / "+String(item.attendanceRecords),
      [item.courseName,item.classGroupName].filter(Boolean).join(" • ")]);
  });
  const csv="\uFEFF"+rows.map(function(row){return row.map(csvSafeCell_).join(",");}).join("\r\n");
  return {fileName:"laporan-akademik-"+Utilities.formatDate(new Date(),"Asia/Jayapura","yyyy-MM-dd")+".csv",mimeType:"text/csv;charset=utf-8",content:csv};
}
function csvSafeCell_(value) {
  let s=String(value==null?"":value);
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;
  return csvCell_(s);
}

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


/** Aggregate attendance overview across only the caller's authorized tenant scopes. */
function getScopedAttendanceOverview_(actor) {
  const snapshot = getUserAuthorizationSnapshot_(actor.userId,actor.assignmentId);
  const tenants = mainRepositoryList_("TenantDirectory", {});
  const allowed = tenants.filter(function(tenant) {
    if (tenant.tenant_status !== "active") return false;
    return snapshot.assignments.some(function(assignment) {
      if (assignment.role_code === "CLASS_ADMIN" && assignment.scope_type === "tenant") {
        return String(assignment.scope_id) === String(tenant.tenant_id);
      }
      if ((assignment.role_code === "SUPER_ADMIN" || assignment.role_code === "RECTORATE") &&
          assignment.scope_type === "institution") {
        return String(assignment.scope_id) === String(tenant.institution_id);
      }
      if (assignment.role_code === "DEAN" && assignment.scope_type === "faculty") {
        const facultyId = resolveTenantFacultyScopeId_(tenant);
        return facultyId && String(assignment.scope_id) === String(facultyId);
      }
      return false;
    }) && authorizeTenantAction_(actor.userId, "report.read", tenant.tenant_id, actor.assignmentId);
  }).slice(0, 100);
  return allowed.map(function(tenant) {
    const db = getClassDatabaseForTenant_(tenant.tenant_id);
    const sessions = repositoryList_(getRequiredSheet_(db, "ClassSessions"), {}, 5000);
    const records = repositoryList_(getRequiredSheet_(db, "AttendanceRecords"), {}, 5000);
    const counts = {present:0,late:0,excused:0};
    records.forEach(function(record) {
      const key = String(record.attendance_status || "").toLowerCase();
      if (Object.prototype.hasOwnProperty.call(counts, key)) counts[key]++;
    });
    return {
      tenantId:tenant.tenant_id,
      tenantName:tenant.tenant_name,
      tenantCode:tenant.tenant_code,
      sessionCount:sessions.length,
      recordedAttendance:records.length,
      presentCount:counts.present,
      lateCount:counts.late,
      excusedCount:counts.excused
    };
  });
}
