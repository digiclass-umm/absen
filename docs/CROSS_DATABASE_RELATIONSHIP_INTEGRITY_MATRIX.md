# Cross-Database Relationship, Validation, and Integrity Matrix

Project: DigiClass UMM - Absen  
Repository: digiclass-umm/absen  
Status: Design baseline for backend implementation  
Schema target: Main 1.0.0 / Class 1.0.0

## 1. Purpose and authority

Database Utama is the authoritative control plane for global identity, credentials, role assignments, tenant directory, provisioning operations, and central security. Each Database Kelas is a tenant workspace for academic records. Google Sheets does not enforce foreign keys; every relationship is a backend-enforced logical foreign key.

The backend resolves a tenant Spreadsheet ID only from the trusted central TenantDirectory after authorization. A browser-supplied Spreadsheet ID is never accepted. The two former spreadsheets were deleted; this design starts empty and assumes no legacy data import.

## 2. Database inventories

### 2.1 Database Utama (18 sheets)

| No. | Sheet | Columns |
|---:|---|---:|
| 1 | `Institutions` | 11 |
| 2 | `OrganizationalUnits` | 14 |
| 3 | `Users` | 14 |
| 4 | `UserIdentifiers` | 16 |
| 5 | `Credentials` | 15 |
| 6 | `AccountSecurity` | 10 |
| 7 | `RoleCatalog` | 8 |
| 8 | `RoleAssignments` | 15 |
| 9 | `TenantRequests` | 14 |
| 10 | `TenantDirectory` | 18 |
| 11 | `TenantOperations` | 16 |
| 12 | `LecturerAffiliations` | 12 |
| 13 | `AuthSessions` | 13 |
| 14 | `SecurityChallenges` | 14 |
| 15 | `GlobalSettings` | 10 |
| 16 | `AuditLog` | 12 |
| 17 | `AuthRateEvents` | 9 |
| 18 | `SchemaMigrations` | 11 |

### 2.2 Database Kelas (26 sheets)

| No. | Sheet | Columns |
|---:|---|---:|
| 1 | `TenantMetadata` | 11 |
| 2 | `Memberships` | 13 |
| 3 | `AcademicPeriods` | 13 |
| 4 | `ClassGroups` | 11 |
| 5 | `Students` | 12 |
| 6 | `Lecturers` | 9 |
| 7 | `Courses` | 9 |
| 8 | `CourseOfferings` | 11 |
| 9 | `TeachingAssignments` | 11 |
| 10 | `Rooms` | 15 |
| 11 | `ClassSchedules` | 13 |
| 12 | `ClassSessions` | 16 |
| 13 | `AttendanceChallenges` | 10 |
| 14 | `AttendanceRecords` | 22 |
| 15 | `LearningMaterials` | 13 |
| 16 | `Assignments` | 15 |
| 17 | `AssignmentSubmissions` | 15 |
| 18 | `Quizzes` | 18 |
| 19 | `QuizQuestions` | 13 |
| 20 | `QuizAttempts` | 15 |
| 21 | `QuizAnswers` | 12 |
| 22 | `Announcements` | 11 |
| 23 | `ClassNotes` | 9 |
| 24 | `TenantSettings` | 8 |
| 25 | `TenantAuditLog` | 12 |
| 26 | `TenantSchemaMigrations` | 12 |

## 3. Cross-database relationship matrix

