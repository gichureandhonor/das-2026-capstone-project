import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/lib/rateLimit.js';

describe('rate limiter', () => {
  it('allows attempts up to the limit and refuses the next one', () => {
    const limiter = createRateLimiter({ max: 3, windowMs: 1000, now: () => 0 });
    assert.deepEqual([1, 2, 3, 4].map(() => limiter.allow('1.1.1.1')), [true, true, true, false]);
  });

  it('counts each address separately', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, now: () => 0 });
    assert.equal(limiter.allow('1.1.1.1'), true);
    assert.equal(limiter.allow('2.2.2.2'), true);
    assert.equal(limiter.allow('1.1.1.1'), false);
  });

  it('starts a fresh window after the time has passed', () => {
    let time = 0;
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, now: () => time });
    assert.equal(limiter.allow('a'), true);
    assert.equal(limiter.allow('a'), false);
    time = 1500;
    assert.equal(limiter.allow('a'), true);
  });
});
