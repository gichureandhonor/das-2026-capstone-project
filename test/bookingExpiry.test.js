import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createFakeClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createBookingService } from '../src/services/bookingService.js';

const MINUTE = 60 * 1000;

async function setup() {
  const repository = createMemoryRepository();
  const clock = createFakeClock('2026-12-01T10:00:00Z');
  const gateway = createMockPaymentGateway();
  await repository.insertEvent({
    id: 'e1',
    organizerId: 'org',
    title: 'Test Event',
    city: 'Lagos',
    venue: 'Hall',
    startsAt: '2027-01-01T10:00:00Z',
    status: 'published',
  });
  await repository.insertTier({ id: 't1', eventId: 'e1', name: 'General', priceCents: 1000, capacity: 5, sold: 0 });
  const service = createBookingService({ repository, paymentGateway: gateway, now: clock.now });
  const booking = await service.book('ada', { tierId: 't1', quantity: 1 });
  return { clock, service, booking };
}

describe('booking hold expiry on payment', () => {
  it('refuses to pay a booking older than the hold with BOOKING_EXPIRED', async () => {
    const { clock, service, booking } = await setup();
    clock.advance(11 * MINUTE);
    await assert.rejects(
      () => service.pay('ada', booking.reference, { paymentToken: 'tok_success' }),
      { code: 'BOOKING_EXPIRED' },
    );
  });

  it('still lets a booking inside the hold be paid', async () => {
    const { clock, service, booking } = await setup();
    clock.advance(5 * MINUTE);
    const paid = await service.pay('ada', booking.reference, { paymentToken: 'tok_success' });
    assert.equal(paid.status, 'paid');
  });
});
