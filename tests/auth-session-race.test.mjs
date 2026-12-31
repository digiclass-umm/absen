import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const gas = path.join(root, "gas");

test("credential snapshot comparison rejects a credential changed after verification", () => {
  const context = vm.createContext({});
  const source = fs.readFileSync(path.join(gas, "CredentialService.gs"), "utf8");
  vm.runInContext(source, context);
  const original = {
    credential_id: "cred-1", updated_at: "2026-12-31T00:00:00.000Z",
    verifier: "verifier-a", salt: "salt-a", algorithm: "PBKDF2-HMAC-SHA256",
    pepper_version: "1", credential_status: "active"
  };
  assert.equal(context.credentialSnapshotMatches_(original, { ...original }), true);
  assert.equal(context.credentialSnapshotMatches_(original, { ...original, verifier: "verifier-b" }), false);
  assert.equal(context.credentialSnapshotMatches_(original, { ...original, updated_at: "2026-12-31T00:01:00.000Z" }), false);
});

test("session creation rechecks the verified credential under the write lock", () => {
  const auth = fs.readFileSync(path.join(gas, "AuthService.gs"), "utf8");
  const session = fs.readFileSync(path.join(gas, "SessionService.gs"), "utf8");
  const repository = fs.readFileSync(path.join(gas, "DatabaseMainRepository.gs"), "utf8");
  const recovery = fs.readFileSync(path.join(gas, "AccountManagementService.gs"), "utf8");
  const bootstrap = fs.readFileSync(path.join(gas, "AdminBootstrapService.gs"), "utf8");
  assert.match(auth, /createAuthSession_\(identity\.user\.user_id, context \|\| \{\}, verification\.credential\)/);
  assert.match(auth, /credential:\s*credentials\[0\]/);
  assert.match(session, /LockService\.getScriptLock\(\)/);
  assert.match(session, /credentialSnapshotMatches_\(currentCredential, expectedCredential\)/);
  assert.match(session, /repositoryAppend_\(getRequiredSheet_\(getMainDatabase_\(\), "AuthSessions"\)/);
  assert.match(repository, /function mainRepositoryUpdateIfUnchanged_/);
  assert.match(repository, /repositoryWithLock_\(function\(\)/);
  assert.match(auth, /mainRepositoryUpdateIfUnchanged_\("Credentials"/);
  assert.match(recovery, /mainRepositoryUpdateIfUnchanged_\("Credentials"/);
  assert.match(recovery, /credentialSnapshotExpectedValues_\(current\)/);
  assert.match(session, /function getSessionPepper_\(\)/);
  assert.match(session, /AUTH_SESSION_PEPPER_MISSING/);
  assert.doesNotMatch(session, /function getOrCreateSessionPepper_/);
  assert.match(bootstrap, /ensureSessionPepper_\(\)/);
});
