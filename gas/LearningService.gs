/** Learning content, assignment submission, and quiz attempt workflows. */
function publishLearningResource_(tenantId,sheetName,id,status,actor) {
  if(["LearningMaterials","Assignments","Quizzes","Announcements"].indexOf(sheetName)<0) throw new Error("ENTITY_NOT_SUPPORTED");
  requireActorPermission_(actor,"content.manage","class",tenantId);
  const key=CLASS_RECORD_KEYS_[sheetName], db=getClassDatabaseForTenant_(tenantId), now=new Date().toISOString();
  const patch={published_at:status==="published"?now:"",updated_at:now};
  if(sheetName==="LearningMaterials") patch.publication_status=status;
  if(sheetName==="Assignments") patch.assignment_status=status;
  if(sheetName==="Quizzes") patch.quiz_status=status;
  if(sheetName==="Announcements") patch.publication_status=status;
  repositoryWithLock_(function(){repositoryUpdateByKey_(getRequiredSheet_(db,sheetName),key,id,patch);});
  writeTenantAudit_(db,actor.userId,"PUBLISH_"+sheetName.toUpperCase(),sheetName,id,"success"); return {success:true};
}
function submitAssignment_(tenantId,assignmentId,actor,submission) {
  if(!actor||!actor.userId) throw new Error("AUTH_REQUIRED");
  const db=getClassDatabaseForTenant_(tenantId), assignment=repositoryFindOne_(getRequiredSheet_(db,"Assignments"),"assignment_id",assignmentId);
  if(!assignment||assignment.assignment_status!=="published") throw new Error("RESOURCE_NOT_AVAILABLE");
  const now=new Date(), open=assignment.available_from?Date.parse(assignment.available_from):0, due=assignment.due_at?Date.parse(assignment.due_at):Infinity;
  if(now.getTime()<open||(!assignment.late_submission_allowed&&now.getTime()>due)) throw new Error("SUBMISSION_WINDOW_CLOSED");
  const membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{user_id:actor.userId,membership_status:"active"},1)[0]; if(!membership) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const existing=repositoryList_(getRequiredSheet_(db,"AssignmentSubmissions"),{assignment_id:assignmentId,student_user_id:actor.userId},100);
  const version=existing.reduce(function(max,x){return Math.max(max,Number(x.submission_version)||0);},0)+1;
  const row={submission_id:Utilities.getUuid(),assignment_id:assignmentId,student_user_id:actor.userId,student_record_id:"",submission_version:version,submission_text:cleanText_(submission.text||" ",1,20000),attachment_uri:String(submission.attachmentUri||"").slice(0,1000),submitted_at:now.toISOString(),submission_status:"submitted",score:"",feedback:"",graded_by:"",graded_at:"",created_at:now.toISOString(),updated_at:now.toISOString()};
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,"AssignmentSubmissions"),row);}); return {submissionId:row.submission_id,version:version};
}
function gradeAssignmentSubmission_(tenantId,submissionId,score,feedback,actor) {
  requireActorPermission_(actor,"assignment_work.grade","class",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), sheet=getRequiredSheet_(db,"AssignmentSubmissions"), row=repositoryFindOne_(sheet,"submission_id",submissionId);
  if(!row) throw new Error("RESOURCE_NOT_AVAILABLE"); const n=Number(score); if(!isFinite(n)||n<0) throw new Error("VALIDATION_SCORE");
  repositoryWithLock_(function(){repositoryUpdateByKey_(sheet,"submission_id",submissionId,{score:n,feedback:cleanText_(feedback||"-",1,3000),submission_status:"graded",graded_by:actor.userId,graded_at:new Date().toISOString(),updated_at:new Date().toISOString()});});
  writeTenantAudit_(db,actor.userId,"ASSIGNMENT_GRADED","submission",submissionId,"success"); return {success:true};
}
function startQuizAttempt_(tenantId,quizId,actor) {
  if(!actor||!actor.userId) throw new Error("AUTH_REQUIRED");
  const db=getClassDatabaseForTenant_(tenantId), quiz=repositoryFindOne_(getRequiredSheet_(db,"Quizzes"),"quiz_id",quizId);
  const now=new Date(); if(!quiz||quiz.quiz_status!=="published"||(quiz.available_from&&Date.parse(quiz.available_from)>now.getTime())||(quiz.available_until&&Date.parse(quiz.available_until)<now.getTime())) throw new Error("RESOURCE_NOT_AVAILABLE");
  if(!repositoryList_(getRequiredSheet_(db,"Memberships"),{user_id:actor.userId,membership_status:"active"},1).length) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const existing=repositoryList_(getRequiredSheet_(db,"QuizAttempts"),{quiz_id:quizId,student_user_id:actor.userId},500);
  const attemptNo=existing.length+1; if(attemptNo>Number(quiz.max_attempts||1)) throw new Error("QUIZ_ATTEMPTS_EXHAUSTED");
  const deadline=new Date(now.getTime()+Math.max(1,Number(quiz.duration_minutes)||30)*60000);
  const attempt={attempt_id:Utilities.getUuid(),quiz_id:quizId,student_user_id:actor.userId,attempt_number:attemptNo,quiz_version:quiz.version_number,attempt_status:"in_progress",started_at:now.toISOString(),deadline_at:deadline.toISOString(),submitted_at:"",auto_score:"",final_score:"",graded_by:"",graded_at:"",created_at:now.toISOString(),updated_at:now.toISOString()};
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,"QuizAttempts"),attempt);}); return {attemptId:attempt.attempt_id,deadlineAt:attempt.deadline_at};
}
function submitQuizAttempt_(tenantId,attemptId,answers,actor) {
  if(!actor||!actor.userId||!Array.isArray(answers)||answers.length>200) throw new Error("VALIDATION_FAILED");
  const db=getClassDatabaseForTenant_(tenantId), attempts=getRequiredSheet_(db,"QuizAttempts"), attempt=repositoryFindOne_(attempts,"attempt_id",attemptId);
  if(!attempt||attempt.student_user_id!==actor.userId||attempt.attempt_status!=="in_progress") throw new Error("RESOURCE_NOT_AVAILABLE");
  const now=new Date(); if(Date.parse(attempt.deadline_at)<now.getTime()) throw new Error("QUIZ_DEADLINE_PASSED");
  const questionSheet=getRequiredSheet_(db,"QuizQuestions"), questions=repositoryList_(questionSheet,{quiz_id:attempt.quiz_id},500);
  const allowed={}; questions.forEach(function(q){allowed[q.question_id]=true;});
  repositoryWithLock_(function(){
    const current=repositoryFindOne_(attempts,"attempt_id",attemptId);
    if(!current||current.attempt_status!=="in_progress"||current.student_user_id!==actor.userId) throw new Error("RESOURCE_NOT_AVAILABLE");
    answers.forEach(function(a){
      if(!allowed[a.questionId]) throw new Error("INVALID_QUIZ_ANSWER");
      repositoryAppend_(getRequiredSheet_(db,"QuizAnswers"),{answer_id:Utilities.getUuid(),attempt_id:attemptId,question_id:a.questionId,answer_payload:JSON.stringify(a.answer),awarded_points:"",is_correct:"",feedback:"",answered_at:now.toISOString(),evaluated_at:"",evaluated_by:"",created_at:now.toISOString(),updated_at:now.toISOString()});
    });
    repositoryUpdateByKey_(attempts,"attempt_id",attemptId,{attempt_status:"submitted",submitted_at:now.toISOString(),updated_at:now.toISOString()});
  });
 return {success:true,submittedAt:now.toISOString()};
}