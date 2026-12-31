import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(
  new URL("../gas/NonProductionMainDatabaseBootstrap.gs", import.meta.url),
  "utf8"
);

test("non-production bootstrap has an explicit operator enable flag", () => {
  assert.match(source, /function runNonProductionMainDatabaseBootstrap\s*\(\)/);
  assert.match(source, /DIGICLASS_NONPRODUCTION_BOOTSTRAP_ENABLED/);
  assert.match(source, /YES_CREATE_ISOLATED_TEST_DATABASE/);
});

test("non-production bootstrap stores its spreadsheet ID separately", () => {
  assert.match(source, /DIGICLASS_NONPROD_MAIN_DATABASE_ID/);
  assert.match(source, /DIGICLASS_MAIN_DATABASE_ID/);
  assert.match(source, /existingTestId === productionId/);
  assert.doesNotMatch(source, /setProperty\(\s*MAIN_DATABASE_PROPERTY_KEY/);
});

test("non-production bootstrap creates exactly the current 1.3.0 schema and validates it", () => {
  assert.match(source, /MAIN_DATABASE_SCHEMA_VERSION !== "1\.3\.0"/);
  assert.match(source, /SpreadsheetApp\.create\(NONPROD_MAIN_DATABASE_NAME_\)/);
  assert.match(source, /schemaResult\.sheetCount !== 19/);
  assert.match(source, /validation\.sheetCount !== 19/);
});

test("demo fixtures cover all six roles and use synthetic identifiers", () => {
  for (const role of ["SUPER_ADMIN", "CLASS_ADMIN", "LECTURER", "DEAN", "RECTORATE", "STUDENT"]) {
    assert.match(source, new RegExp(role));
  }
  assert.match(source, /example\.invalid/);
  assert.match(source, /DEMO-USER-006/);
  assert.match(source, /DEMO-TENANT-001/);
});

test("bootstrap does not create credentials, sessions, or security event records", () => {
  assert.match(source, /credentialsCreated:0/);
  assert.match(source, /Credentials","AccountSecurity","AuthSessions","SecurityChallenges","AuthRateEvents"/);
  assert.match(source, /NONPROD_SENSITIVE_SHEET_MUST_START_EMPTY/);
});

test("test database accessor never falls back to production ID", () => {
  const accessor = source.slice(
    source.indexOf("function getNonProductionMainDatabase_"),
    source.indexOf("function seedNonProductionMainDatabaseDemoData_")
  );
  assert.match(source, /NONPROD_MAIN_DATABASE_PROPERTY_KEY_ = "DIGICLASS_NONPROD_MAIN_DATABASE_ID"/);\n  assert.match(accessor, /getProperty\(NONPROD_MAIN_DATABASE_PROPERTY_KEY_\)/);
  assert.match(accessor, /NONPROD_MAIN_DATABASE_NOT_INITIALIZED/);
  assert.match(accessor, /SpreadsheetApp\.openById\(testId\)/);
  assert.doesNotMatch(accessor, /openById\(productionId\)/);
});
