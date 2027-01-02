/**
 * DIGICLASS — isolated non-production Database Utama bootstrap.
 *
 * This file creates a NEW Spreadsheet for synthetic preview/integration tests.
 * It never reads or writes DIGICLASS_MAIN_DATABASE_ID and never changes the
 * production database property. Run manually from the Apps Script editor only.
 *
 * Required confirmation argument:
 *   createNonProductionMainDatabase_("CREATE_NONPRODUCTION_DIGICLASS_DATABASE")
 *
 * No credentials, PINs, verifiers, salts, peppers, or sessions are seeded.
 */
const NONPROD_MAIN_DATABASE_PROPERTY_KEY_ = "DIGICLASS_NONPROD_MAIN_DATABASE_ID";
const NONPROD_MAIN_DATABASE_NAME_ = "DIGICLASS UMM - DATABASE UTAMA [NON-PRODUCTION]";
const NONPROD_MAIN_DATABASE_CONFIRMATION_ = "CREATE_NONPRODUCTION_DIGICLASS_DATABASE";
const NONPROD_BOOTSTRAP_ENABLE_PROPERTY_ = "DIGICLASS_NONPRODUCTION_BOOTSTRAP_ENABLED";

/** Select this explicit operator entry point from the Apps Script Run menu. */
function runNonProductionMainDatabaseBootstrap() {
  const enabled = PropertiesService.getScriptProperties()
    .getProperty(NONPROD_BOOTSTRAP_ENABLE_PROPERTY_);
  if (enabled !== "YES_CREATE_ISOLATED_TEST_DATABASE") {
    throw new Error("NONPROD_BOOTSTRAP_DISABLED: set Script Property " +
      NONPROD_BOOTSTRAP_ENABLE_PROPERTY_ + " to YES_CREATE_ISOLATED_TEST_DATABASE first.");
  }
  return createNonProductionMainDatabase_(NONPROD_MAIN_DATABASE_CONFIRMATION_);
}

