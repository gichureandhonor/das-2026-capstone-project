// Maintenance jobs. Tests call these directly; the server runs them on a timer.
export const HOLD_MS = 10 * 60 * 1000;

export function createMaintenanceJob({ repository, now = () => new Date(), holdMs = HOLD_MS, onSeatsFreed = async () => {} }) {
  return {
    // Cancel pending bookings older than the hold time and give their seats back once.
    async expireUnpaidBookings() {
      const cutoff = new Date(now().getTime() - holdMs).toISOString();
      const stale = await repository.listPendingBookingsBefore(cutoff);
      let expired = 0;
      for (const booking of stale) {
        // Compare and set: if the booking was paid or cancelled meanwhile, we lose and do nothing.
        const won = await repository.moveBookingStatus(
          booking.reference,
          'pending',
          'cancelled',
          now().toISOString(),
        );
        if (!won) continue;
        await repository.releaseSeats(booking.tierId, booking.quantity);
        await onSeatsFreed(booking.tierId);
        expired += 1;
      }
      return { expired };
    },
  };
}

