/**
 * DigiClass UMM - Absen | Tenant provisioning saga.
 * Internal-only entry points: names ending in underscore are not exposed to google.script.run.
 * Call only after the server has authenticated the actor and authorized class.provision.
 */
const TENANT_PROVISIONING_PERMISSION = "class.provision";

/**
 * Provisions one tenant from an approved central TenantRequest.
 * Safe to retry with the same requestId. A tenant is activated only after
 * all tenant sheets and TenantMetadata have been initialized successfully.
 */
function provisionApprovedTenant_(requestId, actorContext) {
  if (!requestId || typeof requestId !== "string") throw new Error("REQUEST_ID_REQUIRED");
  assertTenantProvisioningActor_(actorContext);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("PROVISIONING_BUSY");
  let reservation;
  try {
    const main = getMainDatabase_();
    const requests = getRequiredSheet_(main, "TenantRequests");
    const request = findUniqueRowByValue_(requests, "request_id", requestId);
    if (!request) throw new Error("TENANT_REQUEST_NOT_FOUND");
    if (request.data.request_status !== "approved") throw new Error("TENANT_REQUEST_NOT_APPROVED");
    if (String(actorContext.scope_type) !== "institution" || String(actorContext.scope_id) !== String(request.data.institution_id)) throw new Error("FORBIDDEN_SCOPE");
    const operations = getRequiredSheet_(main, "TenantOperations");
    const idempotencyKey = "TENANT_PROVISION:" + requestId;
    let operation = findRowByValue_(operations, "idempotency_key", idempotencyKey);
    const directory = getRequiredSheet_(main, "TenantDirectory");
    let tenant = findRowByValue_(directory, "request_id", requestId);
    if (operation && operation.data.operation_status === "succeeded" && tenant && tenant.data.tenant_status === "active") {
      return {success:true, tenantId:tenant.data.tenant_id, status:"active", resumed:false};
    }
    if (!operation) {
      const now = new Date().toISOString();
      const tenantId = Utilities.getUuid();
      const operationId = Utilities.getUuid();
      const tenantCode = String(request.data.requested_tenant_code || "").trim();
      const tenantName = String(request.data.requested_tenant_name || "").trim();
      if (!tenantCode || !tenantName) throw new Error("TENANT_REQUEST_DATA_INCOMPLETE");
      if (findRowByValue_(directory, "tenant_code", tenantCode)) throw new Error("TENANT_CODE_ALREADY_EXISTS");
      appendObjectRow_(directory, {
        tenant_id:tenantId, institution_id:request.data.institution_id,
        organizational_unit_id:request.data.organizational_unit_id, request_id:requestId,
        tenant_code:tenantCode, tenant_name:tenantName, spreadsheet_id:"",
        schema_version:CLASS_DATABASE_SCHEMA_VERSION, tenant_status:"provisioning",
        provisioning_operation_id:operationId, activated_at:"", suspended_at:"",
        last_health_check_at:"", last_health_status:"pending", created_at:now,
        updated_at:now, created_by:actorContext.user_id, updated_by:actorContext.user_id
      });
      appendObjectRow_(operations, {
        operation_id:operationId, tenant_id:tenantId, request_id:requestId,
        operation_type:"tenant_provision", idempotency_key:idempotencyKey,
        operation_status:"running", current_step:"reserved", attempt_count:1,
        started_at:now, completed_at:"", last_error_code:"", last_error_summary:"",
        correlation_id:Utilities.getUuid(), created_at:now, updated_at:now,
        initiated_by:actorContext.user_id
      });
      operation = findRowByValue_(operations, "idempotency_key", idempotencyKey);
      tenant = findRowByValue_(directory, "request_id", requestId);
    } else {
      if (!tenant || tenant.data.tenant_id !== operation.data.tenant_id) throw new Error("PROVISIONING_RECORDS_INCONSISTENT");
      if (operation.data.operation_status === "succeeded") throw new Error("PROVISIONING_STATE_INCONSISTENT");
      if (operation.data.operation_status === "running") {
        const lastUpdate = Date.parse(operation.data.updated_at || operation.data.started_at || "");
        if (lastUpdate && Date.now() - lastUpdate < 15 * 60 * 1000) {
          throw new Error("PROVISIONING_ALREADY_RUNNING");
        }
      }
      updateObjectRow_(operations, operation.rowNumber, {
        operation_status:"running", current_step:"retrying",
        attempt_count:Number(operation.data.attempt_count || 0)+1,
        updated_at:new Date().toISOString(), last_error_code:"", last_error_summary:""
      });
    }
    reservation = {tenantId:tenant.data.tenant_id, operationId:operation.data.operation_id,
      tenantCode:tenant.data.tenant_code, tenantName:tenant.data.tenant_name,
      institutionId:tenant.data.institution_id, organizationalUnitId:tenant.data.organizational_unit_id,
      spreadsheetId:tenant.data.spreadsheet_id || "", operationRow:operation.rowNumber,
      directoryRow:tenant.rowNumber};
  } finally {
    lock.releaseLock();
  }

  try {
    let spreadsheetId = reservation.spreadsheetId;
    if (!spreadsheetId) {
      const ss = SpreadsheetApp.create("DigiClass UMM - " + reservation.tenantName);
      spreadsheetId = ss.getId();
      updateTenantProvisioningProgress_(reservation, {spreadsheet_id:spreadsheetId}, "spreadsheet_created");
    }
    const tenantMetadata = {
      tenant_id:reservation.tenantId, tenant_code:reservation.tenantCode,
      tenant_name:reservation.tenantName, institution_id:reservation.institutionId,
      organizational_unit_id:reservation.organizationalUnitId
    };
    initializeClassDatabaseForProvisioning_(spreadsheetId, tenantMetadata);
    updateTenantProvisioningProgress_(reservation, {}, "schema_initialized");
    const tenantDb = SpreadsheetApp.openById(spreadsheetId);
    const schemaResult = validateSchemaSheets_(tenantDb, CLASS_DATABASE_SCHEMA);
    if (!schemaResult.valid) throw new Error("TENANT_SCHEMA_VALIDATION_FAILED");
    const metadataSheet = getRequiredSheet_(tenantDb, "TenantMetadata");
    const metadata = findUniqueRowByValue_(metadataSheet, "tenant_id", reservation.tenantId);
    if (!metadata || ["provisioning","active"].indexOf(metadata.data.tenant_status) < 0) throw new Error("TENANT_METADATA_VALIDATION_FAILED");
    const now = new Date().toISOString();
    metadataSheet.getRange(metadata.rowNumber, 8).setValue("active");
    metadataSheet.getRange(metadata.rowNumber, 10).setValue(now);
    metadataSheet.getRange(metadata.rowNumber, 11).setValue(now);
    const main = getMainDatabase_();
    const directory = getRequiredSheet_(main, "TenantDirectory");
    updateObjectRow_(directory, reservation.directoryRow, {
      spreadsheet_id:spreadsheetId, tenant_status:"active", activated_at:now,
      last_health_check_at:now, last_health_status:"healthy", updated_at:now, updated_by:actorContext.user_id
    });
    const operations = getRequiredSheet_(main, "TenantOperations");
    updateObjectRow_(operations, reservation.operationRow, {
      operation_status:"succeeded", current_step:"completed", completed_at:now,
      updated_at:now, last_error_code:"", last_error_summary:""
    });
    appendObjectRow_(getRequiredSheet_(main, "AuditLog"), {
      audit_id:Utilities.getUuid(), occurred_at:now, actor_user_id:actorContext.user_id,
      actor_role_snapshot:"SUPER_ADMIN", action_code:"tenant.provision", target_type:"tenant",
      target_id:reservation.tenantId, outcome:"success", reason_code:"APPROVED_REQUEST",
      correlation_id:"", source_component:"TenantProvisioningService",
      detail_json:JSON.stringify({request_id:requestId, operation_id:reservation.operationId})
    });
    return {success:true, tenantId:reservation.tenantId, status:"active", sheetCount:schemaResult.sheetCount, resumed:true};
  } catch (error) {
    markTenantProvisioningNeedsReconciliation_(reservation, error);
    throw new Error("TENANT_PROVISIONING_NEEDS_RECONCILIATION");
  }
}

