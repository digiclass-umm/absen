import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const gas = path.join(root, "gas");

test("Database Utama and Database Kelas expose read-only schema validation", () => {
  const main = fs.readFileSync(path.join(gas, "MainDatabase.gs"), "utf8");
  const tenant = fs.readFileSync(path.join(gas, "ClassDatabase.gs"), "utf8");
  assert.match(main, /function validateMainDatabaseSchema_\(\)/);
  assert.match(tenant, /function validateClassDatabaseSchemaForTenant_\(tenantId\)/);
  assert.match(tenant, /validateSchemaSheets_\(spreadsheet, CLASS_DATABASE_SCHEMA\)/);
});

test("schema validators do not expose a public database initializer endpoint", () => {
  const router = fs.readFileSync(path.join(gas, "Router.gs"), "utf8");
  assert.doesNotMatch(router, /case\s+["'](?:database|schema)\.(?:initialize|reset)["']/);
});
