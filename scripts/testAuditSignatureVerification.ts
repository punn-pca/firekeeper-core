import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { verifyAuditSignature } from '../src/utils/auditExport';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Buffer.from(view).toString('base64');
}

function toPem(bytes: ArrayBuffer): string {
  const base64 = toBase64(bytes);
  const wrapped = base64.match(/.{1,64}/g)?.join('\n') || base64;
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----`;
}

const payload = 'audit-id|run-id|execution-id|artifact-hash|manifest-hash|2026-11-30T00:00:00.000Z';
const keyPair = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']
);
const publicKey = toPem(await webcrypto.subtle.exportKey('spki', keyPair.publicKey));
const signature = await webcrypto.subtle.sign(
  { name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, new TextEncoder().encode(payload)
);
const signatureBase64 = toBase64(signature);

const valid = await verifyAuditSignature({
  algorithm: 'ECDSA-P256 with SHA-256',
  signature_status: 'DIGITALLY_SIGNED',
  signature_base64: signatureBase64,
  canonical_payload: payload,
  public_key_pem: publicKey,
});
assert.deepEqual(valid, {
  status: 'VALID_UNTRUSTED_KEY',
  integrity_valid: true,
  signer_trusted: false,
  algorithm: 'ECDSA-P256 with SHA-256',
}, 'A valid self-contained signature proves integrity but not signer identity');

const tampered = await verifyAuditSignature({
  algorithm: 'ECDSA-P256 with SHA-256',
  signature_status: 'DIGITALLY_SIGNED',
  signature_base64: signatureBase64,
  canonical_payload: payload + '|tampered',
  public_key_pem: publicKey,
});
assert.equal(tampered.status, 'INVALID_SIGNATURE');
assert.equal(tampered.integrity_valid, false);

const missing = await verifyAuditSignature({
  algorithm: 'ECDSA-P256 with SHA-256',
  signature_status: 'NOT_SIGNED',
  signature_base64: null,
  canonical_payload: payload,
  public_key_pem: publicKey,
});
assert.equal(missing.status, 'MISSING_SIGNATURE');

const unsupported = await verifyAuditSignature({
  algorithm: 'UNKNOWN',
  signature_status: 'DIGITALLY_SIGNED',
  signature_base64: signatureBase64,
  canonical_payload: payload,
  public_key_pem: publicKey,
});
assert.equal(unsupported.status, 'UNSUPPORTED_ALGORITHM');

console.log('Audit package signature verification checks passed.');
