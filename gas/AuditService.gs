/** Central audit writer. Call only with server-derived actor/resource context. */
const AUDIT_ALLOWED_OUTCOMES_ = ["success","failure","denied"];
function writeAuditEvent_(event) {
  event = event || {};
  const outcome = String(event.outcome || "success");
  if (AUDIT_ALLOWED_OUTCOMES_.indexOf(outcome) < 0) throw new Error("AUDIT_INVALID_OUTCOME");
  const now = new Date().toISOString();
  const detail = event.detail && typeof event.detail === "object" ? JSON.stringify(event.detail) : "";
  if (detail.length > 4000) throw new Error("AUDIT_DETAIL_TOO_LARGE");
  const record = {
    audit_id: Utilities.getUuid(), occurred_at: now, actor_user_id: event.actorUserId || "",
    actor_role_snapshot: String(event.actorRoleSnapshot || "").slice(0, 300),
    action_code: String(event.actionCode || "unspecified").slice(0, 100),
    target_type: String(event.targetType || "").slice(0, 80), target_id: String(event.targetId || "").slice(0, 160),
    outcome: outcome, reason_code: String(event.reasonCode || "").slice(0, 100),
    correlation_id: String(event.correlationId || Utilities.getUuid()).slice(0, 100),
    source_component: String(event.sourceComponent || "backend").slice(0, 80), detail_json: detail
  };
  mainRepositoryInsert_("AuditLog", record);
  return record.audit_id;
}