import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createFakeClock } from '../src/lib/clock.js';
import { createWaitlistService, OFFER_MS } from '../src/services/waitlistService.js';

async function setup() {
  const repository = createMemoryRepository();
  const clock = createFakeClock('2026-12-01T10:00:00Z');
  await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 1, sold: 0 });
  await repository.reserveSeats('t1', 1);
  const service = createWaitlistService({ repository, now: clock.now });
  return { repository, clock, service };
}

describe('waitlist', () => {
  it('adds people at the end of the line', async () => {
    const { service } = await setup();
    assert.equal((await service.join('a', 't1', 1)).position, 1);
    assert.equal((await service.join('b', 't1', 1)).position, 2);
  });

  it('refuses to join when seats remain', async () => {
    const { repository, service } = await setup();
    await repository.releaseSeats('t1', 1);
    await assert.rejects(() => service.join('a', 't1', 1), { code: 'NOT_SOLD_OUT' });
  });

  it('refuses a repeat join', async () => {
    const { service } = await setup();
    await service.join('a', 't1', 1);
    await assert.rejects(() => service.join('a', 't1', 1), { code: 'ALREADY_ON_WAITLIST' });
  });

  it('offers a freed seat to the first person only, and holds it', async () => {
    const { repository, service } = await setup();
    await service.join('a', 't1', 1);
    await service.join('b', 't1', 1);
    await service.join('c', 't1', 1);
    await repository.releaseSeats('t1', 1);
    assert.deepEqual(await service.offerSeats('t1'), { offered: 1 });
    const statuses = (await repository.listWaitlist('t1')).map((e) => e.status);
    assert.deepEqual(statuses, ['offered', 'waiting', 'waiting']);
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
    assert.equal((await repository.findTier('t1')).sold, 1);
  });

  it('refuses a late accept with OFFER_EXPIRED, and accepts one in time', async () => {
    const { repository, clock, service } = await setup();
    const a = await service.join('a', 't1', 1);
    await repository.releaseSeats('t1', 1);
    await service.offerSeats('t1');
    const booking = await service.accept('a', a.id);
    assert.equal(booking.status, 'pending');

    const b = await service.join('b', 't1', 1);
    await repository.releaseSeats('t1', 1);
    await service.offerSeats('t1');
    clock.advance(OFFER_MS + 1000);
    await assert.rejects(() => service.accept('b', b.id), { code: 'OFFER_EXPIRED' });
  });
});
