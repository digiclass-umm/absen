/** Stable API response envelope shared by every route. */
function apiResponse_(success, data, error) {
  return {
    success: success === true,
    data: data === undefined ? null : data,
    error: error || null,
    serverTime: new Date().toISOString()
  };
}
