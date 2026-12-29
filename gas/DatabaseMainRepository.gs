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

/**
 * Atomically checks a logical uniqueness key and appends one or more central rows.
 * Callers must not wrap this helper in another repositoryWithLock_ block.
 */
function mainRepositoryInsertBatchIfUnique_(uniqueSheetName, filters, entries) {
  return repositoryWithLock_(function() {
    const uniqueSheet = getRequiredSheet_(getMainDatabase_(), uniqueSheetName);
    const matches = repositoryList_(uniqueSheet, filters || {}, 2);
    if (matches.length > 1) throw new Error("REPOSITORY_DUPLICATE_LOGICAL_KEY");
    if (matches.length === 1) return { inserted: false, existing: matches[0] };
    (entries || []).forEach(function(entry) {
      repositoryAppend_(getRequiredSheet_(getMainDatabase_(), entry.sheetName), entry.record);
    });
    return { inserted: true, existing: null };
  });
}
