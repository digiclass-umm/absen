import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const academic = fs.readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const account = fs.readFileSync(new URL("../gas/AccountManagementService.gs", import.meta.url), "utf8");

test("tenant directory returns safe student and lecturer projections with separate permissions", () => {
  const body = academic.slice(academic.indexOf("function listTenantDirectory_"));
  assert.match(body, /requireTenantActorPermission_\(actor,"membership\.read",tenantId\)/);
  assert.match(body, /requireTenantActorPermission_\(actor,"course\.manage",tenantId\)/);
  assert.match(body, /membership_status:"active"/);
  assert.match(body, /account_status==="active"/);
  assert.match(academic, /byId\[String\(row\.user_id\)\]\.account_status==="active"/);
  assert.doesNotMatch(body, /credential|password|secret|token/i);
  assert.match(router, /case "directory\.list":/);
});

test("academic report filters offerings and attendance by authorized teaching scope", () => {
  const body = academic.slice(academic.indexOf("function getAcademicSummaryReport_"));
  assert.match(body, /requireTenantActorPermission_\(actor,"report\.read",tenantId\)/);
  assert.match(body, /lecturerScope/);
  assert.match(body, /assignedOfferingIds/);
  assert.match(body, /f\.periodId/);
  assert.match(body, /f\.classGroupId/);
  assert.match(router, /case "report\.academicSummary":/);
});

test("directory UI provides student and lecturer search; academic report offers period and class filters", () => {
  assert.match(client, /function renderTenantDirectory\(host\)/);
  assert.match(client, /api\("directory\.list"/);
  assert.match(client, /"students","Mahasiswa"/);
  assert.match(client, /"lecturers","Dosen"/);
  assert.match(client, /search\.type="search"/);
  assert.match(client, /function renderAcademicSummary\(host\)/);
  assert.match(client, /api\("report\.academicSummary"/);
  assert.match(client, /periodId:period\.value,classGroupId:group\.value/);
});

test("account directory can request scoped status changes without exposing credential data", () => {
  assert.match(client, /api\("account\.setStatus"/);
  assert.match(account, /function setManagedAccountStatus_\(/);
  assert.match(account, /revokeAllUserSessions_\(userId, "account_" \+ status\)/);
});

test("client script remains syntactically valid", () => {
  const script = client.match(/<script>([\s\S]*)<\/script>/i)?.[1] || "";
  assert.doesNotThrow(() => new vm.Script(script));
});
