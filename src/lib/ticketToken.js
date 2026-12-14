// Signed ticket tokens for QR codes. HMAC SHA256, compared in constant time.
// The payload holds only the booking reference and the time it was issued.
// The secret is never given a default value here: the caller must pass it in.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const encode = (value) => Buffer.from(value).toString('base64url');

export function createTicketTokens({ secret, now = () => new Date() }) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('TICKET_SECRET must be set and at least 16 characters long');
  }
  const mac = (text) => createHmac('sha256', secret).update(text).digest();
  const invalid = () => new DomainError('INVALID_TICKET', 'This ticket code is not valid');

  return {
    sign(reference) {
      const payload = encode(JSON.stringify({ ref: reference, iat: now().toISOString() }));
      return `${payload}.${mac(payload).toString('base64url')}`;
    },

    verify(token) {
      if (typeof token !== 'string') throw invalid();
      const parts = token.split('.');
      if (parts.length !== 2) throw invalid();
      const [payload, signature] = parts;
      const expected = mac(payload);
      const given = Buffer.from(signature, 'base64url');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw invalid();
      let data;
      try {
        data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      } catch {
        throw invalid();
      }
      if (typeof data?.ref !== 'string') throw invalid();
      return { reference: data.ref, issuedAt: data.iat };
    },
  };
}
