import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const schema = readFileSync(new URL("../gas/ClassDatabase.gs", import.meta.url), "utf8");
const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const auth = readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const styles = readFileSync(new URL("../gas/Styles.html", import.meta.url), "utf8");

test("tenant schema adds separate academic event and holiday tables", () => {
  assert.match(schema, /CLASS_DATABASE_SCHEMA_VERSION = "1\.2\.0"/);
  assert.match(schema, /"name":"AcademicEvents"/);
  assert.match(schema, /"name":"AcademicHolidays"/);
  assert.match(schema, /"name":"AcademicEventReminders"/);
  assert.match(academic, /function initializeAcademicCalendarSchema_\(/);
  assert.match(academic, /ensureSchemaSheets_\(db,defs\)/);
});

test("calendar writes require explicit calendar management permission", () => {
  assert.match(auth, /CLASS_ADMIN:[\s\S]*?"calendar\.manage"/);
  assert.match(auth, /SUPER_ADMIN:[\s\S]*?"calendar\.manage"/);
  const lecturer = auth.match(/LECTURER:\s*\[([\s\S]*?)\]/);
  assert.ok(lecturer);
  assert.doesNotMatch(lecturer[1], /calendar\.manage/);
  assert.match(academic, /tenantCreateRecord_\(tenantId,sheet,record,actor,"calendar\.manage"\)/);
  assert.match(academic, /tenantUpdateRecord_\(tenantId,sheet,keyValue,patch,actor,"calendar\.manage"\)/);
});

test("events and holidays validate date ranges, types and publication status", () => {
  assert.match(academic, /AcademicEvents:\["title","event_type","start_date","end_date","publication_status"\]/);
  assert.match(academic, /AcademicHolidays:\["name","start_date","end_date","holiday_type","publication_status"\]/);
  assert.match(academic, /end<start\)throw new Error\("SCHEDULE_DATE_INVALID"\)/);
  assert.match(academic, /VALIDATION_PUBLICATION_STATUS/);
  assert.match(academic, /calendarGroupScope\[String\(x\.target_id\)\]/);
});

test("calendar API exposes migration and event/holiday CRUD", () => {
  assert.match(router, /academic\.calendar\.initialize/);
  assert.match(router, /academic\.calendar\.create/);
  assert.match(router, /academic\.calendar\.update/);
  assert.match(academic, /calendarSchemaReady:calendarSheetReady/);
  assert.match(academic, /holidays:holidays/);
  assert.match(academic, /events:events/);
  assert.match(academic, /function listAcademicCalendarManagement_\\(/);
  assert.match(academic, /function enableAcademicCalendarReminders_\\(/);
  assert.match(academic, /function sendAcademicCalendarReminders_\\(/);
  assert.match(academic, /DIGICLASS_CALENDAR_REMINDER_TENANTS/);
  assert.match(academic, /email_verified_at/);
  assert.match(academic, /delivery_status:"sent"/);
});

test("calendar client renders agenda and holidays and offers tenant admin forms", () => {
  assert.match(client, /Tambah agenda akademik/);
  assert.match(client, /Tambah hari libur/);
  assert.match(client, /academic\.calendar\.create/);
  assert.match(client, /Siapkan modul agenda dan hari libur/);
  assert.match(client, /isCalendarEvent/);
  assert.match(client, /isHoliday/);
  assert.match(styles, /calendar-management-card/);
});

test("calendar client JavaScript parses", () => {
  const source = client.replace(/^<script>\s*/, "").replace(/\s*<\/script>\s*$/, "");
  assert.doesNotThrow(() => new Function(source));
});
