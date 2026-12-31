/**
 * Read-only non-production readiness diagnostics.
 * This function never initializes, creates, updates, or deletes Spreadsheet records.
 * Run from the Apps Script editor after copying the repository GAS modules.
 */
function runDigiClassReadinessCheck_(tenantId) {
  const checks = [];
  function record_(name, status, detail) {
    checks.push({name:name, status:status, detail:detail || ""});
  }
  function run_(name, callback) {
    try {
      const result = callback();
      record_(name, "PASS", result && result.detail ? result.detail : "");
      return result && result.value;
    } catch (error) {
      record_(name, "BLOCKED", String(error && error.message || "CHECK_FAILED"));
      return null;
    }
  }

  run_("CONFIG", function() {
    if (DIGICLASS_CONFIG_.TIME_ZONE !== "Asia/Jayapura" ||
        DIGICLASS_CONFIG_.MAIN_SCHEMA_VERSION !== MAIN_DATABASE_SCHEMA_VERSION ||
        DIGICLASS_CONFIG_.CLASS_SCHEMA_VERSION !== CLASS_DATABASE_SCHEMA_VERSION) {
      throw new Error("CONFIG_SCHEMA_VERSION_MISMATCH");
    }
    return {detail:"Timezone dan versi schema konsisten."};
  });

  run_("PBKDF2_RUNTIME", function() {
    const result = runCredentialKdfRuntimeCheck_();
    return {detail:"Known-answer lulus; " + result.iterations + " iterasi dalam " + result.benchmarkDurationMs + " ms."};
  });

  run_("CREDENTIAL_PEPPER", function() {
    getCredentialPepperBytes_();
    return {detail:"Credential pepper tersedia dan valid; nilainya tidak ditampilkan."};
  });

  run_("SESSION_PEPPER", function() {
    getSessionPepper_();
    return {detail:"Session pepper tersedia dan valid; nilainya tidak ditampilkan."};
  });

  const properties = PropertiesService.getScriptProperties();
  const mainDatabaseId = properties.getProperty(MAIN_DATABASE_PROPERTY_KEY);
  if (!mainDatabaseId) {
    record_("MAIN_DATABASE_SCHEMA", "BLOCKED", "Script Property Database Utama belum dikonfigurasi.");
  } else {
    run_("MAIN_DATABASE_SCHEMA", function() {
      const result = validateMainDatabaseSchema_();
      if (!result.valid) throw new Error("MAIN_SCHEMA_INVALID: " + result.errors.join("; "));
      return {detail:result.sheetCount + " sheet sesuai schema " + MAIN_DATABASE_SCHEMA_VERSION + "."};
    });
  }

  if (tenantId) {
    run_("CLASS_DATABASE_SCHEMA", function() {
      const result = validateClassDatabaseSchemaForTenant_(String(tenantId));
      if (!result.valid) throw new Error("CLASS_SCHEMA_INVALID: " + result.errors.join("; "));
      return {detail:result.sheetCount + " sheet sesuai schema " + CLASS_DATABASE_SCHEMA_VERSION + "."};
    });
  } else {
    record_("CLASS_DATABASE_SCHEMA", "NOT_RUN", "Isi tenantId aktif dari Database Utama untuk memeriksa satu Database Kelas.");
  }

  record_("LOGIN_GATE", "LOCKED", "Login sengaja tetap nonaktif sampai benchmark, transport sesi, dan uji keamanan browser disetujui.");
  const blocked = checks.filter(function(item) { return item.status === "BLOCKED"; }).length;
  const notRun = checks.filter(function(item) { return item.status === "NOT_RUN"; }).length;
  return {
    diagnostic: "DIGICLASS_NONPRODUCTION_READINESS",
    generatedAt: new Date().toISOString(),
    checks: checks,
    passed: checks.filter(function(item) { return item.status === "PASS"; }).length,
    blocked: blocked,
    notRun: notRun,
    productionReady: false,
    note: "Diagnostik read-only. Tidak mengaktifkan login dan tidak menjalankan initializer, bootstrap, provisioning, atau deployment."
  };
}


/**
 * Operator-only bridge for the internal HTML Service readiness page.
 * The deployed web app must remain restricted to the script owner.
 * This endpoint only returns the existing read-only diagnostic result.
 */
function getDigiClassReadinessPreview() {
  const activeEmail = String(Session.getActiveUser().getEmail() || "").trim().toLowerCase();
  const effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
  if (!activeEmail || !effectiveEmail || activeEmail !== effectiveEmail) {
    throw new Error("OPERATOR_ACCESS_REQUIRED");
  }
  return runDigiClassReadinessCheck_();
}
