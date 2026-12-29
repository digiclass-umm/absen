import test from 'node:test';
import assert from 'node:assert/strict';
import { signBrokerRequest, verifyBrokerSignature } from './security.mjs';

const secret = 'test-only-secret-with-more-than-thirty-two-bytes';
const timestamp = '1798545600';
const nonce = '123e4567-e89b-42d3-a456-426614174000';
const body = JSON.stringify({ uid: '123e4567-e89b-42d3-a456-426614174000', secret: 'never-log-this' });

test('accepts a valid signed request within clock skew', () => {
  const signature = signBrokerRequest(secret, timestamp, nonce, body);
  assert.equal(verifyBrokerSignature({ secret, timestamp, nonce, signature, rawBody: body, nowSeconds: Number(timestamp) }), true);
});

test('rejects modified body and signature', () => {
  const signature = signBrokerRequest(secret, timestamp, nonce, body);
  assert.equal(verifyBrokerSignature({ secret, timestamp, nonce, signature, rawBody: body + ' ', nowSeconds: Number(timestamp) }), false);
  assert.equal(verifyBrokerSignature({ secret, timestamp, nonce, signature: '0'.repeat(64), rawBody: body, nowSeconds: Number(timestamp) }), false);
});

test('rejects stale timestamp, malformed nonce, and weak secret', () => {
  const signature = signBrokerRequest(secret, timestamp, nonce, body);
  assert.equal(verifyBrokerSignature({ secret, timestamp, nonce, signature, rawBody: body, nowSeconds: Number(timestamp) + 61 }), false);
  assert.equal(verifyBrokerSignature({ secret, timestamp, nonce: 'bad', signature, rawBody: body, nowSeconds: Number(timestamp) }), false);
  assert.equal(verifyBrokerSignature({ secret: 'weak', timestamp, nonce, signature, rawBody: body, nowSeconds: Number(timestamp) }), false);
});
