import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../gas/DatabaseMainRepository.gs', import.meta.url), 'utf8');
const sheets = {
  UserIdentifiers: { rows: [] },
  Users: { rows: [] },
  AccountSecurity: { rows: [] },
  RoleAssignments: { rows: [] }
};
const sandbox = {
  repositoryWithLock_(callback) { return callback(); },
  getMainDatabase_() { return {}; },
  getRequiredSheet_(_db, name) { return sheets[name]; },
  repositoryList_(sheet, filters) {
    return sheet.rows.filter((row) => Object.entries(filters || {}).every(([key, value]) =>
      String(row[key]) === String(value)
    ));
  },
  repositoryAppend_(sheet, record) { sheet.rows.push(record); }
};
vm.runInNewContext(source, sandbox, { filename: 'DatabaseMainRepository.gs' });

test('central batch insert writes all rows when logical identifier is unique', () => {
  const result = sandbox.mainRepositoryInsertBatchIfUnique_('UserIdentifiers', {
    institution_id: 'inst-1',
    normalized_value: 'nim-001',
    status: 'active'
  }, [
    { sheetName: 'Users', record: { user_id: 'user-1' } },
    { sheetName: 'UserIdentifiers', record: { user_id: 'user-1', institution_id: 'inst-1', normalized_value: 'nim-001', status: 'active' } },
    { sheetName: 'AccountSecurity', record: { user_id: 'user-1' } }
  ]);
  assert.equal(result.inserted, true);
  assert.equal(sheets.Users.rows.length, 1);
  assert.equal(sheets.UserIdentifiers.rows.length, 1);
  assert.equal(sheets.AccountSecurity.rows.length, 1);
});

test('central batch insert prevents duplicate logical identifiers without partial writes', () => {
  const result = sandbox.mainRepositoryInsertBatchIfUnique_('UserIdentifiers', {
    institution_id: 'inst-1',
    normalized_value: 'nim-001',
    status: 'active'
  }, [
    { sheetName: 'Users', record: { user_id: 'user-2' } },
    { sheetName: 'UserIdentifiers', record: { user_id: 'user-2', institution_id: 'inst-1', normalized_value: 'nim-001', status: 'active' } }
  ]);
  assert.equal(result.inserted, false);
  assert.equal(result.existing.user_id, 'user-1');
  assert.equal(sheets.Users.rows.length, 1);
  assert.equal(sheets.UserIdentifiers.rows.length, 1);
});

test('central batch insert fails closed when the logical key is already ambiguous', () => {
  sheets.UserIdentifiers.rows.push({
    user_id: 'user-duplicate',
    institution_id: 'inst-1',
    normalized_value: 'nim-001',
    status: 'active'
  });
  assert.throws(() => sandbox.mainRepositoryInsertBatchIfUnique_('UserIdentifiers', {
    institution_id: 'inst-1',
    normalized_value: 'nim-001',
    status: 'active'
  }, []), /REPOSITORY_DUPLICATE_LOGICAL_KEY/);
});
