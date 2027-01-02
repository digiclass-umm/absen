import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/SessionService.gs', import.meta.url), 'utf8');
const now = Date.now();
const issuedAt = new Date(now - 60_000).toISOString();
const expiresAt = new Date(now + 60 * 60 * 1000).toISOString();
let sessions = [];
let credentials = [];
const assignment = {
  assignment_id:'assignment-one', user_id:'user-one', role_code:'STUDENT',
  scope_type:'tenant', scope_id:'tenant-one', institution_id:'institution-one',
  assignment_status:'active', updated_at:issuedAt
};
const sandbox = {
  Date, String, isFinite, Error,
  CREDENTIAL_KDF_ALGORITHM_: 'PBKDF2-HMAC-SHA256',
  LockService:{getScriptLock(){return {tryLock(){return true;},releaseLock(){}};}},
  Utilities:{getUuid(){return '00000000-0000-4000-8000-000000000001';}},
  getRequiredSheet_(){return {};},
  getMainDatabase_(){return {};},
  repositoryAppend_(_sheet,record){sessions.push(record);},
  credentialSnapshotMatches_(current,expected){
    return current.credential_id===expected.credential_id&&current.updated_at===expected.updated_at&&current.verifier===expected.verifier;
  },
  hashSessionToken_() { return 'fixed-token-hash'; },
  mainRepositoryList_(sheet, filters) {
    const rows = sheet === 'AuthSessions' ? sessions : sheet === 'Credentials' ? credentials : [];
    return rows.filter((row) => Object.entries(filters || {}).every(([key, value]) =>
      String(row[key]) === String(value)
    ));
  },
  mainRepositoryFind_(sheet, key, value) {
    if (sheet === 'Users' && key === 'user_id' && value === 'user-one') {
      return { user_id: 'user-one', account_status: 'active' };
    }
    if (sheet === 'RoleAssignments' && key === 'assignment_id' && value === 'assignment-one') return assignment;
    if (sheet === 'TenantDirectory' && key === 'tenant_id' && value === 'tenant-one') {
      return { tenant_id:'tenant-one', institution_id:'institution-one', organizational_unit_id:'unit-one', tenant_status:'active' };
    }
    if (sheet === 'OrganizationalUnits' && key === 'unit_id' && value === 'unit-one') {
      return { unit_id:'unit-one', institution_id:'institution-one', status:'active', unit_type:'department' };
    }
    return null;
  },
  isRoleAssignmentCurrentlyActive_(item) { return item && item.assignment_status === 'active'; }
};
vm.runInNewContext(source, sandbox, { filename: 'SessionService.gs' });
sandbox.hashSessionToken_ = () => 'fixed-token-hash';

function resetCredential(updatedAt, sessionCredentialUpdatedAt = new Date(now - 120_000).toISOString()) {
  sessions = [{
    session_id: 'session-one',
    user_id: 'user-one',
    session_token_hash: 'fixed-token-hash',
    session_status: 'active',
    issued_at: issuedAt,
    expires_at: expiresAt,
    revoked_at: '',
    assignment_id:'assignment-one', role_code:'STUDENT', scope_type:'tenant',
    scope_id:'tenant-one', institution_id:'institution-one',
    assignment_updated_at:issuedAt, credential_id:'credential-one',
    credential_updated_at:sessionCredentialUpdatedAt
  }];
  credentials = [{
    credential_id:'credential-one',
    user_id: 'user-one',
    credential_status: 'active',
    verifier: 'stored-verifier',
    algorithm: 'PBKDF2-HMAC-SHA256',
    updated_at: updatedAt
  }];
}

test('valid session is accepted when credential version predates session issuance', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  const result = sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length');
  assert.equal(result.userId, 'user-one');
});

test('session issued before a credential rotation is rejected', () => {
  resetCredential(new Date(now - 30_000).toISOString());
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
});

test('session is rejected if credential state is missing or ambiguous', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  credentials = [];
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
  credentials.push(
    {
      credential_id:'credential-one',
      user_id: 'user-one',
      credential_status: 'active',
      verifier: 'stored-verifier',
    algorithm: 'PBKDF2-HMAC-SHA256',
      updated_at: new Date(now - 120_000).toISOString()
    },
    {
      credential_id:'credential-two',
      user_id: 'user-one',
      credential_status: 'active',
      verifier: 'stored-verifier',
    algorithm: 'PBKDF2-HMAC-SHA256',
      updated_at: new Date(now - 120_000).toISOString()
    }
  );
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
});

test('session is rejected immediately after its role assignment is revoked', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  assignment.assignment_status = 'revoked';
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
  assignment.assignment_status = 'active';
});

test('session is rejected when its tenant scope is no longer active', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  const originalFind = sandbox.mainRepositoryFind_;
  sandbox.mainRepositoryFind_ = function(sheet, key, value) {
    if (sheet === 'TenantDirectory') return { tenant_id:'tenant-one', institution_id:'institution-one', tenant_status:'suspended' };
    return originalFind(sheet, key, value);
  };
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
  sandbox.mainRepositoryFind_ = originalFind;
});

test('new session stores the exact role, assignment, scope, and credential binding', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  const session = sandbox.createAuthSession_('user-one', {deviceLabel:'test device'}, credentials[0], assignment);
  assert.equal(session.assignmentId, 'assignment-one');
  assert.equal(session.roleCode, 'STUDENT');
  assert.equal(sessions[1].assignment_id, 'assignment-one');
  assert.equal(sessions[1].scope_type, 'tenant');
  assert.equal(sessions[1].scope_id, 'tenant-one');
  assert.equal(sessions[1].credential_id, 'credential-one');
});

test('session is rejected when its assignment version changes', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  assignment.updated_at = new Date(now - 10_000).toISOString();
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
  assignment.updated_at = issuedAt;
});

test('session is rejected when the role is paired with an invalid scope type', () => {
  resetCredential(new Date(now - 120_000).toISOString());
  assignment.role_code = 'SUPER_ADMIN';
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
  assignment.role_code = 'STUDENT';
});
