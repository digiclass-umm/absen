import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("academic calendar uses existing tenant data and WIT date boundaries", () => {
  assert.match(academic, /function getAcademicCalendar_\(/);
  for (const name of ["AcademicPeriods", "ClassSchedules", "ClassSessions", "CourseOfferings"]) {
    assert.ok(academic.includes('"'+name+'"'), "missing "+name);
  }
  assert.match(academic, /Asia\/Jayapura/);
  assert.match(academic, /getRequiredSheet_\(db,"ClassSessions"\)/);
});

test("calendar scope restricts lecturers and students to their academic assignments", () => {
  assert.match(academic, /assigned\[String\(x\.offering_id\)\]/);
  assert.match(academic, /studentRow\.class_group_id/);
  assert.match(academic, /requireTenantActorPermission_\(actor,"class\.read",tenantId\)/);
});

test("calendar endpoint and month-grid UI are connected", () => {
  assert.match(router, /case "academic\.calendar"/);
  assert.match(client, /function renderAcademicCalendar\\(host(?:,role)?\\)/);
  assert.match(client, /api\("academic\.calendar"/);
  assert.match(client, /academic-calendar-grid/);
  assert.match(client, /Asia\/Jayapura/);
});

test("client script parses as JavaScript", () => {
  const source = client.replace(/^<script>\s*/, "").replace(/\s*<\/script>\s*$/, "");
  assert.doesNotThrow(() => new Function(source));
});
