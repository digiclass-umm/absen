/**
 * Operator-only first Admin Utama bootstrap. Never expose through apiDispatch.
 * Required one-time Script Properties: DIGICLASS_SUPER_ADMIN_BOOTSTRAP_USERNAME,
 * DIGICLASS_SUPER_ADMIN_BOOTSTRAP_PIN, DIGICLASS_SUPER_ADMIN_BOOTSTRAP_FULL_NAME,
 * DIGICLASS_SUPER_ADMIN_BOOTSTRAP_INSTITUTION_ID.
 * The PIN is provisioned only to Firebase Auth and deleted after successful activation.
 */
const SUPER_ADMIN_BOOTSTRAP_KEYS_ = {
  username: 'DIGICLASS_SUPER_ADMIN_BOOTSTRAP_USERNAME',
  pin: 'DIGICLASS_SUPER_ADMIN_BOOTSTRAP_PIN',
  fullName: 'DIGICLASS_SUPER_ADMIN_BOOTSTRAP_FULL_NAME',
  institutionId: 'DIGICLASS_SUPER_ADMIN_BOOTSTRAP_INSTITUTION_ID',
  userId: 'DIGICLASS_SUPER_ADMIN_USER_ID',
  completedAt: 'DIGICLASS_SUPER_ADMIN_BOOTSTRAP_COMPLETED_AT'
};

function validateSuperAdminBootstrapConfig_(input) {
  input = input || {};
  const username = String(input.username || '').trim().toLowerCase();
  const pin = String(input.pin || '');
  const fullName = String(input.fullName || '').trim();
  const institutionId = String(input.institutionId || '').trim();
  if (!/^[a-z0-9][a-z0-9._-]{0,79}$/.test(username)) throw new Error('SUPER_ADMIN_BOOTSTRAP_USERNAME_INVALID');
  if (!/^\\d{6,12}$/.test(pin)) throw new Error('SUPER_ADMIN_BOOTSTRAP_PIN_INVALID');
  if (fullName.length < 2 || fullName.length > 120) throw new Error('SUPER_ADMIN_BOOTSTRAP_NAME_INVALID');
  if (!institutionId || institutionId.length > 120) throw new Error('SUPER_ADMIN_BOOTSTRAP_INSTITUTION_INVALID');
  return { username: username, pin: pin, fullName: fullName, institutionId: institutionId };
}

