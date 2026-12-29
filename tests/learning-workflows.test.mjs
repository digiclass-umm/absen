import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const sandbox = { Date, String, isFinite, Error };
vm.runInNewContext(source, sandbox, { filename: "LearningService.gs" });

test("tugas harus berstatus published", () => {
  assert.throws(
    () => sandbox.assertAssignmentSubmissionWindow_({ assignment_status: "draft" }, Date.now()),
    /RESOURCE_NOT_AVAILABLE/
  );
});

test("tugas menolak pengumpulan sebelum waktu dibuka", () => {
  const now = Date.now();
  assert.throws(() => sandbox.assertAssignmentSubmissionWindow_({
    assignment_status: "published",
    available_from: new Date(now + 60_000).toISOString(),
    due_at: new Date(now + 120_000).toISOString(),
    late_submission_allowed: false
  }, now), /SUBMISSION_WINDOW_CLOSED/);
});

test("tugas menolak keterlambatan kecuali diizinkan eksplisit", () => {
  const now = Date.now();
  const base = {
    assignment_status: "published",
    available_from: "",
    due_at: new Date(now - 60_000).toISOString(),
    late_submission_allowed: false
  };
  assert.throws(() => sandbox.assertAssignmentSubmissionWindow_(base, now), /SUBMISSION_WINDOW_CLOSED/);
  assert.doesNotThrow(() => sandbox.assertAssignmentSubmissionWindow_({
    ...base,
    late_submission_allowed: "true"
  }, now));
});

test("tanggal tugas yang tidak valid ditolak", () => {
  assert.throws(() => sandbox.assertAssignmentSubmissionWindow_({
    assignment_status: "published",
    available_from: "not-a-date",
    due_at: "",
    late_submission_allowed: true
  }, Date.now()), /VALIDATION_DATE/);
});

test("kuis hanya dapat dimulai pada rentang publikasi", () => {
  const now = Date.now();
  const quiz = {
    quiz_status: "published",
    available_from: new Date(now - 60_000).toISOString(),
    available_until: new Date(now + 60_000).toISOString()
  };
  assert.doesNotThrow(() => sandbox.assertQuizAvailable_(quiz, now));
  assert.throws(() => sandbox.assertQuizAvailable_({
    ...quiz,
    available_until: new Date(now - 60_000).toISOString()
  }, now), /RESOURCE_NOT_AVAILABLE/);
});
