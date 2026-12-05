import { systemClock, type Clock } from "./clock.ts";

export interface RateLimiterOptions {
  /** Minimum delay between two request starts. */
  minIntervalMs: number;
  /** Cap per rolling minute. Keep below the documented limit. */
  perMinute: number;
  /** Cap per rolling five minutes. Keep below the documented limit. */
  perFiveMinutes: number;
  clock?: Clock;
}

/**
 * Sequential limiter shared by every client that goes out through the same IP.
 * The server limits per IP, so one instance should be shared across hosts.
 */
export class RateLimiter {
  private readonly opts: Required<RateLimiterOptions>;
  private readonly starts: number[] = [];
  private pausedUntil = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: RateLimiterOptions) {
    this.opts = { clock: systemClock, ...options };
  }

  /** Resolves when a request may start. Calls are served in order. */
  acquire(): Promise<void> {
    const turn = this.queue.then(() => this.waitTurn());
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  /** Blocks every future request until the given epoch time (used after a 429). */
  pauseUntil(epochMs: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, epochMs);
  }

  private async waitTurn(): Promise<void> {
    const { clock, minIntervalMs, perMinute, perFiveMinutes } = this.opts;
    for (;;) {
      const now = clock.now();
      while (this.starts.length > 0 && now - (this.starts[0] as number) >= 300_000) this.starts.shift();

      let wait = Math.max(0, this.pausedUntil - now);
      const last = this.starts[this.starts.length - 1];
      if (last !== undefined) wait = Math.max(wait, last + minIntervalMs - now);

      const inMinute = this.starts.filter((t) => now - t < 60_000);
      if (inMinute.length >= perMinute) {
        wait = Math.max(wait, (inMinute[inMinute.length - perMinute] as number) + 60_000 - now);
      }
      if (this.starts.length >= perFiveMinutes) {
        wait = Math.max(wait, (this.starts[this.starts.length - perFiveMinutes] as number) + 300_000 - now);
      }

      if (wait <= 0) {
        this.starts.push(now);
        return;
      }
      await clock.sleep(wait);
    }
  }
}

/** Conservative defaults, below the documented 100 per minute and 300 per five minutes. */
export function defaultRateLimiter(clock: Clock = systemClock): RateLimiter {
  return new RateLimiter({ minIntervalMs: 1500, perMinute: 90, perFiveMinutes: 270, clock });
}
