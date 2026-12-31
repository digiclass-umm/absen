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
const sandbox = {
  Date, String, isFinite, Error,
  CREDENTIAL_KDF_ALGORITHM_: 'PBKDF2-HMAC-SHA256',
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
    return null;
  }
};
vm.runInNewContext(source, sandbox, { filename: 'SessionService.gs' });
sandbox.hashSessionToken_ = () => 'fixed-token-hash';

function resetCredential(updatedAt) {
  sessions = [{
    session_id: 'session-one',
    user_id: 'user-one',
    session_token_hash: 'fixed-token-hash',
    session_status: 'active',
    issued_at: issuedAt,
    expires_at: expiresAt,
    revoked_at: ''
  }];
  credentials = [{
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
      user_id: 'user-one',
      credential_status: 'active',
      verifier: 'stored-verifier',
    algorithm: 'PBKDF2-HMAC-SHA256',
      updated_at: new Date(now - 120_000).toISOString()
    },
    {
      user_id: 'user-one',
      credential_status: 'active',
      verifier: 'stored-verifier',
    algorithm: 'PBKDF2-HMAC-SHA256',
      updated_at: new Date(now - 120_000).toISOString()
    }
  );
  assert.equal(sandbox.validateAuthSession_('opaque-session-token-with-sufficient-length'), null);
});
