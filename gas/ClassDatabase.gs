/**
 * DigiClass UMM - Absen | Class Database schema
 * Schema 1.4.0 (30 sheets).
 * Tenant Spreadsheet IDs must be resolved by trusted server-side provisioning,
 * never accepted from browser input.
 */
const CLASS_DATABASE_SCHEMA_VERSION = "1.4.0";
const CLASS_DATABASE_SCHEMA = [
  {
    "name": "TenantMetadata",
    "headers": [
      "metadata_id",
      "tenant_id",
      "tenant_code",
      "tenant_name",
      "institution_id",
      "organizational_unit_id",
      "schema_version",
      "tenant_status",
      "created_at",
      "updated_at",
      "last_validated_at"
    ]
  },
  {
    "name": "Memberships",
    "headers": [
      "membership_id",
      "tenant_id",
      "user_id",
      "membership_type",
      "membership_status",
      "joined_at",
      "ended_at",
      "source_request_id",
      "profile_version",
      "created_at",
      "updated_at",
      "approved_by",
      "approved_at"
    ]
  },
  {
    "name": "AcademicPeriods",
    "headers": [
      "period_id",
      "period_code",
      "period_name",
      "academic_year",
      "semester_type",
      "start_date",
      "end_date",
      "registration_start",
      "registration_end",
      "period_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "ClassGroups",
    "headers": [
      "class_group_id",
      "period_id",
      "group_code",
      "group_name",
      "study_level",
      "capacity",
      "homeroom_lecturer_user_id",
      "group_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "Students",
    "headers": [
      "student_record_id",
      "user_id",
      "membership_id",
      "student_number",
      "class_group_id",
      "enrollment_status",
      "enrollment_date",
      "graduation_date",
      "academic_notes",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "Lecturers",
    "headers": [
      "lecturer_record_id",
      "user_id",
      "membership_id",
      "lecturer_code",
      "home_unit_id",
      "lecturer_status",
      "profile_version",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "Courses",
    "headers": [
      "course_id",
      "course_code",
      "course_name",
      "credits",
      "course_description",
      "course_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "CourseOfferings",
    "headers": [
      "offering_id",
      "course_id",
      "period_id",
      "class_group_id",
      "offering_code",
      "offering_name",
      "planned_meetings",
      "offering_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "TeachingAssignments",
    "headers": [
      "teaching_assignment_id",
      "offering_id",
      "lecturer_user_id",
      "lecturer_record_id",
      "teaching_role",
      "assignment_status",
      "valid_from",
      "valid_until",
      "assigned_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "Rooms",
    "headers": [
      "room_id",
      "room_code",
      "room_name",
      "room_type",
      "building_name",
      "address_text",
      "latitude",
      "longitude",
      "geofence_radius_m",
      "location_accuracy_limit_m",
      "meeting_url",
      "room_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "ClassSchedules",
    "headers": [
      "schedule_id",
      "offering_id",
      "room_id",
      "day_of_week",
      "start_time_local",
      "end_time_local",
      "effective_from",
      "effective_until",
      "timezone",
      "schedule_status",
      "created_at",
      "updated_at",
      "created_by"
    ]
  },
  {
    "name": "ClassSessions",
    "headers": [
      "session_id",
      "offering_id",
      "schedule_id",
      "room_id",
      "session_number",
      "session_title",
      "planned_start_at",
      "actual_start_at",
      "actual_end_at",
      "session_status",
      "attendance_open_at",
      "attendance_close_at",
      "opened_by",
      "closed_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "AttendanceChallenges",
    "headers": [
      "challenge_id",
      "session_id",
      "student_user_id",
      "challenge_hash",
      "challenge_status",
      "issued_at",
      "expires_at",
      "max_uses",
      "use_count",
      "issued_by",
      "created_at"
    ]
  },
  {
    "name": "AttendanceRecords",
    "headers": [
      "attendance_id",
      "session_id",
      "student_user_id",
      "student_record_id",
      "membership_id",
      "attendance_status",
      "submitted_at",
      "validated_at",
      "validation_method",
      "challenge_id",
      "latitude",
      "longitude",
      "location_accuracy_m",
      "distance_from_room_m",
      "location_validation",
      "device_time_at_submission",
      "server_decision_code",
      "correction_reason",
      "corrected_by",
      "corrected_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "LearningMaterials",
    "headers": [
      "material_id",
      "offering_id",
      "session_id",
      "title",
      "description",
      "material_type",
      "resource_uri",
      "version_number",
      "publication_status",
      "published_at",
      "created_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "Assignments",
    "headers": [
      "assignment_id",
      "offering_id",
      "session_id",
      "title",
      "instructions",
      "attachment_uri",
      "available_from",
      "due_at",
      "late_submission_allowed",
      "max_score",
      "assignment_status",
      "created_by",
      "published_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "AssignmentSubmissions",
    "headers": [
      "submission_id",
      "assignment_id",
      "student_user_id",
      "student_record_id",
      "submission_version",
      "submission_text",
      "attachment_uri",
      "submitted_at",
      "submission_status",
      "score",
      "feedback",
      "graded_by",
      "graded_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "Quizzes",
    "headers": [
      "quiz_id",
      "offering_id",
      "title",
      "instructions",
      "version_number",
      "available_from",
      "available_until",
      "duration_minutes",
      "max_attempts",
      "shuffle_questions",
      "shuffle_options",
      "result_release_policy",
      "max_score",
      "quiz_status",
      "created_by",
      "published_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "QuizQuestions",
    "headers": [
      "question_id",
      "quiz_id",
      "question_version",
      "sequence_number",
      "question_type",
      "question_text",
      "options_json",
      "answer_key_json",
      "points",
      "is_required",
      "explanation",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "QuizAttempts",
    "headers": [
      "attempt_id",
      "quiz_id",
      "student_user_id",
      "attempt_number",
      "quiz_version",
      "attempt_status",
      "started_at",
      "deadline_at",
      "submitted_at",
      "auto_score",
      "final_score",
      "graded_by",
      "graded_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "QuizAnswers",
    "headers": [
      "answer_id",
      "attempt_id",
      "question_id",
      "answer_payload",
      "awarded_points",
      "is_correct",
      "feedback",
      "answered_at",
      "evaluated_at",
      "evaluated_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "Announcements",
    "headers": [
      "announcement_id",
      "title",
      "body",
      "target_type",
      "target_id",
      "publication_status",
      "published_at",
      "expires_at",
      "created_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "ClassNotes",
    "headers": [
      "note_id",
      "session_id",
      "offering_id",
      "note_type",
      "note_content",
      "visibility",
      "created_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "TenantSettings",
    "headers": [
      "setting_id",
      "setting_key",
      "setting_value",
      "value_type",
      "description",
      "is_editable",
      "updated_at",
      "updated_by"
    ]
  },
  {
    "name": "TenantAuditLog",
    "headers": [
      "audit_id",
      "occurred_at",
      "actor_user_id",
      "actor_role_snapshot",
      "action_code",
      "entity_type",
      "entity_id",
      "outcome",
      "reason_code",
      "correlation_id",
      "source_component",
      "detail_json"
    ]
  },
  {
    "name": "TenantSchemaMigrations",
    "headers": [
      "migration_id",
      "schema_name",
      "tenant_id",
      "from_version",
      "to_version",
      "migration_status",
      "checksum",
      "started_at",
      "completed_at",
      "executed_by",
      "result_summary",
      "created_at"
    ]
  },
  {"name":"AcademicEvents","headers":["event_id","title","description","event_type","start_date","end_date","all_day","start_time_local","end_time_local","target_type","target_id","publication_status","created_by","created_at","updated_at"]},
  {"name":"AcademicHolidays","headers":["holiday_id","name","description","start_date","end_date","holiday_type","applies_to","publication_status","created_by","created_at","updated_at"]},
  {"name":"AcademicEventReminders","headers":["reminder_id","record_type","record_id","user_id","reminder_date","sent_at","delivery_status"]},
  {"name":"Notifications","headers":["notification_id","user_id","notification_type","title","message","entity_type","entity_id","created_at","read_at","expires_at"]}
];

/**
 * Internal only: initialize a Spreadsheet selected by the trusted provisioning
 * service. This function does not create, approve, or activate a tenant.
 */
function initializeClassDatabaseForProvisioning_(spreadsheetId, tenant) {
  if (typeof spreadsheetId !== "string" || !spreadsheetId.trim()) {
    throw new Error("Spreadsheet ID tenant tidak valid.");
  }
  if (!tenant || !tenant.tenant_id || !tenant.institution_id || !tenant.organizational_unit_id) {
    throw new Error("Metadata tenant tidak lengkap.");
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("Provisioning Database Kelas sedang diproses.");
  try {
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const result = ensureSchemaSheets_(ss, CLASS_DATABASE_SCHEMA);
    const sheet = ss.getSheetByName("TenantMetadata");
    const row = [
      "META-" + tenant.tenant_id, tenant.tenant_id, tenant.tenant_code || "",
      tenant.tenant_name || "", tenant.institution_id, tenant.organizational_unit_id,
      CLASS_DATABASE_SCHEMA_VERSION, "provisioning", new Date().toISOString(),
      new Date().toISOString(), ""
    ];
    if (sheet.getLastRow() < 2) {
      sheet.getRange(2,1,1,row.length).setValues([row]);
    } else {
      if (sheet.getLastRow() > 2) {
        throw new Error("TenantMetadata memiliki lebih dari satu baris data; perlu rekonsiliasi manual.");
      }
      const current = sheet.getRange(2,1,1,row.length).getValues()[0];
      // Compare immutable tenant identity/schema fields. Never overwrite an
      // existing status or timestamps during a retry.
      for (let i = 0; i <= 6; i++) {
        if (String(current[i]) !== String(row[i])) {
          throw new Error("TenantMetadata tidak cocok pada kolom " + (i + 1) + "; proses dihentikan tanpa menimpa data.");
        }
      }
      if (String(current[7]) !== "provisioning" && String(current[7]) !== "active") {
        throw new Error("Status TenantMetadata tidak valid untuk provisioning ulang.");
      }
    }
    const schemaCheck = validateSchemaSheets_(ss, CLASS_DATABASE_SCHEMA);
    if (!schemaCheck.valid) {
      throw new Error("Validasi Database Kelas gagal: " + schemaCheck.errors.join("; "));
    }
    return {success:true, database:"class", spreadsheetName:ss.getName(),
      tenantId:tenant.tenant_id, schemaVersion:CLASS_DATABASE_SCHEMA_VERSION,
      sheetCount:result.sheetCount, createdSheets:result.createdSheets};
  } finally {
    lock.releaseLock();
  }
}

/** Resolve active tenant database from central TenantDirectory only. */
function getClassDatabaseForTenant_(tenantId) {
  if (!tenantId) throw new Error("Tenant ID wajib diisi.");
  const mainId = PropertiesService.getScriptProperties().getProperty(MAIN_DATABASE_PROPERTY_KEY);
  if (!mainId) throw new Error("Database Utama belum diinisialisasi.");
  const main = SpreadsheetApp.openById(mainId);
  const directory = main.getSheetByName("TenantDirectory");
  if (!directory) throw new Error("TenantDirectory tidak ditemukan.");
  const values = directory.getDataRange().getValues();
  const headers = values.shift();
  const idCol = headers.indexOf("tenant_id");
  const fileCol = headers.indexOf("spreadsheet_id");
  const statusCol = headers.indexOf("tenant_status");
  if ([idCol,fileCol,statusCol].some(i=>i<0)) throw new Error("Header TenantDirectory tidak valid.");
  const rows = values.filter(r=>String(r[idCol])===String(tenantId));
  if (rows.length!==1) throw new Error("Tenant tidak ditemukan atau duplikat.");
  if (rows[0][statusCol]!=="active") throw new Error("Tenant tidak aktif.");
  if (!rows[0][fileCol]) throw new Error("Spreadsheet tenant belum terdaftar.");
  return SpreadsheetApp.openById(String(rows[0][fileCol]));
}

/** Read-only schema validator for an already active tenant database. */
function validateClassDatabaseSchemaForTenant_(tenantId) {
  const spreadsheet = getClassDatabaseForTenant_(tenantId);
  return validateSchemaSheets_(spreadsheet, CLASS_DATABASE_SCHEMA);
}