/** Internal guard. actorContext must come from the trusted authorization service. */
function assertTenantProvisioningActor_(actorContext) {
  if (!actorContext || !actorContext.user_id || !Array.isArray(actorContext.permissions) ||
      actorContext.permissions.indexOf(TENANT_PROVISIONING_PERMISSION) < 0) {
    throw new Error("FORBIDDEN");
  }
}

function updateTenantProvisioningProgress_(reservation, directoryPatch, step) {
  const main = getMainDatabase_();
  if (directoryPatch && Object.keys(directoryPatch).length) {
    updateObjectRow_(getRequiredSheet_(main, "TenantDirectory"), reservation.directoryRow,
      Object.assign({}, directoryPatch, {updated_at:new Date().toISOString()}));
  }
  updateObjectRow_(getRequiredSheet_(main, "TenantOperations"), reservation.operationRow, {
    current_step:step, updated_at:new Date().toISOString()
  });
}

function markTenantProvisioningNeedsReconciliation_(reservation, error) {
  try {
    const main = getMainDatabase_();
    const now = new Date().toISOString();
    updateObjectRow_(getRequiredSheet_(main, "TenantOperations"), reservation.operationRow, {
      operation_status:"needs_reconciliation", current_step:"needs_reconciliation",
      last_error_code:"PROVISIONING_STEP_FAILED",
      last_error_summary:String(error && error.message || "Unknown error").slice(0,240), updated_at:now
    });
    updateObjectRow_(getRequiredSheet_(main, "TenantDirectory"), reservation.directoryRow, {
      tenant_status:"provisioning", last_health_check_at:now, last_health_status:"needs_reconciliation", updated_at:now
    });
  } catch (ignored) { /* Preserve the original failure; recovery can inspect persisted operation rows. */ }
}

