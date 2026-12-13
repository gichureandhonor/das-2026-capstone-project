import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createFakeClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';

describe('freed seats go to the waitlist', () => {
  it('offers the seat to the first person waiting when a booking is cancelled', async () => {
    const repository = createMemoryRepository();
    const clock = createFakeClock('2026-12-01T10:00:00Z');
    await repository.insertEvent({
      id: 'e1', organizerId: 'org', title: 'Test Event', city: 'Lagos',
      venue: 'Hall', startsAt: '2027-01-01T10:00:00Z', status: 'published',
    });
    await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 1, sold: 0 });
    const waitlist = createWaitlistService({ repository, now: clock.now });
    const bookings = createBookingService({
      repository,
      paymentGateway: createMockPaymentGateway(),
      now: clock.now,
      onSeatsFreed: (tierId) => waitlist.offerSeats(tierId),
    });

    const booking = await bookings.book('ada', { tierId: 't1', quantity: 1 });
    await waitlist.join('bayo', 't1', 1);
    await bookings.cancel('ada', booking.reference);

    const entries = await repository.listWaitlist('t1');
    assert.equal(entries[0].status, 'offered');
    assert.equal((await repository.findTier('t1')).sold, 1);
  });
});
