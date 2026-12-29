import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/AuthService.gs', import.meta.url), 'utf8');
let credentials = [];
let providerCalls = [];
let updates = [];
let revoked = [];
let auditEvents = [];
const sandbox = {
  String, Date, isFinite, Error,
  mainRepositoryList_(_sheet, filters) {
    if (_sheet !== 'Credentials') return [];
    return credentials.filter((item) => Object.entries(filters || {}).every(([key, value]) =>
      String(item[key]) === String(value)
    ));
  },
  mainRepositoryUpdate_(sheet, key, value, patch) { updates.push({ sheet, key, value, patch }); },
  mainRepositoryFind_() { return { user_id: 'user-one' }; },
  callCredentialBroker_(operation, payload) {
    providerCalls.push({ operation, payload });
    return { rotated: true, uid: payload.uid };
  },
  revokeAllUserSessions_(userId, reason) { revoked.push({ userId, reason }); },
  writeAuditEvent_(event) { auditEvents.push(event); }
};
vm.runInNewContext(source, sandbox, { filename: 'AuthService.gs' });

test('missing or ambiguous active credential requires restricted account mode', () => {
  credentials = [];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
  credentials = [
    { user_id: 'user-one', credential_status: 'active', verifier: 'FIREBASE_AUTH', must_change_at_next_login: false },
    { user_id: 'user-one', credential_status: 'active', verifier: 'FIREBASE_AUTH', must_change_at_next_login: false }
  ];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
});

test('credential marked must-change keeps the restricted mode active', () => {
  credentials = [{
    user_id: 'user-one',
    credential_id: 'credential-one',
    credential_status: 'active',
    verifier: 'FIREBASE_AUTH',
    credential_type: 'password',
    must_change_at_next_login: true
  }];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
});

test('successful password rotation clears must-change and revokes every DigiClass session', () => {
  credentials = [{
    user_id: 'user-one',
    credential_id: 'credential-one',
    credential_status: 'active',
    verifier: 'FIREBASE_AUTH',
    credential_type: 'password',
    must_change_at_next_login: true
  }];
  providerCalls = [];
  updates = [];
  revoked = [];
  auditEvents = [];
  const result = sandbox.changeOwnCredentialSecret_('old-password', 'new-password-with-good-length', { userId: 'user-one' });
  assert.equal(result.reauthenticate, true);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].operation, 'rotate');
  assert.equal(updates[0].patch.must_change_at_next_login, false);
  assert.equal(revoked.length, 1);
  assert.equal(revoked[0].userId, 'user-one');
  assert.equal(revoked[0].reason, 'credential_changed');
  assert.equal(auditEvents[0].actionCode, 'CREDENTIAL_CHANGED');
});

test('weak password and malformed PIN are rejected before provider call', () => {
  credentials = [{
    user_id: 'user-one',
    credential_id: 'credential-one',
    credential_status: 'active',
    verifier: 'FIREBASE_AUTH',
    credential_type: 'password',
    must_change_at_next_login: true
  }];
  providerCalls = [];
  assert.throws(() => sandbox.changeOwnCredentialSecret_('old-password', 'short', { userId: 'user-one' }), /VALIDATION_CREDENTIAL_SECRET/);
  credentials[0].credential_type = 'pin';
  assert.throws(() => sandbox.changeOwnCredentialSecret_('old-pin', 'not-a-numeric-pin', { userId: 'user-one' }), /VALIDATION_CREDENTIAL_SECRET/);
  assert.equal(providerCalls.length, 0);
});
