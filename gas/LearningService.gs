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
  const db = getClassDatabaseForTenant_(tenantId);
  const key = CLASS_RECORD_KEYS_[sheetName];
  const current = repositoryFindOne_(getRequiredSheet_(db,sheetName),key,id);
  if(!current)throw new Error("RESOURCE_NOT_AVAILABLE");
  if(sheetName==="Announcements"){
    requireTenantActorPermission_(actor,"announcement.manage",tenantId);
  } else {
    requireTenantActorPermission_(actor,"content.manage",tenantId);
    const tenant=mainRepositoryFind_("TenantDirectory","tenant_id",tenantId);
    const assignments=getUserAuthorizationSnapshot_(actor.userId).assignments||[];
    const hasAdminScope=assignments.some(function(a){
      return (a.role_code==="CLASS_ADMIN"&&a.scope_type==="tenant"&&String(a.scope_id)===String(tenantId))||
        (a.role_code==="SUPER_ADMIN"&&a.scope_type==="institution"&&tenant&&String(a.scope_id)===String(tenant.institution_id));
    });
    if(!hasAdminScope)assertLecturerAssignedToOffering_(db,current.offering_id,actor.userId);
  }
  if(sheetName==="Quizzes"&&status==="published"){
    const questions=repositoryList_(getRequiredSheet_(db,"QuizQuestions"),{quiz_id:id},500);
    if(!questions.length)throw new Error("VALIDATION_FAILED");
  }
  const wasPublished = (sheetName==="Assignments"&&current.assignment_status==="published")||(sheetName==="Quizzes"&&current.quiz_status==="published")||((sheetName==="LearningMaterials"||sheetName==="Announcements")&&current.publication_status==="published");
  const now = new Date().toISOString();
  const patch = { published_at: status === "published" ? now : "", updated_at: now };
  if (sheetName === "LearningMaterials") patch.publication_status = status;
  if (sheetName === "Assignments") patch.assignment_status = status;
  if (sheetName === "Quizzes") patch.quiz_status = status;
  if (sheetName === "Announcements") patch.publication_status = status;

  repositoryWithLock_(function() {
    const latest = repositoryFindOne_(getRequiredSheet_(db, sheetName), key, id);
    if (!latest) throw new Error("RESOURCE_NOT_AVAILABLE");
    repositoryUpdateByKey_(getRequiredSheet_(db, sheetName), key, id, patch);
  });
  writeTenantAudit_(db, actor.userId, "PUBLISH_" + sheetName.toUpperCase(), sheetName, id, "success");
  if(status==="published"&&!wasPublished){
    try {
  
      if(sheetName==="Announcements"){
        notifyAnnouncementPublication_(tenantId,current);
      }else if(sheetName==="Assignments"||sheetName==="Quizzes"||sheetName==="LearningMaterials"){
        const type=sheetName==="Assignments"?"assignment_published":sheetName==="Quizzes"?"quiz_published":"learning_material_published";
        const title=sheetName==="Assignments"?"Tugas baru":sheetName==="Quizzes"?"Kuis baru":"Materi pembelajaran baru";
        createOfferingNotifications_(tenantId,current.offering_id,type,title,
          String(current.title||"Aktivitas pembelajaran")+" telah diterbitkan.",
          sheetName==="Assignments"?"assignment":sheetName==="Quizzes"?"quiz":"learning_material",id);
      }
  
    } catch(notificationError) {}
  }  return { success: true };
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
  try { createUserNotification_(tenantId,initial.student_user_id,"assignment_graded","Tugas telah dinilai",
    String(initialAssignment.title||"Tugas")+" telah dinilai. Silakan periksa hasil dan umpan balik.",
    "assignment",initialAssignment.assignment_id); } catch(notificationError) {}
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
    const submittedIds={};questionIds.forEach(function(id){submittedIds[String(id)]=true;});
    questions.forEach(function(question){
      if(String(question.is_required).toLowerCase()==="true"&&!submittedIds[String(question.question_id)])throw new Error("INVALID_QUIZ_ANSWER");
    });

    const answerSheet = getRequiredSheet_(db, "QuizAnswers");
    const existingAnswers = repositoryList_(answerSheet, { attempt_id: attemptId }, 500);
    if (existingAnswers.length) throw new Error("QUIZ_ATTEMPT_ALREADY_ANSWERED");

    let autoScore=0;
    answers.forEach(function(answer) {
      const payload = JSON.stringify(answer.answer);
      if (payload.length > 10000) throw new Error("VALIDATION_FAILED");
      const question=questions.find(function(q){return String(q.question_id)===String(answer.questionId);});
      let awarded="",correct="";
      if(question&&["single_choice","multiple_choice","short_answer"].indexOf(String(question.question_type))>=0&&question.answer_key_json){
        let key;try{key=JSON.parse(question.answer_key_json);}catch(ignored){key=question.answer_key_json;}
        let same=false;
        if(Array.isArray(key)&&Array.isArray(answer.answer)){
          const left=key.map(String).sort(),right=answer.answer.map(String).sort();
          same=left.length===right.length&&left.every(function(v,i){return v===right[i];});
        } else same=String(key).trim().toLowerCase()===String(answer.answer).trim().toLowerCase();
        correct=same;awarded=same?(Number(question.points)||0):0;autoScore+=Number(awarded)||0;
      }
      repositoryAppend_(answerSheet, {
        answer_id: Utilities.getUuid(),attempt_id: attemptId,question_id: String(answer.questionId),
        answer_payload: payload,awarded_points: awarded,is_correct: correct,feedback: "",
        answered_at: now.toISOString(),evaluated_at: awarded!==""?now.toISOString():"",
        evaluated_by: awarded!==""?"SYSTEM_AUTO_GRADE":"",created_at: now.toISOString(),updated_at: now.toISOString()
      });
    });
    repositoryUpdateByKey_(attempts, "attempt_id", attemptId, {
      attempt_status: "submitted",auto_score:autoScore,submitted_at: now.toISOString(),updated_at: now.toISOString()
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


/** Lecturer quiz authoring. Quizzes remain drafts until explicitly published. */
function createQuiz_(tenantId, input, actor) {
  requireTenantActorPermission_(actor, "quiz.manage", tenantId);
  input=input||{};
  const offeringId=String(input.offeringId||"").trim();
  const title=cleanText_(input.title,2,160);
  const instructions=String(input.instructions||"").trim().slice(0,4000);
  const duration=Number(input.durationMinutes||30);
  const attempts=Number(input.maxAttempts||1);
  const maxScore=Number(input.maxScore||100);
  if(!isFinite(duration)||duration<1||duration>240||!Number.isInteger(duration))throw new Error("VALIDATION_FAILED");
  if(!isFinite(attempts)||attempts<1||attempts>10||!Number.isInteger(attempts))throw new Error("VALIDATION_FAILED");
  if(!isFinite(maxScore)||maxScore<=0||maxScore>1000)throw new Error("VALIDATION_SCORE");
  const db=getClassDatabaseForTenant_(tenantId);
  const offering=repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",offeringId);
  if(!offering)throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db,offeringId,actor.userId);
  const now=new Date().toISOString();
  const quiz={
    quiz_id:Utilities.getUuid(),offering_id:offeringId,title:title,instructions:instructions,
    version_number:1,available_from:String(input.availableFrom||""),available_until:String(input.availableUntil||""),
    duration_minutes:duration,max_attempts:attempts,shuffle_questions:false,shuffle_options:false,
    result_release_policy:"after_grading",max_score:maxScore,quiz_status:"draft",created_by:actor.userId,
    published_at:"",created_at:now,updated_at:now
  };
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,"Quizzes"),quiz);});
  writeTenantAudit_(db,actor.userId,"QUIZ_CREATED","quiz",quiz.quiz_id,"success");
  return {quizId:quiz.quiz_id,status:"draft"};
}

