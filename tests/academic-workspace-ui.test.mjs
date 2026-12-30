import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");

test("role navigation dispatches all implemented workspaces", () => {
  for (const page of ["accounts", "tenants", "members", "classes", "attendance", "content", "quizzes", "reports", "security"]) {
    assert.ok(client.includes('state.activePage==="' + page + '"'), "missing dispatch for " + page);
  }
  assert.match(client, /function renderAcademicWorkspace\(host,role\)/);
});

test("academic workspace exposes core tenant entities and uses the secured API", () => {
  for (const entity of ["AcademicPeriods", "ClassGroups", "Courses", "Rooms", "CourseOfferings", "TeachingAssignments", "ClassSchedules", "ClassSessions"]) {
    assert.ok(client.includes(entity), "missing academic entity " + entity);
  }
  assert.match(client, /api\("academic\.create"/);
  assert.match(client, /loadTenantList\(selector\.value\)/);
  assert.match(client, /spec\[2\]==="lookup"/);
  assert.match(client, /Pilih dosen/);
  assert.match(client, /offering_id:\["CourseOfferings","offering_id"\]/);

});

test("client script parses as JavaScript", () => {
  const source = client.replace(/^<script>\s*/, "").replace(/\s*<\/script>\s*$/, "");
  assert.doesNotThrow(() => new Function(source));
});

test("schedule validation prevents overlapping active room or offering reservations", () => {
  assert.match(academic, /function validateScheduleConflict_/);
  assert.match(academic, /SCHEDULE_CONFLICT/);
  assert.match(academic, /SCHEDULE_TIME_INVALID/);
  assert.match(academic, /validateScheduleConflict_\(db,safe/);
  assert.match(academic, /validateScheduleConflict_\(db,Object\.assign\(\{\},current,safe\)/);
});
