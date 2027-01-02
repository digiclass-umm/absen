import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const report = fs.readFileSync(new URL("../gas/ReportService.gs", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("institutional attendance overview filters tenants by active role scope and report permission", () => {
  const body = report.slice(report.indexOf("function getScopedAttendanceOverview_"));
  assert.match(body, /getUserAuthorizationSnapshot_\(actor\.userId,actor\.assignmentId\)/);
  assert.match(body, /assignment\.role_code === "RECTORATE"/);
  assert.match(body, /assignment\.role_code === "DEAN"/);
  assert.match(body, /authorizeTenantAction_\(actor\.userId, "report\.read", tenant\.tenant_id, actor\.assignmentId\)/);
  assert.doesNotMatch(body, /absent|tidak hadir/i);
});

test("institution and faculty roles can open the scoped report overview", () => {
  assert.match(router, /case "report\.scopeOverview":/);
  assert.match(client, /function renderScopedAttendanceOverview\(host\)/);
  assert.match(client, /api\("report\.scopeOverview"/);
});
