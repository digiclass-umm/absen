import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const attendanceSource = fs.readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");

class MemorySheet {
  constructor(rows = []) { this.data = rows.map(row => ({...row})); }
  rows() { return this.data.map(row => ({...row})); }
}

function makeHarness() {
  const db = {sheets: {
    ClassSessions: new MemorySheet([{session_id:"session-1",offering_id:"offering-1",session_title:"Pertemuan 1"}]),
    TeachingAssignments: new MemorySheet([{offering_id:"offering-1",lecturer_user_id:"lecturer-1",assignment_status:"active"}]),
    Memberships: new MemorySheet([
      {tenant_id:"tenant-a",user_id:"student-1",membership_id:"m1",membership_status:"active"},
      {tenant_id:"tenant-a",user_id:"student-2",membership_id:"m2",membership_status:"active"},
      {tenant_id:"tenant-a",user_id:"student-3",membership_id:"m3",membership_status:"active"},
      {tenant_id:"tenant-a",user_id:"student-4",membership_id:"m4",membership_status:"active"}
    ]),
    Students: new MemorySheet([
      {user_id:"student-1",membership_id:"m1",student_number:"001",class_group_id:"class-1",enrollment_status:"active"},
      {user_id:"student-2",membership_id:"m2",student_number:"002",class_group_id:"class-1",enrollment_status:"active"},
      {user_id:"student-3",membership_id:"m3",student_number:"003",class_group_id:"class-1",enrollment_status:"active"},
      {user_id:"student-4",membership_id:"m4",student_number:"004",class_group_id:"class-1",enrollment_status:"active"}
    ]),
    CourseOfferings: new MemorySheet([{offering_id:"offering-1",class_group_id:"class-1"}]),
    AttendanceRecords: new MemorySheet([
      {session_id:"session-1",student_user_id:"student-1",attendance_status:"present",submitted_at:"2026-12-31T00:00:00.000Z"},
      {session_id:"session-1",student_user_id:"student-2",attendance_status:"sick",submitted_at:"2026-12-31T00:01:00.000Z"},
      {session_id:"session-1",student_user_id:"student-4",attendance_status:"late",submitted_at:"2026-12-31T00:02:00.000Z"}
    ])
  }};
  const users = [
    {user_id:"student-1",full_name:"Mahasiswa Satu",account_status:"active"},
    {user_id:"student-2",full_name:"Mahasiswa Dua",account_status:"active"},
    {user_id:"student-3",full_name:"Mahasiswa Tiga",account_status:"active"},
    {user_id:"student-4",full_name:"Mahasiswa Empat",account_status:"active"}
  ];
  const context = {
    Date, String, Number, Object,
    getClassDatabaseForTenant_: tenantId => tenantId === "tenant-a" ? db : (()=>{throw new Error("TENANT_NOT_AVAILABLE")})(),
    getRequiredSheet_: (database,name) => database.sheets[name],
    repositoryFindOne_: (sheet,key,value) => sheet.rows().find(row => String(row[key]) === String(value)) || null,
    repositoryList_: (sheet,filters,limit) => sheet.rows().filter(row =>
      Object.entries(filters).every(([key,value]) => String(row[key]) === String(value))
    ).slice(0,limit),
    mainRepositoryList_: name => name === "Users" ? users.map(user=>({...user})) : [],
    requireTenantActorPermission_: (actor,permission,tenantId) => {
      if (tenantId !== "tenant-a" || !actor.permissions.includes(permission)) throw new Error("ACCESS_DENIED");
    }
  };
  vm.createContext(context);
  vm.runInContext(attendanceSource,context);
  return {api:context,db,users};
}

const lecturer = {userId:"lecturer-1",permissions:["attendance.read_class"]};

test("runtime rekap dosen menghitung hadir, izin/sakit, dan tanpa keterangan dengan benar", () => {
  const {api} = makeHarness();
  const result = api.getLecturerSessionAttendance_("tenant-a","session-1",lecturer);
  assert.deepEqual(JSON.parse(JSON.stringify(result.summary)),{present:2,excused:1,unexcused:1,total:4});
  assert.equal(result.students.length,4);
  assert.equal(result.students.find(row=>row.studentUserId==="student-3").category,"unexcused");
  assert.equal(result.students.find(row=>row.studentUserId==="student-4").category,"present");
});

test("runtime rekap dosen menolak aktor tanpa izin dan dosen tanpa penugasan", () => {
  const {api} = makeHarness();
  assert.throws(()=>api.getLecturerSessionAttendance_("tenant-a","session-1",{userId:"lecturer-1",permissions:[]}),/ACCESS_DENIED/);
  assert.throws(()=>api.getLecturerSessionAttendance_("tenant-a","session-1",{...lecturer,userId:"lecturer-other"}),/TEACHING_ASSIGNMENT_REQUIRED/);
});

test("runtime rekap dosen mengecualikan membership dan akun yang tidak aktif", () => {
  const {api,db,users} = makeHarness();
  db.sheets.Memberships.data.find(row=>row.user_id==="student-3").membership_status="inactive";
  users.find(row=>row.user_id==="student-4").account_status="suspended";
  const result = api.getLecturerSessionAttendance_("tenant-a","session-1",lecturer);
  assert.equal(result.summary.total,2);
  assert.equal(result.students.map(row=>row.studentUserId).sort().join(","),"student-1,student-2");
});

test("runtime rekap dosen gagal tertutup jika membership atau catatan presensi ganda", () => {
  const {api,db} = makeHarness();
  db.sheets.Memberships.data.push({...db.sheets.Memberships.data[0],membership_id:"m1-duplicate"});
  assert.throws(()=>api.getLecturerSessionAttendance_("tenant-a","session-1",lecturer),/ATTENDANCE_ROSTER_INCONSISTENT/);
  db.sheets.Memberships.data.pop();
  db.sheets.AttendanceRecords.data.push({...db.sheets.AttendanceRecords.data[0]});
  assert.throws(()=>api.getLecturerSessionAttendance_("tenant-a","session-1",lecturer),/ATTENDANCE_ROSTER_INCONSISTENT/);
});

test("runtime rekap dosen menolak mahasiswa yang hanya memiliki izin presensi sendiri", () => {
  const {api} = makeHarness();
  const studentActor = {userId:"student-1",permissions:["attendance.submit","attendance.read_own"]};
  assert.throws(
    () => api.getLecturerSessionAttendance_("tenant-a","session-1",studentActor),
    /ACCESS_DENIED/
  );
});

test("runtime rekap dosen tidak mengembalikan koordinat atau metadata lokasi", () => {
  const {api} = makeHarness();
  const result = api.getLecturerSessionAttendance_("tenant-a","session-1",lecturer);
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized,/latitude|longitude|location_accuracy|distance_from_room|geofence/i);
});
