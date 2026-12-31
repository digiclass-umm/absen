import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const client = read("../gas/Client.js.html");
const router = read("../gas/Router.gs");
const sessions = read("../gas/SessionService.gs");
const index = read("../gas/Index.html");
const design = read("../docs/PERSISTENT_SESSION_TRANSPORT_DESIGN.md");

test("browser persists only a server-validated opaque session token, never a PIN", () => {
  assert.match(client, /PERSISTENT_SESSION_STORAGE_KEY\s*=\s*"digiclass\.session\.v1"/);
  assert.match(client, /if\(!\/\^\[a-f0-9\]\{80,256\}\$\/i\.test\(token\)\)\{window\.localStorage\.removeItem\(PERSISTENT_SESSION_STORAGE_KEY\)/);
  assert.match(client, /function persistSessionToken\(token\)[\s\S]*?localStorage\.setItem\(PERSISTENT_SESSION_STORAGE_KEY,token\)/);
  assert.match(client, /if \(!result \|\| !result\.success \|\| !result\.data \|\| !result\.data\.authorization\) throw/);
  const startBlock=client.slice(client.indexOf("function startSession"),client.indexOf("function restorePersistentSession"));
  assert.ok(startBlock.indexOf('api("auth.me",{})') < startBlock.indexOf("persistSessionToken(token);"));
  assert.doesNotMatch(client, /localStorage\.setItem\([^\n]*(?:secret|pin|password)/i);
});

test("session restoration uses the role verified by the server, not the saved UI preference", () => {
  assert.match(client, /function restorePersistentSession\(\)/);
  assert.match(client, /restorePersistentSession\(\);/);
  assert.match(client, /window\.addEventListener\("storage",function\(event\)/);
  assert.match(client, /if\(event\.key!==PERSISTENT_SESSION_STORAGE_KEY&&event\.key!==null\)return/);
  assert.match(client, /if\(previousToken\)DigiClassApi\.call\("auth\.logout",\{\},previousToken\)/);
  assert.match(client, /const verifiedRole=result\.data\.sessionRole/);
  assert.match(router, /sessionRole:session\.roleCode/);
  assert.match(router, /sessionAssignmentId:session\.assignmentId/);
});

test("logout clears browser persistence and sends the current token for server revocation", () => {
  assert.match(client, /function clearPersistentSession\(\)[\s\S]*?localStorage\.removeItem\(PERSISTENT_SESSION_STORAGE_KEY\)/);
  assert.match(client, /clearPersistentSession\(\);state\.token="";/);
  assert.match(client, /DigiClassApi\.call\("auth\.logout",\{\},token\)/);
  assert.match(index, /class="user-summary"[\s\S]*?id="userName"[\s\S]*?id="logoutButton"/);
});

test("server persistent sessions have a bounded 30-day lifetime and retain hashed bearer tokens", () => {
  assert.match(sessions, /AUTH_SESSION_DEFAULT_TTL_SECONDS\s*=\s*30\s*\*\s*24\s*\*\s*60\s*\*\s*60/);
  assert.match(sessions, /AUTH_SESSION_MAX_TTL_SECONDS\s*=\s*30\s*\*\s*24\s*\*\s*60\s*\*\s*60/);
  assert.match(sessions, /session_token_hash:hashSessionToken_\(token\)/);
  assert.match(sessions, /computeHmacSha256Signature\(token,secret/);
});

test("public login remains fail-closed until runtime security gates pass", () => {
  assert.match(router, /if\(action==="auth\.login" \|\| action==="auth\.completePreAuth"\) return apiResponse_\(false,null,"AUTH_TRANSPORT_NOT_ENABLED"\)/);
  assert.match(design, /Web Storage is readable by JavaScript/);
  assert.match(design, /does not activate them/);
});
