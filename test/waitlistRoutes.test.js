import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketingServer } from '../src/server.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { signToken } from '../src/lib/token.js';

const SECRET = 'test-secret-test-secret';
const tokenFor = (user) => signToken({ sub: user, role: user.startsWith('org') ? 'organizer' : 'attendee' }, SECRET);
const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`waitlist routes (${name} repository)`, () => {
    let server;
    let baseUrl;

    beforeEach(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      server = createTicketingServer({ repository: makeRepository(), authSecret: SECRET });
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
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    }

    async function soldOutTier(capacity = 1) {
      const event = (
        await call('POST', '/api/events', {
          user: 'org-1',
          body: { title: 'Gig', city: 'Lagos', venue: 'Hall', startsAt: '2030-01-01T18:00:00Z' },
        })
      ).body;
      const tier = (
        await call('POST', `/api/events/${event.id}/tiers`, {
          user: 'org-1',
          body: { name: 'General', priceCents: 1000, capacity },
        })
      ).body;
      await call('POST', `/api/events/${event.id}/publish`, { user: 'org-1' });
      await call('POST', '/api/bookings', { user: 'ada', body: { tierId: tier.id, quantity: capacity } });
      return tier;
    }

    it('lets an attendee join a sold out tier and answers 201 with a position', async () => {
      const tier = await soldOutTier();
      const result = await call('POST', '/api/waitlist', { user: 'bayo', body: { tierId: tier.id, quantity: 1 } });
      assert.equal(result.status, 201);
      assert.equal(result.body.position, 1);
    });

    it('answers 409 NOT_SOLD_OUT when seats remain', async () => {
      const event = (
        await call('POST', '/api/events', {
          user: 'org-1',
          body: { title: 'Open Gig', city: 'Lagos', venue: 'Hall', startsAt: '2030-01-01T18:00:00Z' },
        })
      ).body;
      const tier = (
        await call('POST', `/api/events/${event.id}/tiers`, {
          user: 'org-1',
          body: { name: 'General', priceCents: 1000, capacity: 3 },
        })
      ).body;
      await call('POST', `/api/events/${event.id}/publish`, { user: 'org-1' });
      const result = await call('POST', '/api/waitlist', { user: 'bayo', body: { tierId: tier.id, quantity: 1 } });
      assert.equal(result.status, 409);
      assert.equal(result.body.error.code, 'NOT_SOLD_OUT');
    });
    it('answers 409 ALREADY_ON_WAITLIST for a repeat join', async () => {
      const tier = await soldOutTier();
      await call('POST', '/api/waitlist', { user: 'bayo', body: { tierId: tier.id, quantity: 1 } });
      const again = await call('POST', '/api/waitlist', { user: 'bayo', body: { tierId: tier.id, quantity: 1 } });
      assert.equal(again.status, 409);
      assert.equal(again.body.error.code, 'ALREADY_ON_WAITLIST');
    });

    it('refuses an organizer and a visitor with no token', async () => {
      const tier = await soldOutTier();
      const organizer = await call('POST', '/api/waitlist', { user: 'org-1', body: { tierId: tier.id, quantity: 1 } });
      assert.equal(organizer.status, 403);
      const visitor = await call('POST', '/api/waitlist', { body: { tierId: tier.id, quantity: 1 } });
      assert.equal(visitor.status, 401);
    });

    it('answers 404 when accepting an entry that does not exist', async () => {
      const result = await call('POST', '/api/waitlist/nope/accept', { user: 'bayo' });
      assert.equal(result.status, 404);
    });
  });
}

