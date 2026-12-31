import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const gas = path.join(root, "gas");

function loadReadinessContext(mainDatabaseId, mainValid = true, classValid = true) {
  const source = fs.readFileSync(path.join(gas, "ReadinessCheck.gs"), "utf8");
  const context = vm.createContext({
    DIGICLASS_CONFIG_: { TIME_ZONE:"Asia/Jayapura", MAIN_SCHEMA_VERSION:"1.2.0", CLASS_SCHEMA_VERSION:"1.4.0" },
    MAIN_DATABASE_SCHEMA_VERSION:"1.2.0",
    CLASS_DATABASE_SCHEMA_VERSION:"1.4.0",
    MAIN_DATABASE_PROPERTY_KEY:"DIGICLASS_MAIN_DATABASE_ID",
    PropertiesService: { getScriptProperties() { return { getProperty(key) { return key === "DIGICLASS_MAIN_DATABASE_ID" ? mainDatabaseId : null; } }; } },
    getCredentialPepperBytes_() { return [1]; },
    getSessionPepper_() { return "session-pepper-valid"; },
    runCredentialKdfRuntimeCheck_() { return { iterations:120000, benchmarkDurationMs:350, knownAnswerPassed:true, measurements:[{iterations:1000,durationMs:4},{iterations:2500,durationMs:10},{iterations:5000,durationMs:20},{iterations:10000,durationMs:40}] }; },
    validateMainDatabaseSchema_() { return { valid:mainValid, sheetCount:19, errors:mainValid ? [] : ["header mismatch"] }; },
    validateClassDatabaseSchemaForTenant_(tenantId) {
      assert.equal(tenantId, "tenant-test");
      return { valid:classValid, sheetCount:30, errors:classValid ? [] : ["missing sheet"] };
    }
  });
  vm.runInContext(source, context);
  return context;
}

test("readiness diagnostic is read-only and keeps login locked when databases are not configured", () => {
  const context = loadReadinessContext(null);
  const result = context.runDigiClassReadinessCheck_();
  assert.equal(result.productionReady, false);
  assert.equal(result.blocked, 1);
  assert.equal(result.notRun, 1);
  assert.equal(result.checks.find((item) => item.name === "LOGIN_GATE").status, "LOCKED");
  assert.equal(result.checks.find((item) => item.name === "MAIN_DATABASE_SCHEMA").status, "BLOCKED");
  assert.equal(result.checks.find((item) => item.name === "CLASS_DATABASE_SCHEMA").status, "NOT_RUN");
});

test("readiness diagnostic validates both schemas without enabling production", () => {
  const context = loadReadinessContext("test-spreadsheet-id");
  const result = context.runDigiClassReadinessCheck_("tenant-test");
  assert.equal(result.passed, 6);
  assert.equal(result.blocked, 0);
  assert.equal(result.notRun, 0);
  assert.equal(result.productionReady, false);
  assert.equal(result.checks.find((item) => item.name === "MAIN_DATABASE_SCHEMA").detail, "19 sheet sesuai schema 1.2.0.");
  assert.equal(result.checks.find((item) => item.name === "CLASS_DATABASE_SCHEMA").detail, "30 sheet sesuai schema 1.4.0.");
});

test("readiness diagnostic reports schema mismatch and never invokes initializers", () => {
  const context = loadReadinessContext("test-spreadsheet-id", false, false);
  const result = context.runDigiClassReadinessCheck_("tenant-test");
  assert.equal(result.blocked, 2);
  assert.equal(result.productionReady, false);
  const source = fs.readFileSync(path.join(gas, "ReadinessCheck.gs"), "utf8");
  assert.doesNotMatch(source, /initializeMainDatabase_|initializeClassDatabaseForProvisioning_|provisionApprovedTenant_|setProperty\(/);
});
