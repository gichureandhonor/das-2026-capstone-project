// Staff scan a ticket code at the door. The signature proves the code is real,
// the booking status says whether it may be used, and one atomic UPDATE in the
// repository decides who wins when two scans arrive together.
import { DomainError } from '../domain/errors.js';

export function createCheckinService({ repository, tickets, now = () => new Date() }) {
  return {
    async scan(staffId, code, eventId) {
      if (!staffId) throw new DomainError('UNAUTHENTICATED', 'Log in first');
      const { reference } = tickets.verify(code);
      const booking = await repository.findBookingByReference(reference);
      if (!booking) throw new DomainError('INVALID_TICKET', 'This ticket code is not valid');
      if (eventId && booking.eventId !== eventId) {
        throw new DomainError('WRONG_EVENT', 'This ticket is for a different event');
      }
      if (booking.status === 'checked_in') {
        throw new DomainError('ALREADY_CHECKED_IN', `Already used at ${booking.checkedInAt}`);
      }
      if (booking.status !== 'paid') {
        throw new DomainError('TICKET_NOT_VALID', `A ${booking.status} booking cannot be admitted`);
      }
      const when = now().toISOString();
      if (!(await repository.checkInBooking(reference, when))) {
        // Someone else's scan won between our read and our update.
        const latest = await repository.findBookingByReference(reference);
        throw new DomainError('ALREADY_CHECKED_IN', `Already used at ${latest?.checkedInAt ?? 'just now'}`);
      }
      return { reference, status: 'checked_in', checkedInAt: when };
    },
  };
}
