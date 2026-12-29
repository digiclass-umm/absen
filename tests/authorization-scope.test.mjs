import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");
const fixtures = {
  users: [{ user_id: "u1", account_status: "active" }],
  tenants: [
    { tenant_id: "t1", institution_id: "i1", organizational_unit_id: "d1", tenant_status: "active" },
    { tenant_id: "t2", institution_id: "i1", organizational_unit_id: "d2", tenant_status: "active" },
    { tenant_id: "t3", institution_id: "i2", organizational_unit_id: "d3", tenant_status: "active" }
  ],
  units: [
    { unit_id: "f1", institution_id: "i1", unit_type: "faculty", status: "active" },
    { unit_id: "f2", institution_id: "i1", unit_type: "faculty", status: "active" },
    { unit_id: "f3", institution_id: "i2", unit_type: "faculty", status: "active" },
    { unit_id: "d1", institution_id: "i1", unit_type: "department", parent_unit_id: "f1", status: "active" },
    { unit_id: "d2", institution_id: "i1", unit_type: "department", parent_unit_id: "f2", status: "active" },
    { unit_id: "d3", institution_id: "i2", unit_type: "department", parent_unit_id: "f3", status: "active" }
  ],
  assignments: []
};

function find(rows, key, value) {
  return rows.find((row) => String(row[key]) === String(value)) || null;
}
const sandbox = {
  Date,
  String,
  isFinite,
  mainRepositoryFind_(sheet, key, value) {
    if (sheet === "Users") return find(fixtures.users, key, value);
    if (sheet === "TenantDirectory") return find(fixtures.tenants, key, value);
    if (sheet === "OrganizationalUnits") return find(fixtures.units, key, value);
    return null;
  },
  mainRepositoryList_(sheet, filters) {
    if (sheet !== "RoleAssignments") return [];
    return fixtures.assignments.filter((row) =>
      Object.entries(filters).every(([key, value]) => String(row[key]) === String(value))
    );
  }
};
vm.runInNewContext(source, sandbox, { filename: "AuthorizationService.gs" });

function assignment(role, scopeType, scopeId, extra = {}) {
  return {
    user_id: "u1",
    role_code: role,
    scope_type: scopeType,
    scope_id: scopeId,
    assignment_status: "active",
    valid_from: new Date(Date.now() - 60_000).toISOString(),
    valid_until: "",
    ...extra
  };
}

test("Admin Kelas hanya mendapat akses pada tenant yang ditugaskan", () => {
  fixtures.assignments = [assignment("CLASS_ADMIN", "tenant", "t1")];
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), true);
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t2"), false);
});

test("Rektorat dapat membaca laporan tenant dalam institusinya, bukan mengelola kelas", () => {
  fixtures.assignments = [assignment("RECTORATE", "institution", "i1")];
  assert.equal(sandbox.authorizeTenantAction_("u1", "report.read", "t1"), true);
  assert.equal(sandbox.authorizeTenantAction_("u1", "report.read", "t3"), false);
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), false);
});

test("Dekan hanya dapat membaca laporan tenant pada fakultasnya", () => {
  fixtures.assignments = [assignment("DEAN", "faculty", "f1")];
  assert.equal(sandbox.authorizeTenantAction_("u1", "report.read", "t1"), true);
  assert.equal(sandbox.authorizeTenantAction_("u1", "report.read", "t2"), false);
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), false);
});

test("Admin Utama dengan scope institusi dapat mengelola tenant institusinya", () => {
  fixtures.assignments = [assignment("SUPER_ADMIN", "institution", "i1")];
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), true);
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t3"), false);
});

test("assignment dengan tanggal tidak valid atau kedaluwarsa ditolak", () => {
  fixtures.assignments = [assignment("CLASS_ADMIN", "tenant", "t1", { valid_from: "not-a-date" })];
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), false);
  fixtures.assignments = [assignment("CLASS_ADMIN", "tenant", "t1", {
    valid_until: new Date(Date.now() - 120_000).toISOString()
  })];
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), false);
});

test("akun nonaktif tidak memperoleh akses walau role masih aktif", () => {
  fixtures.users[0].account_status = "suspended";
  fixtures.assignments = [assignment("CLASS_ADMIN", "tenant", "t1")];
  assert.equal(sandbox.authorizeTenantAction_("u1", "course.manage", "t1"), false);
  fixtures.users[0].account_status = "active";
});
