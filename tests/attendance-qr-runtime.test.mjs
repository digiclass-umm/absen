import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const repositoryCore = fs.readFileSync(new URL("../gas/RepositoryCore.gs", import.meta.url), "utf8");
const attendanceSource = fs.readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");

class MemorySheet {
  constructor(headers, rows = []) {
    this.values = [headers, ...rows.map(row => headers.map(key => row[key] ?? ""))];
  }
  getLastRow() { return this.values.length; }
  getLastColumn() { return this.values[0]?.length ?? 0; }
  getRange(row, column, numRows = 1, numColumns = this.getLastColumn()) {
    return {
      getValues: () => this.values.slice(row - 1, row - 1 + numRows)
        .map(line => line.slice(column - 1, column - 1 + numColumns)),
      setValues: values => {
        values.forEach((line, i) => {
          this.values[row - 1 + i].splice(column - 1, numColumns, ...line);
        });
      }
    };
  }
  appendRow(row) { this.values.push([...row]); }
  rows() {
    const headers = this.values[0];
    return this.values.slice(1).map(line =>
      Object.fromEntries(headers.map((key, i) => [key, line[i]]))
    );
  }
}

function makeDatabase({ tenantId = "tenant-a", includeStudent = true } = {}) {
  const now = new Date();
  const future = new Date(now.getTime() + 60 * 60_000).toISOString();
  const sheets = {
    ClassSessions: new MemorySheet(
      ["session_id","offering_id","session_status","attendance_close_at","actual_start_at","attendance_open_at","opened_by","updated_at","session_title"],
      [{session_id:"session-1",offering_id:"offering-1",session_status:"open",attendance_close_at:future,session_title:"Pertemuan Uji"}]
    ),
    TeachingAssignments: new MemorySheet(
      ["offering_id","lecturer_user_id","assignment_status"],
      [{offering_id:"offering-1",lecturer_user_id:"lecturer-1",assignment_status:"active"}]
    ),
    Memberships: new MemorySheet(
      ["tenant_id","user_id","membership_status","membership_id"],
      includeStudent ? [
        {tenant_id:tenantId,user_id:"student-1",membership_status:"active",membership_id:"membership-1"},
        {tenant_id:tenantId,user_id:"student-2",membership_status:"active",membership_id:"membership-2"}
      ] : []
    ),
    Students: new MemorySheet(
      ["user_id","membership_id","enrollment_status","class_group_id","student_record_id"],
      includeStudent ? [
        {user_id:"student-1",membership_id:"membership-1",enrollment_status:"active",class_group_id:"class-1",student_record_id:"record-1"},
        {user_id:"student-2",membership_id:"membership-2",enrollment_status:"active",class_group_id:"class-1",student_record_id:"record-2"}
      ] : []
    ),
    CourseOfferings: new MemorySheet(
      ["offering_id","class_group_id"],
      [{offering_id:"offering-1",class_group_id:"class-1"}]
    ),
    AttendanceChallenges: new MemorySheet(
      ["challenge_id","session_id","student_user_id","challenge_hash","challenge_status","issued_at","expires_at","max_uses","use_count","issued_by","created_at"]
    ),
    AttendanceRecords: new MemorySheet([
      "attendance_id","session_id","student_user_id","student_record_id","membership_id",
      "attendance_status","submitted_at","validated_at","validation_method","challenge_id",
      "latitude","longitude","location_accuracy_m","distance_from_room_m","location_validation",
      "device_time_at_submission","server_decision_code","correction_reason","corrected_by",
      "corrected_at","created_at","updated_at"
    ])
  };
  return { tenantId, sheets };
}

function harness() {
  const dbA = makeDatabase();
  const dbB = makeDatabase({tenantId:"tenant-b",includeStudent:true});
  let uuid = 0;
  let locked = false;
  const context = {
    Date,
    Math,
    Object,
    String,
    Number,
    isFinite,
    Utilities: { getUuid: () => "uuid-" + (++uuid) },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { if (locked) return false; locked = true; return true; },
        releaseLock: () => { locked = false; }
      })
    },
    getClassDatabaseForTenant_: tenantId => {
      if (tenantId === "tenant-a") return dbA;
      if (tenantId === "tenant-b") return dbB;
      throw new Error("TENANT_NOT_AVAILABLE");
    },
    getRequiredSheet_: (db, name) => {
      if (!db?.sheets?.[name]) throw new Error("REPOSITORY_SHEET_NOT_FOUND");
      return db.sheets[name];
    },
    requireTenantActorPermission_: (actor, permission) => {
      if (!actor.permissions?.includes(permission)) throw new Error("ACCESS_DENIED");
    },
    hashSessionToken_: token => "test-hash:" + token,
    writeTenantAudit_: () => {}
  };
  vm.createContext(context);
  vm.runInContext(repositoryCore + "\n" + attendanceSource, context);
  return { api: context, dbA, dbB };
}