function getRequiredSheet_(spreadsheet, name) {
  const sheet = spreadsheet.getSheetByName(name);
  if (!sheet) throw new Error("REQUIRED_SHEET_MISSING:" + name);
  return sheet;
}

function readSheetObjects_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (!values.length) return {headers:[], rows:[]};
  const headers = values[0].map(String);
  return {headers:headers, rows:values.slice(1).map(function(row, index) {
    const data = {}; headers.forEach(function(header, col) { data[header] = row[col]; });
    return {rowNumber:index + 2, data:data};
  }).filter(function(item) { return item.data[headers[0]] !== ""; })};
}

function findRowByValue_(sheet, columnName, value) {
  const table = readSheetObjects_(sheet);
  if (table.headers.indexOf(columnName) < 0) throw new Error("COLUMN_NOT_FOUND:" + columnName);
  const matches = table.rows.filter(function(item) { return String(item.data[columnName]) === String(value); });
  if (matches.length > 1) throw new Error("DUPLICATE_KEY:" + columnName);
  return matches.length ? matches[0] : null;
}

function findUniqueRowByValue_(sheet, columnName, value) {
  return findRowByValue_(sheet, columnName, value);
}

function appendObjectRow_(sheet, data) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const row = headers.map(function(header) { return Object.prototype.hasOwnProperty.call(data, header) ? data[header] : ""; });
  sheet.appendRow(row);
}

function updateObjectRow_(sheet, rowNumber, patch) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const range = sheet.getRange(rowNumber, 1, 1, headers.length);
  const row = range.getValues()[0];
  headers.forEach(function(header, index) {
    if (Object.prototype.hasOwnProperty.call(patch, header)) row[index] = patch[header];
  });
  range.setValues([row]);
}

/** Authenticated route adapter: derives institution scope from the approved request, never from the browser. */
function provisionTenantForUser_(requestId,actor) {
  const request=mainRepositoryFind_("TenantRequests","request_id",requestId);
  if(!request) throw new Error("TENANT_REQUEST_NOT_FOUND");
  const userId=actor&&(actor.userId||actor.user_id);
  if(!userId||!actor.assignmentId)throw new Error("AUTH_ROLE_ASSIGNMENT_REQUIRED");
  const actorContext=createAuthorizedActorContext_(userId,TENANT_PROVISIONING_PERMISSION,"institution",request.institution_id,actor.assignmentId);
  return provisionApprovedTenant_(requestId,actorContext);
}


/** Institution-scoped tenant directory projection for authorized administrators. */
function listManagedTenants_(institutionId, actor) {
  requireActorPermission_(actor, "class.read", "institution", institutionId);
  return mainRepositoryList_("TenantDirectory", {institution_id:institutionId}, 1000).map(function(row) {
    return {
      tenantId:row.tenant_id,
      requestId:row.request_id,
      tenantCode:row.tenant_code,
      tenantName:row.tenant_name,
      status:row.tenant_status,
      organizationalUnitId:row.organizational_unit_id,
      lastHealthStatus:row.last_health_status || ""
    };
  });
}

