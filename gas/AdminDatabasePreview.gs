/**
 * Read-only operator view of the permanent Main Database.
 * This endpoint exposes aggregate metadata only; no identifiers, credentials,
 * session tokens, secrets, or spreadsheet IDs are returned to the browser.
 */
function runOperatorAdminDatabasePreview_() {
  const activeEmail = String(Session.getActiveUser().getEmail() || "").trim().toLowerCase();
  const effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
  if (!activeEmail || !effectiveEmail || activeEmail !== effectiveEmail) {
    throw new Error("OPERATOR_ACCESS_REQUIRED");
  }

  const spreadsheet = getMainDatabase_();
  const validation = validateSchemaSheets_(spreadsheet, MAIN_DATABASE_SCHEMA);
  if (!validation.valid || validation.sheetCount !== 19) {
    throw new Error("MAIN_DATABASE_SCHEMA_INVALID");
  }

  function rows_(sheetName) {
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
    const headers = values.shift();
    return values.filter(function(row) {
      return row.some(function(value) { return String(value || "").trim() !== ""; });
    }).map(function(row) {
      const record = {};
      headers.forEach(function(header, index) { record[header] = row[index]; });
      return record;
    });
  }

  const institutions = rows_("Institutions");
  const users = rows_("Users");
  const assignments = rows_("RoleAssignments");
  const tenants = rows_("TenantDirectory");
  const adminUserId = String(PropertiesService.getScriptProperties()
    .getProperty("DIGICLASS_SUPER_ADMIN_USER_ID") || "");
  const admin = adminUserId ? users.find(function(user) {
    return user.user_id === adminUserId;
  }) : null;
  const adminAssignments = adminUserId ? assignments.filter(function(item) {
    return item.user_id === adminUserId &&
      item.role_code === "SUPER_ADMIN" &&
      item.assignment_status === "active";
  }) : [];

  return {
    diagnostic: "DIGICLASS_MAIN_DATABASE_OVERVIEW",
    generatedAt: new Date().toISOString(),
    databaseName: spreadsheet.getName(),
    schemaVersion: MAIN_DATABASE_SCHEMA_VERSION,
    sheetCount: validation.sheetCount,
    institutionCount: institutions.length,
    userCount: users.length,
    roleAssignmentCount: assignments.length,
    tenantCount: tenants.length,
    institutions: institutions.map(function(item) {
      return {
        institutionId: item.institution_id,
        institutionCode: item.institution_code,
        institutionName: item.institution_name,
        timezone: item.timezone,
        status: item.status
      };
    }),
    superAdmin: {
      provisioned: Boolean(admin),
      active: Boolean(admin && admin.account_status === "active" && adminAssignments.length),
      fullName: admin ? admin.full_name : "",
      activeAssignments: adminAssignments.length,
      credentialChangeRequired: true
    },
    readOnly: true
  };
}
