import express from 'express';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { verifyBrokerSignature } from './security.mjs';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
const WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY;
const SIGNING_SECRET = process.env.DIGICLASS_BROKER_HMAC_SECRET;

if (!PROJECT_ID || !WEB_API_KEY || !SIGNING_SECRET || Buffer.byteLength(SIGNING_SECRET, 'utf8') < 32) {
  throw new Error('Required broker configuration is missing.');
}
initializeApp({ projectId: PROJECT_ID });
const firestore = getFirestore();
const auth = getAuth();

app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.status(200).json({ ok: true }));

app.post('/v1/:operation', express.raw({ type: 'application/json', limit: '16kb' }), async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const timestamp = req.get('x-digiclass-timestamp') || '';
  const nonce = req.get('x-digiclass-nonce') || '';
  const signature = req.get('x-digiclass-signature') || '';

  if (!verifyBrokerSignature({ secret: SIGNING_SECRET, timestamp, nonce, signature, rawBody })) {
    return res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
  }

  try {
    await firestore.collection('_digiclassBrokerNonces').doc(nonce).create({
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000)
    });
  } catch (error) {
    if (error && (error.code === 6 || error.code === 'already-exists')) {
      return res.status(409).json({ ok: false, error: 'REQUEST_REPLAYED' });
    }
    return res.status(503).json({ ok: false, error: 'AUTH_PROVIDER_UNAVAILABLE' });
  }

  let payload;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch (_error) {
    return res.status(400).json({ ok: false, error: 'INVALID_REQUEST' });
  }

  try {
    if (req.params.operation === 'verify') {
      const uid = requireUid(payload.uid);
      const secret = requireSecret(payload.secret);
      const user = await auth.getUser(uid);
      if (user.disabled) return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });

      const response = await fetch(
        'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(WEB_API_KEY),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: syntheticEmail(uid), password: secret, returnSecureToken: true })
        }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.localId !== uid) {
        return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });
      }
      return res.status(200).json({ ok: true, verified: true, uid: uid });
    }

    if (req.params.operation === 'rotate') {
      const uid = requireUid(payload.uid);
      const currentSecret = requireSecret(payload.currentSecret);
      const newSecret = requireSecret(payload.newSecret);
      if (currentSecret === newSecret) return res.status(400).json({ ok: false, error: 'INVALID_SECRET' });
      const user = await auth.getUser(uid);
      if (user.disabled) return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });
      const verifyResponse = await fetch(
        'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(WEB_API_KEY),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: syntheticEmail(uid), password: currentSecret, returnSecureToken: true })
        }
      );
      const verifyResult = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok || verifyResult.localId !== uid) {
        return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });
      }
      await auth.updateUser(uid, { password: newSecret });
      await auth.revokeRefreshTokens(uid);
      return res.status(200).json({ ok: true, rotated: true, uid: uid });
    }

    if (req.params.operation === 'provision') {
      const uid = requireUid(payload.uid);
      const secret = requireSecret(payload.secret);
      const email = syntheticEmail(uid);
      try {
        const existing = await auth.getUser(uid);
        if (existing.email !== email) return res.status(409).json({ ok: false, error: 'IDENTITY_CONFLICT' });
        await auth.updateUser(uid, { password: secret, disabled: false, emailVerified: true });
      } catch (error) {
        if (error.code !== 'auth/user-not-found') throw error;
        await auth.createUser({ uid: uid, email: email, password: secret, emailVerified: true, disabled: false });
      }
      return res.status(200).json({ ok: true, provisioned: true, uid: uid });
    }

    if (req.params.operation === 'disable') {
      const uid = requireUid(payload.uid);
      const disabled = payload.disabled === true;
      await auth.updateUser(uid, { disabled: disabled });
      if (disabled) await auth.revokeRefreshTokens(uid);
      return res.status(200).json({ ok: true, disabled: disabled });
    }

    return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  } catch (_error) {
    // Never log credentials, request bodies, provider responses, or tokens.
    return res.status(503).json({ ok: false, error: 'AUTH_PROVIDER_UNAVAILABLE' });
  }
});

function requireUid(value) {
  const uid = String(value || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uid)) {
    throw new Error('INVALID_UID');
  }
  return uid;
}

function requireSecret(value) {
  if (typeof value !== 'string' || value.length < 6 || value.length > 512) {
    throw new Error('INVALID_SECRET');
  }
  return value;
}

function syntheticEmail(uid) {
  return 'dc-' + uid + '@' + PROJECT_ID + '.firebaseapp.com';
}

app.listen(PORT, () => {
  // Do not print environment values or secrets.
  process.stdout.write('DigiClass auth broker listening on port ' + PORT + '\n');
});
