import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const service = readFileSync(new URL("../gas/TenantProvisioningService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("tenant request review is institution-scoped and only accepts pending requests", () => {
  const body = service.slice(service.indexOf("function reviewTenantRequest_"));
  assert.match(body, /requireActorPermission_\(actor, "class\.provision", "institution", institutionId\)/);
  assert.match(body, /String\(request\.data\.institution_id\)!==String\(institutionId\)/);
  assert.match(body, /request\.data\.request_status\)!=="pending"/);
  assert.match(body, /\["approved","rejected"\]/);
  assert.match(body, /writeAuditEvent_/);
});

test("tenant provisioning route derives actor scope from the approved request", () => {
  assert.match(router, /case "tenant\.listRequests":/);
  assert.match(router, /case "tenant\.review":/);
  assert.match(router, /case "tenant\.provision":/);
  assert.match(service, /createAuthorizedActorContext_\(userId,TENANT_PROVISIONING_PERMISSION,"institution",request\.institution_id,actor\.assignmentId\)/);
});

test("Admin Utama can review pending requests and provision approved tenant requests", () => {
  assert.match(client, /function renderAdminTenants\(host\)/);
  assert.match(client, /api\("tenant\.listRequests"/);
  assert.match(client, /api\("tenant\.review"/);
  assert.match(client, /api\("tenant\.provision"/);
  assert.match(client, /Buat ruang kelas/);
  const source = client.slice(client.indexOf("<script>") + 8, client.lastIndexOf("</script>"));
  assert.doesNotThrow(() => new Function(source));
});
