/** Database Utama repository. Services must authorize before calling. */
function mainRepositoryList_(sheetName, filters, limit) {
  return repositoryList_(getRequiredSheet_(getMainDatabase_(), sheetName), filters, limit);
}
function mainRepositoryFind_(sheetName, key, value) {
  return repositoryFindOne_(getRequiredSheet_(getMainDatabase_(), sheetName), key, value);
}
function mainRepositoryInsert_(sheetName, record) {
  return repositoryWithLock_(function() {
    repositoryAppend_(getRequiredSheet_(getMainDatabase_(), sheetName), record);
    return true;
  });
}
function mainRepositoryUpdate_(sheetName, key, value, patch) {
  return repositoryWithLock_(function() {
    return repositoryUpdateByKey_(getRequiredSheet_(getMainDatabase_(), sheetName), key, value, patch);
  });
}