/** Server-side authorization. Never accept this service result from browser input. */
const ROLE_PERMISSION_MAP_ = {
  SUPER_ADMIN: [
    "institution.read","institution.update","department.read","department.create","department.update",
    "account.read","account.create","account.update","account.suspend","account.activate",
    "role.assign","role.revoke","assignment.create","assignment.update","assignment.revoke",
    "class.read","class.provision","class.update","class.suspend","class.reconcile",
    "membership.read","membership.approve","membership.reject","membership.revoke",
    "course.read","course.manage","schedule.read","schedule.manage",
    "attendance.session.open","attendance.session.close","attendance.read_class","attendance.correct","attendance.export",
    "content.read","content.manage","report.read","report.export","audit.read","security.manage"
  ],
  CLASS_ADMIN: [
    "class.read","membership.read","membership.approve","membership.reject","membership.revoke",
    "course.read","course.manage","schedule.read","schedule.manage","attendance.read_class",
    "content.read","report.read"
  ],
  LECTURER: [
    "course.read","schedule.read","attendance.session.open","attendance.session.close",
    "attendance.read_class","content.read","content.manage","assignment_work.grade","quiz.manage","quiz.grade","report.read"
  ],
  STUDENT: [
    "course.read","schedule.read","attendance.submit","attendance.read_own",
    "content.read","assignment_work.submit","assignment_work.read_own","quiz.take","quiz.read_own_result"
  ],
  RECTORATE: ["institution.read","class.read","report.read","report.export"],
  DEAN: ["department.read","class.read","report.read","report.export"]
};

function authorizeAction_(userId, permissionCode, targetScopeType, targetScopeId) {
  if (!userId || !permissionCode || !targetScopeType || !targetScopeId) return false;
  const main = getMainDatabase_();
  const users = getRequiredSheet_(main, "Users");
  const user = findUniqueRowByValue_(users, "user_id", userId);
  if (!user || user.data.account_status !== "active") return false;
  const assignments = mainRepositoryList_("RoleAssignments", {user_id:userId, assignment_status:"active"});
  const now = Date.now();
  return assignments.some(function(assignment) {
    const rolePermissions = ROLE_PERMISSION_MAP_[String(assignment.role_code || "")] || [];
    if (rolePermissions.indexOf(permissionCode) < 0) return false;
    const from = assignment.valid_from ? Date.parse(assignment.valid_from) : 0;
    const until = assignment.valid_until ? Date.parse(assignment.valid_until) : Infinity;
    if ((from && now < from) || (until && now > until)) return false;
    return String(assignment.scope_type) === String(targetScopeType) &&
      String(assignment.scope_id) === String(targetScopeId);
  });
}

/** Build a trusted short-lived authorization context for an internal service call. */
function createAuthorizedActorContext_(userId, permissionCode, targetScopeType, targetScopeId) {
  if (!authorizeAction_(userId, permissionCode, targetScopeType, targetScopeId)) {
    throw new Error("FORBIDDEN");
  }
  return {user_id:userId, permissions:[permissionCode], scope_type:targetScopeType, scope_id:targetScopeId};
}

/** Resolve all active roles/assignments for a user; callers must still request a scoped permission. */
function getUserAuthorizationSnapshot_(userId) {
  const main = getMainDatabase_();
  const user = findUniqueRowByValue_(getRequiredSheet_(main,"Users"),"user_id",userId);
  if (!user || user.data.account_status !== "active") throw new Error("ACCOUNT_NOT_ACTIVE");
  const assignments = mainRepositoryList_("RoleAssignments",{user_id:userId,assignment_status:"active"});
  const now = Date.now();
  const active = assignments.filter(function(item) {
    const from = item.valid_from ? Date.parse(item.valid_from) : 0;
    const until = item.valid_until ? Date.parse(item.valid_until) : Infinity;
    return (!from || now >= from) && (!until || now <= until);
  });
  return {user_id:userId, full_name:user.data.full_name, account_status:user.data.account_status,
    assignments:active.map(function(item) { return {role_code:item.role_code,scope_type:item.scope_type,scope_id:item.scope_id,institution_id:item.institution_id}; })};
}