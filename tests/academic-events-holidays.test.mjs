import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const schema = readFileSync(new URL("../gas/ClassDatabase.gs", import.meta.url), "utf8");
const notifications = readFileSync(new URL("../gas/NotificationService.gs", import.meta.url), "utf8");
const learning = readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const academic = readFileSync(new URL("../gas/AcademicService.gs", import.meta.url), "utf8");
const auth = readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");
const router = readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");
const client = readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const styles = readFileSync(new URL("../gas/Styles.html", import.meta.url), "utf8");

test("tenant schema includes event, holiday and reminder log sheets", () => {
  assert.match(schema, /CLASS_DATABASE_SCHEMA_VERSION = "1\.4\.0"/);
  assert.match(schema, /"name":"AcademicEvents"/);
  assert.match(schema, /"name":"AcademicHolidays"/);
  assert.match(schema, /"name":"AcademicEventReminders"/);
  assert.match(schema, /"record_type","record_id","user_id","reminder_date"/);
  assert.doesNotMatch(schema, /"recipient_email"/);
  assert.match(academic, /function initializeAcademicCalendarSchema_\(/);
  assert.match(academic, /ensureSchemaSheets_\(db,CLASS_DATABASE_SCHEMA\)/);
  assert.match(academic, /to_version:"1\.4\.0"/);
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
  assert.match(academic, /String\(record\.all_day\)==="false"&&!record\.start_time_local/);
  assert.match(academic, /calendarGroupScope\[String\(x\.target_id\)\]/);
});

test("calendar API exposes migration, management list, CRUD and reminders", () => {
  assert.match(router, /academic\.calendar\.initialize/);
  assert.match(router, /academic\.calendar\.create/);
  assert.match(router, /academic\.calendar\.update/);
  assert.match(router, /academic\.calendar\.list/);
  assert.match(router, /academic\.calendar\.reminders\.enable/);
  assert.match(academic, /calendarSchemaReady:calendarSheetReady/);
  assert.match(academic, /reminderSchemaReady:reminderSchemaReady/);
  assert.match(academic, /holidays:holidays/);
  assert.match(academic, /events:events/);
  assert.match(academic, /function listAcademicCalendarManagement_\(/);
  assert.match(academic, /function enableAcademicCalendarReminders_\(/);
  assert.match(academic, /function sendAcademicCalendarReminders_\(/);
  assert.match(academic, /DIGICLASS_CALENDAR_REMINDER_TENANTS/);
  assert.match(academic, /email_verified_at/);
  assert.match(academic, /delivery_status:"sent"/);
  assert.match(academic, /function deliverAcademicCalendarReminder_\(/);
  assert.match(academic, /record\.all_day!==undefined/);
  assert.match(academic, /summary\.holidays\+\+/);
  assert.match(academic, /recordType==="holiday"/);
});

test("calendar client provides event editing, cancellation and reminder controls", () => {
  assert.match(client, /Tambah agenda akademik/);
  assert.match(client, /Tambah hari libur/);
  assert.match(client, /academic\.calendar\.create/);
  assert.match(client, /academic\.calendar\.list/);
  assert.match(client, /academic\.calendar\.reminders\.enable/);
  assert.match(client, /Batalkan/);
  assert.match(client, /Perbarui agenda/);
  assert.match(client, /Sepanjang hari/);
  assert.match(client, /isCalendarEvent/);
  assert.match(client, /isHoliday/);
  assert.match(styles, /calendar-management-card/);
  assert.match(styles, /danger-button/);
});

test("calendar client JavaScript parses", () => {
  const source = client.replace(/^<script>\s*/, "").replace(/\s*<\/script>\s*$/, "");
  assert.doesNotThrow(() => new Function(source));
});

test("notification inbox is tenant-scoped and user-specific", () => {
  assert.match(schema, /CLASS_DATABASE_SCHEMA_VERSION = "1\.4\.0"/);
  assert.match(schema, /"name":"Notifications"/);
  assert.match(notifications, /function listMyNotifications_\(/);
  assert.match(notifications, /function markMyNotificationRead_\(/);
  assert.match(notifications, /user_id:actor\.userId/);
  assert.match(notifications, /function createOfferingNotifications_\(/);
  assert.match(router, /notification\.list/);
  assert.match(router, /notification\.read/);
  assert.match(auth, /"notification\.read"/);
  assert.match(client, /function renderNotifications\(/);
});
test("assignment and released quiz outcomes create in-app notifications", () => {
  assert.match(learning, /createOfferingNotifications_\(tenantId,current\.offering_id/);
  assert.match(learning, /assignment_published/);
  assert.match(learning, /quiz_published/);
  assert.match(learning, /assignment_graded/);
  assert.match(learning, /quiz_result_released/);
  assert.match(learning, /result_release_policy==="after_grading"/);
});

test("academic publication notifies active tenant users on first publication", () => {
  assert.match(academic, /notifyAcademicPublication_\(tenantId,row,recordType\)/);
  assert.match(academic, /before\.publication_status!=="published"/);
  assert.match(notifications, /function notifyAcademicPublication_\(/);
  assert.match(notifications, /getAcademicEventReminderRecipients_/);
  assert.match(notifications, /account_status/);
  assert.match(notifications, /academic_event_published/);
  assert.match(notifications, /academic_holiday_published/);
});

test("attendance uses live lecturer feedback and lecturer roster recap instead of notifications", () => {
  const attendance = readFileSync(new URL("../gas/AttendanceService.gs", import.meta.url), "utf8");
  assert.doesNotMatch(attendance, /notifyAttendanceSessionOpened_|notifyAttendanceSubmitted_/);
  assert.doesNotMatch(notifications, /function notifyAttendanceSessionOpened_|function notifyAttendanceSubmitted_/);
  assert.match(attendance, /function getLecturerSessionAttendance_/);
  assert.match(attendance, /attendance\.read_class/);
  assert.match(attendance, /assertLecturerAssignedToSession_/);
  assert.match(attendance, /summary\.present/);
  assert.match(attendance, /summary\.excused/);
  assert.match(attendance, /summary\.unexcused/);
  assert.match(router, /attendance\.lecturerReport/);
  assert.match(client, /Lihat rekap presensi/);
  assert.match(client, /Jumlah kehadiran/);
  assert.match(client, /Izin\/Sakit/);
  assert.match(client, /Tanpa keterangan/);
  assert.match(learning, /notifyAnnouncementPublication_/);
  assert.match(learning, /learning_material_published/);
  assert.match(notifications, /function notifyAnnouncementPublication_/);
  assert.match(notifications, /announcement_published/);
});

test("notification inbox supports marking all current-user notifications as read", () => {
  assert.match(notifications, /function markAllMyNotificationsRead_/);
  assert.match(notifications, /repositoryList_/);
  assert.match(router, /notification.readAll/);
  assert.match(router, /markAllMyNotificationsRead_/);
  assert.match(client, /notification.readAll/);
  assert.match(client, /Tandai semua dibaca/);
});
