// The code asks a clock for the time, so tests can control "now".
export function createSystemClock() {
  return { now: () => new Date() };
}

export function createFakeClock(start = '2026-12-01T10:00:00Z') {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance(ms) {
      current += ms;
    },
    set(value) {
      current = new Date(value).getTime();
    },
  };
}
