# ADR: External Credential Verification for DigiClass UMM - Absen

- Status: Accepted as implementation direction; deployment and operational approval remain pending.
- Date: 29 December 2026.
- Decision owner: Project technical architecture.

## Context

Google Apps Script does not provide a native, reviewed password KDF API. A custom repeated-HMAC/PBKDF2 implementation has not been benchmarked in the Apps Script runtime, and a one-round SHA-256/HMAC verifier is not acceptable for password/PIN storage. GAS HTML Service also does not provide HttpOnly cookie controls for a custom browser session token.

## Decision

Use Firebase Authentication as the credential provider, accessed only through a dedicated Cloud Run authentication broker.

- GAS remains the authority for DigiClass user UUIDs, institutional identifiers, account status, roles, scopes, and application sessions.
- Firebase Authentication stores/verifies the secret associated with the stable DigiClass user UUID. Synthetic provider email addresses are derived from the UUID; institutional NIM/NIDN/email values are not sent to Firebase as provider usernames.
- GAS calls the broker only server-to-server using HMAC-SHA256 signed requests with a timestamp and unique nonce.
- The broker verifies signatures in constant time, rejects stale requests, and claims nonces in Firestore to prevent replay.
- Firebase Admin SDK provisions, disables, and rotates provider credentials. Identity Toolkit password sign-in verifies the submitted secret.
- Database Utama stores only provider metadata and credential lifecycle status; no plaintext secret, provider token, or password verifier is stored in Sheets.
- Initial credentials are marked must-change. Router middleware permits only credential change, logout, and auth.me until the secret is changed. Credential rotation revokes all DigiClass sessions.
- Admin Utama bootstrap remains a separate operator-controlled process; this broker does not create or register Admin Utama.

## Why not a GAS-only KDF now

A custom KDF has not passed a runtime benchmark for latency, execution quotas, and resistance to offline guessing. Weakening its work factor to fit an unmeasured execution budget would be an unsafe trade-off. A provider-backed verifier avoids storing password hashes in Spreadsheet and gives credential lifecycle controls to a dedicated identity service.

## Security requirements

1. Deploy the broker with a dedicated least-privilege Cloud Run service account.
2. Keep the HMAC secret in Google Secret Manager and GAS Script Properties only; never expose it to the browser or commit it.
3. Configure Firestore TTL for the broker nonce collection.
4. Restrict Apps Script editor access because project editors can inspect Script Properties.
5. Enable Firebase Authentication Email/Password and the Identity Toolkit API.
6. Test in a non-production Firebase/Cloud Run project before production configuration.
7. Do not enable GAS login until broker integration, account lifecycle, session transport threat model, and end-to-end tests pass.
8. No cloud resource, Firebase project, Firestore database, Script Property, GAS deployment, or production credential is created by this repository decision.

## Consequences

- Password/PIN verification is delegated outside GAS.
- Cloud Run, Firebase Authentication, Firestore, Secret Manager, and associated billing/configuration are required before production use.
- GAS remains fail-closed when broker configuration is absent or invalid.
- Login API and login UI remain disabled until the separate transport decision is approved and tested.
- External provider outages prevent login and credential changes; existing application sessions remain governed by the central session table and account status.

## Implementation references

- `services/auth-broker/`: Cloud Run service, signed-request security module, and unit tests.
- `gas/CredentialBrokerService.gs`: GAS server-side HMAC adapter.
- `gas/AuthService.gs`: credential verification, mandatory secret rotation, and session revocation.
- `gas/AccountManagementService.gs`: initial credential provisioning with recoverable reservation state.