/** Add one question to a draft quiz; answer keys are retained server-side only. */
function addQuizQuestion_(tenantId, input, actor) {
  requireTenantActorPermission_(actor,"quiz.manage",tenantId);
  input=input||{};
  const db=getClassDatabaseForTenant_(tenantId);
  const quiz=repositoryFindOne_(getRequiredSheet_(db,"Quizzes"),"quiz_id",String(input.quizId||""));
  if(!quiz||quiz.quiz_status!=="draft")throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db,quiz.offering_id,actor.userId);
  const text=cleanText_(input.questionText,2,4000);
  const type=String(input.questionType||"essay");
  if(["single_choice","multiple_choice","short_answer","essay"].indexOf(type)<0)throw new Error("VALIDATION_FAILED");
  const points=Number(input.points||1);
  if(!isFinite(points)||points<=0||points>1000)throw new Error("VALIDATION_SCORE");
  const options=Array.isArray(input.options)?input.options:[];
  if((type==="single_choice"||type==="multiple_choice")&&(options.length<2||options.length>12))throw new Error("VALIDATION_FAILED");
  const answerKey=input.answerKey;
  if((type==="single_choice"||type==="multiple_choice")&&(answerKey===undefined||answerKey===null||String(answerKey).trim()===""))throw new Error("VALIDATION_FAILED");
  const sheet=getRequiredSheet_(db,"QuizQuestions");
  const existing=repositoryList_(sheet,{quiz_id:quiz.quiz_id},500);
  const now=new Date().toISOString();
  const question={
    question_id:Utilities.getUuid(),quiz_id:quiz.quiz_id,question_version:Number(quiz.version_number)||1,
    sequence_number:existing.length+1,question_type:type,question_text:text,
    options_json:JSON.stringify(options),answer_key_json:answerKey===undefined?"":JSON.stringify(answerKey),
    points:points,is_required:input.required!==false,explanation:String(input.explanation||"").slice(0,2000),
    created_at:now,updated_at:now
  };
  repositoryWithLock_(function(){repositoryAppend_(sheet,question);});
  writeTenantAudit_(db,actor.userId,"QUIZ_QUESTION_ADDED","quiz_question",question.question_id,"success");
  return {questionId:question.question_id,sequence:question.sequence_number};
}

