import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/AccountManagementService.gs', import.meta.url), 'utf8');
let user, identifiers, credentials, updates, revoked, audits;
let denyPermission = false;
const sandbox = {
  String, Date, Error,
  CREDENTIAL_KDF_ALGORITHM_: 'PBKDF2-HMAC-SHA256',
  authorizeAction_(_userId, permission, scope, scopeId) {
    return !denyPermission && permission === 'account.recover' && scope === 'institution' && scopeId === 'inst-one';
  },
  mainRepositoryFind_() { return user; },
  mainRepositoryList_(sheet) { return sheet === 'UserIdentifiers' ? identifiers : sheet === 'Credentials' ? credentials : []; },
  createCredentialRecord_(userId, secret, type, actorId, mustChange) {
    if (type === 'pin' && !/^\d{6,12}$/.test(secret)) throw new Error('VALIDATION_CREDENTIAL_SECRET');
    if (type === 'password' && secret.length < 12) throw new Error('VALIDATION_CREDENTIAL_SECRET');
    return { user_id: userId, credential_type: type, verifier: 'new-derived-verifier', salt: 'new-salt',
      algorithm: 'PBKDF2-HMAC-SHA256', parameters_json: '{"iterations":120000,"keyLength":32,"version":1}',
      pepper_version: '1', must_change_at_next_login: mustChange, created_by: actorId };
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

  revokeAllUserSessions_(userId, reason) { revoked.push({ userId, reason }); return 2; },
  writeAuditEvent_(event) { audits.push(event); }
};
vm.runInNewContext(source, sandbox, { filename: 'AccountManagementService.gs' });

function reset(type = 'pin') {
  user = { user_id: 'user-one', account_status: 'active' };
  identifiers = [{ user_id: 'user-one', institution_id: 'inst-one', status: 'active' }];
  credentials = [{ credential_id: 'cred-one', user_id: 'user-one', credential_type: type,
    credential_status: 'active', verifier: 'old-derived-verifier', algorithm: 'PBKDF2-HMAC-SHA256' }];
  updates = []; revoked = []; audits = []; denyPermission = false;
}

test('Admin Utama recovery replaces local verifier, forces change, revokes sessions and audits', () => {
  reset();
  const result = sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one', assignmentId: 'assignment-one' }, 'inst-one');
  assert.equal(result.success, true);
  assert.equal(result.mustChangeAtNextLogin, true);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].patch.verifier, 'new-derived-verifier');
  assert.equal(updates[0].patch.must_change_at_next_login, true);
  assert.equal(revoked[0].reason, 'credential_recovery_started');
  assert.equal(audits[0].actionCode, 'ACCOUNT_CREDENTIAL_RECOVERED');
  assert.equal(JSON.stringify(result).includes('839174'), false);
});

test('recovery denies actors without account.recover permission', () => {
  reset(); denyPermission = true;
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'staff', assignmentId: 'assignment-one' }, 'inst-one'), /ACCESS_DENIED/);
  assert.equal(updates.length, 0);
});

test('recovery rejects ambiguous identities and credentials', () => {
  reset(); identifiers.push({ user_id: 'user-one', institution_id: 'inst-one', status: 'active' });
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one', assignmentId: 'assignment-one' }, 'inst-one'), /USER_NOT_IN_INSTITUTION/);
  reset(); credentials.push({ ...credentials[0], credential_id: 'cred-two' });
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one', assignmentId: 'assignment-one' }, 'inst-one'), /CREDENTIAL_CONFIGURATION_INVALID/);
});

test('recovery validates temporary PIN/password policy before changing verifier', () => {
  reset();
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', 'badpin', { userId: 'admin-one', assignmentId: 'assignment-one' }, 'inst-one'), /VALIDATION_CREDENTIAL_SECRET/);
  reset('password');
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', 'short', { userId: 'admin-one', assignmentId: 'assignment-one' }, 'inst-one'), /VALIDATION_CREDENTIAL_SECRET/);
  assert.equal(updates.length, 0);
});
