import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const context = {};
vm.runInNewContext(source + "\nglobalThis.validateAcademicRecord_ = validateAcademicRecord_;", context);
const validate = context.validateAcademicRecord_;

test("academic record validation rejects browser-supplied unknown columns", () => {
  assert.throws(() => validate("Courses", { course_code: "BD01", is_admin: true },
    ["course_id", "course_code", "course_name", "credits", "course_status"], false), /INVALID_ACADEMIC_FIELD/);
});

test("academic record validation enforces required fields and numeric ranges", () => {
  const headers = ["course_id", "course_code", "course_name", "credits", "course_status"];
  assert.throws(() => validate("Courses", { course_code: "BD01" }, headers, false), /ACADEMIC_FIELD_REQUIRED/);
  assert.throws(() => validate("Courses", { course_code: "BD01", course_name: "Digital", credits: -1, course_status: "active" }, headers, false), /VALIDATION_FAILED/);
  assert.doesNotThrow(() => validate("Courses", { course_code: "BD01", course_name: "Digital", credits: 3, course_status: "active" }, headers, false));
});

test("academic schedule validation constrains weekday and local time", () => {
  const headers = ["offering_id", "room_id", "day_of_week", "start_time_local", "end_time_local", "timezone", "schedule_status"];
  assert.throws(() => validate("ClassSchedules", { day_of_week: 9 }, headers, true), /VALIDATION_FAILED/);
  assert.throws(() => validate("ClassSchedules", { start_time_local: "25:90" }, headers, true), /VALIDATION_FAILED/);
  assert.doesNotThrow(() => validate("ClassSchedules", { day_of_week: 2, start_time_local: "08:00" }, headers, true));
});
