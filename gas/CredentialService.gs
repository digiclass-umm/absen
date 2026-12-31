/**
 * GAS-native credential verifier.
 * Candidate PBKDF2-HMAC-SHA256 implementation; login stays disabled until GAS runtime
 * benchmarking and security acceptance are completed.
 */
const CREDENTIAL_KDF_ALGORITHM_ = "PBKDF2-HMAC-SHA256";
const CREDENTIAL_KDF_ITERATIONS_ = 500; // explicit owner-accepted high-risk trade-off; new credentials use 500 rounds
const CREDENTIAL_KDF_KEY_LENGTH_ = 32;
const CREDENTIAL_PEPPER_PROPERTY_ = "DIGICLASS_CREDENTIAL_PEPPER_V1";

function credentialSecretPolicy_(secret, credentialType) {
  const value = String(secret == null ? "" : secret);
  const type = String(credentialType || "PASSWORD").toUpperCase();
  if (type === "PIN") {
    if (!/^\d{6,12}$/.test(value)) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  } else if (type === "PASSWORD") {
    if (value.length < 12 || value.length > 128) throw new Error("VALIDATION_CREDENTIAL_SECRET");
  } else {
    throw new Error("VALIDATION_CREDENTIAL_TYPE");
  }
  return { value: value, type: type.toLowerCase() };
}

function createCredentialRecord_(userId, secret, credentialType, actorId, mustChange) {
  if (!userId) throw new Error("AUTH_INVALID_USER");
  const policy = credentialSecretPolicy_(secret, credentialType);
  const saltText = [Utilities.getUuid(), Utilities.getUuid()].join("-");
  const saltBytes = Utilities.newBlob(saltText).getBytes();
  const salt = Utilities.base64EncodeWebSafe(saltBytes).replace(/=+$/g, "");
  const parameters = { iterations: CREDENTIAL_KDF_ITERATIONS_, keyLength: CREDENTIAL_KDF_KEY_LENGTH_, version: 1 };
  const verifier = deriveCredentialVerifier_(policy.value, salt, parameters.iterations);
  const now = new Date().toISOString();
  return {
    credential_id: Utilities.getUuid(),
    user_id: userId,
    credential_type: policy.type,
    verifier: verifier,
    salt: salt,
    algorithm: CREDENTIAL_KDF_ALGORITHM_,
    parameters_json: JSON.stringify(parameters),
    pepper_version: "1",
    credential_status: "active",
    must_change_at_next_login: mustChange === true,
    created_at: now,
    updated_at: now,
    expires_at: "",
    revoked_at: "",
    created_by: actorId || "SYSTEM"
  };
}

function deriveCredentialVerifier_(secret, saltBase64, iterations) {
  const saltBytes = Utilities.base64DecodeWebSafe(String(saltBase64 || ""));
  const passwordBytes = Utilities.newBlob(String(secret)).getBytes();
  const rounds = Number(iterations);
  // Project owner explicitly accepted 500 iterations as a high-risk performance/security trade-off.
  // This is far below current OWASP guidance and materially increases offline-guessing risk, especially for PINs.
  if (!isFinite(rounds) || Math.floor(rounds) !== rounds || rounds < 500 || rounds > 1000000) {
    throw new Error("AUTH_CREDENTIAL_PARAMETERS_INVALID");
  }
  const derived = credentialPbkdf2Sha256_(passwordBytes, saltBytes, rounds, CREDENTIAL_KDF_KEY_LENGTH_);
  const pepper = getCredentialPepperBytes_();
  const protectedBytes = Utilities.computeHmacSha256Signature(derived, pepper);
  return Utilities.base64EncodeWebSafe(protectedBytes).replace(/=+$/g, "");
}

/** RFC 8018 PBKDF2 block 1, HMAC-SHA256, with byte-array input/output. */
function credentialPbkdf2Sha256_(passwordBytes, saltBytes, iterations, keyLength) {
  const blockInput = saltBytes.slice();
  blockInput.push(0, 0, 0, 1);
  let u = Utilities.computeHmacSha256Signature(blockInput, passwordBytes);
  const result = u.map(function(byte) { return (byte + 256) % 256; });
  for (let round = 1; round < iterations; round++) {
    u = Utilities.computeHmacSha256Signature(u, passwordBytes);
    for (let i = 0; i < result.length; i++) {
      result[i] = result[i] ^ ((u[i] + 256) % 256);
    }
  }
  const signed = result.slice(0, keyLength).map(function(byte) {
    return byte > 127 ? byte - 256 : byte;
  });
  return signed;
}

function verifyCredentialRecord_(credential, secret) {
  if (!credential || credential.credential_status !== "active" ||
      !credential.verifier || credential.algorithm !== CREDENTIAL_KDF_ALGORITHM_ ||
      String(credential.pepper_version) !== "1") return false;
  let parameters;
  try { parameters = JSON.parse(String(credential.parameters_json || "{}")); }
  catch (_error) { return false; }
  if (!parameters || parameters.version !== 1 || parameters.keyLength !== CREDENTIAL_KDF_KEY_LENGTH_) return false;
  let expected;
  try { expected = deriveCredentialVerifier_(secret, credential.salt, parameters.iterations); }
  catch (_error) { return false; }
  return credentialConstantTimeEquals_(expected, String(credential.verifier));
}

function credentialConstantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let i = 0; i < length; i++) {
    difference |= (left.charCodeAt(i) || 0) ^
      (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}

function ensureCredentialPepper_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("RATE_LIMIT_BUSY");
  try {
    const props = PropertiesService.getScriptProperties();
    let pepper = props.getProperty(CREDENTIAL_PEPPER_PROPERTY_);
    if (!pepper) {
      pepper = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid()].join("");
      props.setProperty(CREDENTIAL_PEPPER_PROPERTY_, pepper);
    }
    return validateCredentialPepper_(pepper);
  } finally {
    lock.releaseLock();
  }
}

