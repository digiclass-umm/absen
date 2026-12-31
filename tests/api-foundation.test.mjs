import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const gas = path.join(root, "gas");

test("GAS foundation modules define the agreed timezone and schema versions", () => {
  const config = fs.readFileSync(path.join(gas, "Config.gs"), "utf8");
  assert.match(config, /TIME_ZONE:\s*"Asia\/Jayapura"/);
  assert.match(config, /MAIN_SCHEMA_VERSION:\s*"1\.2\.0"/);
  assert.match(config, /CLASS_SCHEMA_VERSION:\s*"1\.4\.0"/);
  assert.match(config, /API_VERSION:\s*"1\.0\.0"/);
});

test("API response envelope preserves valid falsey data values", () => {
  const contract = fs.readFileSync(path.join(gas, "ApiContract.gs"), "utf8");
  const router = fs.readFileSync(path.join(gas, "Router.gs"), "utf8");
  assert.match(contract, /data:\s*data\s*===\s*undefined\s*\?\s*null\s*:\s*data/);
  assert.match(contract, /success:\s*success\s*===\s*true/);
  assert.match(contract, /apiVersion:\s*DIGICLASS_CONFIG_\.API_VERSION/);
  assert.match(router, /function apiResponse_\(success, data, error\)/);
  assert.match(router, /buildApiResponse_\(success, data, error\)/);
});

test("request validator checks RPC shape, payload size, and session token type", () => {
  const validator = fs.readFileSync(path.join(gas, "RequestValidation.gs"), "utf8");
  assert.match(validator, /Array\.isArray\(request\)/);
  assert.match(validator, /API_MAX_PAYLOAD_CHARS/);
  assert.match(validator, /API_MAX_PAYLOAD_KEYS/);
  assert.match(validator, /typeof sessionToken !== "string"/);
});