const lecturer = {
  userId:"lecturer-1",
  permissions:["attendance.session.open"]
};
const student = {
  userId:"student-1",
  permissions:["attendance.submit"]
};

test("runtime QR: dosen menerbitkan QR, mahasiswa menukar token dan presensi satu kali", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  assert.ok(issued.qrToken);
  assert.ok(Date.parse(issued.expiresAt) > Date.now());

  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  assert.ok(individual.challengeToken);
  assert.ok(Date.parse(individual.expiresAt) > Date.now());

  const result = api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken);
  assert.equal(result.success,true);
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,1);
  assert.equal(dbA.sheets.AttendanceRecords.rows()[0].validation_method,"QR_CHALLENGE");
  assert.equal(dbA.sheets.AttendanceRecords.rows()[0].latitude,"");
  assert.equal(dbA.sheets.AttendanceChallenges.rows().find(x => x.student_user_id === "student-1").challenge_status,"consumed");

  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken),
    /CHALLENGE_INVALID|ATTENDANCE_ALREADY_SUBMITTED/
  );
});

test("runtime QR: token dari satu tenant tidak dapat ditukar atau dikirim pada tenant lain", () => {
  const {api,dbA,dbB} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);

  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-b","session-1",student,issued.qrToken),
    /CHALLENGE_INVALID/
  );

  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  assert.throws(
    () => api.submitQrAttendance_("tenant-b","session-1",student,individual.challengeToken),
    /CHALLENGE_INVALID/
  );
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,0);
  assert.equal(dbB.sheets.AttendanceRecords.rows().length,0);
});

test("runtime QR: QR terbaru menggantikan token bersama sebelumnya", () => {
  const {api,dbA} = harness();
  const first = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const second = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const shared = dbA.sheets.AttendanceChallenges.rows().filter(row => row.student_user_id === "*");
  assert.equal(shared.length,2);
  assert.equal(shared.filter(row => row.challenge_status === "active").length,1);
  assert.equal(shared.find(row => row.challenge_hash === "test-hash:" + first.qrToken).challenge_status,"consumed");
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,first.qrToken),
    /CHALLENGE_INVALID/
  );
  assert.ok(api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,second.qrToken).challengeToken);
});

test("runtime QR: pertukaran QR baru menggantikan challenge individual yang belum dipakai", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const first = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  const second = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  const challenges = dbA.sheets.AttendanceChallenges.rows()
    .filter(row => row.student_user_id === "student-1");
  assert.equal(challenges.length,2);
  assert.equal(challenges[0].challenge_status,"consumed");
  assert.equal(challenges[1].challenge_status,"active");
  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",student,first.challengeToken),
    /CHALLENGE_INVALID/
  );
  assert.equal(api.submitQrAttendance_("tenant-a","session-1",student,second.challengeToken).success,true);
});

test("runtime QR: dosen yang tidak ditugaskan tidak dapat menerbitkan QR", () => {
  const {api} = harness();
  const otherLecturer = {...lecturer,userId:"lecturer-else",permissions:["attendance.session.open"]};
  assert.throws(
    () => api.issueAttendanceQrChallenge_("tenant-a","session-1",otherLecturer),
    /TEACHING_ASSIGNMENT_REQUIRED/
  );
});

test("runtime QR: token bersama yang kedaluwarsa ditolak", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const row = dbA.sheets.AttendanceChallenges.rows()[0];
  dbA.sheets.AttendanceChallenges.values[1][6] = new Date(Date.now() - 1000).toISOString();
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken),
    /CHALLENGE_INVALID/
  );
});

test("runtime QR: challenge individual terikat pada akun mahasiswa penerbit", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  const otherStudent = {...student,userId:"student-2"};
  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",otherStudent,individual.challengeToken),
    /CHALLENGE_INVALID/
  );
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,0);
});

test("runtime QR: token dari tenant lain tidak dapat ditukar pada database tenant berbeda", () => {
  const {api} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const otherTenantStudent = {...student};
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-b","session-1",otherTenantStudent,issued.qrToken),
    /CHALLENGE_INVALID/
  );
});

