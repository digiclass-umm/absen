/** Single public RPC dispatcher. No client-supplied role, actor ID, or Spreadsheet ID is trusted. */
function apiDispatch(request) {
  try {
    const validated = validateApiRequest_(request);
    const action = validated.action;
    const payload = validated.payload;
    const token = validated.sessionToken;
    if(action==="diagnostic.readiness") return apiResponse_(true,runOperatorReadinessPreview_());
    if(action==="diagnostic.databaseOverview") return apiResponse_(true,runOperatorAdminDatabasePreview_());
    if(action==="auth.login" || action==="auth.completePreAuth") return apiResponse_(false,null,"AUTH_TRANSPORT_NOT_ENABLED");

    if(action==="membership.register") return apiResponse_(true,submitStudentRegistration_(payload));
    const session=validateAuthSession_(token); if(!session) throw new Error("AUTH_REQUIRED");
    const actor={userId:session.userId,assignmentId:session.assignmentId,roleCode:session.roleCode,scopeType:session.scopeType,scopeId:session.scopeId,institutionId:session.institutionId};
    const mustChangeCredential = isCredentialChangeRequired_(session.userId);
    if (mustChangeCredential && ["auth.changeSecret","auth.logout","auth.me"].indexOf(action) < 0) throw new Error("CREDENTIAL_CHANGE_REQUIRED");
    switch(action) {
      case "auth.logout": return apiResponse_(true,logoutCurrentSession_(token));
      case "auth.me": return apiResponse_(true,{userId:session.userId,sessionRole:session.roleCode,sessionAssignmentId:session.assignmentId,mustChangeCredential:mustChangeCredential,authorization:getUserAuthorizationSnapshot_(session.userId,session.assignmentId)});
      case "auth.changeSecret": return apiResponse_(true,changeOwnCredentialSecret_(payload.currentSecret,payload.newSecret,actor));
      case "classAdmin.register": return apiResponse_(true,registerClassAdminAndRequestTenant_(payload,actor));
      case "tenant.assignAdmin": return apiResponse_(true,assignClassAdminToTenant_(payload,actor));
      case "lecturer.affiliation.list": return apiResponse_(true,listLecturerAffiliations_(payload,actor));
      case "lecturer.affiliation.create": return apiResponse_(true,createLecturerAffiliation_(payload,actor));
      case "lecturer.affiliation.update": return apiResponse_(true,updateLecturerAffiliation_(payload,actor));
      case "staff.list": return apiResponse_(true,listStaffDirectory_(payload.institutionId,actor));
      case "staff.create": return apiResponse_(true,createStaffIdentity_(payload,actor));
      case "staff.addIdentifier": return apiResponse_(true,addStaffIdentifier_(payload,actor));
      case "organization.list": return apiResponse_(true,listOrganizationUnits_(payload,actor));
      case "organization.create": return apiResponse_(true,createOrganizationUnit_(payload,actor));
      case "organization.update": return apiResponse_(true,updateOrganizationUnit_(payload,actor));
      case "account.list": return apiResponse_(true,listManagedAccounts_(payload.institutionId,actor));
      case "account.create": return apiResponse_(true,createManagedAccount_(payload,actor));
      case "account.provisionCredential": return apiResponse_(true,provisionManagedCredential_(payload.userId,payload.initialSecret,payload.credentialType,actor,payload.institutionId));
      case "account.recoverCredential": return apiResponse_(true,recoverManagedAccountCredential_(payload.userId,payload.temporarySecret,actor,payload.institutionId));
      case "account.assignRole": return apiResponse_(true,assignUserRole_(payload,actor));
      case "account.setStatus": return apiResponse_(true,setManagedAccountStatus_(payload.userId,payload.status,actor,payload.institutionId,payload.reason));
      case "membership.review": return apiResponse_(true,reviewStudentMembership_(payload.requestId,payload.decision,payload.tenantId,actor,payload.note));
      case "membership.list": return apiResponse_(true,listMembershipRequests_(payload.tenantId,actor));
      case "tenant.list": return apiResponse_(true,listManagedTenants_(payload.institutionId,actor));
      case "tenant.accessible": return apiResponse_(true,listAccessibleTenants_(actor));
      case "tenant.listRequests": return apiResponse_(true,listTenantRequests_(payload.institutionId,actor));
      case "tenant.review": return apiResponse_(true,reviewTenantRequest_(payload.requestId,payload.decision,payload.note,actor,payload.institutionId));
      case "tenant.provision": return apiResponse_(true,provisionTenantForUser_(payload.requestId,actor));
      case "academic.create": return apiResponse_(true,tenantCreateRecord_(payload.tenantId,payload.sheetName,payload.record,actor));
      case "academic.update": return apiResponse_(true,tenantUpdateRecord_(payload.tenantId,payload.sheetName,payload.keyValue,payload.patch,actor));
      case "academic.list": return apiResponse_(true,tenantListRecords_(payload.tenantId,payload.sheetName,payload.filters,actor,undefined,payload.limit));
      case "academic.calendar": return apiResponse_(true,getAcademicCalendar_(payload.tenantId,payload.filters,actor));
      case "notification.list": return apiResponse_(true,listMyNotifications_(payload.tenantId,actor));
      case "notification.read": return apiResponse_(true,markMyNotificationRead_(payload.tenantId,payload.notificationId,actor));
      case "notification.readAll": return apiResponse_(true,markAllMyNotificationsRead_(payload.tenantId,actor));
      case "academic.calendar.initialize": return apiResponse_(true,initializeAcademicCalendarSchema_(payload.tenantId,actor));
      case "academic.calendar.create": return apiResponse_(true,createAcademicCalendarRecord_(payload.tenantId,payload.recordType,payload.record,actor));
      case "academic.calendar.update": return apiResponse_(true,updateAcademicCalendarRecord_(payload.tenantId,payload.recordType,payload.keyValue,payload.patch,actor));
      case "academic.calendar.list": return apiResponse_(true,listAcademicCalendarManagement_(payload.tenantId,actor));
      case "academic.calendar.reminders.enable": return apiResponse_(true,enableAcademicCalendarReminders_(payload.tenantId,actor));
      case "lecturer.list": return apiResponse_(true,listTenantLecturers_(payload.tenantId,actor));
      case "directory.list": return apiResponse_(true,listTenantDirectory_(payload.tenantId,payload.kind,actor));
      case "report.academicSummary": return apiResponse_(true,getAcademicSummaryReport_(payload.tenantId,payload.filters,actor));
      case "report.exportAcademicSummary": return apiResponse_(true,exportAcademicSummary_(payload.tenantId,payload.filters,actor));
      case "learning.publish": return apiResponse_(true,publishLearningResource_(payload.tenantId,payload.sheetName,payload.id,payload.status,actor));
      case "assignment.listSubmissions": return apiResponse_(true,listAssignmentSubmissions_(payload.tenantId,payload.assignmentId,actor));
      case "assignment.submit": return apiResponse_(true,submitAssignment_(payload.tenantId,payload.assignmentId,actor,payload.submission));
      case "assignment.grade": return apiResponse_(true,gradeAssignmentSubmission_(payload.tenantId,payload.submissionId,payload.score,payload.feedback,actor));
      case "quiz.create": return apiResponse_(true,createQuiz_(payload.tenantId,payload.quiz,actor));
      case "quiz.addQuestion": return apiResponse_(true,addQuizQuestion_(payload.tenantId,payload.question,actor));
      case "quiz.listSubmissions": return apiResponse_(true,listQuizSubmissions_(payload.tenantId,payload.quizId,actor));
      case "quiz.grade": return apiResponse_(true,gradeQuizAttempt_(payload.tenantId,payload.attemptId,payload.score,payload.feedback,actor));
      case "quiz.myResults": return apiResponse_(true,getMyQuizResults_(payload.tenantId,actor));
      case "quiz.get": return apiResponse_(true,getStudentQuiz_(payload.tenantId,payload.quizId,actor));
      case "quiz.start": return apiResponse_(true,startQuizAttempt_(payload.tenantId,payload.quizId,actor));
      case "quiz.submit": return apiResponse_(true,submitQuizAttempt_(payload.tenantId,payload.attemptId,payload.answers,actor));
      case "report.scopeOverview": return apiResponse_(true,getScopedAttendanceOverview_(actor));
      case "report.attendance": return apiResponse_(true,getAttendanceReport_(payload.tenantId,payload.sessionId,actor));
      case "report.myAttendance": return apiResponse_(true,getMyAttendanceHistory_(payload.tenantId,actor));
      case "report.exportAttendance": return apiResponse_(true,exportAttendanceSummary_(payload.tenantId,payload.sessionId,actor));
      case "attendance.open": return apiResponse_(true,openAttendanceSession_(payload.tenantId,payload.sessionId,actor,payload.openMinutes));
      case "attendance.qrChallenge": return apiResponse_(true,issueAttendanceQrChallenge_(payload.tenantId,payload.sessionId,actor));
      case "attendance.exchangeQr": return apiResponse_(true,exchangeAttendanceQrChallenge_(payload.tenantId,payload.sessionId,actor,payload.qrToken));
      case "attendance.submit": return apiResponse_(true,submitQrAttendance_(payload.tenantId,payload.sessionId,actor,payload.challengeToken));
      case "attendance.lecturerReport": return apiResponse_(true,getLecturerSessionAttendance_(payload.tenantId,payload.sessionId,actor));
      default: throw new Error("ACTION_NOT_SUPPORTED");
    }
  } catch(error) {
    const safe=String(error&&error.message||"INTERNAL_ERROR");
    return apiResponse_(false,null,SAFE_API_ERRORS_[safe]?safe:"INTERNAL_ERROR");
  }
}
const SAFE_API_ERRORS_={"AUTH_REQUIRED":1,"ACCESS_DENIED":1,"AUTH_ROLE_ASSIGNMENT_REQUIRED":1,"AUTH_ROLE_ASSIGNMENT_CHANGED_RETRY":1,"AUTH_INVALID_PREAUTH":1,"AUTH_TEMPORARILY_UNAVAILABLE":1,"AUTH_TRANSPORT_NOT_ENABLED":1,"AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED":1,"AUTH_CREDENTIAL_CHANGED_RETRY":1,"CREDENTIAL_CHANGE_REQUIRED":1,"CREDENTIAL_ALREADY_PROVISIONED":1,"CREDENTIAL_CONFIGURATION_INVALID":1,"ACCOUNT_CREDENTIAL_RECOVERY_INVALID":1,"VALIDATION_CREDENTIAL_SECRET":1,"USER_NOT_IN_INSTITUTION":1,"VALIDATION_CREDENTIAL_TYPE":1,"AUTH_INVALID_CREDENTIALS":1,"INVALID_REQUEST":1,"ACTION_NOT_SUPPORTED":1,"VALIDATION_TEXT":1,"VALIDATION_IDENTIFIER_TYPE":1,"IDENTIFIER_ALREADY_EXISTS":1,"REGISTRATION_DISABLED":1,"REGISTRATION_RATE_LIMITED":1,"RATE_LIMIT_BUSY":1,"USER_NOT_IN_INSTITUTION":1,"ROLE_NOT_ASSIGNABLE":1,"ROLE_SCOPE_MISMATCH":1,"ROLE_SCOPE_INSTITUTION_MISMATCH":1,"ROLE_SCOPE_NOT_AVAILABLE":1,"DUPLICATE_ROLE_ASSIGNMENT":1,"VALIDATION_ROLE_DATES":1,"USER_NOT_FOUND":1,"ACCOUNT_CREDENTIAL_REQUIRED":1,"ACCOUNT_ROLE_ASSIGNMENT_REQUIRED":1,"INVALID_REVIEW_DECISION":1,"REQUEST_NOT_REVIEWABLE":1,"OPERATION_IN_PROGRESS":1,"MEMBERSHIP_APPROVAL_NEEDS_RECONCILIATION":1,"TENANT_REQUEST_NOT_FOUND":1,"TENANT_REQUEST_NOT_REVIEWABLE":1,"INVALID_TENANT_REVIEW_DECISION":1,"TENANT_NOT_AVAILABLE":1,"ATTENDANCE_CLOSED":1,"CHALLENGE_INVALID":1,"CHALLENGE_REQUIRED":1,"ACTIVE_MEMBERSHIP_REQUIRED":1,"STUDENT_NOT_ELIGIBLE_FOR_SESSION":1,"OUTSIDE_GEOFENCE":1,"LOCATION_UNRELIABLE":1,"CHALLENGE_INVALID":1,"RATE_LIMIT_BUSY":1,"CHALLENGE_REQUIRED":1,"ATTENDANCE_ALREADY_SUBMITTED":1,"ATTENDANCE_ROSTER_INCONSISTENT":1,"ACTIVE_MEMBERSHIP_REQUIRED":1,"SESSION_NOT_FOUND":1,"SESSION_NOT_OPENABLE":1,"ROOM_UNAVAILABLE":1,"STUDENT_RECORD_REQUIRED":1,"STUDENT_NOT_ELIGIBLE_FOR_SESSION":1,"TEACHING_ASSIGNMENT_REQUIRED":1,"RESOURCE_NOT_AVAILABLE":1,"SUBMISSION_WINDOW_CLOSED":1,"VALIDATION_DATE":1,"VALIDATION_SCORE":1,"QUIZ_DEADLINE_PASSED":1,"QUIZ_ATTEMPTS_EXHAUSTED":1,"INVALID_QUIZ_ANSWER":1,"QUIZ_ATTEMPT_ALREADY_ANSWERED":1,"VALIDATION_PUBLICATION_STATUS":1,"VALIDATION_FAILED":1,"LECTURER_NOT_IN_TENANT":1,"LECTURER_MEMBERSHIP_NOT_ACTIVE":1,"LECTURER_MEMBERSHIP_LINK_CONFLICT":1,"LECTURER_MEMBERSHIP_INVALID":1,"LECTURER_NOT_AUTHORIZED":1,"STUDENT_MEMBERSHIP_INVALID":1,"MEMBERSHIP_NOT_FOUND":1,"CLASS_GROUP_NOT_FOUND":1,"CLASS_GROUP_PERIOD_MISMATCH":1,"ACADEMIC_PERIOD_NOT_FOUND":1,"COURSE_NOT_FOUND":1,"OFFERING_NOT_FOUND":1,"ROOM_NOT_FOUND":1,"ROOM_NOT_ACTIVE":1,"SCHEDULE_NOT_FOUND":1,"SESSION_SCHEDULE_MISMATCH":1,"SESSION_ROOM_MISMATCH":1,"SESSION_OFFERING_MISMATCH":1,"DUPLICATE_SESSION_NUMBER":1,"OFFERING_NOT_AVAILABLE":1,"DUPLICATE_TEACHING_ASSIGNMENT":1,"SCHEDULE_CONFLICT":1,"SCHEDULE_TIME_INVALID":1,"SCHEDULE_DATE_INVALID":1,"CALENDAR_SCHEMA_NOT_READY":1,"VALIDATION_PUBLICATION_STATUS":1,"ACADEMIC_FIELD_REQUIRED":1,"INVALID_ACADEMIC_FIELD":1,"ENTITY_NOT_SUPPORTED":1,"SESSION_NOT_FOUND":1,"NOTIFICATION_NOT_AVAILABLE":1,"LECTURER_AFFILIATION_TYPE_INVALID":1,"LECTURER_AFFILIATION_EXISTS":1,"LECTURER_AFFILIATION_NOT_FOUND":1,"LECTURER_AFFILIATION_STATUS_INVALID":1,"LECTURER_AFFILIATION_DATE_INVALID":1,"PROGRAM_STUDY_NOT_AVAILABLE":1,"TENANT_CODE_ALREADY_EXISTS":1,"STAFF_TYPE_INVALID":1,"STAFF_NIDN_INVALID":1,"STAFF_IDENTIFIER_TYPE_INVALID":1,"STAFF_IDENTIFIER_TYPE_INVALID":1,"ORGANIZATION_UNIT_TYPE_INVALID":1,"ORGANIZATION_UNIT_CODE_EXISTS":1,"ORGANIZATION_UNIT_NOT_FOUND":1,"ORGANIZATION_UNIT_STATUS_INVALID":1,"ORGANIZATION_UNIT_HAS_ACTIVE_DEPENDENCIES":1,"ORGANIZATION_PARENT_TYPE_INVALID":1,"ORGANIZATION_PARENT_NOT_ALLOWED":1,"ORGANIZATION_PARENT_REQUIRED":1,"ORGANIZATION_PARENT_INVALID":1,"ORGANIZATION_DATE_INVALID":1,"INTERNAL_ERROR":1};
function apiResponse_(success, data, error) {
  return buildApiResponse_(success, data, error);
}


/** Owner-only, read-only readiness diagnostics routed through the single public RPC entry point. */
function runOperatorReadinessPreview_() {
  const activeEmail = String(Session.getActiveUser().getEmail() || "").trim().toLowerCase();
  const effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
  if (!activeEmail || !effectiveEmail || activeEmail !== effectiveEmail) {
    throw new Error("OPERATOR_ACCESS_REQUIRED");
  }
  return runDigiClassReadinessCheck_();
}
