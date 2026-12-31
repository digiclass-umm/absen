import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../gas/LoginPreAuthService.gs", import.meta.url), "utf8");
const routerSource = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const now = Date.now();
const issuedAt = new Date(now - 30_000).toISOString();
const assignment = {
  assignment_id:"assignment-1",user_id:"user-1",role_code:"STUDENT",
  scope_type:"tenant",scope_id:"tenant-1",institution_id:"institution-1",
  assignment_status:"active",updated_at:issuedAt
};
const credential = {
  credential_id:"credential-1",user_id:"user-1",credential_status:"active",
  algorithm:"PBKDF2-HMAC-SHA256",updated_at:issuedAt,verifier:"verifier"
};

function buildRuntime() {
  let challengeRows = [];
  let sessionCount = 0;
  let uuid = 0;
  const challengeSheet = {};
  const sandbox = {
    Date,String,Array,Object,Error,isFinite,JSON,
    LOGIN_PREAUTH_TTL_SECONDS_:120,
    LOGIN_PREAUTH_MAX_ATTEMPTS_:3,
    CREDENTIAL_KDF_ALGORITHM_:"PBKDF2-HMAC-SHA256",
    LockService:{getScriptLock(){return {tryLock(){return true;},releaseLock(){}};}},
    Utilities:{Charset:{UTF_8:"UTF-8"},getUuid(){uuid++;return "00000000-0000-4000-8000-"+String(uuid).padStart(12,"0");},computeHmacSha256Signature(value){return Array.from(String(value)).map(char=>char.charCodeAt(0));},base64EncodeWebSafe(bytes){return bytes.join("-");}},
    getSessionPepper_(){return "p".repeat(64)},
    getMainDatabase_(){return {};},
    getRequiredSheet_(){return challengeSheet;},
    mainRepositoryFind_(sheet,key,value){
      if(sheet==="Users"&&key==="user_id"&&value==="user-1")return {user_id:"user-1",account_status:"active",full_name:"Test User",primary_email:"test@example.com"};
      if(sheet==="RoleAssignments"&&key==="assignment_id"&&value==="assignment-1")return assignment;
      if(sheet==="TenantDirectory"&&key==="tenant_id"&&value==="tenant-1")return {tenant_id:"tenant-1",tenant_name:"Kelas A",institution_id:"institution-1",tenant_status:"active"};
      return null;
    },
    mainRepositoryList_(sheet,filters){
      const rows=sheet==="SecurityChallenges"?challengeRows:sheet==="Credentials"?[credential]:sheet==="RoleAssignments"?[assignment]:[];
      return rows.filter(row=>Object.entries(filters||{}).every(([key,value])=>String(row[key])===String(value)));
    },
    repositoryAppend_(_sheet,record){if(record.challenge_id)challengeRows.push({...record});return record;},
    repositoryUpdateByKey_(_sheet,key,value,patch){
      const row=challengeRows.find(item=>String(item[key])===String(value));
      if(!row)throw new Error("REPOSITORY_RECORD_NOT_FOUND");
      Object.assign(row,patch);return true;
    },
    credentialSnapshotMatches_(current,expected){return current.credential_id===expected.credential_id&&current.updated_at===expected.updated_at&&current.verifier===expected.verifier;},
    isRoleAssignmentCurrentlyActive_(item){return item.assignment_status==="active";},
    isAssignmentScopeActiveForSession_(){return true;},
    createLoginContextFingerprint_(){return "context-fingerprint";},
    hashLoginPreAuthToken_(){return "challenge-hash";},
    createAuthSessionUnderLock_(){sessionCount++;return {sessionId:"session-1",sessionToken:"opaque-session-token",assignmentId:assignment.assignment_id};},
    isCredentialChangeRequired_(){return false;}
  };
  vm.runInNewContext(source,sandbox,{filename:"LoginPreAuthService.gs"});
  sandbox.hashLoginPreAuthToken_ = () => "challenge-hash";
  sandbox.createLoginContextFingerprint_ = () => "context-fingerprint";
  return {
    api:sandbox,
    get challenges(){return challengeRows;},
    get sessionCount(){return sessionCount;},
    addChallenge(challenge){challengeRows.push(challenge);}
  };
}

