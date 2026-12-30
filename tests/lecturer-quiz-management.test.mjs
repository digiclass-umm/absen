import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const service = readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("quiz authoring is lecturer-permission and offering-assignment scoped", () => {
  const create = service.slice(service.indexOf("function createQuiz_"), service.indexOf("function addQuizQuestion_"));
  const question = service.slice(service.indexOf("function addQuizQuestion_"), service.indexOf("function listQuizSubmissions_"));
  assert.match(create, /requireTenantActorPermission_\(actor, "quiz\.manage", tenantId\)/);
  assert.match(create, /assertLecturerAssignedToOffering_\(db,offeringId,actor\.userId\)/);
  assert.match(question, /quiz\.quiz_status!=="draft"/);
  assert.match(question, /assertLecturerAssignedToOffering_\(db,quiz\.offering_id,actor\.userId\)/);
  assert.match(question, /answer_key_json/);
});

test("quiz grading verifies lecturer assignment and score range", () => {
  const grade = service.slice(service.indexOf("function gradeQuizAttempt_"));
  assert.match(grade, /requireTenantActorPermission_\(actor,"quiz\.grade",tenantId\)/);
  assert.match(grade, /assertLecturerAssignedToOffering_\(db,quiz\.offering_id,actor\.userId\)/);
  assert.match(grade, /numeric>maximum/);
  assert.match(grade, /safeFeedback/);
  assert.match(grade, /feedback:safeFeedback/);
  assert.ok(service.includes('result_release_policy:"after_grading"'));
  assert.ok(service.includes("function getMyQuizResults_(tenantId,actor)"));
  const submit = service.slice(service.indexOf("function submitQuizAttempt_"), service.indexOf("function assertStudentEligibleForOffering_"));
  assert.match(submit, /questions\.forEach\(function\(question\)/);
  assert.match(submit, /autoScore/);
  assert.match(submit, /answer_key_json/);

});

test("quiz management routes and lecturer workspace are wired", () => {
  for (const action of ["quiz.create", "quiz.addQuestion", "quiz.listSubmissions", "quiz.grade", "quiz.myResults"]) {
    assert.ok(router.includes('case "' + action + '"'), "missing route " + action);
  }
  assert.match(client, /function renderLecturerQuizzes\(host\)/);
  assert.match(client, /api\("quiz\.create"/);
  assert.match(client, /api\("quiz\.addQuestion"/);
  assert.match(client, /api\("quiz\.listSubmissions"/);
  assert.match(client, /api\("quiz\.grade"/);
  const source = client.slice(client.indexOf("<script>") + 8, client.lastIndexOf("</script>"));
  assert.doesNotThrow(() => new Function(source));
});