/** Run manually in the Apps Script editor after broker and Database Utama setup. */
function bootstrapSuperAdmin_() {
  const props = PropertiesService.getScriptProperties();
  const keys = SUPER_ADMIN_BOOTSTRAP_KEYS_;
  const config = validateSuperAdminBootstrapConfig_({
    username: props.getProperty(keys.username), pin: props.getProperty(keys.pin),
    fullName: props.getProperty(keys.fullName), institutionId: props.getProperty(keys.institutionId)
  });
  if (!isCredentialBrokerConfigured_()) throw new Error('AUTH_BROKER_NOT_CONFIGURED');
  const institution = mainRepositoryFind_('Institutions', 'institution_id', config.institutionId);
  if (!institution || institution.status !== 'active') throw new Error('SUPER_ADMIN_BOOTSTRAP_INSTITUTION_INVALID');

  const normalized = normalizeLoginIdentifier_(config.username);
  const identifiers = mainRepositoryList_('UserIdentifiers', {
    normalized_value: normalized, is_login_identifier: true, status: 'active'
  }, 2);
  if (identifiers.length > 1) throw new Error('SUPER_ADMIN_BOOTSTRAP_IDENTITY_AMBIGUOUS');
  let user;
  if (identifiers.length === 1) {
    if (String(identifiers[0].institution_id) !== config.institutionId) throw new Error('SUPER_ADMIN_BOOTSTRAP_IDENTITY_CONFLICT');
    user = mainRepositoryFind_('Users', 'user_id', identifiers[0].user_id);
    if (!user) throw new Error('SUPER_ADMIN_BOOTSTRAP_IDENTITY_CONFLICT');
  } else {
    const now = new Date().toISOString();
    const userId = Utilities.getUuid();
    const created = mainRepositoryInsertBatchIfUnique_('UserIdentifiers', {
      normalized_value: normalized, institution_id: config.institutionId, status: 'active'
    }, [
      { sheetName: 'Users', record: { user_id: userId, full_name: config.fullName, preferred_name: config.fullName,
        primary_email: '', phone_number: '', account_status: 'pending_activation', profile_version: 1,
        email_verified_at: '', phone_verified_at: '', last_profile_update_at: now, created_at: now,
        updated_at: now, created_by: 'SYSTEM_BOOTSTRAP', updated_by: 'SYSTEM_BOOTSTRAP' } },
      { sheetName: 'UserIdentifiers', record: { identifier_id: Utilities.getUuid(), user_id: userId,
        institution_id: config.institutionId, identifier_type: 'USERNAME', identifier_value: config.username,
        normalized_value: normalized, is_login_identifier: true, is_primary: true, verification_status: 'verified',
        verified_at: now, valid_from: now, valid_until: '', status: 'active', created_at: now, updated_at: now,
        verified_by: 'SYSTEM_BOOTSTRAP' } },
      { sheetName: 'AccountSecurity', record: { user_id: userId, failed_attempt_count: 0, first_failed_at: '',
        last_failed_at: '', locked_until: '', security_status: 'normal', last_successful_login_at: '',
        last_password_change_at: '', last_security_review_at: '', updated_at: now } }
    ]);
    if (!created.inserted) throw new Error('SUPER_ADMIN_BOOTSTRAP_IDENTITY_CONFLICT');
    user = mainRepositoryFind_('Users', 'user_id', userId);
  }
  if (!user || user.account_status === 'disabled' || user.account_status === 'suspended') throw new Error('SUPER_ADMIN_BOOTSTRAP_ACCOUNT_UNAVAILABLE');
  props.setProperty(keys.userId, user.user_id);

  const admins = mainRepositoryList_('RoleAssignments', { role_code: 'SUPER_ADMIN', scope_type: 'institution',
    scope_id: config.institutionId, assignment_status: 'active' }, 5000);
  if (admins.some(function(row) { return String(row.user_id) !== String(user.user_id); })) throw new Error('SUPER_ADMIN_ALREADY_BOOTSTRAPPED');
  if (admins.length > 1) throw new Error('SUPER_ADMIN_BOOTSTRAP_ROLE_AMBIGUOUS');
  if (!admins.length) {
    const now = new Date().toISOString();
    const role = { assignment_id: Utilities.getUuid(), user_id: user.user_id, role_code: 'SUPER_ADMIN',
      scope_type: 'institution', scope_id: config.institutionId, institution_id: config.institutionId,
      assignment_status: 'active', valid_from: now, valid_until: '', granted_by: 'SYSTEM_BOOTSTRAP',
      grant_reason: 'Initial operator-controlled Admin Utama bootstrap', revoked_at: '', revoked_by: '',
      created_at: now, updated_at: now };
    const inserted = mainRepositoryInsertBatchIfUnique_('RoleAssignments', { user_id: user.user_id,
      role_code: 'SUPER_ADMIN', scope_type: 'institution', scope_id: config.institutionId,
      assignment_status: 'active' }, [{ sheetName: 'RoleAssignments', record: role }]);
    if (!inserted.inserted && String(inserted.existing.user_id) !== String(user.user_id)) throw new Error('SUPER_ADMIN_ALREADY_BOOTSTRAPPED');
  }

  const credentials = mainRepositoryList_('Credentials', { user_id: user.user_id }, 2);
  if (credentials.length > 1) throw new Error('CREDENTIAL_CONFIGURATION_INVALID');
  let credential = credentials[0] || null;
  if (!(credential && credential.credential_status === 'active' && credential.verifier === 'FIREBASE_AUTH')) {
    if (credential && (credential.credential_status !== 'reset_required' || credential.verifier !== 'FIREBASE_AUTH_PROVISIONING' ||
        String(credential.credential_type).toLowerCase() !== 'pin')) throw new Error('CREDENTIAL_CONFIGURATION_INVALID');
    if (!credential) {
      const now = new Date().toISOString();
      credential = { credential_id: Utilities.getUuid(), user_id: user.user_id, credential_type: 'pin',
        verifier: 'FIREBASE_AUTH_PROVISIONING', salt: '', algorithm: 'EXTERNAL',
        parameters_json: JSON.stringify({ provider: 'firebase_auth', uid: user.user_id, version: 1 }),
        pepper_version: '', credential_status: 'reset_required', must_change_at_next_login: true,
        created_at: now, updated_at: now, expires_at: '', revoked_at: '', created_by: 'SYSTEM_BOOTSTRAP' };
      const reserved = mainRepositoryInsertBatchIfUnique_('Credentials', { user_id: user.user_id },
        [{ sheetName: 'Credentials', record: credential }]);
      if (!reserved.inserted) throw new Error('CREDENTIAL_CONFIGURATION_INVALID');
    }
    const provisioned = callCredentialBroker_('provision', { uid: user.user_id, secret: config.pin });
    if (provisioned.provisioned !== true || provisioned.uid !== user.user_id) throw new Error('AUTH_PROVIDER_UNAVAILABLE');
    mainRepositoryUpdate_('Credentials', 'credential_id', credential.credential_id, {
      verifier: 'FIREBASE_AUTH', credential_status: 'active', must_change_at_next_login: true, updated_at: new Date().toISOString()
    });
  }

  writeAuditEvent_({ actorUserId: 'SYSTEM_BOOTSTRAP', actionCode: 'SUPER_ADMIN_BOOTSTRAPPED',
    targetType: 'user', targetId: user.user_id, outcome: 'success',
    detail: { institutionId: config.institutionId, credentialProvider: 'firebase_auth' } });
  mainRepositoryUpdate_('Users', 'user_id', user.user_id, { account_status: 'active',
    updated_at: new Date().toISOString(), updated_by: 'SYSTEM_BOOTSTRAP' });
  props.setProperty(keys.completedAt, new Date().toISOString());
  props.deleteProperty(keys.pin);
  return { success: true, userId: user.user_id, role: 'SUPER_ADMIN', institutionId: config.institutionId,
    credentialChangeRequired: true, bootstrapPinRemoved: true };
}