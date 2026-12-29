/** Shared Spreadsheet repository primitives. Internal use only. */
function repositoryReadTable_(sheet) {
  if (!sheet) throw new Error("REPOSITORY_SHEET_NOT_FOUND");
  const lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (!lastRow || !lastCol) return {headers:[], rows:[]};
  const values = sheet.getRange(1,1,lastRow,lastCol).getValues();
  const headers = values.shift().map(String);
  const rows = values.map(function(row,index) {
    const item = {}; headers.forEach(function(key,col) { item[key] = row[col]; });
    return {rowNumber:index+2, data:item};
  }).filter(function(item) { return item.data[headers[0]] !== ""; });
  return {headers:headers, rows:rows};
}

function repositoryList_(sheet, filters, limit) {
  const table = repositoryReadTable_(sheet);
  filters = filters || {};
  const keys = Object.keys(filters);
  keys.forEach(function(key) { if (table.headers.indexOf(key)<0) throw new Error("REPOSITORY_UNKNOWN_FILTER"); });
  let rows = table.rows.filter(function(item) {
    return keys.every(function(key) { return String(item.data[key]) === String(filters[key]); });
  });
  if (limit && Number(limit)>0) rows = rows.slice(0,Math.min(Number(limit),5000));
  return rows.map(function(item) { return item.data; });
}

function repositoryFindOne_(sheet, key, value) {
  const table = repositoryReadTable_(sheet);
  if (table.headers.indexOf(key)<0) throw new Error("REPOSITORY_UNKNOWN_KEY");
  const matches = table.rows.filter(function(item) { return String(item.data[key])===String(value); });
  if (matches.length>1) throw new Error("REPOSITORY_DUPLICATE_KEY");
  return matches.length ? matches[0].data : null;
}

function repositoryAppend_(sheet, record) {
  const table = repositoryReadTable_(sheet);
  if (!table.headers.length) throw new Error("REPOSITORY_INVALID_SCHEMA");
  const unknown = Object.keys(record || {}).filter(function(key) { return table.headers.indexOf(key)<0; });
  if (unknown.length) throw new Error("REPOSITORY_UNKNOWN_FIELD:" + unknown.join(","));
  const row = table.headers.map(function(key) { return Object.prototype.hasOwnProperty.call(record,key) ? record[key] : ""; });
  sheet.appendRow(row);
  return row;
}

function repositoryUpdateByKey_(sheet, key, value, patch) {
  const table = repositoryReadTable_(sheet);
  const keyIndex = table.headers.indexOf(key);
  if (keyIndex<0) throw new Error("REPOSITORY_UNKNOWN_KEY");
  if (Object.prototype.hasOwnProperty.call(patch,key)) throw new Error("REPOSITORY_KEY_IMMUTABLE");
  const unknown = Object.keys(patch || {}).filter(function(field) { return table.headers.indexOf(field)<0; });
  if (unknown.length) throw new Error("REPOSITORY_UNKNOWN_FIELD:" + unknown.join(","));
  const matches = table.rows.filter(function(item) { return String(item.data[key])===String(value); });
  if (matches.length!==1) throw new Error(matches.length ? "REPOSITORY_DUPLICATE_KEY" : "REPOSITORY_RECORD_NOT_FOUND");
  const rowNumber = matches[0].rowNumber;
  const range = sheet.getRange(rowNumber,1,1,table.headers.length);
  const row = range.getValues()[0];
  table.headers.forEach(function(field,index) { if (Object.prototype.hasOwnProperty.call(patch,field)) row[index]=patch[field]; });
  range.setValues([row]);
  return true;
}

function repositoryWithLock_(callback) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("DATABASE_BUSY");
  try { return callback(); } finally { lock.releaseLock(); }
}