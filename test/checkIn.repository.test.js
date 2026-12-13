import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';

const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

for (const [name, make] of Object.entries(REPOSITORIES)) {
  describe(`check in (${name} repository)`, () => {
    async function setup(status = 'paid') {
      const repository = make();
      await repository.insertEvent({
        id: 'e1', organizerId: 'org', title: 'Gig', city: 'Lagos', venue: 'Hall',
        startsAt: '2030-01-01T18:00:00Z', status: 'published',
      });
      await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 5, sold: 0 });
      await repository.insertBooking({
        id: 'b1', reference: 'AAAA1111', userId: 'ada', eventId: 'e1', tierId: 't1',
        quantity: 1, amountCents: 1000, status, createdAt: '2026-12-01T10:00:00.000Z',
      });
      return repository;
    }

    it('checks in a paid booking and records the time', async () => {
      const repository = await setup();
      assert.equal(await repository.checkInBooking('AAAA1111', '2026-12-02T09:00:00.000Z'), true);
      const booking = await repository.findBookingByReference('AAAA1111');
      assert.equal(booking.status, 'checked_in');
      assert.equal(booking.checkedInAt, '2026-12-02T09:00:00.000Z');
    });

    it('refuses a second scan and keeps the first time', async () => {
      const repository = await setup();
      await repository.checkInBooking('AAAA1111', '2026-12-02T09:00:00.000Z');
      assert.equal(await repository.checkInBooking('AAAA1111', '2026-12-02T10:00:00.000Z'), false);
      assert.equal((await repository.findBookingByReference('AAAA1111')).checkedInAt, '2026-12-02T09:00:00.000Z');
    });

    it('refuses a booking that is not paid', async () => {
      for (const status of ['pending', 'cancelled', 'refunded']) {
        const repository = await setup(status);
        assert.equal(await repository.checkInBooking('AAAA1111', '2026-12-02T09:00:00.000Z'), false);
      }
    });

    it('admits exactly one of two simultaneous scans', async () => {
      const repository = await setup();
      const results = await Promise.all([
        repository.checkInBooking('AAAA1111', '2026-12-02T09:00:00.000Z'),
        repository.checkInBooking('AAAA1111', '2026-12-02T09:00:00.000Z'),
      ]);
      assert.deepEqual(results.filter(Boolean).length, 1);
    });
  });
}
