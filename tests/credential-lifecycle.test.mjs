import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/AuthService.gs', import.meta.url), 'utf8');
let credentials = [];
let updates = [];
let revoked = [];
let auditEvents = [];
const sandbox = {
  String, Date, isFinite, Error,
  CREDENTIAL_KDF_ALGORITHM_: 'PBKDF2-HMAC-SHA256',
  mainRepositoryList_(_sheet, filters) {
    if (_sheet !== 'Credentials') return [];
    return credentials.filter((item) => Object.entries(filters || {}).every(([key, value]) =>
      String(item[key]) === String(value)
    ));
  },
  mainRepositoryUpdate_(sheet, key, value, patch) { updates.push({ sheet, key, value, patch }); },
  mainRepositoryUpdateIfUnchanged_(sheet, key, value, expected, patch) {
    const current = credentials.find((item) => String(item[key]) === String(value));
    if (!current || !Object.entries(expected || {}).every(([field, expectedValue]) =>
      String(current[field] == null ? '' : current[field]) === String(expectedValue == null ? '' : expectedValue)
    )) throw new Error('REPOSITORY_CONFLICT');
    updates.push({ sheet, key, value, patch });
    Object.assign(current, patch);
  },
  credentialSnapshotExpectedValues_(credential) {
    return Object.fromEntries(['credential_id','updated_at','verifier','salt','algorithm','pepper_version','credential_status']
      .map((field) => [field, credential[field]]));
  },

  mainRepositoryFind_() { return { user_id: 'user-one' }; },
  verifyCredentialRecord_(credential, secret) { return secret === 'old-password' && credential.verifier === 'stored-verifier'; },
  createCredentialRecord_(userId, secret, type, actorId, mustChange) {
    if (type === 'pin' && !/^\\d{6,12}$/.test(secret)) throw new Error('VALIDATION_CREDENTIAL_SECRET');
    if (type === 'password' && secret.length < 12) throw new Error('VALIDATION_CREDENTIAL_SECRET');
    return { user_id: userId, credential_type: type, verifier: 'new-verifier', salt: 'new-salt',
      algorithm: 'PBKDF2-HMAC-SHA256', parameters_json: '{"iterations":120000,"keyLength":32,"version":1}',
      pepper_version: '1', must_change_at_next_login: mustChange, created_by: actorId };
  },
  revokeAllUserSessions_(userId, reason) { revoked.push({ userId, reason }); },
  writeAuditEvent_(event) { auditEvents.push(event); }
};
vm.runInNewContext(source, sandbox, { filename: 'AuthService.gs' });

function activeCredential(overrides = {}) {
  return { user_id: 'user-one', credential_id: 'credential-one', credential_status: 'active',
    verifier: 'stored-verifier', algorithm: 'PBKDF2-HMAC-SHA256', credential_type: 'password',
    must_change_at_next_login: true, ...overrides };
}

test('missing or ambiguous active credential requires restricted account mode', () => {
  credentials = [];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
  credentials = [activeCredential(), activeCredential({ credential_id: 'credential-two' })];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
});

test('credential marked must-change keeps the restricted mode active', () => {
  credentials = [activeCredential()];
  assert.equal(sandbox.isCredentialChangeRequired_('user-one'), true);
});

test('successful password rotation stores a new verifier and revokes every DigiClass session', () => {
  credentials = [activeCredential()];
  updates = [];
  revoked = [];
  auditEvents = [];
  const result = sandbox.changeOwnCredentialSecret_('old-password', 'new-password-with-good-length', { userId: 'user-one' });
  assert.equal(result.reauthenticate, true);
  const credentialUpdate = updates.find((item) => item.sheet === 'Credentials');
  assert.ok(credentialUpdate);
  assert.equal(credentialUpdate.patch.verifier, 'new-verifier');
  assert.equal(credentialUpdate.patch.must_change_at_next_login, false);
  assert.equal(revoked.length, 1);
  assert.equal(revoked[0].userId, 'user-one');
  assert.equal(revoked[0].reason, 'credential_changed');
  assert.equal(auditEvents[0].actionCode, 'CREDENTIAL_CHANGED');
});

test('wrong current secret cannot rotate the credential', () => {
  credentials = [activeCredential()];
  updates = [];
  assert.throws(() => sandbox.changeOwnCredentialSecret_('wrong-password', 'new-password-with-good-length', { userId: 'user-one' }), /AUTH_INVALID_CREDENTIALS/);
  assert.equal(updates.length, 0);
});

test('weak password and malformed PIN are rejected before verifier replacement', () => {
  credentials = [activeCredential()];
  updates = [];
  assert.throws(() => sandbox.changeOwnCredentialSecret_('old-password', 'short', { userId: 'user-one' }), /VALIDATION_CREDENTIAL_SECRET/);
  credentials[0].credential_type = 'pin';
  assert.throws(() => sandbox.changeOwnCredentialSecret_('old-password', 'not-a-numeric-pin', { userId: 'user-one' }), /VALIDATION_CREDENTIAL_SECRET/);
  assert.equal(updates.length, 0);
});
