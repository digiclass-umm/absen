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
  assert.match(auth, /function authenticateWithSecret_\(identifier, secret, selectedRole, context\)[\s\S]*?beginLoginPreAuth_\(/);
  assert.match(auth, /credential:\s*credentials\[0\]/);
  assert.match(session, /LockService\.getScriptLock\(\)/);
  assert.match(session, /credentialSnapshotMatches_\(currentCredential, expectedCredential\)/);\n  assert.match(session, /assignment_id:assignment\.assignment_id/);\n  assert.match(session, /function validateAuthSession_\(token\)[\s\S]*?isAssignmentScopeActiveForSession_\(assignment\)/);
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


test("session creation rejects a credential rotated after password verification", () => {
  const context = vm.createContext({
    CREDENTIAL_KDF_ALGORITHM_: "PBKDF2-HMAC-SHA256",
    LockService: { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } },
    Utilities: { getUuid() { return "00000000-0000-4000-8000-000000000001"; } },
    mainRepositoryFind_(sheet) {
      if (sheet === "Users") return { user_id: "user-one", account_status: "active" };
      if (sheet === "RoleAssignments") return { assignment_id:"assignment-one", user_id:"user-one",
        role_code:"STUDENT", scope_type:"tenant", scope_id:"tenant-one",
        institution_id:"institution-one", assignment_status:"active", updated_at:"2026-12-31T00:00:00.000Z" };
      return null;
    },
    isRoleAssignmentCurrentlyActive_() { return true; },
    isAssignmentScopeActiveForSession_() { return true; },
    mainRepositoryList_() {
      return [{ credential_id: "cred-one", updated_at: "2026-12-31T00:02:00.000Z",
        verifier: "new-verifier", salt: "new-salt", algorithm: "PBKDF2-HMAC-SHA256",
        pepper_version: "1", credential_status: "active" }];
    },
    credentialSnapshotMatches_(current, expected) {
      return current.credential_id === expected.credential_id &&
        current.updated_at === expected.updated_at && current.verifier === expected.verifier;
    },
    getRequiredSheet_() { return {}; },
    getMainDatabase_() { return {}; },
    hashSessionToken_() { return "token-hash"; },
    repositoryAppend_() { throw new Error("SESSION_MUST_NOT_BE_WRITTEN"); }
  });
  const source = fs.readFileSync(path.join(gas, "SessionService.gs"), "utf8");
  vm.runInContext(source, context);
  const verifiedSnapshot = {
    credential_id: "cred-one", updated_at: "2026-12-31T00:01:00.000Z",
    verifier: "old-verifier", salt: "old-salt", algorithm: "PBKDF2-HMAC-SHA256",
    pepper_version: "1", credential_status: "active"
  };
  assert.throws(
    () => context.createAuthSession_("user-one", {}, verifiedSnapshot, { assignment_id:"assignment-one" }),
    /AUTH_CREDENTIAL_CHANGED_RETRY/
  );
});

test("session token hashing fails closed when the session pepper is absent", () => {
  const context = vm.createContext({
    PropertiesService: {
      getScriptProperties() { return { getProperty() { return null; } }; }
    }
  });
  const source = fs.readFileSync(path.join(gas, "SessionService.gs"), "utf8");
  vm.runInContext(source, context);
  assert.throws(() => context.hashSessionToken_("opaque-token"), /AUTH_SESSION_PEPPER_MISSING/);
});

test("main repository compare-and-update rejects stale credential snapshots", () => {
  let updateCount = 0;
  const stored = { credential_id: "cred-one", updated_at: "new-version", verifier: "new-verifier" };
  const context = vm.createContext({
    repositoryWithLock_(callback) { return callback(); },
    getRequiredSheet_() { return {}; },
    getMainDatabase_() { return {}; },
    repositoryFindOne_() { return stored; },
    repositoryUpdateByKey_(_sheet, _key, _value, patch) { updateCount++; Object.assign(stored, patch); return true; }
  });
  const source = fs.readFileSync(path.join(gas, "DatabaseMainRepository.gs"), "utf8");
  vm.runInContext(source, context);
  assert.throws(() => context.mainRepositoryUpdateIfUnchanged_(
    "Credentials", "credential_id", "cred-one",
    { credential_id: "cred-one", updated_at: "old-version", verifier: "old-verifier" },
    { verifier: "replacement" }
  ), /REPOSITORY_CONFLICT/);
  assert.equal(updateCount, 0);
  assert.equal(stored.verifier, "new-verifier");
});