| Central source of truth | Tenant projection/reference | Cardinality and rule | Validation |
|---|---|---|---|
| Institutions.institution_id | TenantMetadata.institution_id | One institution owns many tenants | Must exist and be active centrally; local snapshot must match |
| OrganizationalUnits.unit_id | TenantMetadata.organizational_unit_id; Lecturers.home_unit_id | Unit may relate to multiple tenants and lecturer records | Unit must belong to same institution as tenant |
| Users.user_id | Memberships.user_id; Students.user_id; Lecturers.user_id; TeachingAssignments.lecturer_user_id; AttendanceRecords.student_user_id; AssignmentSubmissions.student_user_id; QuizAttempts.student_user_id; TenantAuditLog.actor_user_id | Global identity is canonical; tenant rows are scoped projections | User must exist centrally; account, role, membership, and assignment checked at request time |
| Users.profile_version | Memberships.profile_version; Lecturers.profile_version | Local copy tracks last synchronized profile | Stale version is reconciled from central Users |
| TenantRequests.request_id | Memberships.source_request_id; TenantDirectory.request_id | Optional provenance | Must resolve to approved request when populated |
| TenantDirectory.tenant_id | TenantMetadata.tenant_id; Memberships.tenant_id | One central tenant maps to exactly one tenant Spreadsheet in v1 | IDs must match; active only after schema and data validation |
| TenantDirectory.schema_version | TenantMetadata.schema_version; TenantSchemaMigrations.to_version | Central target and installed tenant version | Must match supported release before activation |
| TenantDirectory.tenant_status | TenantMetadata.tenant_status | Central status authoritative; local status defensive projection | Central suspension/maintenance/archival blocks access even if local state says active |
| TenantOperations.operation_id | TenantDirectory.provisioning_operation_id | Current provisioning operation reference | Must belong to same tenant/request and reach success before activation |
| RoleAssignments + LecturerAffiliations | Memberships, Students, Lecturers, TeachingAssignments | Central role/scope is authoritative; tenant rows are academic projections | Verify active central assignment, scope, tenant and validity dates |

## 4. Tenant-internal foreign-key matrix

All IDs are stable strings, never row numbers. Every reference must resolve to one parent and satisfy tenant/scope consistency.

| Child field | Parent key | Integrity rule |
|---|---|---|
| OrganizationalUnits.institution_id / parent_unit_id | Institutions.institution_id / OrganizationalUnits.unit_id | Parent belongs to same institution; no hierarchy cycles |
| UserIdentifiers.user_id / institution_id | Users.user_id / Institutions.institution_id | Identifier namespace unique by institution/type/normalized value |
| Credentials.user_id; AccountSecurity.user_id | Users.user_id | Security row unique per user; only approved active credential is usable |
| RoleAssignments.user_id / role_code / institution_id | Users.user_id / RoleCatalog.role_code / Institutions.institution_id | Scope target exists and matches scope_type |
| TenantRequests.institution_id / organizational_unit_id / requested_by | Institutions / OrganizationalUnits / Users | Unit belongs to institution |
| TenantDirectory.institution_id / organizational_unit_id / request_id | Institutions / OrganizationalUnits / TenantRequests | tenant_code unique within institution; Spreadsheet ID globally unique |
| TenantOperations.tenant_id / request_id | TenantDirectory / TenantRequests | Idempotency key unique in operation scope |
| LecturerAffiliations.user_id / institution_id / organizational_unit_id / tenant_id | Users / Institutions / OrganizationalUnits / TenantDirectory | All references mutually consistent |
| SecurityChallenges.user_id / identifier_id | Users / UserIdentifiers | Subject reference valid for challenge type |
| GlobalSettings.institution_id | Institutions.institution_id | Required for institution-scoped settings |
| AuditLog.actor_user_id; AuthRateEvents.user_id | Users.user_id | Nullable only for anonymous/system events |
| Memberships.user_id / tenant_id | Central Users / TenantMetadata.tenant_id | Global identity exists; tenant ID equals local metadata |
| ClassGroups.period_id / homeroom_lecturer_user_id | AcademicPeriods / Lecturers.user_id | Same tenant; lecturer active |
| Students.membership_id / class_group_id / user_id | Memberships / ClassGroups / Memberships.user_id | Membership is student and active; all user IDs match |
| Lecturers.membership_id / user_id / home_unit_id | Memberships / Memberships.user_id / central OrganizationalUnits | Membership type lecturer; unit valid |
| CourseOfferings.course_id / period_id / class_group_id | Courses / AcademicPeriods / ClassGroups | Same tenant; class group period matches offering period |
| TeachingAssignments.offering_id / lecturer_user_id / lecturer_record_id | CourseOfferings / Lecturers.user_id / Lecturers.lecturer_record_id | Lecturer membership and central assignment active for dates |
| ClassSchedules.offering_id / room_id | CourseOfferings / Rooms | Same tenant; valid time interval |
| ClassSessions.offering_id / schedule_id / room_id | CourseOfferings / ClassSchedules / Rooms | Schedule/room correspond to offering; session number unique per offering |
| AttendanceChallenges.session_id | ClassSessions.session_id | Session open; challenge active, short-lived and use-limited |
| AttendanceRecords.session_id / student_user_id / student_record_id / membership_id / challenge_id | ClassSessions / Students / Memberships / AttendanceChallenges | All student identity references match; unique attendance per session/student |
| LearningMaterials.offering_id / session_id; Assignments.offering_id / session_id | CourseOfferings / ClassSessions | Optional session belongs to same offering |
| AssignmentSubmissions.assignment_id / student_user_id / student_record_id | Assignments / Students | Submission version increments atomically per assignment/student |
| Quizzes.offering_id; QuizQuestions.quiz_id | CourseOfferings; Quizzes | Question belongs to quiz; version and sequence unique |
| QuizAttempts.quiz_id / student_user_id | Quizzes / Students.user_id | Attempt within max_attempts; immutable quiz version |
| QuizAnswers.attempt_id / question_id | QuizAttempts / QuizQuestions | Question belongs to attempt's quiz/version; one answer per attempt/question |
| Announcements.target_id | TenantMetadata / ClassGroups / CourseOfferings | target_id required for class_group/offering targets |
| ClassNotes.session_id / offering_id | ClassSessions / CourseOfferings | Session belongs to offering |
| TenantSchemaMigrations.tenant_id | TenantMetadata.tenant_id | Must equal tenant's own ID |