function getCredentialPepperBytes_() {
  const pepper = PropertiesService.getScriptProperties().getProperty(CREDENTIAL_PEPPER_PROPERTY_);
  if (!pepper) throw new Error("AUTH_CREDENTIAL_PEPPER_MISSING");
  return validateCredentialPepper_(pepper);
}

function validateCredentialPepper_(pepper) {
  const bytes = Utilities.newBlob(String(pepper)).getBytes();
  if (bytes.length < 64) throw new Error("AUTH_CREDENTIAL_PEPPER_INVALID");
  return bytes;
}


/**
 * Operator-only, read-only KDF self-test and runtime benchmark.
 * Run only in a non-production GAS project; it does not read or write user/database records.
 */
/**
 * Public Apps Script editor entry point for the non-production KDF benchmark.
 * Select this function from the Run menu; the underscored implementation stays internal.
 */
function runCredentialKdfRuntimeCheck() {
  const result = runCredentialKdfRuntimeCheck_();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function runCredentialKdfRuntimeCheck_() {
  const vectorSalt = Utilities.newBlob("salt").getBytes();
  const vectorPassword = Utilities.newBlob("password").getBytes();
  const vector = credentialPbkdf2Sha256_(vectorPassword, vectorSalt, 1, 32);
  const expectedHex = "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b";
  const actualHex = credentialBytesToHex_(vector);
  if (actualHex !== expectedHex) throw new Error("CREDENTIAL_KDF_KNOWN_ANSWER_FAILED: expected=" + expectedHex + "; actual=" + actualHex);

  // Measure profiles around the accepted 500-round setting. These measurements
  // do NOT change stored credential parameters or enable the login route.
  const benchmarkSalt = Utilities.newBlob("DIGICLASS_NONPRODUCTION_KDF_BENCHMARK").getBytes();
  const benchmarkPassword = Utilities.newBlob("non-production-benchmark-only").getBytes();
  const profiles = [100, 250, 500, 1000];
  const sampleCount = 7;
  const measurements = profiles.map(function(iterations) {
    // Warm up once so first-call initialization does not dominate the measured samples.
    const warmup = credentialPbkdf2Sha256_(
      benchmarkPassword, benchmarkSalt, iterations, CREDENTIAL_KDF_KEY_LENGTH_
    );
    if (!warmup || warmup.length !== CREDENTIAL_KDF_KEY_LENGTH_) {
      throw new Error("CREDENTIAL_KDF_RUNTIME_FAILED");
    }

    const samplesMs = [];
    for (let sample = 0; sample < sampleCount; sample++) {
      const startedAt = Date.now();
      const derived = credentialPbkdf2Sha256_(
        benchmarkPassword, benchmarkSalt, iterations, CREDENTIAL_KDF_KEY_LENGTH_
      );
      const durationMs = Date.now() - startedAt;
      if (!derived || derived.length !== CREDENTIAL_KDF_KEY_LENGTH_) {
        throw new Error("CREDENTIAL_KDF_RUNTIME_FAILED");
      }
      samplesMs.push(durationMs);
    }

    const sorted = samplesMs.slice().sort(function(a, b) { return a - b; });
    const medianIndex = (sorted.length - 1) / 2;
    const lower = Math.floor(medianIndex);
    const upper = Math.ceil(medianIndex);
    const medianMs = (sorted[lower] + sorted[upper]) / 2;
    const p95Position = (sorted.length - 1) * 0.95;
    const p95Lower = Math.floor(p95Position);
    const p95Upper = Math.ceil(p95Position);
    const p95Ms = sorted[p95Lower] +
      (sorted[p95Upper] - sorted[p95Lower]) * (p95Position - p95Lower);

    return {
      iterations: iterations,
      sampleCount: sampleCount,
      durationMs: medianMs,
      medianMs: medianMs,
      p95Ms: p95Ms,
      minMs: sorted[0],
      maxMs: sorted[sorted.length - 1],
      samplesMs: samplesMs
    };
  });
  return {
    algorithm: CREDENTIAL_KDF_ALGORITHM_,
    configuredIterations: CREDENTIAL_KDF_ITERATIONS_,
    keyLength: CREDENTIAL_KDF_KEY_LENGTH_,
    knownAnswerPassed: true,
    measurements: measurements,
    benchmarkTarget: "non-production only",
    note: "Each profile includes one warm-up and seven measured samples; statistics do not authorize changing credential parameters or enabling login.",
    loginEnabled: false
  };
}

function credentialBytesToHex_(bytes) {
  return bytes.map(function(byte) {
    return ("0" + (((byte + 256) % 256).toString(16))).slice(-2);
  }).join("");
}


/** Compare the credential version used for verification with the current stored record. */
function credentialSnapshotMatches_(current, expected) {
  if (!current || !expected) return false;
  const fields = ["credential_id", "updated_at", "verifier", "salt", "algorithm", "pepper_version", "credential_status"];
  return fields.every(function(field) {
    return String(current[field] == null ? "" : current[field]) ===
      String(expected[field] == null ? "" : expected[field]);
  });
}

function credentialSnapshotExpectedValues_(credential) {
  if (!credential) throw new Error("AUTH_CREDENTIAL_VERIFIER_NOT_CONFIGURED");
  return {
    credential_id: credential.credential_id,
    updated_at: credential.updated_at,
    verifier: credential.verifier,
    salt: credential.salt,
    algorithm: credential.algorithm,
    pepper_version: credential.pepper_version,
    credential_status: credential.credential_status
  };
}
