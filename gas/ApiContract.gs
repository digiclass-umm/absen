/** Stable API response envelope shared by every route. */
function buildApiResponse_(success, data, error) {
  return {
    success: success === true,
    apiVersion: DIGICLASS_CONFIG_.API_VERSION,
    data: data === undefined ? null : data,
    error: error || null,
    serverTime: new Date().toISOString()
  };
}
