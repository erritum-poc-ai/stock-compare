import type { Budget } from '@stock-compare/core/errors';

const hourMs = 3_600_000;
const dayMs = 86_400_000;

export interface BudgetLimits {
  perHour: number;
  perDay: number;
}

export type Reservation =
  { ok: true; budget: Budget } | { ok: false; budget: Budget; retryAfterSeconds: number };

/**
 * In-process count of upstream provider requests over rolling one-hour and
 * one-day windows (D21). Requests are reserved before they are sent, so failed
 * calls still count, as they do against the provider's quota.
 *
 * The count lives in memory: a restart forgets earlier requests, which the
 * configured limits' reserve below the plan quota has to absorb.
 */
export class RequestBudget {
  readonly #limits: BudgetLimits;
  readonly #now: () => number;
  /** Request times in ascending order, pruned to the day window. */
  #times: number[] = [];

  constructor(limits: BudgetLimits, now: () => number = Date.now) {
    this.#limits = limits;
    this.#now = now;
  }

  snapshot(): Budget {
    const now = this.#prune();
    const hourUsed = this.#hourUsed(now);
    const hourRemaining = Math.max(0, this.#limits.perHour - hourUsed);
    const dayRemaining = Math.max(0, this.#limits.perDay - this.#times.length);
    // The next time a request frees up: the oldest one in the hour window, or in
    // the day window once the daily limit is the constraint.
    const oldestInHour = this.#times.find((t) => t > now - hourMs);
    const oldest = this.#times[0];
    let resetsAt: number | undefined;
    if (dayRemaining === 0 && oldest !== undefined) resetsAt = oldest + dayMs;
    else if (oldestInHour !== undefined) resetsAt = oldestInHour + hourMs;
    return {
      hourRemaining,
      dayRemaining,
      resetsAt: resetsAt === undefined ? null : new Date(resetsAt).toISOString(),
    };
  }

  /** Reserves `count` requests now, or reports how long until they fit. */
  reserve(count: number): Reservation {
    const now = this.#prune();
    const wait = this.#waitFor(count, now);
    if (wait > 0) {
      return { ok: false, budget: this.snapshot(), retryAfterSeconds: Math.ceil(wait / 1000) };
    }
    for (let i = 0; i < count; i += 1) this.#times.push(now);
    return { ok: true, budget: this.snapshot() };
  }

  #prune(): number {
    const now = this.#now();
    const firstKept = this.#times.findIndex((t) => t > now - dayMs);
    this.#times = firstKept === -1 ? [] : this.#times.slice(firstKept);
    return now;
  }

  #hourUsed(now: number): number {
    return this.#times.filter((t) => t > now - hourMs).length;
  }

  /** Milliseconds until `count` requests fit in both windows (0 if they fit now). */
  #waitFor(count: number, now: number): number {
    const hourTimes = this.#times.filter((t) => t > now - hourMs);
    return Math.max(
      waitInWindow(hourTimes, this.#limits.perHour, count, hourMs, now),
      waitInWindow(this.#times, this.#limits.perDay, count, dayMs, now),
    );
  }
}

function waitInWindow(
  times: readonly number[],
  limit: number,
  count: number,
  windowMs: number,
  now: number,
): number {
  const mustExpire = times.length + count - limit;
  if (mustExpire <= 0) return 0;
  const releasing = times[mustExpire - 1];
  // More than the whole window's capacity can never fit; wait a full window.
  return releasing === undefined ? windowMs : Math.max(0, releasing + windowMs - now);
}