## 5. Provisioning and activation sequence

1. Admin Utama approves a TenantRequest after validating institution and organizational unit.
2. Backend creates TenantOperations with stable idempotency_key and queued/running status.
3. Backend reserves TenantDirectory with tenant_id, tenant_code, status provisioning, target schema_version, and operation reference.
4. Backend creates the tenant Spreadsheet and records its ID centrally through the trusted provisioning service. Normal tenant access remains blocked.
5. Backend initializes all 26 tenant sheets and exact headers, then writes TenantMetadata matching central references.
6. Backend validates schema, metadata, uniqueness, and seeded references.
7. Backend creates the initial CLASS_ADMIN central account/role assignment and matching local Membership only through idempotent provisioning. No public admin self-registration.
8. Cross-database reconciliation passes; only then mark central TenantDirectory and local TenantMetadata active and operation succeeded.
9. Partial failure becomes failed/needs_reconciliation. Retry resumes by idempotency key and inspects the existing file; it must not create a duplicate.

## 6. Identity and authorization invariants

- Users.user_id is the global identity key; NIM, NIDN, email, and username are identifiers, not primary keys.
- Database Kelas stores memberships and academic projections; it does not issue global credentials or determine global roles.
- A local row cannot grant access by itself. Each request checks central account status, active RoleAssignments, scope, tenant status, and local membership/assignment.
- Admin Kelas is scoped to its tenant; lecturers are scoped to active teaching assignments/affiliations; students to their own active membership and records.
- Rektorat and Dekan are centrally scoped read-only roles unless an explicit permission is approved.
- Browser-supplied Spreadsheet IDs, roles, actor IDs, approval flags, and ownership claims are never trusted.

## 7. Uniqueness and concurrency matrix

