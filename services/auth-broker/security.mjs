import crypto from 'node:crypto';

export function signBrokerRequest(secret, timestamp, nonce, rawBody) {
  return crypto.createHmac('sha256', secret)
    .update(String(timestamp) + '.' + String(nonce) + '.' + rawBody, 'utf8')
    .digest('hex');
}

export function verifyBrokerSignature({ secret, timestamp, nonce, signature, rawBody, nowSeconds = Math.floor(Date.now() / 1000) }) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) return false;
  if (!/^\d{10}$/.test(String(timestamp || ''))) return false;
  if (!/^[0-9a-f-]{36}$/i.test(String(nonce || ''))) return false;
  if (!/^[0-9a-f]{64}$/i.test(String(signature || ''))) return false;
  const time = Number(timestamp);
  if (!Number.isSafeInteger(time) || Math.abs(nowSeconds - time) > 60) return false;
  const expected = signBrokerRequest(secret, timestamp, nonce, rawBody);
  const supplied = String(signature).toLowerCase();
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(supplied, 'hex'));
}
