import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(name)=>fs.readFileSync(new URL("../gas/"+name,import.meta.url),"utf8");
const router=read("Router.gs");
const client=read("Client.js.html");
const staff=read("StaffService.gs");
const org=read("OrganizationService.gs");
const affiliations=read("LecturerAffiliationService.gs");
const classAdmin=read("ClassAdminRegistrationService.gs");
const account=read("AccountManagementService.gs");
const auth=read("AuthorizationService.gs");

test("organization forms are connected to institution-scoped server routes",()=>{
  for(const action of ["organization.list","organization.create","organization.update"])assert.ok(router.includes('case "'+action+'":'));
  assert.match(client,/function renderAdminOrganization\(host\)/);
  assert.match(client,/unitType:"program_study"/);
  assert.match(org,/unit_type:\s*type/);
  assert.match(org,/program_study:"department"/);
});

test("staff registration requires username but permits an optional NIDN",()=>{
  assert.match(client,/NIDN \(opsional, 10 digit\)/);
  assert.match(staff,/identifierType:"USERNAME"/);
  assert.match(staff,/if \(input\.nidn\)/);
  assert.match(staff,/STAFF_NIDN_INVALID/);
  assert.match(auth,/LECTURER: \["NIDN", "USERNAME"\]/);
  assert.ok(router.includes('case "staff.create":'));
});

test("dean and rector receive role assignments at faculty and institution scopes",()=>{
  assert.match(staff,/scopeType = category === "DEAN" \? "faculty" : "institution"/);
  assert.match(staff,/roleCode:category/);
});

test("lecturer affiliation is stored centrally and scoped to a study program",()=>{
  assert.ok(router.includes('case "lecturer.affiliation.create":'));
  assert.match(affiliations,/organizational_unit_id:programStudyId/);
  assert.match(affiliations,/scopeType:"program_study"/);
  assert.match(account,/LECTURER: \["tenant","program_study"\]/);
});

test("Admin Kelas registration queues tenant request before database provisioning",()=>{
  assert.ok(router.includes('case "classAdmin.register":'));
  assert.ok(router.includes('case "tenant.assignAdmin":'));
  assert.match(classAdmin,/request_status:"pending"/);
  assert.match(classAdmin,/requested_by:account\.userId/);
  assert.match(client,/Database belum dibuat/);
  assert.match(client,/Tetapkan Admin Kelas/);
});
