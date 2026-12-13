import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// 7 days or more before the start: 100%. 2 days or more: 50%. Less than 2 days: 0%.
// An exact boundary belongs to the better tier. An event that has started cannot be refunded.
export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a whole number of cents');
  }
  const start = new Date(startsAt).getTime();
  const current = new Date(now).getTime();
  if (Number.isNaN(start) || Number.isNaN(current)) {
    throw new DomainError('VALIDATION', 'startsAt and now must be valid dates');
  }

  const msLeft = start - current;
  if (msLeft <= 0) throw new DomainError('EVENT_STARTED', 'This event has already started');

  let percent = 0;
  if (msLeft >= 7 * DAY_MS) percent = 100;
  else if (msLeft >= 2 * DAY_MS) percent = 50;

  return { percent, refundCents: Math.floor((amountCents * percent) / 100) };
}
