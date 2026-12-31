#!/usr/bin/env node
/**
 * Static contract checks for the DigiClass UMM - Absen GAS project.
 * No Google services are called and no Spreadsheet/GAS code is executed.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const gasDir = path.join(root, "gas");
const files = fs.readdirSync(gasDir).filter((name) => name.endsWith(".gs"));
const sources = new Map(files.map((name) => [name, fs.readFileSync(path.join(gasDir, name), "utf8")]));
const allSource = [...sources.values()].join("\n");
const failures = [];
const checks = [];

function assert(condition, message) {
  if (condition) checks.push(message);
  else failures.push(message);
}
function schemaFrom(source, constantName) {
  const marker = `const ${constantName} = [`;
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`Tidak menemukan ${constantName}`);
  const arrayStart = source.indexOf("[", start);
  let depth = 0, inString = false, escaped = false;
  for (let i = arrayStart; i < source.length; i++) {
    const c = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return JSON.parse(source.slice(arrayStart, i + 1));
  }
  throw new Error(`Array skema ${constantName} tidak tertutup`);
}

assert(files.length > 0, "File GAS ditemukan");
for (const [name, source] of sources) {
  const result = spawnSync(process.execPath, ["--check"], { input: source, encoding: "utf8" });
  assert(result.status === 0, `Sintaks JavaScript: gas/${name}${result.status === 0 ? "" : " — " + (result.stderr || result.stdout).trim()}`);
}

const declarations = [...allSource.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
const publicFunctions = declarations.filter((name) => !name.endsWith("_"));
const expectedPublicFunctions = ["apiDispatch", "doGet", "runCredentialKdfRuntimeCheck", "runNonProductionMainDatabaseBootstrap"];
assert(JSON.stringify([...new Set(publicFunctions)].sort()) === JSON.stringify(expectedPublicFunctions),
  "Permukaan fungsi publik GAS hanya dispatcher, doGet, dan benchmark non-produksi");
const credentialServiceForEntrypoint = sources.get("CredentialService.gs") || "";
assert(/function runCredentialKdfRuntimeCheck\s*\(\)\s*\{\s*const result = runCredentialKdfRuntimeCheck_\(\);/.test(credentialServiceForEntrypoint),
  "Entry point benchmark KDF hanya membungkus diagnostik internal");

const nonprodBootstrap = sources.get("NonProductionMainDatabaseBootstrap.gs") || "";
assert(/function runNonProductionMainDatabaseBootstrap\\s*\\(\\)/.test(nonprodBootstrap) &&
  /DIGICLASS_NONPRODUCTION_BOOTSTRAP_ENABLED/.test(nonprodBootstrap),
  "Bootstrap Database Utama non-produksi memerlukan flag operator eksplisit");
assert(/DIGICLASS_NONPROD_MAIN_DATABASE_ID/.test(nonprodBootstrap) &&
  /DIGICLASS_MAIN_DATABASE_ID/.test(nonprodBootstrap),
  "Database pengujian memakai properti ID terpisah dan memeriksa perbedaan dari produksi");
assert(!/setProperty\\(\\s*MAIN_DATABASE_PROPERTY_KEY/.test(nonprodBootstrap),
  "Bootstrap non-produksi tidak pernah mengubah properti ID database produksi");
assert(/SpreadsheetApp\\.create\\(NONPROD_MAIN_DATABASE_NAME_\\)/.test(nonprodBootstrap),
  "Spreadsheet pengujian dibuat dengan nama non-produksi yang eksplisit");
assert(/credentialsCreated:0/.test(nonprodBootstrap) &&
  /Credentials","AccountSecurity","AuthSessions","SecurityChallenges","AuthRateEvents"/.test(nonprodBootstrap),
  "Bootstrap demo tidak membuat credential, sesi, atau data keamanan sensitif");

const helpers = new Set(declarations);
const helperCalls = new Set([...allSource.matchAll(/\b([A-Za-z_$][\w$]*_)\s*\(/g)].map((m) => m[1]));
const unresolved = [...helperCalls].filter((name) => !helpers.has(name));
assert(unresolved.length === 0, "Seluruh pemanggilan helper internal memiliki definisi" + (unresolved.length ? ": " + unresolved.join(", ") : ""));

const mainSource = sources.get("MainDatabase.gs") || "";
const classSource = sources.get("ClassDatabase.gs") || "";
for (const [source, constant, expected, label] of [
  [mainSource, "MAIN_DATABASE_SCHEMA", 19, "Database Utama"],
  [classSource, "CLASS_DATABASE_SCHEMA", 30, "Database Kelas"]
]) {
  try {
    const schema = schemaFrom(source, constant);
    const names = schema.map((item) => item.name);
    const duplicateSheets = names.filter((name, i) => names.indexOf(name) !== i);
    const duplicateHeaders = schema.flatMap((item) => {
      const seen = new Set();
      return item.headers.filter((header) => seen.has(header) || !seen.add(header)).map((header) => item.name + "." + header);
    });
    assert(schema.length === expected, `${label}: jumlah sheet ${expected}`);
    assert(duplicateSheets.length === 0, `${label}: tidak ada nama sheet duplikat`);
    assert(duplicateHeaders.length === 0, `${label}: tidak ada header duplikat`);
    assert(schema.every((item) => item.headers.length > 0), `${label}: setiap sheet memiliki header`);
  } catch (error) {
    failures.push(`${label}: parsing skema gagal — ${error.message}`);
  }
}

const router = sources.get("Router.gs") || "";
const routeTargets = [...router.matchAll(/apiResponse_\(true,\s*([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
const missingTargets = [...new Set(routeTargets)].filter((name) => !helpers.has(name));
assert(missingTargets.length === 0, "Seluruh target fungsi API terdefinisi" + (missingTargets.length ? ": " + missingTargets.join(", ") : ""));
assert(helpers.has("requireTenantActorPermission_") && helpers.has("authorizeTenantAction_"), "Tenant-aware authorization tersedia");
const legacyClassScope = allSource.includes('scope_type:"class"') || allSource.includes('scope_type === "class"') || allSource.includes(',"class",tenantId') || allSource.includes('"class", tenantId');
assert(!legacyClassScope, "Scope RoleAssignments menggunakan enum tenant/faculty/institution, bukan class");

const auth = sources.get("AuthService.gs") || "";
const index = fs.readFileSync(path.join(gasDir, "Index.html"), "utf8");
const client = fs.readFileSync(path.join(gasDir, "Client.js.html"), "utf8");
assert(/function verifyCredentialSecret_\([\s\S]*?throw new Error\("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED"\)/.test(auth),
  "Verifier kredensial tetap fail-closed");
assert(/AUTH_TRANSPORT_NOT_ENABLED/.test(router), "Login API tetap terkunci sampai transport autentikasi disiapkan");
assert(/id="loginButton"[^>]*disabled/.test(index), "Tombol login UI tidak aktif sebelum autentikasi siap");
const clientExecutable = client.split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("/*") && !line.trim().startsWith("*")).join("\n");
assert(!/sessionStorage|document\.cookie/i.test(clientExecutable), "Client tidak menggunakan sessionStorage atau cookie yang tidak dikelola");
assert(/PERSISTENT_SESSION_STORAGE_KEY\s*=\s*"digiclass\.session\.v1"/.test(clientExecutable), "Penyimpanan sesi memiliki namespace versi khusus");
assert(/localStorage\.setItem\(PERSISTENT_SESSION_STORAGE_KEY,token\)/.test(clientExecutable), "Token sesi opaque dapat disimpan untuk pemulihan sesi");
assert(!/localStorage\.setItem\([^\n]*(?:secret|pin|password)/i.test(clientExecutable), "PIN dan rahasia autentikasi tidak disimpan di Web Storage");
const sessionStart = clientExecutable.slice(clientExecutable.indexOf("function startSession"), clientExecutable.indexOf("function restorePersistentSession"));
assert(sessionStart.indexOf('api("auth.me",{})') >= 0 && sessionStart.indexOf('api("auth.me",{})') < sessionStart.indexOf("persistSessionToken(token);"), "Token hanya disimpan setelah validasi server auth.me");
assert(/\.apiDispatch\(/.test(client), "Client hanya menggunakan dispatcher API terpusat");

const credentialService = sources.get("CredentialService.gs") || "";
assert(/function credentialPbkdf2Sha256_/.test(credentialService) &&
  /computeHmacSha256Signature\(blockInput, passwordBytes\)/.test(credentialService),
  "GAS-native PBKDF2-HMAC-SHA256 verifier tersedia");
assert(/function verifyCredentialRecord_/.test(credentialService) &&
  /credentialConstantTimeEquals_/.test(credentialService),
  "Verifikasi credential memakai perbandingan constant-time");
assert(/verifyCredentialRecord_\(credentials\[0\], secret\)/.test(auth),
  "AuthService memverifikasi credential lokal GAS");
assert(!/callCredentialBroker_|isCredentialBrokerConfigured_|FIREBASE_AUTH|firebase_auth|UrlFetchApp/.test(allSource),
  "Tidak ada dependensi autentikasi eksternal pada source GAS");
assert(!files.includes("CredentialBrokerService.gs"), "Adapter broker eksternal tidak ada dalam paket GAS");

const accountManagement = sources.get("AccountManagementService.gs") || "";
const mainRepository = sources.get("DatabaseMainRepository.gs") || "";
assert(/mainRepositoryInsertBatchIfUnique_\("UserIdentifiers"/.test(accountManagement), "Pembuatan akun memeriksa identifier unik secara atomik");
assert(/mainRepositoryInsertBatchIfUnique_\("RoleAssignments"/.test(accountManagement), "Assignment role mencegah duplikasi saat request bersamaan");
assert(/repositoryAppend_\(getRequiredSheet_\(getMainDatabase_\(\), "Credentials"\), credential\)/.test(accountManagement), "Reservasi credential tidak mengambil ScriptLock bersarang");
assert(/function mainRepositoryInsertBatchIfUnique_/.test(mainRepository), "Repository menyediakan atomic batch insert untuk Database Utama");
const sessionService = sources.get("SessionService.gs") || "";
assert(/credentialUpdatedAt > sessionIssuedAt/.test(sessionService) && /credentials.length !== 1/.test(sessionService), "Sesi terikat pada versi credential aktif dan ditolak setelah rotasi");
assert(/function createAuthSession_[\s\S]*?credentials.length !== 1/.test(sessionService) && /CREDENTIAL_KDF_ALGORITHM_/.test(sessionService), "Pembuatan sesi mensyaratkan satu credential GAS-native aktif");
assert(/function changeOwnCredentialSecret_/.test(auth) && /revokeAllUserSessions_\(actor.userId, "credential_changed"\)/.test(auth), "Credential rotation revokes all active DigiClass sessions");

const requestValidation = sources.get("RequestValidation.gs") || "";
const apiContract = sources.get("ApiContract.gs") || "";
const config = sources.get("Config.gs") || "";
const bootstrap = sources.get("AdminBootstrapService.gs") || "";
assert(/function validateApiRequest_/.test(requestValidation) && /validateApiRequest_\(request\)/.test(router),
  "Router memvalidasi envelope RPC sebelum dispatch");
assert(/API_MAX_PAYLOAD_CHARS/.test(requestValidation) && /API_MAX_PAYLOAD_KEYS/.test(requestValidation),
  "Payload API dibatasi ukuran dan jumlah field tingkat atas");
assert(/apiVersion: DIGICLASS_CONFIG_\.API_VERSION/.test(apiContract) && /API_VERSION: "1\.0\.0"/.test(config),
  "Envelope API memiliki versi kontrak terpusat");
assert(/function mainRepositoryUpdateIfUnchanged_/.test(mainRepository) &&
  /credentialSnapshotExpectedValues_\(current\)/.test(auth),
  "Rotasi credential menggunakan compare-and-update atomik");
assert(/credentialSnapshotMatches_\(currentCredential, expectedCredential\)/.test(sessionService),
  "Pembuatan sesi menolak hasil verifikasi credential yang sudah berubah");
assert(/function getSessionPepper_/.test(sessionService) && /AUTH_SESSION_PEPPER_MISSING/.test(sessionService) &&
  !/function getOrCreateSessionPepper_/.test(sessionService) && /ensureSessionPepper_\(\)/.test(bootstrap),
  "Session pepper diinisialisasi saat bootstrap dan runtime fail-closed");

console.log(`\nDigiClass static validation: ${checks.length} checks passed, ${failures.length} failed.\n`);
for (const item of checks) console.log("PASS  " + item);
for (const item of failures) console.error("FAIL  " + item);
if (failures.length) process.exit(1);
