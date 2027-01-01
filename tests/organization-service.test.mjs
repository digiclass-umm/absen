import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/OrganizationService.gs", import.meta.url), "utf8");
const units = [];
const audit = [];
let idCounter = 0;
const sandbox = {
  String, Date, isNaN, Object,
  Utilities: { getUuid: () => "unit-" + (++idCounter) },
  cleanText_(value,min,max) {
    const valueText=String(value||"").trim();
    if(valueText.length<min||valueText.length>max)throw new Error("VALIDATION_TEXT");
    return valueText;
  },
  requireActorPermission_(actor,permission,scopeType,scopeId) {
    if(!actor||actor.userId!=="admin"||permission!=="organization.create"&&permission!=="organization.read"&&permission!=="organization.update"||scopeType!=="institution"||scopeId!=="inst-1")throw new Error("ACCESS_DENIED");
  },
  mainRepositoryList_(sheet,filters) {
    return units.filter(row=>Object.entries(filters||{}).every(([k,v])=>String(row[k]||"")===String(v)));
  },
  mainRepositoryFind_(sheet,key,value) {
    return units.find(row=>String(row[key])===String(value))||null;
  },
  mainRepositoryInsertBatchIfUnique_(sheet,filters,entries) {
    if(units.some(row=>Object.entries(filters).every(([k,v])=>String(row[k])===String(v))))return {inserted:false};
    entries.forEach(entry=>units.push(entry.record));
    return {inserted:true};
  },
  mainRepositoryUpdate_(sheet,key,value,patch) {
    const row=units.find(item=>String(item[key])===String(value));
    if(!row)throw new Error("NOT_FOUND");
    Object.assign(row,patch);
  },
  writeAuditEvent_(entry){audit.push(entry);},
};
vm.runInNewContext(source,sandbox);

const actor={userId:"admin"};
function create(unitType,unitCode,parentUnitId,unitName) {
  return sandbox.createOrganizationUnit_({institutionId:"inst-1",unitType,unitCode,parentUnitId,unitName},actor);
}

test("hierarchy supports faculty -> department -> study program",()=>{
  const faculty=create("faculty","FBD","","Fakultas Bisnis Digital");
  const department=create("department","BD",faculty.unitId,"Jurusan Bisnis Digital");
  const program=create("program_study","S1BD",department.unitId,"S1 Bisnis Digital");
  assert.equal(units.length,3);
  assert.equal(units[2].parent_unit_id,department.unitId);
  assert.equal(units[2].unit_type,"program_study");
  assert.equal(audit.length,3);
});

test("department cannot be created without an active faculty parent",()=>{
  assert.throws(()=>create("department","BD","","Jurusan"),/ORGANIZATION_PARENT_REQUIRED/);
});

test("program study must reference a department in the same institution",()=>{
  assert.throws(()=>create("program_study","S1X","missing","Program X"),/ORGANIZATION_PARENT_INVALID/);
});

test("organization unit codes are unique within institution",()=>{
  const faculty=create("faculty","FBD2","","Fakultas");
  assert.throws(()=>create("faculty","FBD2","","Fakultas Duplikat"),/ORGANIZATION_UNIT_CODE_EXISTS/);
  assert.ok(faculty.unitId);
});

test("date range validation rejects invalid and reversed dates",()=>{
  assert.throws(()=>sandbox.validateOrganizationDates_("2027-02-01","2027-01-01"),/ORGANIZATION_DATE_INVALID/);
  assert.throws(()=>sandbox.validateOrganizationDates_("01/01/2027",""),/ORGANIZATION_DATE_INVALID/);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.validateOrganizationDates_("2027-01-01",""))),{from:"2027-01-01",until:""});
});

test("organization code is normalized before persistence",()=>{
  const result=create("faculty","fakultas bisnis","","Fakultas");
  assert.equal(units.find(row=>row.unit_code==="FAKULTAS-BISNIS").unit_code,"FAKULTAS-BISNIS");
  assert.equal(result.status,"active");
});
