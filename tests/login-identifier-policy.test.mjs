import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const authSource = fs.readFileSync(new URL("../gas/AuthService.gs", import.meta.url), "utf8");
const authorizationSource = fs.readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");
let users = [];
let identifiers = [];
let assignments = [];

function matches(row, filters) {
  return Object.entries(filters || {}).every(([key, value]) => String(row[key]) === String(value));
}
const sandbox = {
  String, Date, isFinite,
  mainRepositoryList_(sheet, filters) {
    const rows = sheet === "UserIdentifiers" ? identifiers :
      sheet === "RoleAssignments" ? assignments : [];
    return rows.filter((row) => matches(row, filters));
  },
  mainRepositoryFind_(sheet, key, value) {
    if (sheet !== "Users") return null;
    return users.find((row) => String(row[key]) === String(value)) || null;
  }
};
vm.runInNewContext(authorizationSource + "\n" + authSource, sandbox);

function fixture(roleCode, identifierType, overrides = {}) {
  users = [{ user_id: "user-1", account_status: "active", full_name: "Test User" }];
  identifiers = [{
    identifier_id: "identifier-1", user_id: "user-1", identifier_type: identifierType,
    normalized_value: "sample-id", is_login_identifier: true, status: "active", verification_status: "verified"
  }];
  assignments = [{
    assignment_id: "assignment-1", user_id: "user-1", role_code: roleCode,
    scope_type: roleCode === "SUPER_ADMIN" || roleCode === "RECTORATE" ? "institution" :
      roleCode === "DEAN" ? "faculty" : "tenant",
    scope_id: "scope-1", assignment_status: "active",
    valid_from: new Date(Date.now() - 60_000).toISOString(), valid_until: "",
    ...overrides
  }];
}

test("six role paths accept only their established identifier types", () => {
  const accepted = {
    SUPER_ADMIN: ["USERNAME"],
    CLASS_ADMIN: ["USERNAME"],
    LECTURER: ["NIDN", "USERNAME"],
    STUDENT: ["NIM", "EMAIL"],
    DEAN: ["USERNAME"],
    RECTORATE: ["USERNAME"]
  };
  for (const [role, types] of Object.entries(accepted)) {
    for (const type of types) assert.equal(sandbox.isLoginIdentifierTypeAllowedForRole_(role, type), true);
  }
  assert.equal(sandbox.isLoginIdentifierTypeAllowedForRole_("LECTURER", "USERNAME"), true);
  assert.equal(sandbox.isLoginIdentifierTypeAllowedForRole_("STUDENT", "USERNAME"), false);
  assert.equal(sandbox.isLoginIdentifierTypeAllowedForRole_("CLASS_ADMIN", "NIDN"), false);
  assert.equal(sandbox.isLoginIdentifierTypeAllowedForRole_("UNKNOWN", "USERNAME"), false);
});

test("login identity resolution requires matching identifier type and active role assignment", () => {
  fixture("LECTURER", "NIDN");
  const result = sandbox.resolveLoginIdentityForRole_("sample-id", "LECTURER");
  assert.equal(result.identity.user.user_id, "user-1");
  assert.equal(result.roleCode, "LECTURER");
  assert.equal(result.assignments.length, 1);
  assert.equal(sandbox.resolveLoginIdentityForRole_("sample-id", "CLASS_ADMIN"), null);
});

test("student can resolve by NIM or email and lecturer can use username when NIDN is absent", () => {
  fixture("STUDENT", "NIM");
  assert.ok(sandbox.resolveLoginIdentityForRole_("sample-id", "STUDENT"));
  fixture("STUDENT", "EMAIL");
  assert.ok(sandbox.resolveLoginIdentityForRole_("sample-id", "STUDENT"));
  fixture("LECTURER", "USERNAME");
  assert.ok(sandbox.resolveLoginIdentityForRole_("sample-id", "LECTURER"));
});

test("expired, future, or duplicate active role assignments do not resolve as login scope", () => {
  fixture("CLASS_ADMIN", "USERNAME", {
    valid_until: new Date(Date.now() - 60_000).toISOString()
  });
  assert.equal(sandbox.resolveLoginIdentityForRole_("sample-id", "CLASS_ADMIN"), null);
  fixture("CLASS_ADMIN", "USERNAME", {
    valid_from: new Date(Date.now() + 60_000).toISOString()
  });
  assert.equal(sandbox.resolveLoginIdentityForRole_("sample-id", "CLASS_ADMIN"), null);
  fixture("CLASS_ADMIN", "USERNAME");
  assignments.push({ ...assignments[0], assignment_id: "assignment-2", scope_id: "scope-2" });
  const result = sandbox.resolveLoginIdentityForRole_("sample-id", "CLASS_ADMIN");
  assert.equal(result.assignments.length, 2);
});

test("student email login requires a verified, currently valid identifier", () => {
  fixture("STUDENT", "EMAIL");
  identifiers[0].verification_status = "unverified";
  assert.equal(sandbox.resolveLoginIdentityForRole_("sample-id", "STUDENT"), null);
  fixture("STUDENT", "EMAIL");
  identifiers[0].valid_until = new Date(Date.now() - 60_000).toISOString();
  assert.equal(sandbox.resolveLoginIdentityForRole_("sample-id", "STUDENT"), null);
});