| Data | Uniqueness scope | Enforcement |
|---|---|---|
| Institutions.institution_code | Global | ScriptLock + registry check |
| OrganizationalUnits.unit_code | institution_id | Lock + scan |
| UserIdentifiers.normalized_value | institution_id + identifier_type + active status | Lock + normalized lookup |
| RoleAssignments | user + role + scope + overlapping active period | Lock + date overlap validation |
| TenantDirectory.tenant_code | institution_id | Lock + central registry scan |
| TenantDirectory.spreadsheet_id | Global | Lock + central registry scan |
| TenantOperations.idempotency_key | Operation scope | Unique check + lock |
| Memberships | tenant_id + user_id | One active membership unless policy explicitly allows multiple |
| AcademicPeriods.period_code | Tenant | Unique check |
| ClassGroups.group_code | period_id | Unique check |
| Courses.course_code | Tenant | Unique check |
| CourseOfferings.offering_code | Tenant | Unique check |
| AttendanceRecords | session_id + student_user_id | Unique; lock around submission |
| AssignmentSubmissions | assignment_id + student_user_id + submission_version | Atomic version increment |
| QuizAttempts | quiz_id + student_user_id + attempt_number | Unique; enforce max_attempts |
| QuizAnswers | attempt_id + question_id | Unique |

## 8. Lifecycle and state invariants

- User: pending → active only after identity, credential and role conditions; active may become suspended/disabled/archived.
- TenantRequest: draft → submitted → under_review → approved/rejected; cancellation only before provisioning starts.
- Tenant: pending → provisioning → active; failures require reconciliation; no direct failed → active transition.
- TenantOperation: queued → running → succeeded/failed_retryable/failed_terminal/needs_reconciliation; success is immutable.
- Membership: pending → active after approval; active → suspended/ended; rejected requires a new request.
- AcademicPeriod: draft → upcoming → active → completed → archived; date constraints apply.
- ClassSession: planned → open → completed; attendance requires open session and valid attendance window.
- Attendance correction is a separate audited workflow; submitted records are not silently overwritten.
- Schema migration checksum mismatch blocks execution.

## 9. Validation gates

**Preflight:** exact sheet names and header order; unique IDs; valid logical types/enums; resolvable foreign references; tenant metadata match; uniqueness and date constraints; actor permission and scope.

**Runtime:** payload allowlist; server-generated IDs/timestamps; re-check authoritative status; ScriptLock for critical writes; idempotency keys; sanitized audit; minimum DTO; never expose credentials or Spreadsheet IDs.

**Reconciliation:** compare TenantDirectory ↔ TenantMetadata; central memberships/affiliations/assignments ↔ local projections; detect orphan rows, duplicate memberships/attendance, stale profile_version, invalid scores, missing files, schema drift and operation-state mismatch. Fail closed and record needs_reconciliation; never silently repair privileged data.

## 10. Recovery and Spreadsheet safety

Provisioning is a saga, not an atomic cross-Spreadsheet transaction. Persist operation ID and each completed step. A file created without a central link is an orphan requiring reconciliation; do not auto-create another. If the directory points to a missing file, suspend tenant and recover. Partial schema initialization may be safely retried only when existing headers match; never clear populated sheets or delete/recreate an active tenant.

Header row and order are immutable. Create sheets only when absent. Existing mismatched sheets must stop with an error. Use batch reads/writes and locks. Drive sharing follows least privilege; never use anyone-with-link. Schema version/checksum is recorded in migration sheets and central directory.

## 11. Acceptance checklist

- [ ] Main and tenant schemas match their final specifications exactly.
- [ ] All foreign references and scopes are validated by backend code.
- [ ] Provisioning is idempotent and recoverable.
- [ ] No tenant activates before schema and cross-database checks pass.
- [ ] No browser-supplied Spreadsheet ID, role, actor, or approval flag is trusted.
- [ ] Authentication transport/KDF decisions are approved and tested before production.
- [ ] Audit, backup and retention policies are ready.