test("runtime QR: batas penggunaan QR bersama diperiksa dan token dikonsumsi saat batas tercapai", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const shared = dbA.sheets.AttendanceChallenges.rows()[0];
  dbA.sheets.AttendanceChallenges.values[1][7] = 1;
  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  assert.ok(individual.challengeToken);
  const updated = dbA.sheets.AttendanceChallenges.rows().find(x => x.challenge_id === shared.challenge_id);
  assert.equal(Number(updated.use_count),1);
  assert.equal(updated.challenge_status,"consumed");
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken),
    /CHALLENGE_INVALID/
  );
});

test("runtime QR: sesi yang ditutup menolak pengiriman meskipun challenge masih aktif", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  dbA.sheets.ClassSessions.values[1][2] = "closed";
  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken),
    /ATTENDANCE_CLOSED/
  );
});

test("runtime QR: challenge individual yang kedaluwarsa tidak dapat dikirim", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  const rows = dbA.sheets.AttendanceChallenges.rows();
  const index = rows.findIndex(x => x.student_user_id === "student-1");
  dbA.sheets.AttendanceChallenges.values[index + 1][6] = new Date(Date.now() - 1000).toISOString();
  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken),
    /CHALLENGE_INVALID/
  );
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,0);
});

test("runtime QR: token bersama terikat pada sesi yang diterbitkan", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  dbA.sheets.ClassSessions.appendRow([
    "session-2","offering-1","open",new Date(Date.now()+3600000).toISOString(),
    "","","","","Pertemuan Lain"
  ]);
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-2",student,issued.qrToken),
    /CHALLENGE_INVALID/
  );
});

test("runtime QR: mahasiswa di luar kelas offering tidak dapat menukar QR", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  dbA.sheets.Students.values[1][3] = "class-lain";
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken),
    /STUDENT_NOT_ELIGIBLE_FOR_SESSION/
  );
});

test("runtime QR: membership tidak aktif menolak pertukaran QR", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  dbA.sheets.Memberships.values[1][2] = "inactive";
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken),
    /ACTIVE_MEMBERSHIP_REQUIRED/
  );
});

test("runtime QR: membership aktif ganda ditolak sebelum challenge diterbitkan", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  dbA.sheets.Memberships.appendRow(["tenant-a","student-1","active","membership-duplicate"]);
  assert.throws(
    () => api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken),
    /ACTIVE_MEMBERSHIP_REQUIRED/
  );
  assert.equal(dbA.sheets.AttendanceChallenges.rows().filter(x => x.student_user_id === "student-1").length,0);
});


test("runtime QR: presensi ganda dengan challenge baru ditolak dan challenge kedua dikonsumsi", () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const firstChallenge = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  assert.equal(api.submitQrAttendance_("tenant-a","session-1",student,firstChallenge.challengeToken).success,true);

  const secondChallenge = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);
  assert.throws(
    () => api.submitQrAttendance_("tenant-a","session-1",student,secondChallenge.challengeToken),
    /ATTENDANCE_ALREADY_SUBMITTED/
  );

  const studentChallenges = dbA.sheets.AttendanceChallenges.rows()
    .filter(row => row.student_user_id === "student-1");
  assert.equal(studentChallenges.length,2);
  assert.equal(studentChallenges[1].challenge_status,"consumed");
  assert.equal(Number(studentChallenges[1].use_count),1);
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,1);
});

test("runtime QR: dua submission bersamaan dengan challenge sama hanya menghasilkan satu presensi", async () => {
  const {api,dbA} = harness();
  const issued = api.issueAttendanceQrChallenge_("tenant-a","session-1",lecturer);
  const individual = api.exchangeAttendanceQrChallenge_("tenant-a","session-1",student,issued.qrToken);

  const attempts = await Promise.allSettled([
    Promise.resolve().then(() => api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken)),
    Promise.resolve().then(() => api.submitQrAttendance_("tenant-a","session-1",student,individual.challengeToken))
  ]);

  assert.equal(attempts.filter(result => result.status === "fulfilled").length,1);
  assert.equal(attempts.filter(result => result.status === "rejected").length,1);
  assert.equal(dbA.sheets.AttendanceRecords.rows().length,1);
  const challenge = dbA.sheets.AttendanceChallenges.rows()
    .find(row => row.student_user_id === "student-1");
  assert.equal(challenge.challenge_status,"consumed");
  assert.equal(Number(challenge.use_count),1);
});
