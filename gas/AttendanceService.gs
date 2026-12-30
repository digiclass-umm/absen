/** Server-authoritative QR attendance session and challenge validation. */
function openAttendanceSession_(tenantId, sessionId, actor, openMinutes) {
  requireTenantActorPermission_(actor, "attendance.session.open", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const sessions = getRequiredSheet_(db, "ClassSessions");
  const initial = repositoryFindOne_(sessions, "session_id", sessionId);
  if (!initial) throw new Error("SESSION_NOT_FOUND");
  assertLecturerAssignedToSession_(db, initial, actor.userId);

  const now = new Date();
  const close = new Date(now.getTime() + Math.max(5, Math.min(Number(openMinutes) || 120, 360)) * 60000);
  repositoryWithLock_(function() {
    const current = repositoryFindOne_(sessions, "session_id", sessionId);
    if (!current) throw new Error("SESSION_NOT_FOUND");
    if (current.session_status !== "scheduled" && current.session_status !== "planned") {
      throw new Error("SESSION_NOT_OPENABLE");
    }
    assertLecturerAssignedToSession_(db, current, actor.userId);
    repositoryUpdateByKey_(sessions, "session_id", sessionId, {
      session_status: "open",
      actual_start_at: now.toISOString(),
      attendance_open_at: now.toISOString(),
      attendance_close_at: close.toISOString(),
      opened_by: actor.userId,
      updated_at: now.toISOString()
    });
  });
  writeTenantAudit_(db, actor.userId, "ATTENDANCE_SESSION_OPEN", "session", sessionId, "success");
  return { success: true, closesAt: close.toISOString() };
}

function submitQrAttendance_(tenantId, sessionId, actor, challengeToken) {
  requireTenantActorPermission_(actor, "attendance.submit", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const sessions = getRequiredSheet_(db, "ClassSessions");
  const initialSession = repositoryFindOne_(sessions, "session_id", sessionId);
  if (!isAttendanceSessionOpen_(initialSession)) throw new Error("ATTENDANCE_CLOSED");

  const now = new Date().toISOString();
  const record = {
    attendance_id: Utilities.getUuid(),
    session_id: sessionId,
    student_user_id: actor.userId,
    student_record_id: "",
    membership_id: "",
    attendance_status: "present",
    submitted_at: now,
    validated_at: now,
    validation_method: "QR_CHALLENGE",
    challenge_id: "",
    latitude: "",
    longitude: "",
    location_accuracy_m: "",
    distance_from_room_m: "",
    location_validation: "not_required",
    device_time_at_submission: "",
    server_decision_code: "ACCEPTED",
    correction_reason: "",
    corrected_by: "",
    corrected_at: "",
    created_at: now,
    updated_at: now
  };

  repositoryWithLock_(function() {
    // Recheck session, tenant membership, class enrollment, challenge, and
    // duplicate attendance inside one lock before consuming the challenge.
    const session = repositoryFindOne_(sessions, "session_id", sessionId);
    if (!isAttendanceSessionOpen_(session)) throw new Error("ATTENDANCE_CLOSED");

    const memberships = repositoryList_(getRequiredSheet_(db, "Memberships"), {
      tenant_id: tenantId,
      user_id: actor.userId,
      membership_status: "active"
    }, 2);
    if (memberships.length !== 1) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");

    const student = repositoryFindOne_(getRequiredSheet_(db, "Students"), "user_id", actor.userId);
    if (!student || student.membership_id !== memberships[0].membership_id ||
        student.enrollment_status !== "active") throw new Error("STUDENT_RECORD_REQUIRED");

    const offering = repositoryFindOne_(getRequiredSheet_(db, "CourseOfferings"), "offering_id", session.offering_id);
    if (!offering || (offering.class_group_id && student.class_group_id !== offering.class_group_id)) {
      throw new Error("STUDENT_NOT_ELIGIBLE_FOR_SESSION");
    }

    const challenge = verifyAttendanceChallenge_(db, sessionId, challengeToken, actor.userId);
    const duplicates = repositoryList_(getRequiredSheet_(db, "AttendanceRecords"), {
      session_id: sessionId,
      student_user_id: actor.userId
    }, 1);
    if (duplicates.length) {
      // A valid challenge is one-time even when the student already has a
      // record (for example, after a second QR scan or a retried request).
      consumeAttendanceChallenge_(db, challenge);
      throw new Error("ATTENDANCE_ALREADY_SUBMITTED");
    }

    record.student_record_id = student.student_record_id;
    record.membership_id = memberships[0].membership_id;
    record.challenge_id = challenge.challenge_id;
    repositoryAppend_(getRequiredSheet_(db, "AttendanceRecords"), record);
    consumeAttendanceChallenge_(db, challenge);
  });

  writeTenantAudit_(db, actor.userId, "ATTENDANCE_SUBMITTED", "attendance", record.attendance_id, "success");
  return { success: true, status: "present", submittedAt: now, serverTime: now };
}

/** Lecturer-only attendance roster and session recap for an assigned offering. */
function getLecturerSessionAttendance_(tenantId,sessionId,actor) {
  requireTenantActorPermission_(actor,"attendance.read_class",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const session=repositoryFindOne_(getRequiredSheet_(db,"ClassSessions"),"session_id",sessionId);
  if(!session)throw new Error("SESSION_NOT_FOUND");
  assertLecturerAssignedToSession_(db,session,actor.userId);
  const offering=repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",session.offering_id);
  if(!offering)throw new Error("OFFERING_NOT_FOUND");
  const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},5000);
  const membershipByUser={};memberships.forEach(function(m){
    const key=String(m.user_id);
    if(Object.prototype.hasOwnProperty.call(membershipByUser,key))throw new Error("ATTENDANCE_ROSTER_INCONSISTENT");
    membershipByUser[key]=m;
  });
  const students=repositoryList_(getRequiredSheet_(db,"Students"),{class_group_id:offering.class_group_id,enrollment_status:"active"},5000);
  const studentIds={};students.forEach(function(student){
    const key=String(student.user_id);
    if(Object.prototype.hasOwnProperty.call(studentIds,key))throw new Error("ATTENDANCE_ROSTER_INCONSISTENT");
    studentIds[key]=true;
  });
  const users=mainRepositoryList_("Users",{}),userById={};
  users.forEach(function(user){userById[String(user.user_id)]=user;});
  const records=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{session_id:sessionId},5000);
  const recordByUser={};records.forEach(function(record){
    const key=String(record.student_user_id);
    if(Object.prototype.hasOwnProperty.call(recordByUser,key))throw new Error("ATTENDANCE_ROSTER_INCONSISTENT");
    recordByUser[key]=record;
  });
  const summary={present:0,excused:0,unexcused:0,total:0};
  const roster=[];
  students.forEach(function(student){
    const membership=membershipByUser[String(student.user_id)];
    if(!membership||String(student.membership_id)!==String(membership.membership_id))return;
    const user=userById[String(student.user_id)]||{};
    if(user.account_status!=="active")return;
    const record=recordByUser[String(student.user_id)]||null;
    const raw=String(record&&record.attendance_status||"").toLowerCase();
    let category="unexcused",label="Tanpa Keterangan";
    if(["present","late","hadir","terlambat"].indexOf(raw)>=0){category="present";label="Hadir";summary.present++;}
    else if(["excused","sick","permission","izin","sakit"].indexOf(raw)>=0){category="excused";label="Izin/Sakit";summary.excused++;}
    else {summary.unexcused++;}
    summary.total++;
    roster.push({studentUserId:student.user_id,studentName:user.preferred_name||user.full_name||"Mahasiswa",
      studentNumber:student.student_number||"",status:record?raw:"unrecorded",statusLabel:label,category:category,
      submittedAt:record&&record.submitted_at||""});
  });
  roster.sort(function(x,y){return x.studentName.localeCompare(y.studentName);});
  return {sessionId:session.session_id,sessionTitle:session.session_title||session.session_id,
    summary:summary,students:roster};
}

