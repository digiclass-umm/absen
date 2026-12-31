import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/AdminBootstrapService.gs', import.meta.url), 'utf8');
const sandbox = { String, Error };
vm.runInNewContext(source, sandbox, { filename: 'AdminBootstrapService.gs' });
const valid = { username: 'admin.utama', pin: '7'.repeat(6), fullName: 'Admin Utama', institutionId: 'ummaluku' };

test('Admin Utama bootstrap accepts operator-provided identity configuration', () => {
  const result = sandbox.validateSuperAdminBootstrapConfig_(valid);
  assert.equal(result.username, 'admin.utama');
  assert.equal(result.pin, valid.pin);
  assert.equal(result.institutionId, 'ummaluku');
});

test('Admin Utama bootstrap rejects missing, short, long, and non-numeric PIN values', () => {
  for (const pin of ['', '7'.repeat(5), '7'.repeat(13), 'secret']) {
    assert.throws(() => sandbox.validateSuperAdminBootstrapConfig_({ ...valid, pin }), /SUPER_ADMIN_BOOTSTRAP_PIN_INVALID/);
  }
});

test('Admin Utama bootstrap validates username, display name, and institution scope', () => {
  assert.throws(() => sandbox.validateSuperAdminBootstrapConfig_({ ...valid, username: 'Admin Utama' }), /SUPER_ADMIN_BOOTSTRAP_USERNAME_INVALID/);
  assert.throws(() => sandbox.validateSuperAdminBootstrapConfig_({ ...valid, fullName: 'A' }), /SUPER_ADMIN_BOOTSTRAP_NAME_INVALID/);
  assert.throws(() => sandbox.validateSuperAdminBootstrapConfig_({ ...valid, institutionId: '' }), /SUPER_ADMIN_BOOTSTRAP_INSTITUTION_INVALID/);
});

test('bootstrap is private, absent from public API routing, and removes the one-time PIN after success', () => {
  const router = fs.readFileSync(new URL('../gas/Router.gs', import.meta.url), 'utf8');
  assert.match(source, /function bootstrapSuperAdmin_\(\)/);
  assert.doesNotMatch(router, /bootstrapSuperAdmin_/);
  assert.match(source, /props\.deleteProperty\(keys\.pin\)/);
  assert.match(source, /createCredentialRecord_\(user\.user_id, config\.pin, 'PIN', 'SYSTEM_BOOTSTRAP', true\)/);
});
