/**
 * @file İstek hız sınırı (Devre §111, §189). Sabit pencere sayaç.
 */

export class RateLimiter {
  /** @param {{ windowMs?: number, max?: number }} [opts] */
  constructor(opts = {}) {
    this.windowMs = opts.windowMs ?? 60000;
    this.max = opts.max ?? 120;
    this.buckets = new Map(); // key -> { start, count }
  }

  /**
   * @param {string} key (örn. IP + sınıf)
   * @param {number} [now]
   * @returns {{ allowed: boolean, retryAfterMs: number, remaining: number }}
   */
  tryAcquire(key, now = Date.now()) {
    let b = this.buckets.get(key);
    if (!b || now - b.start >= this.windowMs) {
      b = { start: now, count: 0 };
      this.buckets.set(key, b);
    }
    if (b.count >= this.max) {
      return { allowed: false, retryAfterMs: this.windowMs - (now - b.start), remaining: 0 };
    }
    b.count += 1;
    return { allowed: true, retryAfterMs: 0, remaining: this.max - b.count };
  }
}
