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
const tickets = createTicketTokens({ secret: TICKET_SECRET });
const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`check in (${name} repository)`, () => {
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

    async function paidBooking() {
      const event = (await call('POST', '/api/events', {
        user: 'org-1',
        body: { title: 'Gig', city: 'Lagos', venue: 'Hall', startsAt: '2030-01-01T18:00:00Z' },
      })).body;
      const tier = (await call('POST', `/api/events/${event.id}/tiers`, {
        user: 'org-1', body: { name: 'General', priceCents: 1000, capacity: 5 },
      })).body;
      await call('POST', `/api/events/${event.id}/publish`, { user: 'org-1' });
      const booking = (await call('POST', '/api/bookings', { user: 'ada', body: { tierId: tier.id, quantity: 1 } })).body;
      await call('POST', `/api/bookings/${booking.reference}/pay`, { user: 'ada', body: { paymentToken: 'tok_success' } });
      return { event, booking, code: tickets.sign(booking.reference) };
    }

    const scan = (user, body) => call('POST', '/api/checkin', { user, body });

    it('checks in a paid booking and records the time', async () => {
      const { code } = await paidBooking();
      const result = await scan('staff-1', { code });
      assert.equal(result.status, 200);
      assert.equal(result.body.status, 'checked_in');
      assert.ok(result.body.checkedInAt);
    });

    it('rejects a forged or made up code', async () => {
      await paidBooking();
      const forged = await scan('staff-1', { code: 'nonsense.code' });
      assert.equal(forged.status, 400);
      assert.equal(forged.body.error.code, 'INVALID_TICKET');
      const other = createTicketTokens({ secret: 'another-secret-another-secret' }).sign('AAAA1111');
      assert.equal((await scan('staff-1', { code: other })).body.error.code, 'INVALID_TICKET');
    });

    it('rejects a duplicate scan and shows when it was first used', async () => {
      const { code } = await paidBooking();
      const first = await scan('staff-1', { code });
      const second = await scan('staff-2', { code });
      assert.equal(second.status, 409);
      assert.equal(second.body.error.code, 'ALREADY_CHECKED_IN');
      assert.ok(second.body.error.message.includes(first.body.checkedInAt));
    });

    it('rejects the code of a cancelled booking', async () => {
      const { booking, code } = await paidBooking();
      await call('POST', `/api/bookings/${booking.reference}/cancel`, { user: 'ada' });
      const result = await scan('staff-1', { code });
      assert.equal(result.status, 409);
      assert.notEqual(result.body.error.code, 'ALREADY_CHECKED_IN');
    });

    it('rejects a code for a different event', async () => {
      const { code } = await paidBooking();
      const result = await scan('staff-1', { code, eventId: 'some-other-event' });
      assert.equal(result.body.error.code, 'WRONG_EVENT');
    });

    it('refuses an attendee and a visitor', async () => {
      const { code } = await paidBooking();
      assert.equal((await scan('ada', { code })).status, 403);
      assert.equal((await scan(undefined, { code })).status, 401);
    });

    it('admits exactly one of two simultaneous scans', async () => {
      const { code } = await paidBooking();
      const results = await Promise.all([scan('staff-1', { code }), scan('staff-2', { code })]);
      assert.equal(results.filter((r) => r.status === 200).length, 1);
      assert.equal(results.filter((r) => r.status === 409).length, 1);
    });
  });
}
