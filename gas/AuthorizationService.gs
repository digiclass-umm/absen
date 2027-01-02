/** Server-side authorization. Never accept this service result from browser input. */
const ROLE_PERMISSION_MAP_ = {
  SUPER_ADMIN: [
    "institution.read","institution.update","department.read","department.create","department.update","organization.read","organization.create","organization.update",
    "account.read","account.create","account.update","account.suspend","account.activate","account.recover",
    "role.assign","role.revoke","assignment.create","assignment.update","assignment.revoke",
    "class.read","class.provision","class.update","class.suspend","class.reconcile","calendar.manage",
    "membership.read","membership.approve","membership.reject","membership.revoke",
    "course.read","course.manage","schedule.read","schedule.manage",
    "attendance.session.open","attendance.session.close","attendance.read_class","attendance.correct","attendance.export",
    "content.read","content.manage","announcement.manage","report.read","report.export","audit.read","security.manage", "notification.read"],
  CLASS_ADMIN: [
    "class.read","membership.read","membership.approve","membership.reject","membership.revoke",
    "course.read","course.manage","schedule.read","schedule.manage","calendar.manage","attendance.read_class",
    "content.read","announcement.manage","report.read","report.export", "notification.read"],
  LECTURER: [
    "course.read","schedule.read","attendance.session.open","attendance.session.close",
    "attendance.read_class","content.read","content.manage","assignment_work.grade","quiz.manage","quiz.grade","report.read","report.export", "notification.read"],
  STUDENT: [
    "course.read","schedule.read","attendance.submit","attendance.read_own",
    "content.read","assignment_work.submit","assignment_work.read_own","quiz.take","quiz.read_own_result", "notification.read"],
  RECTORATE: ["institution.read","class.read","report.read","report.export", "notification.read"],
  DEAN: ["department.read","class.read","report.read","report.export", "notification.read"]
};


const LOGIN_IDENTIFIER_TYPES_BY_ROLE_ = {
  SUPER_ADMIN: ["USERNAME"],
  CLASS_ADMIN: ["USERNAME"],
  LECTURER: ["NIDN", "USERNAME"],
  STUDENT: ["NIM", "EMAIL"],
  DEAN: ["USERNAME"],
  RECTORATE: ["USERNAME"]
};

function isLoginIdentifierTypeAllowedForRole_(roleCode, identifierType) {
  const role = String(roleCode || "").trim().toUpperCase();
  const type = String(identifierType || "").trim().toUpperCase();
  const allowed = LOGIN_IDENTIFIER_TYPES_BY_ROLE_[role];
  return Array.isArray(allowed) && allowed.indexOf(type) >= 0;
}
function authorizeAction_(userId, permissionCode, targetScopeType, targetScopeId, assignmentId) {
  if (!userId || !permissionCode || !targetScopeType || !targetScopeId) return false;
  const main = getMainDatabase_();
  const users = getRequiredSheet_(main, "Users");
  const user = findUniqueRowByValue_(users, "user_id", userId);
  if (!user || user.data.account_status !== "active") return false;
  const assignments = mainRepositoryList_("RoleAssignments", {user_id:userId, assignment_status:"active"});
  const now = Date.now();
  return assignments.some(function(assignment) {
    if (assignmentId && String(assignment.assignment_id) !== String(assignmentId)) return false;
    const rolePermissions = ROLE_PERMISSION_MAP_[String(assignment.role_code || "")] || [];
    if (rolePermissions.indexOf(permissionCode) < 0) return false;
    if (!isRoleAssignmentCurrentlyActive_(assignment, now)) return false;
    return String(assignment.scope_type) === String(targetScopeType) &&
      String(assignment.scope_id) === String(targetScopeId);
  });
}

/** Build a trusted short-lived authorization context for an internal service call. */
function createAuthorizedActorContext_(userId, permissionCode, targetScopeType, targetScopeId, assignmentId) {
  if (!assignmentId || !authorizeAction_(userId, permissionCode, targetScopeType, targetScopeId, assignmentId)) {
    throw new Error("FORBIDDEN");
  }
  return {user_id:userId, assignment_id:assignmentId, permissions:[permissionCode],
    scope_type:targetScopeType, scope_id:targetScopeId};
}

