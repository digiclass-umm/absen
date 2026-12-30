/** Learning content, assignment submission, and quiz attempt workflows. */
function publishLearningResource_(tenantId, sheetName, id, status, actor) {
  if (["LearningMaterials", "Assignments", "Quizzes", "Announcements"].indexOf(sheetName) < 0) {
    throw new Error("ENTITY_NOT_SUPPORTED");
  }
  const allowedStatuses = {
    LearningMaterials: ["draft", "published", "archived"],
    Assignments: ["draft", "published", "closed", "archived"],
    Quizzes: ["draft", "published", "closed", "archived"],
    Announcements: ["draft", "published", "archived"]
  };
  if (allowedStatuses[sheetName].indexOf(String(status)) < 0) {
    throw new Error("VALIDATION_PUBLICATION_STATUS");
  }
  requireTenantActorPermission_(actor, "content.manage", tenantId);
  const key = CLASS_RECORD_KEYS_[sheetName];
  const db = getClassDatabaseForTenant_(tenantId);
  const now = new Date().toISOString();
  const patch = { published_at: status === "published" ? now : "", updated_at: now };
  if (sheetName === "LearningMaterials") patch.publication_status = status;
  if (sheetName === "Assignments") patch.assignment_status = status;
  if (sheetName === "Quizzes") patch.quiz_status = status;
  if (sheetName === "Announcements") patch.publication_status = status;

  repositoryWithLock_(function() {
    const current = repositoryFindOne_(getRequiredSheet_(db, sheetName), key, id);
    if (!current) throw new Error("RESOURCE_NOT_AVAILABLE");
    repositoryUpdateByKey_(getRequiredSheet_(db, sheetName), key, id, patch);
  });
  writeTenantAudit_(db, actor.userId, "PUBLISH_" + sheetName.toUpperCase(), sheetName, id, "success");
  return { success: true };
}

function submitAssignment_(tenantId, assignmentId, actor, submission) {
  requireTenantActorPermission_(actor, "assignment_work.submit", tenantId);
  submission = submission || {};
  const db = getClassDatabaseForTenant_(tenantId);
  const assignments = getRequiredSheet_(db, "Assignments");
  const initial = repositoryFindOne_(assignments, "assignment_id", assignmentId);
  if (!initial || initial.assignment_status !== "published") throw new Error("RESOURCE_NOT_AVAILABLE");

  const text = cleanText_(submission.text || "", 1, 20000);
  const attachmentUri = String(submission.attachmentUri || "").trim().slice(0, 1000);
  let result;
  repositoryWithLock_(function() {
    const assignment = repositoryFindOne_(assignments, "assignment_id", assignmentId);
    assertAssignmentSubmissionWindow_(assignment, Date.now());
    const eligibility = assertStudentEligibleForOffering_(db, tenantId, actor.userId, assignment.offering_id);
    const submissions = getRequiredSheet_(db, "AssignmentSubmissions");
    const existing = repositoryList_(submissions, {
      assignment_id: assignmentId,
      student_user_id: actor.userId
    }, 5000);
    const version = existing.reduce(function(max, item) {
      return Math.max(max, Number(item.submission_version) || 0);
    }, 0) + 1;
    const now = new Date().toISOString();
    const row = {
      submission_id: Utilities.getUuid(),
      assignment_id: assignmentId,
      student_user_id: actor.userId,
      student_record_id: eligibility.student.student_record_id,
      submission_version: version,
      submission_text: text,
      attachment_uri: attachmentUri,
      submitted_at: now,
      submission_status: "submitted",
      score: "",
      feedback: "",
      graded_by: "",
      graded_at: "",
      created_at: now,
      updated_at: now
    };
    repositoryAppend_(submissions, row);
    result = { submissionId: row.submission_id, version: version };
  });
  writeTenantAudit_(db, actor.userId, "ASSIGNMENT_SUBMITTED", "assignment", assignmentId, "success");
  return result;
}

