// A simple per-key limiter: at most `max` attempts in each `windowMs` window.
// Kept in memory, so it resets on restart and is per server process.
export function createRateLimiter({ max = 10, windowMs = 60 * 1000, now = () => Date.now() } = {}) {
  const hits = new Map();
  return {
    // true if this attempt is allowed, false if the key is over the limit.
    allow(key) {
      const time = now();
      const entry = hits.get(key);
      if (!entry || time - entry.start >= windowMs) {
        hits.set(key, { start: time, count: 1 });
        return true;
      }
      entry.count += 1;
      return entry.count <= max;
    },
  };
}