/** Resolve all active roles/assignments for a user; callers must still request a scoped permission. */
function getUserAuthorizationSnapshot_(userId, assignmentId) {
  const main = getMainDatabase_();
  const user = findUniqueRowByValue_(getRequiredSheet_(main,"Users"),"user_id",userId);
  if (!user || user.data.account_status !== "active") throw new Error("ACCOUNT_NOT_ACTIVE");
  const assignments = mainRepositoryList_("RoleAssignments",{user_id:userId,assignment_status:"active"});
  const now = Date.now();
  const active = assignments.filter(function(item) {
    return (!assignmentId || String(item.assignment_id) === String(assignmentId)) &&
      isRoleAssignmentCurrentlyActive_(item, now);
  });
  return {user_id:userId, full_name:user.data.full_name, account_status:user.data.account_status,
    assignments:active.map(function(item) { return {assignment_id:item.assignment_id,role_code:item.role_code,scope_type:item.scope_type,scope_id:item.scope_id,institution_id:item.institution_id}; })};
}

/**
 * Tenant authorization with explicit, role-limited parent-scope access.
 * Tenant roles must match the tenant exactly. SUPER_ADMIN/RECTORATE may act
 * within their institution; DEAN may read within the faculty owning the tenant.
 */
function authorizeTenantAction_(userId, permissionCode, tenantId, assignmentId) {
  if (!userId || !permissionCode || !tenantId) return false;
  const user = mainRepositoryFind_("Users", "user_id", userId);
  if (!user || user.account_status !== "active") return false;
  const tenant = mainRepositoryFind_("TenantDirectory", "tenant_id", tenantId);
  if (!tenant || tenant.tenant_status !== "active") return false;
  const assignments = mainRepositoryList_("RoleAssignments", {
    user_id: userId,
    assignment_status: "active"
  });
  const facultyId = resolveTenantFacultyScopeId_(tenant);
  const now = Date.now();

  return assignments.some(function(assignment) {
    if (assignmentId && String(assignment.assignment_id) !== String(assignmentId)) return false;
    const permissions = ROLE_PERMISSION_MAP_[String(assignment.role_code || "")] || [];
    if (permissions.indexOf(permissionCode) < 0) return false;
    if (!isRoleAssignmentCurrentlyActive_(assignment, now)) return false;

    if (assignment.scope_type === "tenant" && String(assignment.scope_id) === String(tenantId)) return true;
    if ((assignment.role_code === "SUPER_ADMIN" || assignment.role_code === "RECTORATE") &&
        assignment.scope_type === "institution" &&
        String(assignment.scope_id) === String(tenant.institution_id)) return true;
    if (assignment.role_code === "DEAN" && assignment.scope_type === "faculty" &&
        facultyId && String(assignment.scope_id) === String(facultyId)) return true;
    return false;
  });
}

function resolveTenantFacultyScopeId_(tenant) {
  if (!tenant || !tenant.organizational_unit_id) return "";
  const unit = mainRepositoryFind_("OrganizationalUnits", "unit_id", tenant.organizational_unit_id);
  if (!unit || unit.status !== "active") return "";
  if (unit.unit_type === "faculty") return unit.unit_id;
  if (unit.unit_type !== "department" || !unit.parent_unit_id) return "";
  const parent = mainRepositoryFind_("OrganizationalUnits", "unit_id", unit.parent_unit_id);
  return parent && parent.status === "active" && parent.unit_type === "faculty" &&
    String(parent.institution_id) === String(tenant.institution_id) ? parent.unit_id : "";
}

function requireTenantActorPermission_(actor, permissionCode, tenantId) {
  const userId = actor && (actor.userId || actor.user_id);
  const assignmentId = actor && actor.assignmentId;
  if (!userId) throw new Error("AUTH_REQUIRED");
  if (!assignmentId) throw new Error("AUTH_ROLE_ASSIGNMENT_REQUIRED");
  if (!authorizeTenantAction_(userId, permissionCode, tenantId, assignmentId)) throw new Error("ACCESS_DENIED");
}


function isRoleAssignmentCurrentlyActive_(assignment, nowMs) {
  if (!assignment || assignment.assignment_status !== "active") return false;
  if (assignment.valid_from) {
    const validFrom = Date.parse(assignment.valid_from);
    if (!isFinite(validFrom) || nowMs < validFrom) return false;
  }
  if (assignment.valid_until) {
    const validUntil = Date.parse(assignment.valid_until);
    if (!isFinite(validUntil) || nowMs > validUntil) return false;
  }
  return true;
}
