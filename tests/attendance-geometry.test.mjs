import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");
const sandbox = { Math, Date, isFinite };
vm.runInNewContext(source, sandbox, { filename: "AttendanceService.gs" });

test("jarak koordinat yang sama adalah nol", () => {
  assert.equal(sandbox.haversineMeters_( -3.6954, 128.1814, -3.6954, 128.1814), 0);
});

test("jarak satu derajat lintang mendekati 111,2 km", () => {
  const distance = sandbox.haversineMeters_(0, 0, 1, 0);
  assert.ok(distance > 111000 && distance < 111300, `jarak aktual: ${distance}`);
});

test("rumus jarak simetris untuk dua titik", () => {
  const forward = sandbox.haversineMeters_(-3.6954, 128.1814, -3.7000, 128.1900);
  const reverse = sandbox.haversineMeters_(-3.7000, 128.1900, -3.6954, 128.1814);
  assert.ok(Math.abs(forward - reverse) < 0.000001);
});

test("validasi koordinat menerima batas geografis dan menolak nilai di luar batas", () => {
  assert.equal(sandbox.isValidCoordinate_(90, 180), true);
  assert.equal(sandbox.isValidCoordinate_(-90, -180), true);
  assert.equal(sandbox.isValidCoordinate_(90.01, 0), false);
  assert.equal(sandbox.isValidCoordinate_(0, -180.01), false);
  assert.equal(sandbox.isValidCoordinate_(NaN, 0), false);
});

test("sesi presensi harus berstatus open dan belum melewati batas waktu", () => {
  assert.equal(sandbox.isAttendanceSessionOpen_({
    session_status: "open",
    attendance_close_at: new Date(Date.now() + 60_000).toISOString()
  }), true);
  assert.equal(sandbox.isAttendanceSessionOpen_({
    session_status: "closed",
    attendance_close_at: new Date(Date.now() + 60_000).toISOString()
  }), false);
  assert.equal(sandbox.isAttendanceSessionOpen_({
    session_status: "open",
    attendance_close_at: new Date(Date.now() - 60_000).toISOString()
  }), false);
});
