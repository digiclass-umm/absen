/**
 * Server-to-server credential broker adapter.
 * Secrets remain in GAS Script Properties; never expose this service to browser RPC.
 */
const AUTH_BROKER_URL_PROPERTY_ = "DIGICLASS_AUTH_BROKER_URL";
const AUTH_BROKER_SECRET_PROPERTY_ = "DIGICLASS_AUTH_BROKER_HMAC_SECRET";

function isCredentialBrokerConfigured_() {
  const props = PropertiesService.getScriptProperties();
  const url = String(props.getProperty(AUTH_BROKER_URL_PROPERTY_) || "").trim();
  const secret = String(props.getProperty(AUTH_BROKER_SECRET_PROPERTY_) || "");
  return /^https:\/\//i.test(url) && BufferlessUtf8Length_(secret) >= 32;
}

function callCredentialBroker_(operation, payload) {
  if (!/^(verify|provision|rotate|disable)$/.test(String(operation))) throw new Error("AUTH_BROKER_OPERATION_INVALID");
  const props = PropertiesService.getScriptProperties();
  const baseUrl = String(props.getProperty(AUTH_BROKER_URL_PROPERTY_) || "").trim().replace(/\/+$/, "");
  const secret = String(props.getProperty(AUTH_BROKER_SECRET_PROPERTY_) || "");
  if (!/^https:\/\//i.test(baseUrl) || BufferlessUtf8Length_(secret) < 32) {
    throw new Error("AUTH_BROKER_NOT_CONFIGURED");
  }

  const body = JSON.stringify(payload || {});
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = Utilities.getUuid();
  const signatureBytes = Utilities.computeHmacSha256Signature(
    timestamp + "." + nonce + "." + body,
    secret,
    Utilities.Charset.UTF_8
  );
  const signature = signatureBytes.map(function(byte) {
    return ("0" + ((byte + 256) % 256).toString(16)).slice(-2);
  }).join("");

  let response;
  try {
    response = UrlFetchApp.fetch(baseUrl + "/v1/" + operation, {
      method: "post",
      contentType: "application/json",
      payload: body,
      headers: {
        "X-DigiClass-Timestamp": timestamp,
        "X-DigiClass-Nonce": nonce,
        "X-DigiClass-Signature": signature
      },
      muteHttpExceptions: true,
      followRedirects: false
    });
  } catch (_error) {
    throw new Error("AUTH_PROVIDER_UNAVAILABLE");
  }

  const status = response.getResponseCode();
  let result = {};
  try { result = JSON.parse(response.getContentText() || "{}"); } catch (_error) {}
  if (status === 401 && operation === "verify") return { verified: false };
  if (status === 401 && operation === "rotate") throw new Error("AUTH_INVALID_CREDENTIALS");
  if (status < 200 || status >= 300 || result.ok !== true) {
    if (result.error === "REQUEST_REPLAYED") throw new Error("AUTH_BROKER_REPLAY_REJECTED");
    throw new Error("AUTH_PROVIDER_UNAVAILABLE");
  }
  return result;
}

function BufferlessUtf8Length_(value) {
  return Utilities.newBlob(String(value || "")).getBytes().length;
}
