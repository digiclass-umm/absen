import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const learning = fs.readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("assignment submissions are visible only to assigned lecturers", () => {
  const body = learning.slice(learning.indexOf("function listAssignmentSubmissions_"));
  assert.match(body, /assignment_work\.grade/);
  assert.match(body, /assertLecturerAssignedToOffering_\(db, assignment\.offering_id, actor\.userId\)/);
  assert.match(body, /studentName:user\.preferred_name/);
  assert.match(body, /submissionId:row\.submission_id/);
});

test("assignment submission listing is routed and lecturer can grade submissions", () => {
  assert.match(router, /case "assignment\.listSubmissions":/);
  assert.match(client, /api\("assignment\.listSubmissions"/);
  assert.match(client, /api\("assignment\.grade"/);
  assert.match(client, /function showSubmissions\(assignment\)/);
});
