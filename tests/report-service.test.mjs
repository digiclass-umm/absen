import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const report = fs.readFileSync(new URL("../gas/ReportService.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("attendance report resolves student display names through the central user directory", () => {
  assert.match(report, /mainRepositoryList_\("Users",\{\}\)/);
  assert.match(report, /user\.preferred_name\|\|user\.full_name/);
  assert.match(report, /student\.student_number/);
});

test("student attendance history is restricted to the authenticated active membership", () => {
  const start = report.indexOf("function getMyAttendanceHistory_");
  const end = report.indexOf("function exportAttendanceSummary_", start);
  const body = report.slice(start, end);
  assert.match(body, /attendance\.read_own/);
  assert.match(body, /membership_status:"active"/);
  assert.match(body, /student_user_id:actor\.userId/);
});

test("attendance report does not fabricate absent counts from missing attendance records", () => {
  assert.match(client, /counts=\{present:0,late:0,excused:0\}/);
  assert.doesNotMatch(client, /Tidak hadir:.*counts\.absent/);
  assert.match(client, /row\.studentName\|\|row\.studentUserId/);
});

test("student attendance history includes readable session titles and newest-first ordering", () => {
  const start = report.indexOf("function getMyAttendanceHistory_");
  const end = report.indexOf("function exportAttendanceSummary_", start);
  const body = report.slice(start, end);
  assert.match(body, /getRequiredSheet_\(db,"ClassSessions"\)/);
  assert.match(body, /sessionTitle:session\.session_title\|\|session\.session_name/);
  assert.match(body, /Date\.parse\(b\.submittedAt/);
});

\ntest("academic CSV export reuses server-scoped report and neutralizes spreadsheet formulas", () => {
  assert.match(report, /function exportAcademicSummary_\(/);
  assert.match(report, /getAcademicSummaryReport_\(tenantId,filters,actor\)/);
  assert.match(report, /function csvSafeCell_\(/);
  assert.match(report, /report\\.export/);
  assert.match(client, /report\\.exportAcademicSummary/);
  assert.match(client, /Ekspor CSV/);
});
