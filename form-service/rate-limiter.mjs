// Counts requests in a fixed time window and says when there are too many.
// The counts are kept in memory, so they start again when the service restarts.

export function createRateLimiter({ windowMs, maxInTotal, maxPerVisitor = Infinity, now = Date.now }) {
  let windowStartedAt = now();
  let total = 0;
  let countByVisitor = new Map();

  function startNewWindow() {
    windowStartedAt = now();
    total = 0;
    countByVisitor = new Map();
  }

  return {
    // Counts this request and returns true, or returns false if a limit is reached.
    allows(visitor = 'anyone') {
      if (now() - windowStartedAt > windowMs) startNewWindow();

      const visitorCount = countByVisitor.get(visitor) ?? 0;
      if (total >= maxInTotal || visitorCount >= maxPerVisitor) return false;

      total += 1;
      countByVisitor.set(visitor, visitorCount + 1);
      return true;
    },
  };
}
