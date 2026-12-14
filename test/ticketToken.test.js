import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketTokens } from '../src/lib/ticketToken.js';

const SECRET = 'ticket-secret-ticket-secret';
const tokens = createTicketTokens({ secret: SECRET, now: () => new Date('2026-12-01T10:00:00Z') });

describe('ticket tokens', () => {
  it('round trips the booking reference and the issue time', () => {
    const result = tokens.verify(tokens.sign('ABCD1234'));
    assert.deepEqual(result, { reference: 'ABCD1234', issuedAt: '2026-12-01T10:00:00.000Z' });
  });

  it('holds only a reference and a time, nothing personal', () => {
    const payload = tokens.sign('ABCD1234').split('.')[0];
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    assert.deepEqual(Object.keys(data).sort(), ['iat', 'ref']);
  });

  it('rejects an edited payload with the old signature', () => {
    const [, signature] = tokens.sign('ABCD1234').split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ref: 'ZZZZ9999', iat: 'x' })).toString('base64url');
    assert.throws(() => tokens.verify(`${forgedPayload}.${signature}`), { code: 'INVALID_TICKET' });
  });

  it('rejects a token signed with another secret', () => {
    const other = createTicketTokens({ secret: 'another-secret-another-secret' });
    assert.throws(() => tokens.verify(other.sign('ABCD1234')), { code: 'INVALID_TICKET' });
  });

  it('rejects made up text and things that are not text', () => {
    for (const bad of ['', 'nonsense', 'a.b.c', 'abc.def', undefined, null, 42]) {
      assert.throws(() => tokens.verify(bad), { code: 'INVALID_TICKET' });
    }
  });

  it('refuses to start without a real secret', () => {
    assert.throws(() => createTicketTokens({}));
    assert.throws(() => createTicketTokens({ secret: 'short' }));
  });
});