function issueAttendanceChallenge_(tenantId, sessionId, actor) {
  requireTenantActorPermission_(actor, "attendance.submit", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const session = repositoryFindOne_(getRequiredSheet_(db, "ClassSessions"), "session_id", sessionId);
  if (!isAttendanceSessionOpen_(session)) throw new Error("ATTENDANCE_CLOSED");

  const memberships = repositoryList_(getRequiredSheet_(db, "Memberships"), {
    tenant_id: tenantId,
    user_id: actor.userId,
    membership_status: "active"
  }, 2);
  const student = repositoryFindOne_(getRequiredSheet_(db, "Students"), "user_id", actor.userId);
  if (memberships.length !== 1 || !student ||
      student.membership_id !== memberships[0].membership_id ||
      student.enrollment_status !== "active") throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");

  const offering = repositoryFindOne_(getRequiredSheet_(db, "CourseOfferings"), "offering_id", session.offering_id);
  if (!offering || (offering.class_group_id && student.class_group_id !== offering.class_group_id)) {
    throw new Error("STUDENT_NOT_ELIGIBLE_FOR_SESSION");
  }

  const token = [Utilities.getUuid(), Utilities.getUuid()].join("").replace(/-/g, "");
  const now = new Date();
  const row = {
    challenge_id: Utilities.getUuid(),
    session_id: sessionId,
    student_user_id: actor.userId,
    challenge_hash: hashSessionToken_(token),
    challenge_status: "active",
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 90000).toISOString(),
    max_uses: 1,
    use_count: 0,
    issued_by: actor.userId,
    created_at: now.toISOString()
  };
  repositoryWithLock_(function() {
    const current = repositoryFindOne_(getRequiredSheet_(db, "ClassSessions"), "session_id", sessionId);
    if (!isAttendanceSessionOpen_(current)) throw new Error("ATTENDANCE_CLOSED");
    const challenges = getRequiredSheet_(db, "AttendanceChallenges");
    const previous = repositoryList_(challenges, {
      session_id: sessionId,
      student_user_id: actor.userId,
      challenge_status: "active"
    });
    previous.forEach(function(challenge) { consumeAttendanceChallenge_(db, challenge); });
    repositoryAppend_(challenges, row);
  });
  return { challengeToken: token, expiresAt: row.expires_at };
}

