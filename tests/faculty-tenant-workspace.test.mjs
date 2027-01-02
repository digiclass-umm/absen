import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const provisioning = readFileSync(new URL("../gas/TenantProvisioningService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("accessible tenant list is filtered by server-side academic permission", () => {
  const body = provisioning.slice(provisioning.indexOf("function listAccessibleTenants_"));
  assert.match(body, /authorizeTenantAction_\(userId,"course\.read",tenant\.tenant_id,actor\.assignmentId\)/);
  assert.match(body, /tenant_status:"active"/);
  assert.doesNotMatch(body, /spreadsheet_id/);
  assert.match(router, /case "tenant\.accessible":/);
});

test("faculty workspace can select an authorized tenant and return to faculty list", () => {
  assert.match(client, /Pilih ruang kelas dalam lingkup fakultas/);
  assert.match(client, /api\("tenant\.accessible"/);
  assert.match(client, /Buka kelas/);
  assert.match(client, /Kembali ke daftar fakultas/);
  assert.doesNotMatch(client, /\["Sesi","Aktif"\]/);
});

test("tenant provisioning uses the selected session assignment", () => {
  assert.match(provisioning, /function provisionTenantForUser_\(requestId,actor\)/);
  assert.match(provisioning, /createAuthorizedActorContext_\(userId,TENANT_PROVISIONING_PERMISSION,"institution",request\.institution_id,actor\.assignmentId\)/);
  assert.match(router, /provisionTenantForUser_\(payload\.requestId,actor\)/);
});