function gradeAssignmentSubmission_(tenantId, submissionId, score, feedback, actor) {
  requireTenantActorPermission_(actor, "assignment_work.grade", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const submissions = getRequiredSheet_(db, "AssignmentSubmissions");
  const initial = repositoryFindOne_(submissions, "submission_id", submissionId);
  if (!initial) throw new Error("RESOURCE_NOT_AVAILABLE");
  const initialAssignment = repositoryFindOne_(getRequiredSheet_(db, "Assignments"), "assignment_id", initial.assignment_id);
  if (!initialAssignment) throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db, initialAssignment.offering_id, actor.userId);

  const numericScore = Number(score);
  const maxScore = Number(initialAssignment.max_score);
  if (!isFinite(numericScore) || numericScore < 0 ||
      (isFinite(maxScore) && maxScore >= 0 && numericScore > maxScore)) {
    throw new Error("VALIDATION_SCORE");
  }
  const safeFeedback = cleanText_(feedback || "-", 1, 3000);
  repositoryWithLock_(function() {
    const current = repositoryFindOne_(submissions, "submission_id", submissionId);
    if (!current) throw new Error("RESOURCE_NOT_AVAILABLE");
    const assignment = repositoryFindOne_(getRequiredSheet_(db, "Assignments"), "assignment_id", current.assignment_id);
    if (!assignment) throw new Error("RESOURCE_NOT_AVAILABLE");
    assertLecturerAssignedToOffering_(db, assignment.offering_id, actor.userId);
    const currentMax = Number(assignment.max_score);
    if (isFinite(currentMax) && currentMax >= 0 && numericScore > currentMax) throw new Error("VALIDATION_SCORE");
    const now = new Date().toISOString();
    repositoryUpdateByKey_(submissions, "submission_id", submissionId, {
      score: numericScore,
      feedback: safeFeedback,
      submission_status: "graded",
      graded_by: actor.userId,
      graded_at: now,
      updated_at: now
    });
  });
  writeTenantAudit_(db, actor.userId, "ASSIGNMENT_GRADED", "submission", submissionId, "success");
  return { success: true };
}

