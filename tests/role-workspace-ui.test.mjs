import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../gas/Index.html', import.meta.url), 'utf8');
const client = fs.readFileSync(new URL('../gas/Client.js.html', import.meta.url), 'utf8');
const styles = fs.readFileSync(new URL('../gas/Styles.html', import.meta.url), 'utf8');
const script = client.match(/<script>([\s\S]*)<\/script>/i)?.[1] || '';

test('DigiClass client script has valid JavaScript syntax', () => {
  assert.doesNotThrow(() => new vm.Script(script));
});

test('role-aware navigation covers all six DigiClass roles', () => {
  for (const role of ['SUPER_ADMIN','CLASS_ADMIN','LECTURER','STUDENT','RECTORATE','DEAN']) {
    assert.match(script, new RegExp(role + ':'));
  }
  assert.match(script, /function activeRole\(\)/);
  assert.match(script, /function renderNavigation\(\)/);
});

test('only the validated opaque session bearer is persisted; PINs are never stored', () => {
  assert.match(client, /const state = \{ token: ""/);
  assert.match(client, /LOGIN_ROLE_STORAGE_KEY = "digiclass\.loginRole\.v1"/);
  assert.match(client, /localStorage\.setItem\(LOGIN_ROLE_STORAGE_KEY,role\)/);
  assert.match(client, /PERSISTENT_SESSION_STORAGE_KEY = "digiclass\\.session\\.v1"/);
  assert.match(client, /localStorage\\.setItem\\(PERSISTENT_SESSION_STORAGE_KEY,token\\)/);
  assert.doesNotMatch(client, /sessionStorage|document\\.cookie|localStorage\\.setItem\\([^)]*(?:secret|pin|password)/i);
  assert.match(script, /DigiClassWorkspace=\{startSession:startSession\}/);
});

test('login remains fail-closed while backend transport is disabled', () => {
  assert.match(html, /id="loginButton"[^>]*disabled/);
  assert.match(html, /Login sementara dikunci/);
  assert.match(script, /Login belum diaktifkan oleh backend/);
});

test('workspace uses dark glassmorphism and mobile-first bottom navigation', () => {
  assert.match(styles, /color-scheme:dark/);
  assert.match(styles, /backdrop-filter:blur/);
  assert.match(styles, /linear-gradient\(145deg,rgba\(30,57,88/);
  assert.match(styles, /position:fixed/);
  assert.match(styles, /bottom:0/);
  assert.match(styles, /@media\(max-width:700px\)/);
  assert.match(html, /id="mainNav"/);
  assert.match(html, /id="dashboardContent"/);
});


test('role-specific dashboard primary actions and Admin Utama overview are present', () => {
  assert.match(client, /PRESENSI/);
  assert.match(client, /BUAT QR ABSEN/);
  assert.match(client, /CLASS_ADMIN: \{ label:"PRESENSI"/);
  assert.match(client, /SUPER_ADMIN: \[/);
  assert.match(client, /Manajemen akun/);
  assert.match(client, /Direktori tenant/);
  assert.match(styles, /\.round-action-student/);
  assert.match(styles, /\.round-action-lecturer/);
  assert.match(styles, /\.round-action-admin/);
});

test("class and schedule cards use Database Kelas field names", () => {
  assert.match(client, /ClassGroups","group_name","group_code/);
  assert.match(client, /ClassSchedules","day_of_week","start_time_local/);
});


test('dashboard menyediakan pintasan yang dapat digunakan untuk keenam role', () => {
  for (const role of ['SUPER_ADMIN','CLASS_ADMIN','LECTURER','STUDENT','RECTORATE','DEAN']) {
    assert.match(script, new RegExp(role + ': \\['));
  }
  assert.match(script, /function navigateToPage\(page\)/);
  assert.match(script, /function renderRoleOverview\(role, host\)/);
  assert.match(script, /role-shortcut-grid/);
  assert.match(script, /Buat QR absen/);
  assert.match(script, /Tinjau persetujuan/);
  assert.match(script, /Lihat laporan fakultas/);
});

test('ringkasan dashboard tidak menampilkan angka sesi statis yang seolah-olah data backend', () => {
  const start = script.indexOf('function renderStats()');
  const end = script.indexOf('function loadTenantList', start);
  const body = script.slice(start, end);
  assert.match(body, /Zona waktu/);
  assert.match(body, /WIT · UTC\+9/);
  assert.doesNotMatch(body, /\["Sesi","Terverifikasi"\]/);
});
