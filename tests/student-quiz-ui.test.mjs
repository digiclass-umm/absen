import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const learning = fs.readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("student quiz projection requires quiz permission and eligible published quiz", () => {
  const start = learning.indexOf("function getStudentQuiz_");
  const end = learning.indexOf("/** Lecturer-only submission projection", start);\n  const body = learning.slice(start, end > start ? end : undefined);
  assert.match(body, /requireTenantActorPermission_\(actor, "quiz\.take", tenantId\)/);
  assert.match(body, /assertQuizAvailable_\(quiz, Date\.now\(\)\)/);
  assert.match(body, /assertStudentEligibleForOffering_\(db, tenantId, actor\.userId, quiz\.offering_id\)/);
  assert.match(body, /questionId:question\.question_id/);
  assert.match(body, /question\.required===true/);
  assert.doesNotMatch(body, /answer_key_json|explanation:/);
  assert.doesNotMatch(body, /answer_key_json|explanation:/);
});

test("student-safe quiz retrieval is exposed by authenticated router", () => {
  assert.match(router, /case "quiz\.get": return apiResponse_\(true,getStudentQuiz_/);
});

test("student quiz workspace supports start, answer submission and confirmation", () => {
  assert.match(client, /function renderStudentQuizzes\(host\)/);
  assert.match(client, /api\("quiz\.get"/);
  assert.match(client, /api\("quiz\.start"/);
  assert.match(client, /api\("quiz\.submit"/);
  assert.match(client, /Jawaban kuis berhasil dikirim/);
});