function createNonProductionMainDatabase_(confirmation) {
  if (String(confirmation || "") !== NONPROD_MAIN_DATABASE_CONFIRMATION_) {
    throw new Error("NONPROD_BOOTSTRAP_CONFIRMATION_REQUIRED");
  }
  if (typeof MAIN_DATABASE_SCHEMA === "undefined" ||
      MAIN_DATABASE_SCHEMA_VERSION !== "1.3.0") {
    throw new Error("NONPROD_MAIN_SCHEMA_NOT_AVAILABLE_OR_VERSION_MISMATCH");
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("NONPROD_DATABASE_BOOTSTRAP_BUSY");
  let createdSpreadsheetId = "";
  try {
    const props = PropertiesService.getScriptProperties();
    const productionId = String(props.getProperty(MAIN_DATABASE_PROPERTY_KEY) || "");
    const existingTestId = String(props.getProperty(NONPROD_MAIN_DATABASE_PROPERTY_KEY_) || "");

    if (existingTestId) {
      if (existingTestId === productionId) {
        throw new Error("NONPROD_DATABASE_ID_MUST_DIFFER_FROM_PRODUCTION");
      }
      const existing = SpreadsheetApp.openById(existingTestId);
      if (existing.getName() !== NONPROD_MAIN_DATABASE_NAME_) {
        throw new Error("NONPROD_DATABASE_NAME_MISMATCH");
      }
      const validation = validateSchemaSheets_(existing, MAIN_DATABASE_SCHEMA);
      if (!validation.valid || validation.sheetCount !== 19) {
        throw new Error("NONPROD_DATABASE_SCHEMA_INVALID:" + validation.errors.join(";"));
      }
      return {
        success:true, created:false, database:"main_nonproduction",
        spreadsheetName:existing.getName(), spreadsheetId:existingTestId,
        schemaVersion:MAIN_DATABASE_SCHEMA_VERSION, sheetCount:validation.sheetCount,
        seeded:false, message:"Existing non-production database validated; no rows changed."
      };
    }

    const ss = SpreadsheetApp.create(NONPROD_MAIN_DATABASE_NAME_);
    createdSpreadsheetId = ss.getId();
    if (createdSpreadsheetId === productionId) {
      throw new Error("NONPROD_DATABASE_ID_MUST_DIFFER_FROM_PRODUCTION");
    }

    const schemaResult = ensureSchemaSheets_(ss, MAIN_DATABASE_SCHEMA);
    if (schemaResult.sheetCount !== 19) {
      throw new Error("NONPROD_DATABASE_EXPECTED_19_SHEETS");
    }
    seedNonProductionMainDatabaseDemoData_(ss);

    const validation = validateSchemaSheets_(ss, MAIN_DATABASE_SCHEMA);
    if (!validation.valid || validation.sheetCount !== 19) {
      throw new Error("NONPROD_DATABASE_FINAL_VALIDATION_FAILED:" + validation.errors.join(";"));
    }

    // Dedicated property only; the production property remains untouched.
    props.setProperty(NONPROD_MAIN_DATABASE_PROPERTY_KEY_, createdSpreadsheetId);
    return {
      success:true, created:true, database:"main_nonproduction",
      spreadsheetName:ss.getName(), spreadsheetId:createdSpreadsheetId,
      schemaVersion:MAIN_DATABASE_SCHEMA_VERSION, sheetCount:validation.sheetCount,
      seeded:true, seededUsers:6, seededAssignments:6, credentialsCreated:0,
      message:"Synthetic demo records created. Production database property was not changed."
    };
  } catch (error) {
    // Only trash the file created by this invocation, never a pre-existing file.
    if (createdSpreadsheetId) {
      try { DriveApp.getFileById(createdSpreadsheetId).setTrashed(true); } catch (_cleanupError) {}
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}

/** Open only the explicitly registered non-production database; no fallback. */
function getNonProductionMainDatabase_() {
  const props = PropertiesService.getScriptProperties();
  const testId = String(props.getProperty(NONPROD_MAIN_DATABASE_PROPERTY_KEY_) || "");
  const productionId = String(props.getProperty(MAIN_DATABASE_PROPERTY_KEY) || "");
  if (!testId) throw new Error("NONPROD_MAIN_DATABASE_NOT_INITIALIZED");
  if (testId === productionId) throw new Error("NONPROD_DATABASE_ID_MUST_DIFFER_FROM_PRODUCTION");
  const ss = SpreadsheetApp.openById(testId);
  if (ss.getName() !== NONPROD_MAIN_DATABASE_NAME_) throw new Error("NONPROD_DATABASE_NAME_MISMATCH");
  const validation = validateSchemaSheets_(ss, MAIN_DATABASE_SCHEMA);
  if (!validation.valid || validation.sheetCount !== 19) {
    throw new Error("NONPROD_DATABASE_SCHEMA_INVALID:" + validation.errors.join(";"));
  }
  return ss;
}

function seedNonProductionMainDatabaseDemoData_(spreadsheet) {
  const now = new Date().toISOString();
  const institutionId = "DEMO-INST-001";
  const facultyId = "DEMO-FACULTY-001";
  const departmentId = "DEMO-DEPARTMENT-001";
  const tenantId = "DEMO-TENANT-001";
  const systemActor = "SYSTEM_NONPRODUCTION";

  const users = [
    {user_id:"DEMO-USER-001",full_name:"Admin Utama Demo",primary_email:"admin.utama@example.invalid"},
    {user_id:"DEMO-USER-002",full_name:"Admin Kelas Demo",primary_email:"admin.kelas@example.invalid"},
    {user_id:"DEMO-USER-003",full_name:"Dosen Demo",primary_email:"dosen@example.invalid"},
    {user_id:"DEMO-USER-004",full_name:"Dekan Demo",primary_email:"dekan@example.invalid"},
    {user_id:"DEMO-USER-005",full_name:"Rektor Demo",primary_email:"rektor@example.invalid"},
    {user_id:"DEMO-USER-006",full_name:"Mahasiswa Demo",primary_email:"mahasiswa@example.invalid"}
  ];

  const roles = [
    ["SUPER_ADMIN","Admin Utama","Kewenangan pengelolaan institusi","institution",true],
    ["CLASS_ADMIN","Admin Kelas","Pengelolaan tenant kelas","tenant",true],
    ["LECTURER","Dosen","Pengelolaan pembelajaran sesuai penugasan","tenant",false],
    ["STUDENT","Mahasiswa","Akses akademik sesuai keanggotaan","tenant",false],
    ["RECTORATE","Rektorat","Pengawasan tingkat institusi","institution",false],
    ["DEAN","Dekan","Pengawasan tingkat fakultas","faculty",false]
  ];

  const assignments = [
    {assignment_id:"DEMO-ASG-001",user_id:"DEMO-USER-001",role_code:"SUPER_ADMIN",scope_type:"institution",scope_id:institutionId},
    {assignment_id:"DEMO-ASG-002",user_id:"DEMO-USER-002",role_code:"CLASS_ADMIN",scope_type:"tenant",scope_id:tenantId},
    {assignment_id:"DEMO-ASG-003",user_id:"DEMO-USER-003",role_code:"LECTURER",scope_type:"tenant",scope_id:tenantId},
    {assignment_id:"DEMO-ASG-004",user_id:"DEMO-USER-004",role_code:"DEAN",scope_type:"faculty",scope_id:facultyId},
    {assignment_id:"DEMO-ASG-005",user_id:"DEMO-USER-005",role_code:"RECTORATE",scope_type:"institution",scope_id:institutionId},
    {assignment_id:"DEMO-ASG-006",user_id:"DEMO-USER-006",role_code:"STUDENT",scope_type:"tenant",scope_id:tenantId}
  ];

  const rows = {
    Institutions: [{
      institution_id:institutionId,institution_code:"UMMALUKU-DEMO",
      institution_name:"Universitas Muhammadiyah Maluku (Demo)",
      official_email:"demo@example.invalid",address:"Data sintetis untuk pengujian",
      timezone:"Asia/Jayapura",status:"active",created_at:now,updated_at:now,
      created_by:systemActor,updated_by:systemActor
    }],
    OrganizationalUnits: [
      {unit_id:facultyId,institution_id:institutionId,parent_unit_id:"",unit_type:"faculty",
        unit_code:"DEMO-FAC",unit_name:"Fakultas Demo",description:"Unit sintetis",
        status:"active",effective_from:"2026-01-01",effective_until:"",created_at:now,
        updated_at:now,created_by:systemActor,updated_by:systemActor},
      {unit_id:departmentId,institution_id:institutionId,parent_unit_id:facultyId,unit_type:"department",
        unit_code:"DEMO-DEPT",unit_name:"Program Studi Bisnis Digital (Demo)",description:"Unit sintetis",
        status:"active",effective_from:"2026-01-01",effective_until:"",created_at:now,
        updated_at:now,created_by:systemActor,updated_by:systemActor}
    ],
    Users: users.map(function(user) {
      return {user_id:user.user_id,full_name:user.full_name,preferred_name:"",
        primary_email:user.primary_email,phone_number:"",account_status:"active",
        profile_version:1,email_verified_at:"",phone_verified_at:"",last_profile_update_at:now,
        created_at:now,updated_at:now,created_by:systemActor,updated_by:systemActor};
    }),
    UserIdentifiers: [
      {identifier_id:"DEMO-ID-001",user_id:"DEMO-USER-001",institution_id:institutionId,identifier_type:"USERNAME",identifier_value:"admin.utama.demo",normalized_value:"admin.utama.demo",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor},
      {identifier_id:"DEMO-ID-002",user_id:"DEMO-USER-002",institution_id:institutionId,identifier_type:"USERNAME",identifier_value:"admin.kelas.demo",normalized_value:"admin.kelas.demo",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor},
      {identifier_id:"DEMO-ID-003",user_id:"DEMO-USER-003",institution_id:institutionId,identifier_type:"NIDN",identifier_value:"DEMO-NIDN-0003",normalized_value:"demo-nidn-0003",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor},
      {identifier_id:"DEMO-ID-004",user_id:"DEMO-USER-004",institution_id:institutionId,identifier_type:"USERNAME",identifier_value:"dekan.demo",normalized_value:"dekan.demo",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor},
      {identifier_id:"DEMO-ID-005",user_id:"DEMO-USER-005",institution_id:institutionId,identifier_type:"USERNAME",identifier_value:"rektor.demo",normalized_value:"rektor.demo",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor},
      {identifier_id:"DEMO-ID-006",user_id:"DEMO-USER-006",institution_id:institutionId,identifier_type:"NIM",identifier_value:"DEMO-NIM-0006",normalized_value:"demo-nim-0006",is_login_identifier:true,is_primary:true,verification_status:"verified",verified_at:now,valid_from:"2026-01-01",valid_until:"",status:"active",created_at:now,updated_at:now,verified_by:systemActor}
    ],
    RoleCatalog: roles.map(function(role) {
      return {role_code:role[0],role_name:role[1],description:role[2],
        default_scope_type:role[3],is_privileged:role[4],status:"active",
        created_at:now,updated_at:now};
    }),
    RoleAssignments: assignments.map(function(item) {
      return {assignment_id:item.assignment_id,user_id:item.user_id,role_code:item.role_code,
        scope_type:item.scope_type,scope_id:item.scope_id,institution_id:institutionId,
        assignment_status:"active",valid_from:now,valid_until:"",granted_by:systemActor,
        grant_reason:"Synthetic non-production preview fixture",revoked_at:"",revoked_by:"",
        created_at:now,updated_at:now};
    }),
    TenantDirectory: [{
      tenant_id:tenantId,institution_id:institutionId,organizational_unit_id:departmentId,
      request_id:"",tenant_code:"UMMALUKU-DEMO",tenant_name:"Tenant Demo",
      spreadsheet_id:"",schema_version:"1.4.0",tenant_status:"active",
      provisioning_operation_id:"",activated_at:now,suspended_at:"",
      last_health_check_at:now,last_health_status:"healthy",created_at:now,
      updated_at:now,created_by:systemActor,updated_by:systemActor
    }]
  };

  Object.keys(rows).forEach(function(sheetName) {
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) throw new Error("NONPROD_SEED_SHEET_MISSING:" + sheetName);
    const headers = MAIN_DATABASE_SCHEMA.filter(function(def){return def.name === sheetName;})[0].headers;
    const existingKeys = new Set();
    if (sheet.getLastRow() > 1) {
      const keyColumn = headers.indexOf(headers[0]) + 1;
      sheet.getRange(2,keyColumn,sheet.getLastRow()-1,1).getDisplayValues().forEach(function(row) {
        if (row[0]) existingKeys.add(String(row[0]));
      });
    }
    rows[sheetName].forEach(function(record) {
      const key = String(record[headers[0]] || "");
      if (!key) throw new Error("NONPROD_SEED_PRIMARY_KEY_MISSING:" + sheetName);
      if (existingKeys.has(key)) return;
      sheet.appendRow(headers.map(function(header) {
        return record[header] === undefined ? "" : record[header];
      }));
      existingKeys.add(key);
    });
  });

  // Explicitly leave all credential/session/security-event sheets empty.
  ["Credentials","AccountSecurity","AuthSessions","SecurityChallenges","AuthRateEvents"]
    .forEach(function(name) {
      const sheet = spreadsheet.getSheetByName(name);
      if (sheet && sheet.getLastRow() > 1) throw new Error("NONPROD_SENSITIVE_SHEET_MUST_START_EMPTY:" + name);
    });
}
