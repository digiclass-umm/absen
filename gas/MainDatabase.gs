/**
 * DigiClass UMM - Absen | Main Database initializer
 * Schema 1.3.0 (19 sheets). Run initializeMainDatabase_() manually from the Apps Script editor only after the non-production target is verified.
 * Safe retry: stored Spreadsheet ID is reused; mismatched headers are never overwritten.
 */
const MAIN_DATABASE_SCHEMA_VERSION = "1.3.0";
const MAIN_DATABASE_PROPERTY_KEY = "DIGICLASS_MAIN_DATABASE_ID";
const MAIN_DATABASE_NAME = "DIGICLASS UMM - DATABASE UTAMA";
const MAIN_DATABASE_SCHEMA = [
  {
    "name": "Institutions",
    "headers": [
      "institution_id",
      "institution_code",
      "institution_name",
      "official_email",
      "address",
      "timezone",
      "status",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by"
    ]
  },
  {
    "name": "OrganizationalUnits",
    "headers": [
      "unit_id",
      "institution_id",
      "parent_unit_id",
      "unit_type",
      "unit_code",
      "unit_name",
      "description",
      "status",
      "effective_from",
      "effective_until",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by"
    ]
  },
  {
    "name": "Users",
    "headers": [
      "user_id",
      "full_name",
      "preferred_name",
      "primary_email",
      "phone_number",
      "account_status",
      "profile_version",
      "email_verified_at",
      "phone_verified_at",
      "last_profile_update_at",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by"
    ]
  },
  {
    "name": "UserIdentifiers",
    "headers": [
      "identifier_id",
      "user_id",
      "institution_id",
      "identifier_type",
      "identifier_value",
      "normalized_value",
      "is_login_identifier",
      "is_primary",
      "verification_status",
      "verified_at",
      "valid_from",
      "valid_until",
      "status",
      "created_at",
      "updated_at",
      "verified_by"
    ]
  },
  {
    "name": "Credentials",
    "headers": [
      "credential_id",
      "user_id",
      "credential_type",
      "verifier",
      "salt",
      "algorithm",
      "parameters_json",
      "pepper_version",
      "credential_status",
      "must_change_at_next_login",
      "created_at",
      "updated_at",
      "expires_at",
      "revoked_at",
      "created_by"
    ]
  },
  {
    "name": "AccountSecurity",
    "headers": [
      "user_id",
      "failed_attempt_count",
      "first_failed_at",
      "last_failed_at",
      "locked_until",
      "security_status",
      "last_successful_login_at",
      "last_password_change_at",
      "last_security_review_at",
      "updated_at"
    ]
  },
  {
    "name": "RoleCatalog",
    "headers": [
      "role_code",
      "role_name",
      "description",
      "default_scope_type",
      "is_privileged",
      "status",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "RoleAssignments",
    "headers": [
      "assignment_id",
      "user_id",
      "role_code",
      "scope_type",
      "scope_id",
      "institution_id",
      "assignment_status",
      "valid_from",
      "valid_until",
      "granted_by",
      "grant_reason",
      "revoked_at",
      "revoked_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "TenantRequests",
    "headers": [
      "request_id",
      "institution_id",
      "organizational_unit_id",
      "requested_tenant_code",
      "requested_tenant_name",
      "requested_by",
      "request_reason",
      "request_status",
      "reviewed_by",
      "reviewed_at",
      "review_note",
      "approved_at",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "MembershipRequests",
    "headers": [
      "request_id", "tenant_id", "institution_id", "organizational_unit_id",
      "full_name", "student_number", "email", "normalized_identifier",
      "user_id", "membership_id", "student_record_id", "request_status", "reviewed_by", "reviewed_at", "review_note",
      "created_at", "updated_at"
    ]
  },
  {
    "name": "TenantDirectory",
    "headers": [
      "tenant_id",
      "institution_id",
      "organizational_unit_id",
      "request_id",
      "tenant_code",
      "tenant_name",
      "spreadsheet_id",
      "schema_version",
      "tenant_status",
      "provisioning_operation_id",
      "activated_at",
      "suspended_at",
      "last_health_check_at",
      "last_health_status",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by"
    ]
  },
  {
    "name": "TenantOperations",
    "headers": [
      "operation_id",
      "tenant_id",
      "request_id",
      "operation_type",
      "idempotency_key",
      "operation_status",
      "current_step",
      "attempt_count",
      "started_at",
      "completed_at",
      "last_error_code",
      "last_error_summary",
      "correlation_id",
      "created_at",
      "updated_at",
      "initiated_by"
    ]
  },
  {
    "name": "LecturerAffiliations",
    "headers": [
      "affiliation_id",
      "user_id",
      "institution_id",
      "organizational_unit_id",
      "tenant_id",
      "affiliation_type",
      "status",
      "valid_from",
      "valid_until",
      "assigned_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "name": "AuthSessions",
    "headers": [
      "session_id",
      "user_id",
      "session_token_hash",
      "token_version",
      "session_status",
      "issued_at",
      "expires_at",
      "last_seen_at",
      "revoked_at",
      "revoked_reason",
      "device_label",
      "client_context_hash",
      "created_at",
      "assignment_id",
      "role_code",
      "scope_type",
      "scope_id",
      "institution_id",
      "assignment_updated_at",
      "credential_id",
      "credential_updated_at"
    ]
  },
  {
    "name": "SecurityChallenges",
    "headers": [
      "challenge_id",
      "user_id",
      "identifier_id",
      "challenge_type",
      "challenge_hash",
      "challenge_status",
      "expires_at",
      "attempt_count",
      "max_attempts",
      "issued_at",
      "verified_at",
      "consumed_at",
      "revoked_at",
      "created_by",
      "purpose",
      "role_code",
      "assignment_ids_json",
      "selected_assignment_id",
      "credential_id",
      "credential_updated_at",
      "context_fingerprint"
    ]
  },
  {
    "name": "GlobalSettings",
    "headers": [
      "setting_id",
      "setting_key",
      "setting_value",
      "value_type",
      "description",
      "setting_scope",
      "institution_id",
      "is_editable",
      "updated_at",
      "updated_by"
    ]
  },
  {
    "name": "AuditLog",
    "headers": [
      "audit_id",
      "occurred_at",
      "actor_user_id",
      "actor_role_snapshot",
      "action_code",
      "target_type",
      "target_id",
      "outcome",
      "reason_code",
      "correlation_id",
      "source_component",
      "detail_json"
    ]
  },
  {
    "name": "AuthRateEvents",
    "headers": [
      "event_id",
      "event_type",
      "user_id",
      "identifier_fingerprint",
      "source_fingerprint",
      "occurred_at",
      "outcome",
      "policy_code",
      "correlation_id"
    ]
  },
  {
    "name": "SchemaMigrations",
    "headers": [
      "migration_id",
      "schema_name",
      "from_version",
      "to_version",
      "migration_status",
      "started_at",
      "completed_at",
      "checksum",
      "executed_by",
      "result_summary",
      "created_at"
    ]
  }
];

function initializeMainDatabase_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("Database Utama sedang diproses.");
  try {
    const props = PropertiesService.getScriptProperties();
    let id = props.getProperty(MAIN_DATABASE_PROPERTY_KEY);
    const isExistingDatabase = Boolean(id);
    let ss;
    if (id) {
      ss = SpreadsheetApp.openById(id);
    } else {
      ss = SpreadsheetApp.create(MAIN_DATABASE_NAME);
      id = ss.getId();
      props.setProperty(MAIN_DATABASE_PROPERTY_KEY, id);
    }
    if (isExistingDatabase) migrateMainDatabaseAuthBinding_1_2_0_to_1_3_0_(ss);
    const result = ensureSchemaSheets_(ss, MAIN_DATABASE_SCHEMA);
    props.setProperty("DIGICLASS_MAIN_DATABASE_SCHEMA_VERSION", MAIN_DATABASE_SCHEMA_VERSION);
    return {success:true, database:"main", spreadsheetName:ss.getName(),
      spreadsheetId:id, schemaVersion:MAIN_DATABASE_SCHEMA_VERSION,
      sheetCount:result.sheetCount, createdSheets:result.createdSheets};
  } finally {
    lock.releaseLock();
  }
}

/**
 * Non-destructive upgrade from Main Database schema 1.2.0 to 1.3.0.
 * Only appends role/assignment/credential binding columns required by
 * pre-authentication and role-bound sessions. Existing cells are never rewritten.
 * Called only by the operator-controlled initializer while its ScriptLock is held.
 */
function migrateMainDatabaseAuthBinding_1_2_0_to_1_3_0_(spreadsheet) {
  const migrationId = "MAIN_AUTH_BINDING_1_2_0_TO_1_3_0";
  const sessionsLegacy = ["session_id","user_id","session_token_hash","token_version","session_status","issued_at","expires_at","last_seen_at","revoked_at","revoked_reason","device_label","client_context_hash","created_at"];
  const sessionsAdded = ["assignment_id","role_code","scope_type","scope_id","institution_id","assignment_updated_at","credential_id","credential_updated_at"];
  const challengesLegacy = ["challenge_id","user_id","identifier_id","challenge_type","challenge_hash","challenge_status","expires_at","attempt_count","max_attempts","issued_at","verified_at","consumed_at","revoked_at","created_by"];
  const challengesAdded = ["purpose","role_code","assignment_ids_json","selected_assignment_id","credential_id","credential_updated_at","context_fingerprint"];
  const expectedNames = MAIN_DATABASE_SCHEMA.map(function(def){return def.name;});
  const actualNames = spreadsheet.getSheets().map(function(sheet){return sheet.getName();});
  if (actualNames.length !== expectedNames.length ||
      expectedNames.some(function(name){return actualNames.indexOf(name)<0;}) ||
      actualNames.some(function(name){return expectedNames.indexOf(name)<0;})) {
    throw new Error("MAIN_SCHEMA_MIGRATION_REQUIRES_EXACT_1_2_0_BASELINE");
  }
  const targets = [
    {name:"AuthSessions",legacy:sessionsLegacy,added:sessionsAdded},
    {name:"SecurityChallenges",legacy:challengesLegacy,added:challengesAdded}
  ];
  targets.forEach(function(target){
    const sheet = spreadsheet.getSheetByName(target.name);
    if (!sheet || sheet.getLastRow() < 1) throw new Error("MAIN_SCHEMA_MIGRATION_HEADER_MISSING:" + target.name);
    const lastColumn = sheet.getLastColumn();
    const actual = sheet.getRange(1,1,1,lastColumn).getDisplayValues()[0];
    if (actual.join("|") !== target.legacy.concat(target.added).join("|") &&
        (actual.join("|") !== target.legacy.join("|") || lastColumn !== target.legacy.length)) {
      throw new Error("MAIN_SCHEMA_MIGRATION_HEADER_DRIFT:" + target.name);
    }
  });
  MAIN_DATABASE_SCHEMA.forEach(function(def){
    if (def.name === "AuthSessions" || def.name === "SecurityChallenges") return;
    const sheet = spreadsheet.getSheetByName(def.name);
    if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() !== def.headers.length) {
      throw new Error("MAIN_SCHEMA_MIGRATION_UNEXPECTED_SHEET:" + def.name);
    }
    const actual = sheet.getRange(1,1,1,def.headers.length).getDisplayValues()[0];
    if (actual.join("|") !== def.headers.join("|")) throw new Error("MAIN_SCHEMA_MIGRATION_HEADER_DRIFT:" + def.name);
  });
  targets.forEach(function(target){
    const sheet = spreadsheet.getSheetByName(target.name);
    if (sheet.getLastColumn() === target.legacy.length) {
      const startColumn = target.legacy.length + 1;
      sheet.getRange(1,startColumn,1,target.added.length).setValues([target.added]);
      sheet.getRange(1,startColumn,1,target.added.length).setFontWeight("bold")
        .setBackground("#17365D").setFontColor("#FFFFFF").setWrap(true);
    }
  });
  const validation = validateSchemaSheets_(spreadsheet, MAIN_DATABASE_SCHEMA);
  if (!validation.valid) throw new Error("MAIN_SCHEMA_MIGRATION_VALIDATION_FAILED:" + validation.errors.join(";"));
  const migrationSheet = spreadsheet.getSheetByName("SchemaMigrations");
  const migrationRows = migrationSheet.getLastRow() > 1
    ? migrationSheet.getRange(2,1,migrationSheet.getLastRow()-1,11).getDisplayValues() : [];
  const completed = migrationRows.some(function(row){return row[0] === migrationId && row[4] === "completed";});
  if (!completed) {
    const now = new Date().toISOString();
    migrationSheet.appendRow([migrationId,"MainDatabase","1.2.0","1.3.0","completed",now,now,
      "append-only-auth-binding-columns-v1","operator_initializer",
      "AuthSessions and SecurityChallenges extended; existing cells preserved.",now]);
  }
  return {success:true,migrationId:migrationId,fromVersion:"1.2.0",toVersion:"1.3.0"};
}

function getMainDatabase_() {
  const id = PropertiesService.getScriptProperties().getProperty(MAIN_DATABASE_PROPERTY_KEY);
  if (!id) throw new Error("Database Utama belum diinisialisasi.");
  return SpreadsheetApp.openById(id);
}

/**
 * Shared non-destructive sheet initializer. Existing content is never cleared.
 * If headers differ, stop and require manual review.
 */
function ensureSchemaSheets_(spreadsheet, schema) {
  const createdSheets = [];
  schema.forEach(function(def, index) {
    let sheet = spreadsheet.getSheetByName(def.name);
    if (!sheet && index === 0 && spreadsheet.getSheets().length === 1) {
      const first = spreadsheet.getSheets()[0];
      if (first.getLastRow() === 0 && first.getLastColumn() === 0) {
        first.setName(def.name);
        sheet = first;
      }
    }
    if (!sheet) {
      sheet = spreadsheet.insertSheet(def.name);
      createdSheets.push(def.name);
    }
    const expected = def.headers;
    if (sheet.getLastRow() === 0 && sheet.getLastColumn() === 0) {
      sheet.getRange(1,1,1,expected.length).setValues([expected]);
      sheet.getRange(1,1,1,expected.length).setFontWeight("bold")
        .setBackground("#17365D").setFontColor("#FFFFFF").setWrap(true);
      sheet.setFrozenRows(1);
      sheet.setRowHeight(1,32);
    } else {
      if (sheet.getLastColumn() !== expected.length) {
        throw new Error("Jumlah kolom tidak sesuai pada sheet " + def.name + ". Tidak ada data ditimpa.");
      }
      const actual = sheet.getRange(1,1,1,expected.length).getDisplayValues()[0];
      if (actual.join("|") !== expected.join("|")) {
        throw new Error("Header tidak sesuai pada sheet " + def.name + ". Tidak ada data ditimpa.");
      }
    }
  });
  const validation = validateSchemaSheets_(spreadsheet, schema);
  if (!validation.valid) {
    throw new Error("Validasi skema gagal: " + validation.errors.join("; "));
  }
  return {sheetCount:validation.sheetCount, createdSheets:createdSheets};
}

/**
 * Read-only schema validator shared by Database Utama and Database Kelas.
 * It checks exact sheet names, header order, and duplicate schema definitions.
 */
function validateSchemaSheets_(spreadsheet, schema) {
  const errors = [];
  const preservedLegacyNames = [
    "Institusi", "Jurusan", "DosenUtama", "PenggunaUtama",
    "RegistrasiKelas", "DirektoriDatabase", "PengaturanUtama", "LogUtama"
  ];
  const expectedNames = schema.map(function(def) { return def.name; });
  const actualNames = spreadsheet.getSheets().map(function(sheet) { return sheet.getName(); });
  const preservedLegacySheets = actualNames.filter(function(name) {
    return preservedLegacyNames.indexOf(name) >= 0;
  });

  if (new Set(expectedNames).size !== expectedNames.length) {
    errors.push("Definisi skema memiliki nama sheet duplikat.");
  }
  expectedNames.forEach(function(name) {
    if (actualNames.indexOf(name) < 0) errors.push("Sheet tidak ditemukan: " + name);
  });
  actualNames.forEach(function(name) {
    if (expectedNames.indexOf(name) < 0 && preservedLegacyNames.indexOf(name) < 0) {
      errors.push("Sheet di luar skema dan daftar arsip: " + name);
    }
  });
  schema.forEach(function(def) {
    const sheet = spreadsheet.getSheetByName(def.name);
    if (!sheet) return;
    if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
      errors.push("Header kosong: " + def.name);
      return;
    }
    if (sheet.getLastColumn() !== def.headers.length) {
      errors.push("Jumlah kolom tidak sesuai: " + def.name);
      return;
    }
    const actual = sheet.getRange(1, 1, 1, def.headers.length).getDisplayValues()[0];
    if (actual.join("|") !== def.headers.join("|")) {
      errors.push("Urutan/nama header tidak sesuai: " + def.name);
    }
  });
  return {
    valid: errors.length === 0,
    sheetCount: expectedNames.length,
    totalSheetCount: actualNames.length,
    preservedLegacySheets: preservedLegacySheets,
    errors: errors
  };
}

function validateMainDatabaseSchema_() {
  const spreadsheet = getMainDatabase_();
  return validateSchemaSheets_(spreadsheet, MAIN_DATABASE_SCHEMA);
}
