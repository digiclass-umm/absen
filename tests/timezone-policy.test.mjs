import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../gas/appsscript.json", import.meta.url), "utf8"));

test("DIGICLASS uses Asia/Jayapura as its Apps Script timezone", () => {
  assert.equal(manifest.timeZone, "Asia/Jayapura");
});

test("server overrides browser timezone for schedule creation and updates", () => {
  assert.match(academic, /if\(sheetName==="ClassSchedules"\)safe\.timezone="Asia\/Jayapura"/);
  assert.equal((academic.match(/if\(sheetName==="ClassSchedules"\)safe\.timezone="Asia\/Jayapura"/g) || []).length, 2);
});

test("schedule form displays the fixed WIT timezone", () => {
  assert.match(client, /input\.value="Asia\/Jayapura";input\.readOnly=true/);
});

test("all user-facing browser timestamps are explicitly formatted in WIT", () => {
  assert.match(client, /function formatWitDateTime\(value, includeDate\)/);
  assert.match(client, /function formatWitTime\(value\)/);
  assert.match(client, /timeZone: "Asia\/Jayapura"/);
  assert.doesNotMatch(client, /\.toLocale(?:Date|Time)?String\("id-ID"\)|\.toLocaleTimeString\("id-ID"\)/);
  for (const token of ["formatWitDateTime(assignment.due_at)", "formatWitDateTime(row.submittedAt)", "formatWitDateTime(row.gradedAt)", "formatWitDateTime(attempt.deadlineAt)", "formatWitTime(r.data.expiresAt)", "formatWitTime(saved.serverTime)"]) {
    assert.ok(client.includes(token), "missing WIT timestamp formatter: " + token);
  }
});
