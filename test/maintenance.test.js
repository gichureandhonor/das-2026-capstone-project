import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createFakeClock } from '../src/lib/clock.js';
import { createMaintenanceJob } from '../src/jobs/maintenance.js';

const MINUTE = 60 * 1000;

async function setup(status = 'pending') {
  const repository = createMemoryRepository();
  const clock = createFakeClock('2026-12-01T10:00:00Z');
  await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 3, sold: 0 });
  await repository.reserveSeats('t1', 2);
  await repository.insertBooking({
    id: 'b1',
    reference: 'AAAA1111',
    userId: 'ada',
    eventId: 'e1',
    tierId: 't1',
    quantity: 2,
    amountCents: 2000,
    status,
    createdAt: clock.now().toISOString(),
  });
  const job = createMaintenanceJob({ repository, now: clock.now });
  return { repository, clock, job };
}

describe('expiry job', () => {
  it('cancels an unpaid booking older than the hold and releases its seats once', async () => {
    const { repository, clock, job } = await setup();
    clock.advance(11 * MINUTE);
    assert.deepEqual(await job.expireUnpaidBookings(), { expired: 1 });
    assert.equal((await repository.findBookingByReference('AAAA1111')).status, 'cancelled');
    assert.equal((await repository.findTier('t1')).sold, 0);

    assert.deepEqual(await job.expireUnpaidBookings(), { expired: 0 });
    assert.equal((await repository.findTier('t1')).sold, 0);
  });

  it('leaves a booking that is still inside the hold time', async () => {
    const { repository, clock, job } = await setup();
    clock.advance(5 * MINUTE);
    assert.deepEqual(await job.expireUnpaidBookings(), { expired: 0 });
    assert.equal((await repository.findBookingByReference('AAAA1111')).status, 'pending');
    assert.equal((await repository.findTier('t1')).sold, 2);
  });

  it('never touches a paid booking', async () => {
    const { repository, clock, job } = await setup('paid');
    clock.advance(60 * MINUTE);
    assert.deepEqual(await job.expireUnpaidBookings(), { expired: 0 });
    assert.equal((await repository.findBookingByReference('AAAA1111')).status, 'paid');
    assert.equal((await repository.findTier('t1')).sold, 2);
  });
});