function verifyAttendanceChallenge_(db, sessionId, token, userId) {
  if (typeof token !== "string" || !token) throw new Error("CHALLENGE_REQUIRED");
  const rows = repositoryList_(getRequiredSheet_(db, "AttendanceChallenges"), {
    session_id: sessionId,
    student_user_id: userId,
    challenge_status: "active"
  }, 100);
  const hash = hashSessionToken_(token);
  const found = rows.filter(function(item) { return item.challenge_hash === hash; });
  if (found.length !== 1 || Date.parse(found[0].expires_at) <= Date.now() ||
      Number(found[0].use_count) >= Number(found[0].max_uses)) throw new Error("CHALLENGE_INVALID");
  return found[0];
}

function consumeAttendanceChallenge_(db, challenge) {
  const nextUseCount = Number(challenge.use_count) + 1;
  repositoryUpdateByKey_(getRequiredSheet_(db, "AttendanceChallenges"), "challenge_id", challenge.challenge_id, {
    use_count: nextUseCount,
    challenge_status: nextUseCount >= Number(challenge.max_uses) ? "consumed" : "active"
  });
}

function isAttendanceSessionOpen_(session) {
  return !!session && session.session_status === "open" &&
    !!session.attendance_close_at && Date.parse(session.attendance_close_at) > Date.now();
}

