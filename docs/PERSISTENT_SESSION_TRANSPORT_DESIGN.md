# Persistent Browser Session — DIGICLASS Absen

Status: client/server source implementation prepared on the feature branch; login remains fail-closed and has not been deployed or runtime-tested in Apps Script.

## Agreed user experience

- A user enters the account identifier and PIN once on a gadget/browser.
- After successful server authentication, the browser may remember the opaque server-issued session token and attempt silent session restoration on later visits.
- The server, not browser storage, remains the authority for account status, role, assignment, scope, and permissions.
- The verified role is returned by `auth.me`; the browser must not infer authorization from its saved role preference.
- Logout removes the local token and asks the server to revoke the corresponding session.
- The Logout control is positioned beside the displayed username on desktop and mobile.

## Session design

- The PIN/secret is never written to localStorage, sessionStorage, cookies, or other browser persistence.
- Only the high-entropy opaque session bearer token is stored, and only after `auth.me` successfully validates it.
- The token is generated from four UUIDs (128 hexadecimal characters). The server stores only an HMAC-SHA256 token fingerprint using the session pepper.
- The token is bound server-side to user, role assignment, role code, scope, institution, assignment version, and credential version. Every protected API request revalidates the binding.
- The default absolute session lifetime is 30 days. It is not sliding/renewed automatically; expired, revoked, disabled, role-changed, scope-changed, or credential-rotated sessions require a new login.
- Logout clears local persistence immediately and sends the bearer token to the server logout route for revocation.
- The browser's saved role selection remains a UI preference only. Session restoration uses the role returned by the validated server session.
- Browser tabs in the same origin synchronize session-key changes through the storage event. Logout in one tab clears the active UI in other tabs; a new token from another login is revalidated before the other tab adopts it. A tab that detects a token replacement attempts to revoke its previous in-memory session so account switching does not leave an unnecessary active session behind.

## Browser storage risk and mitigations

Web Storage is readable by JavaScript running in the same origin. Therefore an XSS flaw could steal a persisted bearer token. The current Apps Script HTML Service RPC design does not provide an HttpOnly cookie transport through `google.script.run`; persistent browser storage is a usability/security tradeoff, not equivalent to an HttpOnly secure cookie.

Mitigations in this design:
- never persist the PIN or credential verifier;
- use an unguessable token and store only its HMAC fingerprint server-side;
- use a fixed, bounded 30-day expiry and server-side revocation;
- revalidate account, assignment, scope, and credential versions on every request;
- do not put tokens in URLs, logs, analytics, or error messages;
- render untrusted values with text APIs; audit every HTML insertion and third-party script before enabling persistent sessions;
- test token removal, logout revocation, role switching, storage denial, expired sessions, and XSS resistance in a non-production browser/runtime.

If a reviewed HttpOnly-cookie-capable transport becomes available within the approved architecture, prefer it over Web Storage.

Initial source review found one HTML insertion sink in the client: QR SVG markup is generated from QR-library module geometry (numeric size and path commands), not by interpolating the raw QR payload into markup. This should remain constrained to generated SVG; do not reuse this sink for user-controlled text. No external script URL was found in the inspected QRCode/Index templates. A full browser/runtime XSS review is still required.

## Security gates — still required before enabling login

1. Run the KDF benchmark in a non-production Apps Script project and select a reviewed parameter; no arbitrary minimum iteration count is approved.
2. Validate the real HTML Service session transport, including browser refresh/reopen, storage behavior, XSS review, and logout.
3. Run ScriptLock concurrency tests in a non-production Spreadsheet/GAS project.
4. Complete end-to-end tests for all six roles and verify role/scope revocation.
5. Only after all gates pass may the public login routes be considered for activation. This change does not activate them.

No Spreadsheet, Script Properties, credentials, production sessions, or production deployments were changed.
