// The waitlist: join, be offered a freed seat in order, accept before the deadline.
// An offer really holds the seats (they are reserved), and passes on if it expires.
import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';
import { requireQuantity } from '../domain/validation.js';
import { requireActor } from './eventService.js';

export const OFFER_MS = 15 * 60 * 1000;

export function createWaitlistService({ repository, now = () => new Date(), offerMs = OFFER_MS }) {
  const seatsLeft = (tier) => tier.capacity - tier.sold;

  async function uniqueReference() {
    let reference;
    do {
      reference = referenceCode();
    } while (await repository.findBookingByReference(reference));
    return reference;
  }

  // Strict order: only the first person waiting is considered.
  async function offerSeats(tierId) {
    let offered = 0;
    for (;;) {
      const tier = await repository.findTier(tierId);
      const head = (await repository.listWaitlist(tierId)).find((entry) => entry.status === 'waiting');
      if (!tier || !head || seatsLeft(tier) < head.quantity) return { offered };
      if (!(await repository.reserveSeats(tierId, head.quantity))) return { offered };
      const until = new Date(now().getTime() + offerMs).toISOString();
      if (!(await repository.moveWaitlistStatus(head.id, 'waiting', 'offered', until))) {
        await repository.releaseSeats(tierId, head.quantity);
        continue;
      }
      offered += 1;
    }
  }

  return {
    offerSeats,

    async join(actorId, tierId, quantity) {
      const userId = requireActor(actorId);
      requireQuantity(quantity);
      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (seatsLeft(tier) >= quantity) {
        throw new DomainError('NOT_SOLD_OUT', 'Seats are available, so book them instead');
      }
      const active = (await repository.listWaitlist(tierId)).filter(
        (entry) => entry.status === 'waiting' || entry.status === 'offered',
      );
      if (active.some((entry) => entry.userId === userId)) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const entry = await repository.addWaitlistEntry({
        id: newId(),
        tierId,
        userId,
        quantity,
        status: 'waiting',
        createdAt: now().toISOString(),
      });
      return { id: entry.id, position: active.length + 1 };
    },

    async accept(actorId, entryId) {
      const userId = requireActor(actorId);
      const entry = await repository.findWaitlistEntry(entryId);
      if (!entry) throw new DomainError('NOT_FOUND', 'Waitlist entry not found');
      if (entry.userId !== userId) {
        throw new DomainError('FORBIDDEN', 'Only the person on the waitlist can accept this offer');
      }
      if (entry.status === 'expired') throw new DomainError('OFFER_EXPIRED', 'This offer has expired');
      if (entry.status !== 'offered') throw new DomainError('INVALID_STATE', 'There is no offer to accept');
      if (new Date(entry.offeredUntil).getTime() <= now().getTime()) {
        throw new DomainError('OFFER_EXPIRED', 'This offer has expired');
      }
      // Compare and set: only one request can turn the offer into a booking.
      if (!(await repository.moveWaitlistStatus(entry.id, 'offered', 'accepted'))) {
        throw new DomainError('OFFER_EXPIRED', 'This offer has expired');
      }
      const tier = await repository.findTier(entry.tierId);
      const saved = await repository.insertBooking({
        id: newId(),
        reference: await uniqueReference(),
        userId,
        eventId: tier.eventId,
        tierId: tier.id,
        quantity: entry.quantity,
        amountCents: tier.priceCents * entry.quantity,
        status: 'pending',
        createdAt: now().toISOString(),
      });
      const { id, userId: owner, chargeId, ...visible } = saved;
      return visible;
    },

    // Expire late offers, give their seats back, then offer them to the next person.
    async expireOffers(tierId) {
      let expired = 0;
      const entries = await repository.listWaitlist(tierId);
      for (const entry of entries) {
        if (entry.status !== 'offered') continue;
        if (new Date(entry.offeredUntil).getTime() > now().getTime()) continue;
        if (!(await repository.moveWaitlistStatus(entry.id, 'offered', 'expired'))) continue;
        await repository.releaseSeats(tierId, entry.quantity);
        expired += 1;
      }
      const { offered } = await offerSeats(tierId);
      return { expired, offered };
    },
  };
}