/** Lecturer-scoped quiz attempt and answer projection for manual grading. */
function listQuizSubmissions_(tenantId,quizId,actor) {
  requireTenantActorPermission_(actor,"quiz.grade",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const quiz=repositoryFindOne_(getRequiredSheet_(db,"Quizzes"),"quiz_id",quizId);
  if(!quiz)throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db,quiz.offering_id,actor.userId);
  const questions=repositoryList_(getRequiredSheet_(db,"QuizQuestions"),{quiz_id:quizId},500);
  const qById={};questions.forEach(function(q){qById[String(q.question_id)]=q;});
  const attempts=repositoryList_(getRequiredSheet_(db,"QuizAttempts"),{quiz_id:quizId},5000)
    .filter(function(a){return ["submitted","graded"].indexOf(String(a.attempt_status))>=0;});
  const answers=repositoryList_(getRequiredSheet_(db,"QuizAnswers"),{},10000);
  const users=mainRepositoryList_("Users",{});
  const userById={};users.forEach(function(u){userById[String(u.user_id)]=u;});
  return attempts.map(function(attempt){
    const user=userById[String(attempt.student_user_id)]||{};
    return {
      attemptId:attempt.attempt_id,studentName:user.preferred_name||user.full_name||"Mahasiswa",
      status:attempt.attempt_status,submittedAt:attempt.submitted_at,score:attempt.final_score,
      answers:answers.filter(function(a){return String(a.attempt_id)===String(attempt.attempt_id);}).map(function(a){
        const q=qById[String(a.question_id)]||{};let value=a.answer_payload;
        try{value=JSON.parse(value);}catch(ignored){}
        return {questionId:a.question_id,questionText:q.question_text||"",questionType:q.question_type||"",
          points:Number(q.points)||0,answer:value,feedback:a.feedback||""};
      })
    };
  });
}