/** List institution-scoped tenant requests for Admin Utama review. */
function listTenantRequests_(institutionId, actor) {
  requireActorPermission_(actor, "class.provision", "institution", institutionId);
  const users=mainRepositoryList_("Users",{},5000);
  const userById={};users.forEach(function(user){userById[String(user.user_id)]=user;});
  const roleAssignments=mainRepositoryList_("RoleAssignments",{institution_id:institutionId,role_code:"CLASS_ADMIN",assignment_status:"active"},5000);
  const tenants=mainRepositoryList_("TenantDirectory",{institution_id:institutionId},1000);
  const tenantByRequest={};tenants.forEach(function(tenant){tenantByRequest[String(tenant.request_id)]=tenant;});
  return mainRepositoryList_("TenantRequests", {institution_id:institutionId}, 1000)
    .map(function(row) {
      const tenant=tenantByRequest[String(row.request_id)]||null;
      return {
        requestId:row.request_id,
        tenantId:tenant?tenant.tenant_id:"",
        tenantCode:row.requested_tenant_code,
        tenantName:row.requested_tenant_name,
        organizationalUnitId:row.organizational_unit_id,
        requestedBy:row.requested_by,
        requestedByName:(userById[String(row.requested_by)]||{}).full_name||"",
        adminAssigned:roleAssignments.some(function(a){return String(a.user_id)===String(row.requested_by)&&String(a.scope_id)===String(tenant&&tenant.tenant_id||"");}),
        reason:row.request_reason || "",
        status:row.request_status,
        createdAt:row.created_at,
        reviewedAt:row.reviewed_at || "",
        reviewNote:row.review_note || "",
        tenantStatus:tenant?tenant.tenant_status:""
      };
    });
}

/** Approve/reject a pending tenant request; provisioning is a separate explicit step. */
function reviewTenantRequest_(requestId, decision, note, actor, institutionId) {
  requireActorPermission_(actor, "class.provision", "institution", institutionId);
  const action=String(decision || "").toLowerCase();
  if(["approved","rejected"].indexOf(action)<0) throw new Error("INVALID_TENANT_REVIEW_DECISION");
  const reviewNote=String(note || "").trim().slice(0,500);
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(15000)) throw new Error("PROVISIONING_BUSY");
  let reviewed;
  try {
    const sheet=getRequiredSheet_(getMainDatabase_(),"TenantRequests");
    const request=findUniqueRowByValue_(sheet,"request_id",requestId);
    if(!request) throw new Error("TENANT_REQUEST_NOT_FOUND");
    if(String(request.data.institution_id)!==String(institutionId)) throw new Error("FORBIDDEN_SCOPE");
    if(String(request.data.request_status)!=="pending") throw new Error("TENANT_REQUEST_NOT_REVIEWABLE");
    const now=new Date().toISOString();
    updateObjectRow_(sheet,request.rowNumber,{
      request_status:action,reviewed_by:actor.userId||actor.user_id,reviewed_at:now,
      review_note:reviewNote,approved_at:action==="approved"?now:"",updated_at:now
    });
    reviewed={requestId:requestId,decision:action,reviewedAt:now};
  } finally { lock.releaseLock(); }
  writeAuditEvent_({
    actorUserId:actor.userId||actor.user_id,actionCode:"TENANT_REQUEST_"+action.toUpperCase(),
    targetType:"tenant_request",targetId:requestId,outcome:"success",
    detail:{institutionId:institutionId,note:reviewNote}
  });
  return reviewed;
}

/** List only active tenants the authenticated user can read academically. */
function listAccessibleTenants_(actor) {
  const userId=actor&&actor.userId;
  if(!userId)throw new Error("AUTH_REQUIRED");
  const tenants=mainRepositoryList_("TenantDirectory",{tenant_status:"active"},5000);
  return tenants.filter(function(tenant){
    return !!actor.assignmentId && authorizeTenantAction_(userId,"course.read",tenant.tenant_id,actor.assignmentId);
  }).map(function(tenant){
    return {tenantId:tenant.tenant_id,tenantCode:tenant.tenant_code,tenantName:tenant.tenant_name,
      organizationalUnitId:tenant.organizational_unit_id};
  });
}
