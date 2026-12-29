/** Database Kelas repository. Tenant IDs are resolved only by central TenantDirectory. */
function classRepositoryList_(tenantId, sheetName, filters, limit) {
  const tenantDb = getClassDatabaseForTenant_(tenantId);
  return repositoryList_(getRequiredSheet_(tenantDb, sheetName), filters, limit);
}
function classRepositoryFind_(tenantId, sheetName, key, value) {
  const tenantDb = getClassDatabaseForTenant_(tenantId);
  return repositoryFindOne_(getRequiredSheet_(tenantDb, sheetName), key, value);
}
function classRepositoryInsert_(tenantId, sheetName, record) {
  return repositoryWithLock_(function() {
    const tenantDb = getClassDatabaseForTenant_(tenantId);
    repositoryAppend_(getRequiredSheet_(tenantDb, sheetName), record);
    return true;
  });
}
function classRepositoryUpdate_(tenantId, sheetName, key, value, patch) {
  return repositoryWithLock_(function() {
    const tenantDb = getClassDatabaseForTenant_(tenantId);
    return repositoryUpdateByKey_(getRequiredSheet_(tenantDb, sheetName), key, value, patch);
  });
}