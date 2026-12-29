# DigiClass UMM - Absen Authentication Broker

This service keeps password/PIN verification outside Google Apps Script. GAS calls it only from server-side code using a signed request. The browser never receives the broker signing secret or Firebase API key.

## Endpoints

- POST /v1/verify: verifies a secret against Firebase Authentication for a stable DigiClass user UUID.
- POST /v1/provision: creates or updates the Firebase credential for a stable DigiClass user UUID.
- POST /v1/rotate: verifies the current secret, changes it, and revokes provider refresh tokens.
- POST /v1/disable: disables/enables a provider identity and revokes provider refresh tokens when disabling.
- GET /healthz: non-sensitive health response.

All POST requests require HMAC-SHA256 headers:
- X-DigiClass-Timestamp: Unix seconds, maximum clock skew 60 seconds.
- X-DigiClass-Nonce: unique UUID per request.
- X-DigiClass-Signature: lowercase hex HMAC over timestamp + "." + nonce + "." + exact raw request body.

The nonce is claimed in Firestore before the operation. Configure a Firestore TTL policy on collection _digiclassBrokerNonces for field expiresAt.

## Required runtime configuration

- FIREBASE_PROJECT_ID
- FIREBASE_WEB_API_KEY
- DIGICLASS_BROKER_HMAC_SECRET (at least 32 random bytes; inject from Secret Manager)
- Cloud Run service account with Firebase Authentication Admin privileges and Firestore access.

Enable Firebase Authentication Email/Password and Identity Toolkit API. The provider uses a deterministic synthetic email derived from the DigiClass UUID; actual institutional identifiers and personal email addresses are not sent to Firebase.

## Deployment outline

1. Create/select the institution's Google Cloud project and enable Cloud Run, Firestore, Firebase Authentication, and Identity Toolkit API.
2. Initialize Firebase Authentication with Email/Password sign-in.
3. Create Firestore database and configure TTL for _digiclassBrokerNonces.expiresAt.
4. Create a dedicated Cloud Run service account with least-privilege Firebase Auth Admin and Firestore permissions.
5. Store a random HMAC secret in Secret Manager. Never commit it or place it in client-side HTML.
6. Deploy this directory to Cloud Run with the secret injected as DIGICLASS_BROKER_HMAC_SECRET.
7. Configure the GAS Script Properties DIGICLASS_AUTH_BROKER_URL and DIGICLASS_AUTH_BROKER_HMAC_SECRET with the service URL and same secret.
8. Run the broker integration tests in a non-production Firebase project before enabling login.

Restrict Apps Script project editor access: Script Properties are server-side but visible to sufficiently privileged project editors. The broker signing secret must never be copied into HTML, JavaScript, repository files, or logs.

The service is not deployed by this repository change. Firebase/Google Cloud resources, billing, API enablement, Script Properties, and live GAS configuration remain untouched.