function startQuizAttempt_(tenantId, quizId, actor) {
  requireTenantActorPermission_(actor, "quiz.take", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const quizzes = getRequiredSheet_(db, "Quizzes");
  const initial = repositoryFindOne_(quizzes, "quiz_id", quizId);
  assertQuizAvailable_(initial, Date.now());
  let result;
  repositoryWithLock_(function() {
    const quiz = repositoryFindOne_(quizzes, "quiz_id", quizId);
    assertQuizAvailable_(quiz, Date.now());
    assertStudentEligibleForOffering_(db, tenantId, actor.userId, quiz.offering_id);
    const attempts = repositoryList_(getRequiredSheet_(db, "QuizAttempts"), {
      quiz_id: quizId,
      student_user_id: actor.userId
    }, 5000);
    const attemptNumber = attempts.reduce(function(max, item) {
      return Math.max(max, Number(item.attempt_number) || 0);
    }, 0) + 1;
    const maxAttempts = Math.max(1, Number(quiz.max_attempts) || 1);
    if (attemptNumber > maxAttempts) throw new Error("QUIZ_ATTEMPTS_EXHAUSTED");

    const now = new Date();
    const deadline = new Date(now.getTime() + Math.max(1, Number(quiz.duration_minutes) || 30) * 60000);
    const attempt = {
      attempt_id: Utilities.getUuid(),
      quiz_id: quizId,
      student_user_id: actor.userId,
      attempt_number: attemptNumber,
      quiz_version: quiz.version_number,
      attempt_status: "in_progress",
      started_at: now.toISOString(),
      deadline_at: deadline.toISOString(),
      submitted_at: "",
      auto_score: "",
      final_score: "",
      graded_by: "",
      graded_at: "",
      created_at: now.toISOString(),
      updated_at: now.toISOString()
    };
    repositoryAppend_(getRequiredSheet_(db, "QuizAttempts"), attempt);
    result = { attemptId: attempt.attempt_id, deadlineAt: attempt.deadline_at };
  });
  writeTenantAudit_(db, actor.userId, "QUIZ_ATTEMPT_STARTED", "quiz", quizId, "success");
  return result;
}

function submitQuizAttempt_(tenantId, attemptId, answers, actor) {
  requireTenantActorPermission_(actor, "quiz.take", tenantId);
  if (!Array.isArray(answers) || answers.length > 200) throw new Error("VALIDATION_FAILED");
  const questionIds = answers.map(function(answer) {
    return answer && String(answer.questionId || "");
  });
  if (questionIds.some(function(id) { return !id; }) ||
      new Set(questionIds).size !== questionIds.length) throw new Error("INVALID_QUIZ_ANSWER");

  const db = getClassDatabaseForTenant_(tenantId);
  const attempts = getRequiredSheet_(db, "QuizAttempts");
  const initial = repositoryFindOne_(attempts, "attempt_id", attemptId);
  if (!initial || initial.student_user_id !== actor.userId || initial.attempt_status !== "in_progress") {
    throw new Error("RESOURCE_NOT_AVAILABLE");
  }

  repositoryWithLock_(function() {
    const current = repositoryFindOne_(attempts, "attempt_id", attemptId);
    if (!current || current.student_user_id !== actor.userId || current.attempt_status !== "in_progress") {
      throw new Error("RESOURCE_NOT_AVAILABLE");
    }
    const now = new Date();
    if (!current.deadline_at || Date.parse(current.deadline_at) < now.getTime()) {
      throw new Error("QUIZ_DEADLINE_PASSED");
    }

    const questions = repositoryList_(getRequiredSheet_(db, "QuizQuestions"), {
      quiz_id: current.quiz_id
    }, 500);
    const allowed = {};
    questions.forEach(function(question) { allowed[question.question_id] = true; });
    questionIds.forEach(function(questionId) {
      if (!allowed[questionId]) throw new Error("INVALID_QUIZ_ANSWER");
    });

    const answerSheet = getRequiredSheet_(db, "QuizAnswers");
    const existingAnswers = repositoryList_(answerSheet, { attempt_id: attemptId }, 500);
    if (existingAnswers.length) throw new Error("QUIZ_ATTEMPT_ALREADY_ANSWERED");

    answers.forEach(function(answer) {
      const payload = JSON.stringify(answer.answer);
      if (payload.length > 10000) throw new Error("VALIDATION_FAILED");
      repositoryAppend_(answerSheet, {
        answer_id: Utilities.getUuid(),
        attempt_id: attemptId,
        question_id: String(answer.questionId),
        answer_payload: payload,
        awarded_points: "",
        is_correct: "",
        feedback: "",
        answered_at: now.toISOString(),
        evaluated_at: "",
        evaluated_by: "",
        created_at: now.toISOString(),
        updated_at: now.toISOString()
      });
    });
    repositoryUpdateByKey_(attempts, "attempt_id", attemptId, {
      attempt_status: "submitted",
      submitted_at: now.toISOString(),
      updated_at: now.toISOString()
    });
  });
  writeTenantAudit_(db, actor.userId, "QUIZ_ATTEMPT_SUBMITTED", "quiz_attempt", attemptId, "success");
  return { success: true, submittedAt: new Date().toISOString() };
}

function assertStudentEligibleForOffering_(db, tenantId, userId, offeringId) {
  const memberships = repositoryList_(getRequiredSheet_(db, "Memberships"), {
    tenant_id: tenantId,
    user_id: userId,
    membership_status: "active"
  }, 2);
  if (memberships.length !== 1) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const student = repositoryFindOne_(getRequiredSheet_(db, "Students"), "user_id", userId);
  if (!student || student.membership_id !== memberships[0].membership_id ||
      student.enrollment_status !== "active") throw new Error("STUDENT_RECORD_REQUIRED");
  const offering = repositoryFindOne_(getRequiredSheet_(db, "CourseOfferings"), "offering_id", offeringId);
  if (!offering || (offering.class_group_id && student.class_group_id !== offering.class_group_id)) {
    throw new Error("STUDENT_NOT_ELIGIBLE_FOR_SESSION");
  }
  return { membership: memberships[0], student: student, offering: offering };
}

function assertLecturerAssignedToOffering_(db, offeringId, userId) {
  const assignments = repositoryList_(getRequiredSheet_(db, "TeachingAssignments"), {
    offering_id: offeringId,
    lecturer_user_id: userId,
    assignment_status: "active"
  }, 10);
  if (!assignments.length) throw new Error("TEACHING_ASSIGNMENT_REQUIRED");
}

function assertAssignmentSubmissionWindow_(assignment, nowMs) {
  if (!assignment || assignment.assignment_status !== "published") throw new Error("RESOURCE_NOT_AVAILABLE");
  const opensAt = assignment.available_from ? Date.parse(assignment.available_from) : 0;
  const dueAt = assignment.due_at ? Date.parse(assignment.due_at) : Infinity;
  if ((assignment.available_from && !isFinite(opensAt)) || (assignment.due_at && !isFinite(dueAt))) {
    throw new Error("VALIDATION_DATE");
  }
  const lateAllowed = String(assignment.late_submission_allowed).toLowerCase() === "true";
  if ((opensAt && nowMs < opensAt) || (!lateAllowed && nowMs > dueAt)) {
    throw new Error("SUBMISSION_WINDOW_CLOSED");
  }
}

function assertQuizAvailable_(quiz, nowMs) {
  if (!quiz || quiz.quiz_status !== "published" ||
      (quiz.available_from && Date.parse(quiz.available_from) > nowMs) ||
      (quiz.available_until && Date.parse(quiz.available_until) < nowMs)) {
    throw new Error("RESOURCE_NOT_AVAILABLE");
  }
}


/** Student-safe quiz projection. Answer keys and explanations never leave the server. */
function getStudentQuiz_(tenantId, quizId, actor) {
  requireTenantActorPermission_(actor, "quiz.take", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const quiz = repositoryFindOne_(getRequiredSheet_(db, "Quizzes"), "quiz_id", quizId);
  assertQuizAvailable_(quiz, Date.now());
  assertStudentEligibleForOffering_(db, tenantId, actor.userId, quiz.offering_id);
  const questions = repositoryList_(getRequiredSheet_(db, "QuizQuestions"), {quiz_id:quizId}, 500);
  return {
    quizId:quiz.quiz_id,
    title:quiz.title,
    instructions:quiz.instructions || "",
    durationMinutes:Number(quiz.duration_minutes) || 30,
    maxAttempts:Math.max(1, Number(quiz.max_attempts) || 1),
    questions:questions.sort(function(a,b) {
      return (Number(a.sequence_number)||0)-(Number(b.sequence_number)||0);
    }).map(function(question) {
      let options = [];
      try {
        const parsed = JSON.parse(question.options_json || "[]");
        if (Array.isArray(parsed)) options = parsed;
      } catch (ignored) {}
      return {
        questionId:question.question_id,
        sequence:Number(question.sequence_number)||0,
        type:question.question_type,
        text:question.question_text,
        options:options,
        points:Number(question.points)||0,
        required:String(question.is_required).toLowerCase()==="true"
      };
    })
  };
}


/** Lecturer-only submission projection for an assigned offering. */
function listAssignmentSubmissions_(tenantId, assignmentId, actor) {
  requireTenantActorPermission_(actor, "assignment_work.grade", tenantId);
  const db = getClassDatabaseForTenant_(tenantId);
  const assignment = repositoryFindOne_(getRequiredSheet_(db, "Assignments"), "assignment_id", assignmentId);
  if (!assignment) throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db, assignment.offering_id, actor.userId);
  const rows = repositoryList_(getRequiredSheet_(db, "AssignmentSubmissions"), {assignment_id:assignmentId}, 5000);
  const users = mainRepositoryList_("Users", {});
  const userById = {};
  users.forEach(function(user) { userById[String(user.user_id)] = user; });
  const students = repositoryList_(getRequiredSheet_(db, "Students"), {}, 5000);
  const studentByUser = {};
  students.forEach(function(student) { studentByUser[String(student.user_id)] = student; });
  return rows.map(function(row) {
    const user = userById[String(row.student_user_id)] || {};
    const student = studentByUser[String(row.student_user_id)] || {};
    return {
      submissionId:row.submission_id,
      studentName:user.preferred_name || user.full_name || "Mahasiswa",
      studentNumber:student.student_number || "",
      text:row.submission_text || "",
      attachmentUri:row.attachment_uri || "",
      submittedAt:row.submitted_at,
      status:row.submission_status,
      score:row.score,
      feedback:row.feedback
    };
  }).sort(function(a,b) {
    return (Date.parse(b.submittedAt || "") || 0)-(Date.parse(a.submittedAt || "") || 0);
  });
}