function isValidCoordinate_(latitude, longitude) {
  return isFinite(latitude) && isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

function haversineMeters_(lat1, lon1, lat2, lon2) {
  const radius = 6371000;
  const radians = Math.PI / 180;
  const dLat = (lat2 - lat1) * radians;
  const dLon = (lon2 - lon1) * radians;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Lecturers may operate only sessions belonging to an active assigned offering. */
function assertLecturerAssignedToSession_(db, session, userId) {
  const assignments = repositoryList_(getRequiredSheet_(db, "TeachingAssignments"), {
    offering_id: session.offering_id,
    lecturer_user_id: userId,
    assignment_status: "active"
  }, 10);
  if (!assignments.length) throw new Error("TEACHING_ASSIGNMENT_REQUIRED");
}


/**
 * Lecturer publishes a short-lived shared QR payload. The shared token is
 * never accepted as attendance itself; each student exchanges it for a
 * student-bound, single-use challenge before attendance submission.
 */
function issueAttendanceQrChallenge_(tenantId, sessionId, actor) {
  requireTenantActorPermission_(actor, "attendance.session.open", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const sessions = getRequiredSheet_(db, "ClassSessions");
  const session = repositoryFindOne_(sessions, "session_id", sessionId);
  if (!isAttendanceSessionOpen_(session)) throw new Error("ATTENDANCE_CLOSED");
  assertLecturerAssignedToSession_(db, session, actor.userId);

  const token = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid()].join("").replace(/-/g, "");
  const now = new Date();
  const row = {
    challenge_id: Utilities.getUuid(),
    session_id: sessionId,
    student_user_id: "*",
    challenge_hash: hashSessionToken_(token),
    challenge_status: "active",
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 45000).toISOString(),
    max_uses: 9999,
    use_count: 0,
    issued_by: actor.userId,
    created_at: now.toISOString()
  };
  repositoryWithLock_(function() {
    const current = repositoryFindOne_(sessions, "session_id", sessionId);
    if (!isAttendanceSessionOpen_(current)) throw new Error("ATTENDANCE_CLOSED");
    assertLecturerAssignedToSession_(db, current, actor.userId);
    const challenges = getRequiredSheet_(db, "AttendanceChallenges");
    const previous = repositoryList_(challenges, {
      session_id: sessionId,
      student_user_id: "*",
      challenge_status: "active"
    });
    previous.forEach(function(challenge) {
      repositoryUpdateByKey_(challenges, "challenge_id", challenge.challenge_id, {
        use_count: Number(challenge.max_uses),
        challenge_status: "consumed"
      });
    });
    repositoryAppend_(challenges, row);
  });
  return { qrToken: token, expiresAt: row.expires_at, sessionId: sessionId };
}

/** Exchange the scanned shared QR for an individual 90-second student token. */
function exchangeAttendanceQrChallenge_(tenantId, sessionId, actor, qrToken) {
  requireTenantActorPermission_(actor, "attendance.submit", tenantId);
  if (typeof qrToken !== "string" || !qrToken) throw new Error("CHALLENGE_REQUIRED");
  const db = getClassDatabaseForTenant_(tenantId);
  const sessions = getRequiredSheet_(db, "ClassSessions");
  const session = repositoryFindOne_(sessions, "session_id", sessionId);
  if (!isAttendanceSessionOpen_(session)) throw new Error("ATTENDANCE_CLOSED");

  const memberships = repositoryList_(getRequiredSheet_(db, "Memberships"), {
    tenant_id: tenantId, user_id: actor.userId, membership_status: "active"
  }, 2);
  const student = repositoryFindOne_(getRequiredSheet_(db, "Students"), "user_id", actor.userId);
  if (memberships.length !== 1 || !student ||
      student.membership_id !== memberships[0].membership_id ||
      student.enrollment_status !== "active") throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const offering = repositoryFindOne_(getRequiredSheet_(db, "CourseOfferings"), "offering_id", session.offering_id);
  if (!offering || (offering.class_group_id && student.class_group_id !== offering.class_group_id)) {
    throw new Error("STUDENT_NOT_ELIGIBLE_FOR_SESSION");
  }

  const qrHash = hashSessionToken_(qrToken);
  const shared = repositoryList_(getRequiredSheet_(db, "AttendanceChallenges"), {
    session_id: sessionId, student_user_id: "*", challenge_status: "active"
  }, 100).filter(function(row) {
    return row.challenge_hash === qrHash && Date.parse(row.expires_at) > Date.now();
  });
  if (shared.length !== 1) throw new Error("CHALLENGE_INVALID");

  // Atomically reserve one use of the shared QR. This enforces max_uses
  // even when many exchange requests arrive concurrently.
  const sharedChallenge = shared[0];
  repositoryWithLock_(function() {
    const challenges = getRequiredSheet_(db, "AttendanceChallenges");
    const current = repositoryFindOne_(challenges, "challenge_id", sharedChallenge.challenge_id);
    if (!current || current.challenge_status !== "active" ||
        current.challenge_hash !== qrHash ||
        Date.parse(current.expires_at) <= Date.now() ||
        Number(current.use_count) >= Number(current.max_uses)) {
      throw new Error("CHALLENGE_INVALID");
    }
    const nextUseCount = Number(current.use_count) + 1;
    repositoryUpdateByKey_(challenges, "challenge_id", current.challenge_id, {
      use_count: nextUseCount,
      challenge_status: nextUseCount >= Number(current.max_uses) ? "consumed" : "active"
    });
  });

  return issueAttendanceChallenge_(tenantId, sessionId, actor);
}
