import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ROUND_TICKS,
  TICK_RATE,
} from '../app/greybox-session';
import { easeInOutSine, MOTION, progress } from '../app/motion-registry';
import type { MotionLevel } from '../app/reduced-motion-policy';

const WARNING_TICKS = 3 * TICK_RATE;
const PERIMETER = 2 * (ARENA_WIDTH + ARENA_HEIGHT);
const LENGTHS = [
  ARENA_WIDTH / 2,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ARENA_HEIGHT,
  ARENA_WIDTH / 2,
] as const;

export function isTimerUrgent(remainingTicks: number): boolean {
  return remainingTicks <= WARNING_TICKS;
}

export function timerInkOpacity(
  remainingTicks: number,
  level: MotionLevel,
): number {
  if (level !== 'full' || !isTimerUrgent(remainingTicks)) return 1;
  const elapsedMs = ((WARNING_TICKS - remainingTicks) * 1000) / TICK_RATE;
  const period = MOTION.TimerPulse.durationMs;
  const phase = (elapsedMs % period) / period;
  return 0.72 + 0.28 * easeInOutSine(1 - Math.abs(1 - 2 * phase));
}

export function sampleTimerPath(
  remainingTicks: number,
  output: Float64Array,
): void {
  let length = progress(remainingTicks, ROUND_TICKS) * PERIMETER;
  for (let index = 0; index < LENGTHS.length; index++) {
    const segment = LENGTHS[index]!;
    output[index] = progress(length, segment);
    length -= segment;
  }
}

export class RoundTimer {
  private readonly root: HTMLElement;
  private readonly segments: readonly HTMLElement[];
  private readonly fills = new Float64Array(LENGTHS.length);
  private readonly previous = new Float64Array(LENGTHS.length).fill(-1);
  private inkOpacity = -1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.segments = Array.from(root.querySelectorAll('span'));
    if (this.segments.length !== LENGTHS.length)
      throw new Error('The arena timer requires five perimeter segments.');
  }

  draw(remainingTicks: number | undefined, level: MotionLevel): void {
    this.root.hidden = remainingTicks === undefined;
    if (remainingTicks === undefined) return;

    sampleTimerPath(remainingTicks, this.fills);
    for (let index = 0; index < this.fills.length; index++) {
      const fill = this.fills[index]!;
      if (this.previous[index] === fill) continue;
      this.previous[index] = fill;
      this.segments[index]!.style.setProperty('--segment-fill', String(fill));
    }

    this.root.toggleAttribute('data-urgent', isTimerUrgent(remainingTicks));
    const opacity = timerInkOpacity(remainingTicks, level);
    if (opacity === this.inkOpacity) return;
    this.inkOpacity = opacity;
    this.root.style.setProperty('--timer-opacity', String(opacity));
  }
}