/** Finalize lecturer-reviewed quiz score within the quiz maximum. */
function gradeQuizAttempt_(tenantId,attemptId,score,feedback,actor) {
  requireTenantActorPermission_(actor,"quiz.grade",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const attempts=getRequiredSheet_(db,"QuizAttempts");
  const attempt=repositoryFindOne_(attempts,"attempt_id",attemptId);
  if(!attempt||["submitted","graded"].indexOf(String(attempt.attempt_status))<0)throw new Error("RESOURCE_NOT_AVAILABLE");
  const quiz=repositoryFindOne_(getRequiredSheet_(db,"Quizzes"),"quiz_id",attempt.quiz_id);
  if(!quiz)throw new Error("RESOURCE_NOT_AVAILABLE");
  assertLecturerAssignedToOffering_(db,quiz.offering_id,actor.userId);
  const numeric=Number(score),maximum=Number(quiz.max_score)||100;
  if(!isFinite(numeric)||numeric<0||numeric>maximum)throw new Error("VALIDATION_SCORE");
  const now=new Date().toISOString();
  const safeFeedback=String(feedback||"").trim().slice(0,2000);
  repositoryWithLock_(function(){
    repositoryUpdateByKey_(attempts,"attempt_id",attemptId,{
      attempt_status:"graded",final_score:numeric,graded_by:actor.userId,graded_at:now,updated_at:now
    });
    repositoryList_(getRequiredSheet_(db,"QuizAnswers"),{attempt_id:attemptId},500).forEach(function(answer){
      repositoryUpdateByKey_(getRequiredSheet_(db,"QuizAnswers"),"answer_id",answer.answer_id,{
        feedback:safeFeedback,evaluated_at:now,evaluated_by:actor.userId,updated_at:now
      });
    });
  });
  writeTenantAudit_(db,actor.userId,"QUIZ_ATTEMPT_GRADED","quiz_attempt",attemptId,"success");
  if(quiz.result_release_policy==="after_grading"){
    try { createUserNotification_(tenantId,attempt.student_user_id,"quiz_result_released","Hasil kuis tersedia",
      "Hasil kuis "+String(quiz.title||"")+" telah diterbitkan. Silakan periksa nilai Anda.",
      "quiz",quiz.quiz_id); } catch(notificationError) {}
  }
  return {attemptId:attemptId,score:numeric,gradedAt:now};
}


/** Student can read only their own released, lecturer-graded quiz results. */
function getMyQuizResults_(tenantId,actor) {
  requireTenantActorPermission_(actor,"quiz.read_own_result",tenantId);
  const db=getClassDatabaseForTenant_(tenantId);
  const quizzes=repositoryList_(getRequiredSheet_(db,"Quizzes"),{},5000);
  const quizById={};quizzes.forEach(function(q){quizById[String(q.quiz_id)]=q;});
  const attempts=repositoryList_(getRequiredSheet_(db,"QuizAttempts"),{student_user_id:actor.userId},5000);
  return attempts.filter(function(attempt){
    const quiz=quizById[String(attempt.quiz_id)];
    return quiz&&quiz.result_release_policy==="after_grading"&&attempt.attempt_status==="graded";
  }).map(function(attempt){
    const quiz=quizById[String(attempt.quiz_id)];
    return {attemptId:attempt.attempt_id,quizTitle:quiz.title,attemptNumber:attempt.attempt_number,
      score:Number(attempt.final_score)||0,maxScore:Number(quiz.max_score)||100,gradedAt:attempt.graded_at};
  }).sort(function(a,b){return (Date.parse(b.gradedAt)||0)-(Date.parse(a.gradedAt)||0);});
}
