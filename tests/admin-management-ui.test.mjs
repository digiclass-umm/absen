import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const accounts = fs.readFileSync(new URL("../gas/AccountManagementService.gs", import.meta.url), "utf8");
const tenants = fs.readFileSync(new URL("../gas/TenantProvisioningService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("account directory is restricted to institution and returns no credential fields", () => {
  const body = accounts.slice(accounts.indexOf("function listManagedAccounts_"));
  assert.match(body, /requireActorPermission_\(actor, "account\.read", "institution", institutionId\)/);
  assert.match(body, /UserIdentifiers/);
  assert.match(body, /accountStatus:user\.account_status/);
  assert.doesNotMatch(body, /password|secret|credential_hash|token/i);
});

test("tenant directory is institution-scoped", () => {
  const body = tenants.slice(tenants.indexOf("function listManagedTenants_"));
  assert.match(body, /requireActorPermission_\(actor, "class\.read", "institution", institutionId\)/);
  assert.match(body, /TenantDirectory/);
});

test("Admin Utama API routes and UI connect account and tenant management", () => {
  assert.match(router, /case "account\.list":/);
  assert.match(router, /case "tenant\.list":/);
  assert.match(client, /function renderAdminAccounts\(host\)/);
  assert.match(client, /api\("account\.create"/);
  assert.match(client, /api\("account\.assignRole"/);
  assert.match(client, /let pendingCreatedUserId=""/);
  assert.match(client, /penetapan peran belum selesai/);

  assert.match(client, /api\("account\.list"/);
  assert.match(client, /function renderAdminTenants\(host\)/);
  assert.match(client, /api\("tenant\.list"/);
});
