/** Validate the untrusted RPC envelope before routing to any service. */
function validateApiRequest_(request) {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new Error("INVALID_REQUEST");
  }

  const action = request.action;
  if (typeof action !== "string") throw new Error("INVALID_REQUEST");
  const normalizedAction = action.trim();
  if (!normalizedAction ||
      normalizedAction.length > DIGICLASS_CONFIG_.API_MAX_ACTION_LENGTH ||
      !/^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*){0,3}$/.test(normalizedAction)) {
    throw new Error("INVALID_REQUEST");
  }

  let payload = request.payload;
  if (payload === undefined || payload === null) payload = {};
  if (typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("INVALID_REQUEST");
  }

  let serialized;
  try {
    serialized = JSON.stringify(payload);
  } catch (_error) {
    throw new Error("INVALID_REQUEST");
  }
  if (typeof serialized !== "string" ||
      serialized.length > DIGICLASS_CONFIG_.API_MAX_PAYLOAD_CHARS ||
      Object.keys(payload).length > DIGICLASS_CONFIG_.API_MAX_PAYLOAD_KEYS) {
    throw new Error("INVALID_REQUEST");
  }

  let sessionToken = request.sessionToken;
  if (sessionToken === undefined || sessionToken === null) sessionToken = "";
  if (typeof sessionToken !== "string" || sessionToken.length > 512) {
    throw new Error("INVALID_REQUEST");
  }

  return { action: normalizedAction, payload: payload, sessionToken: sessionToken };
}
