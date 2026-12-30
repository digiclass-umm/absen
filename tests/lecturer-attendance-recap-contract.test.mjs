import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const classSchema = readFileSync(new URL("../gas/ClassDatabase.gs", import.meta.url), "utf8");
const mainSchema = readFileSync(new URL("../gas/MainDatabase.gs", import.meta.url), "utf8");
const attendance = readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");
const authorization = readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

function headersFor(source, sheetName) {
  const escaped = sheetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp('"name":\\s*"' + escaped + '"[\\s\\S]*?"headers":\\s*\\[([\\s\\S]*?)\\]'));
  assert.ok(match, "Sheet schema must exist: " + sheetName);
  return Array.from(match[1].matchAll(/"([^"]+)"/g), item => item[1]);
}

function assertHasHeaders(source, sheetName, expected) {
  const actual = headersFor(source, sheetName);
  for (const field of expected) {
    assert.ok(actual.includes(field), sheetName + " must define " + field);
  }
}

test("lecturer recap fields match tenant and central database schemas", () => {
  assertHasHeaders(classSchema, "Students", [
    "user_id", "membership_id", "student_number", "class_group_id", "enrollment_status"
  ]);
  assertHasHeaders(classSchema, "Memberships", [
    "membership_id", "tenant_id", "user_id", "membership_status"
  ]);
  assertHasHeaders(classSchema, "CourseOfferings", ["offering_id", "class_group_id"]);
  assertHasHeaders(classSchema, "ClassSessions", ["session_id", "offering_id", "session_title"]);
  assertHasHeaders(classSchema, "TeachingAssignments", [
    "offering_id", "lecturer_user_id", "assignment_status"
  ]);
  assertHasHeaders(classSchema, "AttendanceRecords", [
    "session_id", "student_user_id", "attendance_status", "submitted_at"
  ]);
  assertHasHeaders(mainSchema, "Users", [
    "user_id", "full_name", "preferred_name", "account_status"
  ]);
});

test("lecturer recap is tenant-scoped, assignment-scoped and permission-gated", () => {
  assert.match(attendance, /function getLecturerSessionAttendance_\(/);
  assert.match(attendance, /requireTenantActorPermission_\(actor,"attendance\.read_class",tenantId\)/);
  assert.match(attendance, /assertLecturerAssignedToSession_\(db,session,actor\.userId\)/);
  assert.match(attendance, /membership_status:"active"/);
  assert.match(attendance, /enrollment_status:"active"/);
  assert.match(attendance, /user\.account_status!=="active"/);
  assert.match(authorization, /LECTURER:[\s\S]*?"attendance\.read_class"/);
  assert.match(router, /attendance\.lecturerReport/);
  assert.match(client, /function renderLecturerSessionReport\(/);
});

test("lecturer recap keeps late attendance in the present total and exposes three recap categories", () => {
  assert.match(attendance, /\["present","late","hadir","terlambat"\]/);
  assert.match(attendance, /\["excused","sick","permission","izin","sakit"\]/);
  assert.match(attendance, /summary\.present\+\+/);
  assert.match(attendance, /summary\.excused\+\+/);
  assert.match(attendance, /summary\.unexcused\+\+/);
  assert.match(attendance, /Object\.prototype\.hasOwnProperty\.call\(membershipByUser,key\)/);
  assert.match(attendance, /Object\.prototype\.hasOwnProperty\.call\(studentIds,key\)/);
  assert.match(attendance, /Object\.prototype\.hasOwnProperty\.call\(recordByUser,key\)/);
  assert.match(attendance, /ATTENDANCE_ROSTER_INCONSISTENT/);
  assert.match(router, /ATTENDANCE_ROSTER_INCONSISTENT/);
  assert.match(client, /Jumlah kehadiran/);
  assert.match(client, /Izin\/Sakit/);
  assert.match(client, /Tanpa keterangan/);
});


test("attendance recap keeps correction authority restricted to SUPER_ADMIN", () => {
  const superAdmin = authorization.match(/SUPER_ADMIN:\s*\[([\s\S]*?)\],\s*CLASS_ADMIN:/);
  const classAdmin = authorization.match(/CLASS_ADMIN:\s*\[([\s\S]*?)\],\s*LECTURER:/);
  const lecturer = authorization.match(/LECTURER:\s*\[([\s\S]*?)\],\s*STUDENT:/);
  assert.ok(superAdmin, "SUPER_ADMIN permission block must exist");
  assert.ok(classAdmin, "CLASS_ADMIN permission block must exist");
  assert.ok(lecturer, "LECTURER permission block must exist");
  assert.match(superAdmin[1], /"attendance\.correct"/);
  assert.doesNotMatch(classAdmin[1], /"attendance\.correct"/);
  assert.doesNotMatch(lecturer[1], /"attendance\.correct"/);
  assert.doesNotMatch(router, /attendance\.correct/);
});

test("attendance recap filters memberships by tenant and never exposes raw GPS coordinates", () => {
  assert.match(attendance, /tenant_id:tenantId,membership_status:"active"/);
  assert.match(attendance, /repositoryList_\(getRequiredSheet_\(db,"AttendanceRecords"\),\{session_id:sessionId\},5000\)/);
  const recap = attendance.match(/function getLecturerSessionAttendance_\([\s\S]*?\n\}/);
  assert.ok(recap, "lecturer recap implementation must exist");
  assert.doesNotMatch(recap[0], /latitude|longitude|location_accuracy_m|distance_from_room_m/);
  assert.match(attendance, /record\.latitude\s*=\s*""/);
  assert.match(attendance, /record\.longitude\s*=\s*""/);
});