function validChallenge(overrides={}) {
  return {
    challenge_id:"challenge-1",user_id:"user-1",identifier_id:"identifier-1",
    challenge_type:"login_pre_auth",challenge_hash:"challenge-hash",challenge_status:"pending",
    expires_at:new Date(now+60_000).toISOString(),attempt_count:0,max_attempts:3,
    issued_at:new Date(now-10_000).toISOString(),verified_at:new Date(now-10_000).toISOString(),
    consumed_at:"",revoked_at:"",created_by:"SYSTEM",purpose:"login_pre_auth",
    role_code:"STUDENT",assignment_ids_json:JSON.stringify([{assignment_id:"assignment-1",updated_at:issuedAt}]),
    selected_assignment_id:"",credential_id:"credential-1",credential_updated_at:issuedAt,
    context_fingerprint:"context-fingerprint",...overrides
  };
}

test("pre-auth challenge issuance stores only a hash and snapshots role assignment and credential versions", () => {
  const runtime=buildRuntime();
  const resolved={
    identity:{user:{user_id:"user-1"},identifier:{identifier_id:"identifier-1"}},
    roleCode:"STUDENT",assignments:[assignment]
  };
  const issued=runtime.api.issueLoginPreAuthChallenge_(resolved,credential,{deviceLabel:"Laptop",userAgent:"Browser"});
  assert.ok(issued.token.length>=40);
  assert.equal(runtime.challenges.length,1);
  assert.notEqual(runtime.challenges[0].challenge_hash,issued.token);
  assert.equal(runtime.challenges[0].purpose,"login_pre_auth");
  assert.equal(runtime.challenges[0].role_code,"STUDENT");
  assert.deepEqual(JSON.parse(runtime.challenges[0].assignment_ids_json),[{assignment_id:"assignment-1",updated_at:issuedAt}]);
  assert.equal(runtime.challenges[0].credential_id,"credential-1");
  assert.equal(runtime.challenges[0].context_fingerprint,"context-fingerprint");
});

test("pre-auth finalization consumes the challenge and creates one role-bound session", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge());
  const result=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  assert.equal(result.success,true);
  assert.equal(result.authorization.assignmentId,"assignment-1");
  assert.equal(runtime.challenges[0].challenge_status,"consumed");
  assert.equal(runtime.challenges[0].selected_assignment_id,"assignment-1");
  assert.equal(runtime.sessionCount,1);
});

test("a consumed pre-auth challenge cannot create a second session", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge());
  const first=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  const second=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  assert.equal(first.success,true);
  assert.equal(second.success,false);
  assert.equal(runtime.sessionCount,1);
});

test("an assignment not included in the server snapshot increments attempts and never creates a session", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge());
  const result=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-other",{});
  assert.equal(result.success,false);
  assert.equal(runtime.challenges[0].attempt_count,1);
  assert.equal(runtime.sessionCount,0);
});

test("pre-auth challenge rejects changed credential and revoked assignment snapshots", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge({credential_updated_at:"stale-version"}));
  const result=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  assert.equal(result.success,false);
  assert.equal(runtime.challenges[0].challenge_status,"revoked");
  assert.equal(runtime.sessionCount,0);
});

test("pre-auth challenge is rejected when the selected assignment version changes", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge());
  assignment.updated_at = new Date(now - 5_000).toISOString();
  const result=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  assert.equal(result.success,false);
  assert.equal(runtime.challenges[0].attempt_count,1);
  assert.equal(runtime.sessionCount,0);
  assignment.updated_at = issuedAt;
});

test("expired pre-auth challenge is marked expired and cannot create a session", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge({expires_at:new Date(now - 1_000).toISOString()}));
  const result=runtime.api.completeLoginPreAuth_("a-valid-preauth-token-with-at-least-40-characters","assignment-1",{});
  assert.equal(result.success,false);
  assert.equal(runtime.challenges[0].challenge_status,"expired");
  assert.equal(runtime.sessionCount,0);
});

test("pre-auth challenge issuance revokes an older pending challenge for the same user", () => {
  const runtime=buildRuntime();
  runtime.addChallenge(validChallenge({challenge_id:"old-challenge"}));
  const resolved={
    identity:{user:{user_id:"user-1"},identifier:{identifier_id:"identifier-1"}},
    roleCode:"STUDENT",assignments:[assignment]
  };
  runtime.api.issueLoginPreAuthChallenge_(resolved,credential,{});
  assert.equal(runtime.challenges[0].challenge_status,"revoked");
  assert.equal(runtime.challenges.length,2);
  assert.equal(runtime.challenges[1].challenge_status,"pending");
});

test("both public login stages remain disabled until runtime release gates pass", () => {
  assert.match(routerSource, /action==="auth\.login" \|\| action==="auth\.completePreAuth"/);
  assert.match(routerSource, /AUTH_TRANSPORT_NOT_ENABLED/);
});
