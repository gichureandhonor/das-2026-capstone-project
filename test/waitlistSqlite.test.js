import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createFakeClock } from '../src/lib/clock.js';
import { createWaitlistService, OFFER_MS } from '../src/services/waitlistService.js';

async function setup() {
  const repository = createSqliteRepository();
  const clock = createFakeClock('2026-12-01T10:00:00Z');
  await repository.insertEvent({
    id: 'e1', organizerId: 'org', title: 'Gig', city: 'Lagos', venue: 'Hall',
    startsAt: '2030-01-01T18:00:00Z', status: 'published',
  });
  await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 1, sold: 0 });
  await repository.reserveSeats('t1', 1);
  const service = createWaitlistService({ repository, now: clock.now });
  return { repository, clock, service };
}

describe('waitlist on SQLite', () => {
  it('offers a freed seat to the first person only, and holds it', async () => {
    const { repository, service } = await setup();
    await service.join('a', 't1', 1);
    await service.join('b', 't1', 1);
    await repository.releaseSeats('t1', 1);
    assert.deepEqual(await service.offerSeats('t1'), { offered: 1 });
    const statuses = (await repository.listWaitlist('t1')).map((e) => e.status);
    assert.deepEqual(statuses, ['offered', 'waiting']);
    assert.equal((await repository.findTier('t1')).sold, 1);
  });

  it('passes an expired offer to the next person', async () => {
    const { repository, clock, service } = await setup();
    await service.join('a', 't1', 1);
    await service.join('b', 't1', 1);
    await repository.releaseSeats('t1', 1);
    await service.offerSeats('t1');
    clock.advance(OFFER_MS + 1000);
    assert.deepEqual(await service.expireOffers('t1'), { expired: 1, offered: 1 });
    const statuses = (await repository.listWaitlist('t1')).map((e) => e.status);
    assert.deepEqual(statuses, ['expired', 'offered']);
  });

  it('accepts an offer in time and refuses a late one', async () => {
    const { repository, clock, service } = await setup();
    const a = await service.join('a', 't1', 1);
    await repository.releaseSeats('t1', 1);
    await service.offerSeats('t1');
    assert.equal((await service.accept('a', a.id)).status, 'pending');

    const b = await service.join('b', 't1', 1);
    await repository.releaseSeats('t1', 1);
    await service.offerSeats('t1');
    clock.advance(OFFER_MS + 1000);
    await assert.rejects(() => service.accept('b', b.id), { code: 'OFFER_EXPIRED' });
  });
});
