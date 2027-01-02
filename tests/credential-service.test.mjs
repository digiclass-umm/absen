import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/CredentialService.gs', import.meta.url), 'utf8');
const properties = new Map([['DIGICLASS_CREDENTIAL_PEPPER_V1', 'p'.repeat(80)]]);
let uuidCounter = 0;
function signed(bytes) { return Array.from(bytes, (value) => value > 127 ? value - 256 : value); }
const sandbox = {
  String, Number, Date, Math, JSON, Error, isFinite,
  Utilities: {
    getUuid() { uuidCounter += 1; return '00000000-0000-4000-8000-' + String(uuidCounter).padStart(12, '0'); },
    newBlob(value) { return { getBytes: () => signed(Buffer.from(String(value), 'utf8')) }; },
    base64DecodeWebSafe(value) {
      const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
      return signed(Buffer.from(normalized + '='.repeat((4 - normalized.length % 4) % 4), 'base64'));
    },
    base64EncodeWebSafe(value) { return Buffer.from(value.map((byte) => byte & 255)).toString('base64url'); },
    base64Encode(value) { return Buffer.from(value.map((byte) => byte & 255)).toString('base64'); },
    computeHmacSha256Signature(value, key) {
      const data = Array.isArray(value) ? Buffer.from(value.map((byte) => byte & 255)) : Buffer.from(String(value));
      const secret = Array.isArray(key) ? Buffer.from(key.map((byte) => byte & 255)) : Buffer.from(String(key));
      return signed(crypto.createHmac('sha256', secret).update(data).digest());
    }
  },
  LockService: { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } },
  PropertiesService: {
    getScriptProperties() {
      return {
        getProperty(key) { return properties.get(key) || null; },
        setProperty(key, value) { properties.set(key, value); }
      };
    }
  }
};
vm.runInNewContext(source, sandbox, { filename: 'CredentialService.gs' });

test('PBKDF2-HMAC-SHA256 matches the RFC 8018 known-answer vector', () => {
  const salt = signed(Buffer.from('salt'));
  const actual = Buffer.from(sandbox.credentialPbkdf2Sha256_(signed(Buffer.from('password')), salt, 1, 32).map((b) => b & 255));
  const expected = crypto.pbkdf2Sync('password', 'salt', 1, 32, 'sha256');
  assert.equal(actual.toString('hex'), expected.toString('hex'));
});

test('credential verifier matches PBKDF2 output protected by Script Properties pepper', () => {
  const saltBytes = Buffer.from('test-salt');
  const salt = saltBytes.toString('base64url');
  const derived = crypto.pbkdf2Sync('correct horse battery staple', saltBytes, 12000, 32, 'sha256');
  const expected = crypto.createHmac('sha256', 'p'.repeat(80)).update(derived).digest('base64url');
  assert.equal(sandbox.deriveCredentialVerifier_('correct horse battery staple', salt, 12000), expected);
});

test('new credential records use the explicitly accepted 500 PBKDF2 iterations, unique salts, and store no plaintext secret', () => {
  const first = sandbox.createCredentialRecord_('user-1', 'a-secure-password-123', 'PASSWORD', 'admin-1', true);
  const second = sandbox.createCredentialRecord_('user-2', 'a-secure-password-123', 'PASSWORD', 'admin-1', true);
  assert.notEqual(first.salt, second.salt);
  assert.equal(first.algorithm, 'PBKDF2-HMAC-SHA256');
  assert.equal(JSON.parse(first.parameters_json).iterations, 500);
  assert.equal(first.credential_status, 'active');
  assert.equal(first.must_change_at_next_login, true);
  assert.equal(Object.values(first).includes('a-secure-password-123'), false);
  assert.equal(sandbox.verifyCredentialRecord_(first, 'a-secure-password-123'), true);
  assert.equal(sandbox.verifyCredentialRecord_(first, 'wrong-password-123'), false);
});

test('credential policy rejects weak password and malformed PIN', () => {
  assert.throws(() => sandbox.credentialSecretPolicy_('short', 'PASSWORD'), /VALIDATION_CREDENTIAL_SECRET/);
  assert.throws(() => sandbox.credentialSecretPolicy_('12ab56', 'PIN'), /VALIDATION_CREDENTIAL_SECRET/);
  assert.throws(() => sandbox.credentialSecretPolicy_('123456', 'PASSWORD'), /VALIDATION_CREDENTIAL_SECRET/);
});

test('invalid KDF iteration parameters fail closed', () => {
  const salt = Buffer.from('salt').toString('base64url');
  assert.throws(() => sandbox.deriveCredentialVerifier_('password', salt, 499), /AUTH_CREDENTIAL_PARAMETERS_INVALID/);
  assert.throws(() => sandbox.deriveCredentialVerifier_('password', salt, 1000001), /AUTH_CREDENTIAL_PARAMETERS_INVALID/);
});

test('GAS KDF diagnostic uses stepped profiles without changing configured credential iterations', () => {
  const result = sandbox.runCredentialKdfRuntimeCheck_();
  assert.equal(result.knownAnswerPassed, true);
  assert.equal(result.configuredIterations, 500);
  assert.equal(result.loginEnabled, false);
  assert.deepEqual(Array.from(result.measurements, (item) => item.iterations), [100, 250, 500, 1000]);
  assert.ok(result.measurements.every((item) =>
    Number.isFinite(item.durationMs) && item.durationMs >= 0 &&
    item.sampleCount === 7 && item.samplesMs.length === 7 &&
    item.minMs <= item.medianMs && item.medianMs <= item.maxMs &&
    item.p95Ms >= item.medianMs
  ));
});
