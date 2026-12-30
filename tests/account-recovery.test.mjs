import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/AccountManagementService.gs', import.meta.url), 'utf8');
let user;
let identifiers;
let credentials;
let providerCalls;
let updates;
let revoked;
let audits;
let denyPermission = false;
const sandbox = {
  String, Date, Error,
  authorizeAction_(_userId, permission, scope, scopeId) { return !denyPermission && permission === 'account.recover' && scope === 'institution' && scopeId === 'inst-one'; },
  requireActorPermission_(_actor, permission, scope, scopeId) {
    if (denyPermission || permission !== 'account.recover' || scope !== 'institution' || scopeId !== 'inst-one') {
      throw new Error('ACCESS_DENIED');
    }
  },
  mainRepositoryFind_(_sheet, _key, _value) { return user; },
  mainRepositoryList_(sheet) {
    if (sheet === 'UserIdentifiers') return identifiers;
    if (sheet === 'Credentials') return credentials;
    return [];
  },
  isCredentialBrokerConfigured_() { return true; },
  callCredentialBroker_(operation, payload) {
    providerCalls.push({ operation, payload });
    return { provisioned: true, uid: payload.uid };
  },
  mainRepositoryUpdate_(sheet, key, value, patch) { updates.push({ sheet, key, value, patch }); },
  revokeAllUserSessions_(userId, reason) { revoked.push({ userId, reason }); return 2; },
  writeAuditEvent_(event) { audits.push(event); }
};
vm.runInNewContext(source, sandbox, { filename: 'AccountManagementService.gs' });

function reset(type = 'pin') {
  user = { user_id: 'user-one', account_status: 'active' };
  identifiers = [{ user_id: 'user-one', institution_id: 'inst-one', status: 'active' }];
  credentials = [{ credential_id: 'cred-one', user_id: 'user-one', credential_type: type,
    credential_status: 'active', verifier: 'FIREBASE_AUTH' }];
  providerCalls = []; updates = []; revoked = []; audits = []; denyPermission = false;
}

test('Admin Utama recovery provisions temporary secret, forces change, revokes sessions and audits', () => {
  reset();
  const result = sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one' }, 'inst-one');
  assert.equal(result.success, true);
  assert.equal(result.mustChangeAtNextLogin, true);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].operation, 'provision');
  assert.equal(providerCalls[0].payload.uid, 'user-one');
  assert.equal(providerCalls[0].payload.secret, '839174');
  assert.equal(updates[0].patch.must_change_at_next_login, true);
  assert.equal(revoked[0].reason, 'credential_recovery_started');
  assert.equal(audits[0].actionCode, 'ACCOUNT_CREDENTIAL_RECOVERED');
  assert.equal(JSON.stringify(result).includes('839174'), false);
});

test('recovery denies actors without account.recover permission', () => {
  reset();
  denyPermission = true;
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'staff' }, 'inst-one'), /ACCESS_DENIED/);
  assert.equal(providerCalls.length, 0);
});

test('recovery rejects ambiguous identities and credentials before provider call', () => {
  reset();
  identifiers.push({ user_id: 'user-one', institution_id: 'inst-one', status: 'active' });
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one' }, 'inst-one'), /USER_NOT_IN_INSTITUTION/);
  reset();
  credentials.push({ ...credentials[0], credential_id: 'cred-two' });
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', '839174', { userId: 'admin-one' }, 'inst-one'), /CREDENTIAL_CONFIGURATION_INVALID/);
  assert.equal(providerCalls.length, 0);
});

test('recovery validates temporary PIN/password policy before provider call', () => {
  reset();
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', 'badpin', { userId: 'admin-one' }, 'inst-one'), /VALIDATION_CREDENTIAL_SECRET/);
  reset('password');
  assert.throws(() => sandbox.recoverManagedAccountCredential_('user-one', 'short', { userId: 'admin-one' }, 'inst-one'), /VALIDATION_CREDENTIAL_SECRET/);
  assert.equal(providerCalls.length, 0);
});
