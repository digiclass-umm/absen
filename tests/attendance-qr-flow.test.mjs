import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const attendance = fs.readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");

test("QR dosen diterbitkan hanya untuk sesi terbuka dan dosen yang ditugaskan", () => {
  const start = attendance.indexOf("function issueAttendanceQrChallenge_");
  const end = attendance.indexOf("/** Exchange the scanned shared QR", start);
  const body = attendance.slice(start, end);
  assert.match(body, /attendance\.session\.open/);
  assert.match(body, /isAttendanceSessionOpen_\(session\)/);
  assert.match(body, /assertLecturerAssignedToSession_\(db, session, actor\.userId\)/);
  assert.match(body, /now\.getTime\(\) \+ 45000/);
  assert.match(body, /student_user_id: "\*"/);
});

test("QR bersama hanya dapat ditukar oleh mahasiswa aktif yang memenuhi kelas sesi", () => {
  const start = attendance.indexOf("function exchangeAttendanceQrChallenge_");
  const end = attendance.indexOf("function verifyAttendanceChallenge_", start);
  const body = attendance.slice(start, end);
  assert.match(body, /attendance\.submit/);
  assert.match(body, /membership_status: "active"/);
  assert.match(body, /enrollment_status !== "active"/);
  assert.match(body, /STUDENT_NOT_ELIGIBLE_FOR_SESSION/);
  assert.match(body, /Date\.parse\(row\.expires_at\) > Date\.now\(\)/);
  assert.match(body, /issueAttendanceChallenge_\(tenantId, sessionId, actor\)/);
});

test("token QR bukan bukti presensi dan route penukaran terdaftar", () => {
  assert.match(router, /case "attendance\.qrChallenge"/);
  assert.match(router, /case "attendance\.exchangeQr"/);
  assert.match(attendance, /validation_method: "GPS_GEOFENCE_CHALLENGE"/);
  assert.match(attendance, /function consumeAttendanceChallenge_/);
});
