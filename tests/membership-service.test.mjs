import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const membership = fs.readFileSync(new URL("../gas/MembershipService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("membership request listing is tenant-scoped and requires membership.read", () => {
  const start = membership.indexOf("function listMembershipRequests_");
  const body = membership.slice(start);
  assert.match(body, /requireTenantActorPermission_\(actor, "membership\.read", tenantId\)/);
  assert.match(body, /mainRepositoryList_\("MembershipRequests", \{tenant_id:tenantId\}/);
  assert.match(body, /requestId:row\.request_id/);
  assert.match(body, /fullName:row\.full_name/);
  assert.doesNotMatch(body, /password|secret|credential/i);
});

test("membership list and review are routed through authenticated API", () => {
  assert.match(router, /case "membership\.list": return apiResponse_\(true,listMembershipRequests_\(payload\.tenantId,actor\)\)/);
  assert.match(router, /case "membership\.review": return apiResponse_\(true,reviewStudentMembership_/);
});

test("class admin dashboard renders approval and rejection actions", () => {
  assert.match(client, /function renderMembershipRequests\(host\)/);
  assert.match(client, /api\("membership\.list"/);
  assert.match(client, /review\(row,"approved"/);
  assert.match(client, /review\(row,"rejected"/);
  assert.match(client, /state\.activePage==="members" && role==="CLASS_ADMIN"/);
});

test("approved student registration queues an in-app membership notification", () => {
  assert.match(membership, /createUserNotification_/);
  assert.match(membership, /membership_approved/);
  assert.match(membership, /Pendaftaran mahasiswa disetujui/);
});
