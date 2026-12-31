import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/MainDatabase.gs", import.meta.url), "utf8");

class FakeSheet {
  constructor(name, headers, rows = []) {
    this.name = name;
    this.values = [headers.slice(), ...rows.map((row) => row.slice())];
  }
  getName() { return this.name; }
  getLastRow() { return this.values.length; }
  getLastColumn() { return Math.max(0, ...this.values.map((row) => row.length)); }
  getRange(row, col, numRows, numCols) {
    const sheet = this;
    return {
      getDisplayValues() {
        return Array.from({ length: numRows }, (_, r) =>
          Array.from({ length: numCols }, (_, c) => String(sheet.values[row - 1 + r]?.[col - 1 + c] ?? ""))
        );
      },
      setValues(values) {
        values.forEach((valuesRow, r) => {
          const targetRow = row - 1 + r;
          while (sheet.values.length <= targetRow) sheet.values.push([]);
          valuesRow.forEach((value, c) => { sheet.values[targetRow][col - 1 + c] = value; });
        });
        return this;
      },
      setFontWeight() { return this; },
      setBackground() { return this; },
      setFontColor() { return this; },
      setWrap() { return this; }
    };
  }
  appendRow(row) { this.values.push(row.slice()); }
}

class FakeSpreadsheet {
  constructor(sheets) { this.sheets = sheets; }
  getSheets() { return this.sheets; }
  getSheetByName(name) { return this.sheets.find((sheet) => sheet.getName() === name) || null; }
}

function loadMigration() {
  const sandbox = { Date, String, Array, Object, Error };
  vm.runInNewContext(
    source + "\nthis.__schema = MAIN_DATABASE_SCHEMA; this.__migrate = migrateMainDatabaseAuthBinding_1_2_0_to_1_3_0_;",
    sandbox,
    { filename: "MainDatabase.gs" }
  );
  return sandbox;
}

function makeLegacyDatabase(runtime, options = {}) {
  const sheets = runtime.__schema.map((definition) => {
    let headers = definition.headers.slice();
    let rows = [];
    if (definition.name === "AuthSessions") {
      headers = headers.slice(0, 13);
      rows = [["session-1","user-1","hash-1",1,"active","2026-12-31T00:00:00.000Z",
        "2027-01-01T00:00:00.000Z","","","","browser","context-hash","2026-12-31T00:00:00.000Z"]];
    }
    if (definition.name === "SecurityChallenges") {
      headers = headers.slice(0, 14);
      rows = [["challenge-1","user-1","identifier-1","account_activation","challenge-hash","pending",
        "2027-01-01T00:00:00.000Z",0,3,"2026-12-31T00:00:00.000Z","","","","operator"]];
    }
    if (options.driftSheet === definition.name) headers[0] = "unexpected_header";
    return new FakeSheet(definition.name, headers, rows);
  });
  return new FakeSpreadsheet(sheets);
}

test("Main Database 1.2.0 migration appends only auth-binding headers and preserves existing rows", () => {
  const runtime = loadMigration();
  const database = makeLegacyDatabase(runtime);
  const sessions = database.getSheetByName("AuthSessions");
  const challenges = database.getSheetByName("SecurityChallenges");
  const sessionBefore = sessions.values[1].slice();
  const challengeBefore = challenges.values[1].slice();

  const result = runtime.__migrate(database);

  assert.equal(result.success, true);
  assert.equal(result.fromVersion, "1.2.0");
  assert.equal(result.toVersion, "1.3.0");
  assert.equal(sessions.values[0].join("|"), Array.from(runtime.__schema.find((item) => item.name === "AuthSessions").headers).join("|"));
  assert.equal(challenges.values[0].join("|"), Array.from(runtime.__schema.find((item) => item.name === "SecurityChallenges").headers).join("|"));
  assert.deepEqual(sessions.values[1].slice(0, 13), sessionBefore);
  assert.deepEqual(challenges.values[1].slice(0, 14), challengeBefore);
  assert.equal(sessions.values[1].length, 13);
  assert.equal(challenges.values[1].length, 14);
  assert.equal(database.getSheetByName("SchemaMigrations").values.length, 2);
  assert.equal(database.getSheetByName("SchemaMigrations").values[1][4], "completed");
});

test("Main Database 1.3.0 migration is idempotent", () => {
  const runtime = loadMigration();
  const database = makeLegacyDatabase(runtime);
  runtime.__migrate(database);
  const result = runtime.__migrate(database);

  assert.equal(result.success, true);
  assert.equal(database.getSheetByName("AuthSessions").getLastColumn(), 21);
  assert.equal(database.getSheetByName("SecurityChallenges").getLastColumn(), 21);
  assert.equal(database.getSheetByName("SchemaMigrations").getLastRow(), 2);
});

test("Main Database migration stops on unrelated header drift before changing auth sheets", () => {
  const runtime = loadMigration();
  const database = makeLegacyDatabase(runtime, { driftSheet: "Users" });
  const sessions = database.getSheetByName("AuthSessions");
  const challenges = database.getSheetByName("SecurityChallenges");

  assert.throws(() => runtime.__migrate(database), /MAIN_SCHEMA_MIGRATION_HEADER_DRIFT:Users/);
  assert.equal(sessions.getLastColumn(), 13);
  assert.equal(challenges.getLastColumn(), 14);
  assert.equal(database.getSheetByName("SchemaMigrations").getLastRow(), 1);
});

test("runtime configuration and Main Database schema use the same version", () => {
  const config = fs.readFileSync(new URL("../gas/Config.gs", import.meta.url), "utf8");
  assert.match(source, /MAIN_DATABASE_SCHEMA_VERSION = "1\.3\.0"/);
  assert.match(config, /MAIN_SCHEMA_VERSION: "1\.3\.0"/);
});
