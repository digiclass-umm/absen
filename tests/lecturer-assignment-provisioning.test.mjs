import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const accounts = readFileSync(new URL("../gas/AccountManagementService.gs", import.meta.url), "utf8");
const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");

test("assigning a lecturer role ensures a retry-safe tenant lecturer record and affiliation", () => {
  assert.match(accounts, /if\(roleCode==="LECTURER" && scopeType==="tenant"\) ensureLecturerTenantRecord_\(scopeId,input\.userId,actor\)/);
  const helper = accounts.slice(accounts.indexOf("function ensureLecturerTenantRecord_"), accounts.indexOf("function resolveRoleAssignmentScope_"));
  assert.match(helper, /repositoryFindOne_\(lecturers,"user_id",userId\)/);
  assert.match(helper, /mainRepositoryInsertBatchIfUnique_\("LecturerAffiliations"/);
  assert.match(helper, /lecturer_record_id/);
});

test("teaching assignment requires a lecturer belonging to the tenant", () => {
  const create = academic.slice(academic.indexOf("function tenantCreateRecord_"), academic.indexOf("function tenantUpdateRecord_"));
  assert.match(create, /sheetName==="TeachingAssignments"/);
  assert.match(create, /LECTURER_NOT_IN_TENANT/);
  assert.match(create, /DUPLICATE_TEACHING_ASSIGNMENT/);
  assert.match(academic, /function listTenantLecturers_\(tenantId,actor\)/);
  assert.match(router, /case "lecturer\.list":/);
});

test("academic UI loads lecturer options for teaching assignment form", () => {
  assert.match(client, /\["lecturer_record_id","Dosen","lecturer"\]/);
  assert.match(client, /api\("lecturer\.list"/);
  assert.match(client, /record\.lecturer_user_id/);
});

test("generic academic list is server-scoped for lecturer-only users and deny-by-default", () => {
  assert.match(academic, /function listLecturerScopedAcademicRecords_/);
  assert.match(academic, /lecturer_user_id:userId,assignment_status:"active"/);
  assert.match(academic, /if\(!allowedBySheet\[sheetName\]\)throw new Error\("ACCESS_DENIED"\)/);
  assert.match(academic, /const lecturerRows=listLecturerScopedAcademicRecords_/);
  assert.match(academic, /!roles\.some\(function\(x\).*CLASS_ADMIN/);
});


test("lecturer provisioning creates and reconciles an active tenant membership", () => {
  const helper = accounts.slice(accounts.indexOf("function ensureLecturerTenantRecord_"), accounts.indexOf("function resolveRoleAssignmentScope_"));
  assert.match(helper, /membership_type:"lecturer"/);
  assert.match(helper, /membership_status:"active"/);
  assert.match(helper, /membership_id:membership\.membership_id/);
  assert.match(helper, /LECTURER_MEMBERSHIP_LINK_CONFLICT/);
});

test("academic writes enforce tenant relationship integrity on create and update", () => {
  assert.match(academic, /function validateAcademicRelationships_/);
  assert.match(academic, /validateAcademicRelationships_\(db,sheetName,safe\)/);
  assert.match(academic, /validateAcademicRelationships_\(db,sheetName,merged,keyValue\)/);
  for (const code of ["STUDENT_MEMBERSHIP_INVALID","LECTURER_MEMBERSHIP_INVALID","CLASS_GROUP_PERIOD_MISMATCH","LECTURER_NOT_AUTHORIZED","SESSION_SCHEDULE_MISMATCH","SESSION_OFFERING_MISMATCH"]) {
    assert.ok(academic.includes(code), "missing relationship rule " + code);
    assert.ok(router.includes('"'+code+'":1'), "missing safe API mapping " + code);
  }
});
