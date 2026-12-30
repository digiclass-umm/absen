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
  assert.match(body, /max_uses/);
  assert.match(body, /repositoryWithLock_\(function\(\)/);
  assert.match(body, /repositoryUpdateByKey_\(challenges, "challenge_id", current\.challenge_id/);
  assert.match(body, /current\.challenge_status !== "active"/);
  assert.match(body, /Number\(current\.use_count\) >= Number\(current\.max_uses\)/);
  assert.match(body, /issueAttendanceChallenge_\(tenantId, sessionId, actor\)/);
});

test("token QR bukan bukti presensi dan route penukaran terdaftar", () => {
  assert.match(router, /case "attendance\.qrChallenge"/);
  assert.match(router, /case "attendance\.exchangeQr"/);
  assert.match(router, /case "attendance\.submit".*submitQrAttendance_/);
  assert.doesNotMatch(router, /case "attendance\.challenge"/);
  assert.match(attendance, /validation_method: "QR_CHALLENGE"/);
  assert.match(attendance, /function submitQrAttendance_\(/);
  const submit = attendance.slice(attendance.indexOf("function submitQrAttendance_"), attendance.indexOf("/** Lecturer-only attendance roster"));
  assert.doesNotMatch(submit, /geofence|GPS|haversine|isValidCoordinate|position/i);
  assert.match(submit, /verifyAttendanceChallenge_\(db, sessionId, challengeToken, actor\.userId\)/);
  assert.match(submit, /ATTENDANCE_ALREADY_SUBMITTED/);
  assert.match(attendance, /function consumeAttendanceChallenge_/);
});

const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("Pemindai kamera QR mahasiswa memiliki fallback manual dan kontrol berhenti", () => {
  const start = client.indexOf("function renderStudentAttendance");
  const end = client.indexOf("function startSession", start);
  const body = client.slice(start, end);
  assert.match(body, /Tempel isi QR presensi/);
  assert.match(body, /Hentikan kamera/);
  assert.match(body, /role",\s*"status"/);
  assert.match(body, /maxLength=4096/);
});

test("Siklus kamera QR dihentikan saat navigasi, logout, pemindaian sukses, dan error", () => {
  assert.match(client, /function stopQrCamera\(\)/);
  assert.match(client, /cancelAnimationFrame\(state\.qrCameraFrame\)/);
  assert.match(client, /state\.qrCameraStream\.getTracks\(\)\.forEach\(function\(track\)\{track\.stop\(\);\}\)/);
  assert.match(client, /function renderPage\(\)\s*\{\s*stopQrCamera\(\)/);
  assert.match(client, /logoutButton.*stopQrCamera\(\)/);
  assert.match(client, /if\(!window\.isSecureContext\)/);
  assert.match(client, /!video\.isConnected/);
});

test("QR kamera memakai pertukaran token mahasiswa tanpa meminta geolocation", () => {
  const start = client.indexOf("function processStudentQr");
  const end = client.indexOf("function stopQrCamera", start);
  const body = client.slice(start, end);
  assert.match(body, /attendance\.exchangeQr/);
  assert.match(body, /attendance\.submit/);
  assert.doesNotMatch(body, /navigator\.geolocation/);
  assert.match(body, /challengeToken:r\.data\.challengeToken/);
  assert.match(body, /tenantId:state\.tenantId/);
  assert.doesNotMatch(body, /position:/);
});


test("Pembaruan QR dosen menggunakan satu panel aktif dan hanya refresh di halaman presensi", () => {
  const start = client.indexOf("function startLecturerQr");
  const end = client.indexOf("function renderStudentAttendance", start);
  const body = client.slice(start, end);
  assert.match(body, /querySelector\("\.qr-session-card"\)/);
  assert.match(body, /card\.classList\.add\("qr-session-card"\)/);
  assert.match(body, /state\.activePage==="attendance"&&activeRole\(\)==="LECTURER"/);
});

test("pembukaan sesi dan pengiriman presensi tidak memicu notifikasi", () => {
  const openStart = attendance.indexOf("function openAttendanceSession_");
  const openEnd = attendance.indexOf("\nfunction ", openStart + 10);
  const openBody = attendance.slice(openStart, openEnd);
  const submitStart = attendance.indexOf("function submitQrAttendance_");
  const submitEnd = attendance.indexOf("/** Lecturer-only attendance roster", submitStart);
  const submitBody = attendance.slice(submitStart, submitEnd);
  assert.doesNotMatch(openBody,/notification|sendNotification|dispatchNotification/i);
  assert.doesNotMatch(submitBody,/notification|sendNotification|dispatchNotification/i);
});
