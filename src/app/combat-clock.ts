import { MOTION } from './motion-registry';

const BUDGET_MS = 120;
const WINDOW_MS = 1000;

interface Interval {
  start: number;
  end: number;
}

function overlap(
  interval: Interval | undefined,
  first: number,
  last: number,
): number {
  return interval
    ? Math.max(
        0,
        Math.min(last, interval.end) - Math.max(first, interval.start),
      )
    : 0;
}

export class CombatClock {
  private readonly stops: Interval[] = [];
  private dilation: Interval | undefined;

  stopAt(now: number): boolean {
    if (this.isStopped(now)) return false;
    while (this.stops[0] && this.stops[0].end <= now - WINDOW_MS)
      this.stops.shift();
    let used = 0;
    for (const interval of this.stops)
      used += overlap(interval, now - WINDOW_MS, now);
    const duration = MOTION.HitStop.durationMs;
    if (used + duration > BUDGET_MS) return false;
    this.stops.push({ start: now, end: now + duration });
    return true;
  }

  isStopped(now: number): boolean {
    return (this.stops.at(-1)?.end ?? -Infinity) > now;
  }

  slowAt(now: number): number {
    const start = Math.max(now, this.stops.at(-1)?.end ?? now);
    this.dilation = { start, end: start + MOTION.LastCutDilation.durationMs };
    return start;
  }

  cancel(now: number): void {
    const last = this.stops.at(-1);
    if (last && last.end > now) last.end = Math.max(last.start, now);
    this.dilation = undefined;
  }

  frameScale(now: number, clampedDelta: number): number {
    if (clampedDelta <= 0) return 1;
    const first = now - clampedDelta;
    let stopped = 0;
    for (const interval of this.stops) stopped += overlap(interval, first, now);
    const slowed = overlap(this.dilation, first, now);
    return Math.max(0, 1 - (stopped + 0.75 * slowed) / clampedDelta);
  }
}
