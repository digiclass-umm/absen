/** Central organization registry for Faculty -> Department -> Study Program. */
const ORGANIZATION_UNIT_TYPES_ = {
  faculty: "faculty",
  department: "department",
  program_study: "program_study"
};

function listOrganizationUnits_(input, actor) {
  input = input || {};
  const institutionId = cleanText_(input.institutionId, 1, 120);
  requireActorPermission_(actor, "organization.read", "institution", institutionId);
  const filters = { institution_id: institutionId };
  if (input.unitType) {
    const type = String(input.unitType).toLowerCase();
    if (!ORGANIZATION_UNIT_TYPES_[type]) throw new Error("ORGANIZATION_UNIT_TYPE_INVALID");
    filters.unit_type = type;
  }
  if (input.parentUnitId) filters.parent_unit_id = cleanText_(input.parentUnitId, 1, 120);
  const rows = mainRepositoryList_("OrganizationalUnits", filters, 5000);
  return rows.map(function(row) {
    return {
      unitId: row.unit_id,
      institutionId: row.institution_id,
      parentUnitId: row.parent_unit_id || "",
      unitType: row.unit_type,
      unitCode: row.unit_code,
      unitName: row.unit_name,
      description: row.description || "",
      status: row.status,
      effectiveFrom: row.effective_from || "",
      effectiveUntil: row.effective_until || ""
    };
  });
}

function createOrganizationUnit_(input, actor) {
  input = input || {};
  const institutionId = cleanText_(input.institutionId, 1, 120);
  requireActorPermission_(actor, "organization.create", "institution", institutionId);
  const type = String(input.unitType || "").trim().toLowerCase();
  if (!ORGANIZATION_UNIT_TYPES_[type]) throw new Error("ORGANIZATION_UNIT_TYPE_INVALID");
  const code = cleanText_(input.unitCode, 2, 30).toUpperCase().replace(/\\s+/g, "-");
  const name = cleanText_(input.unitName, 2, 160);
  const parentId = String(input.parentUnitId || "").trim();
  const parent = validateOrganizationParent_(institutionId, type, parentId);
  const dates = validateOrganizationDates_(input.effectiveFrom, input.effectiveUntil);
  const now = new Date().toISOString();
  const record = {
    unit_id: Utilities.getUuid(),
    institution_id: institutionId,
    parent_unit_id: parent ? parent.unit_id : "",
    unit_type: type,
    unit_code: code,
    unit_name: name,
    description: String(input.description || "").trim().slice(0, 500),
    status: "active",
    effective_from: dates.from,
    effective_until: dates.until,
    created_at: now,
    updated_at: now,
    created_by: actor.userId,
    updated_by: actor.userId
  };
  const inserted = mainRepositoryInsertBatchIfUnique_("OrganizationalUnits", {
    institution_id: institutionId, unit_code: code
  }, [{sheetName:"OrganizationalUnits",record:record}]);
  if (!inserted.inserted) throw new Error("ORGANIZATION_UNIT_CODE_EXISTS");
  writeAuditEvent_({
    actorUserId: actor.userId,
    actionCode: "ORGANIZATION_UNIT_CREATED",
    targetType: "organizational_unit",
    targetId: record.unit_id,
    outcome: "success",
    detail: {unitType:type,parentUnitId:record.parent_unit_id,unitCode:code}
  });
  return {unitId:record.unit_id,unitType:type,unitCode:code,status:record.status};
}

function updateOrganizationUnit_(input, actor) {
  input = input || {};
  const institutionId = cleanText_(input.institutionId, 1, 120);
  const unitId = cleanText_(input.unitId, 1, 120);
  requireActorPermission_(actor, "organization.update", "institution", institutionId);
  const current = mainRepositoryFind_("OrganizationalUnits", "unit_id", unitId);
  if (!current || String(current.institution_id) !== institutionId) throw new Error("ORGANIZATION_UNIT_NOT_FOUND");
  const patch = {updated_at:new Date().toISOString(),updated_by:actor.userId};
  if (input.unitCode !== undefined) {
    const code = cleanText_(input.unitCode, 2, 30).toUpperCase().replace(/\\s+/g, "-");
    const matches = mainRepositoryList_("OrganizationalUnits",{institution_id:institutionId,unit_code:code},3);
    if (matches.some(function(row){return String(row.unit_id)!==unitId;})) throw new Error("ORGANIZATION_UNIT_CODE_EXISTS");
    patch.unit_code = code;
  }
  if (input.unitName !== undefined) patch.unit_name = cleanText_(input.unitName,2,160);
  if (input.description !== undefined) patch.description = String(input.description || "").trim().slice(0,500);
  if (input.status !== undefined) {
    const status = String(input.status).toLowerCase();
    if (["active","inactive"].indexOf(status)<0) throw new Error("ORGANIZATION_UNIT_STATUS_INVALID");
    if (status === "inactive") {
      const children = mainRepositoryList_("OrganizationalUnits",{institution_id:institutionId,parent_unit_id:unitId,status:"active"},1);
      const tenants = mainRepositoryList_("TenantDirectory",{institution_id:institutionId,organizational_unit_id:unitId,tenant_status:"active"},1);
      if (children.length || tenants.length) throw new Error("ORGANIZATION_UNIT_HAS_ACTIVE_DEPENDENCIES");
    }
    patch.status = status;
  }
  if (input.effectiveFrom !== undefined || input.effectiveUntil !== undefined) {
    const dates = validateOrganizationDates_(
      input.effectiveFrom !== undefined ? input.effectiveFrom : current.effective_from,
      input.effectiveUntil !== undefined ? input.effectiveUntil : current.effective_until
    );
    patch.effective_from = dates.from;
    patch.effective_until = dates.until;
  }
  mainRepositoryUpdate_("OrganizationalUnits","unit_id",unitId,patch);
  writeAuditEvent_({
    actorUserId:actor.userId,actionCode:"ORGANIZATION_UNIT_UPDATED",
    targetType:"organizational_unit",targetId:unitId,outcome:"success",
    detail:{changedFields:Object.keys(patch)}
  });
  return {success:true,unitId:unitId};
}

function validateOrganizationParent_(institutionId, type, parentId) {
  const expectedParent = {faculty:"",department:"faculty",program_study:"department"}[type];
  if (!expectedParent && type !== "faculty") throw new Error("ORGANIZATION_PARENT_TYPE_INVALID");
  if (type === "faculty") {
    if (parentId) throw new Error("ORGANIZATION_PARENT_NOT_ALLOWED");
    return null;
  }
  if (!parentId) throw new Error("ORGANIZATION_PARENT_REQUIRED");
  const parent = mainRepositoryFind_("OrganizationalUnits","unit_id",parentId);
  if (!parent || String(parent.institution_id)!==institutionId ||
      String(parent.unit_type)!==expectedParent || String(parent.status)!=="active") {
    throw new Error("ORGANIZATION_PARENT_INVALID");
  }
  return parent;
}

function validateOrganizationDates_(fromValue, untilValue) {
  const from = fromValue ? String(fromValue).trim() : "";
  const until = untilValue ? String(untilValue).trim() : "";
  const valid = /^\\d{4}-\\d{2}-\\d{2}$/;
  if ((from && !valid.test(from)) || (until && !valid.test(until)) ||
      (from && isNaN(Date.parse(from+"T00:00:00Z"))) ||
      (until && isNaN(Date.parse(until+"T00:00:00Z"))) ||
      (from && until && until < from)) throw new Error("ORGANIZATION_DATE_INVALID");
  return {from:from,until:until};
}
