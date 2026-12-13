import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-01T10:00:00Z');
const startIn = (ms) => new Date(now.getTime() + ms).toISOString();
const refund = (ms, amountCents = 10000) =>
  calculateRefund({ amountCents, startsAt: startIn(ms), now });

describe('refund policy', () => {
  it('refunds 100% at exactly 7 days', () => {
    assert.deepEqual(refund(7 * DAY), { percent: 100, refundCents: 10000 });
  });

  it('refunds 50% at 6 days 23 hours', () => {
    assert.deepEqual(refund(7 * DAY - HOUR), { percent: 50, refundCents: 5000 });
  });

  it('refunds 50% at exactly 2 days', () => {
    assert.deepEqual(refund(2 * DAY), { percent: 50, refundCents: 5000 });
  });

  it('refunds 0% at 1 day 23 hours', () => {
    assert.deepEqual(refund(2 * DAY - HOUR), { percent: 0, refundCents: 0 });
  });

  it('refunds 100% when the event is 10 days away', () => {
    assert.equal(refund(10 * DAY).percent, 100);
  });

  it('rounds down to whole cents', () => {
    assert.equal(refund(3 * DAY, 101).refundCents, 50);
  });

  it('rejects an event that has started', () => {
    assert.throws(() => refund(0), { code: 'EVENT_STARTED' });
    assert.throws(() => refund(-HOUR), { code: 'EVENT_STARTED' });
  });

  it('rejects a bad amount or a bad date', () => {
    assert.throws(() => refund(DAY, 10.5), { code: 'VALIDATION' });
    assert.throws(
      () => calculateRefund({ amountCents: 100, startsAt: 'soon', now }),
      { code: 'VALIDATION' },
    );
  });
});
