import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketingServer } from '../src/server.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createTicketTokens } from '../src/lib/ticketToken.js';
import { signToken } from '../src/lib/token.js';

const SECRET = 'test-secret-test-secret';
const TICKET_SECRET = 'ticket-secret-ticket-secret';
const roleOf = (user) => (user.startsWith('org') ? 'organizer' : user.startsWith('staff') ? 'staff' : 'attendee');
const tokenFor = (user) => signToken({ sub: user, role: roleOf(user) }, SECRET);
const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`ticket code route (${name} repository)`, () => {
    let server;
    let baseUrl;

    beforeEach(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      server = createTicketingServer({
        repository: makeRepository(),
        paymentGateway: createMockPaymentGateway(),
        authSecret: SECRET,
        ticketSecret: TICKET_SECRET,
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
    });

    async function call(method, path, { user, body } = {}) {
      const headers = {};
      if (user) headers.authorization = `Bearer ${tokenFor(user)}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(`${baseUrl}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    }

    async function booking(pay) {
      const event = (await call('POST', '/api/events', {
        user: 'org-1',
        body: { title: 'Gig', city: 'Lagos', venue: 'Hall', startsAt: '2030-01-01T18:00:00Z' },
      })).body;
      const tier = (await call('POST', `/api/events/${event.id}/tiers`, {
        user: 'org-1', body: { name: 'General', priceCents: 1000, capacity: 5 },
      })).body;
      await call('POST', `/api/events/${event.id}/publish`, { user: 'org-1' });
      const made = (await call('POST', '/api/bookings', { user: 'ada', body: { tierId: tier.id, quantity: 1 } })).body;
      if (pay) await call('POST', `/api/bookings/${made.reference}/pay`, { user: 'ada', body: { paymentToken: 'tok_success' } });
      return made;
    }

    it('gives the owner of a paid booking a code that verifies to that booking', async () => {
      const made = await booking(true);
      const result = await call('GET', `/api/bookings/${made.reference}/ticket`, { user: 'ada' });
      assert.equal(result.status, 200);
      const verified = createTicketTokens({ secret: TICKET_SECRET }).verify(result.body.code);
      assert.equal(verified.reference, made.reference);
    });

    it('refuses a booking that is not paid', async () => {
      const made = await booking(false);
      const result = await call('GET', `/api/bookings/${made.reference}/ticket`, { user: 'ada' });
      assert.equal(result.status, 409);
    });

    it('refuses another attendee and a visitor', async () => {
      const made = await booking(true);
      assert.equal((await call('GET', `/api/bookings/${made.reference}/ticket`, { user: 'bayo' })).status, 403);
      assert.equal((await call('GET', `/api/bookings/${made.reference}/ticket`)).status, 401);
    });

    it('gives a code that staff can scan to get in, once', async () => {
      const made = await booking(true);
      const { code } = (await call('GET', `/api/bookings/${made.reference}/ticket`, { user: 'ada' })).body;
      const first = await call('POST', '/api/checkin', { user: 'staff-1', body: { code } });
      assert.equal(first.status, 200);
      const second = await call('POST', '/api/checkin', { user: 'staff-1', body: { code } });
      assert.equal(second.status, 409);
    });
  });
}
