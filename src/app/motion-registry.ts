import motionData from '../data/motion.json';
import type { SpringParams } from '../core/types';
import type { MotionLevel } from './reduced-motion-policy';

const definitions = {
  RewindScrub: ['easeInOutSine', 'fade-to-black'],
  HitStop: ['linear', 'none'],
  SliceShockwave: ['easeOutQuad', 'thin-ring'],
  ShardBurst: ['physical-drag', 'particle-count'],
  CameraShake: ['easeOutQuad', 'shake'],
  LastCutDilation: ['easeOutQuad', 'label-only'],
  EchoSpawn: ['spring', 'fade'],
  DamageVignette: ['easeOutQuad', 'static-frame'],
  GridPulse: ['easeInOutSine', 'none'],
  TimerPulse: ['easeInOutSine', 'color-shift'],
  BootReveal: ['easeOutExpo', 'fade'],
  StartHover: ['spring', 'color-only'],
  StartPress: ['easeOutBack', 'color-only'],
  ArenaDive: ['easeInOutCubic', 'crossfade'],
  WaveClearCard: ['easeOutExpo', 'instant'],
  MenuTransition: ['cubic-bezier(.2,.8,.2,1)', 'fade'],
  WinSequence: ['composite', 'card-only'],
  LoseSequence: ['easeOutQuad', 'fade'],
} as const;

function validateRegistry() {
  if (motionData.schemaVersion !== 1)
    throw new RangeError('motion.json.schemaVersion: expected version 1.');
  for (const name of Object.keys(definitions) as (keyof typeof definitions)[]) {
    const [easing, reduced] = definitions[name];
    const path = `motion.json.motions.${name}`;
    const spec = motionData.motions?.[name];
    if (!spec || !Number.isFinite(spec.durationMs) || spec.durationMs <= 0)
      throw new RangeError(
        `${path}.durationMs: expected positive milliseconds.`,
      );
    if (spec.reduced?.kind !== reduced)
      throw new RangeError(`${path}.reduced.kind: expected ${reduced}.`);
    if (easing === 'spring') {
      const spring = spec.easing;
      if (
        typeof spring !== 'object' ||
        !spring ||
        !Number.isFinite(spring.stiffness) ||
        !Number.isFinite(spring.damping) ||
        !(
          spring.damping > 0 &&
          spring.damping * spring.damping < 4 * spring.stiffness
        )
      )
        throw new RangeError(`${path}.easing: expected an underdamped spring.`);
    } else if (spec.easing !== easing) {
      throw new RangeError(`${path}.easing: expected ${easing}.`);
    }
    if (
      'durationMs' in spec.reduced &&
      !(Number.isFinite(spec.reduced.durationMs) && spec.reduced.durationMs > 0)
    )
      throw new RangeError(
        `${path}.reduced.durationMs: expected positive milliseconds.`,
      );
    if (
      'factor' in spec.reduced &&
      !(spec.reduced.factor >= 0 && spec.reduced.factor <= 1)
    )
      throw new RangeError(
        `${path}.reduced.factor: expected a number from 0 to 1.`,
      );
  }
  return motionData.motions;
}

export const MOTION = validateRegistry();
export const MINIMAL_FADE_MS = 120;

export function rewindDuration(level: MotionLevel): number {
  if (level === 'minimal') return MINIMAL_FADE_MS;
  const rewind = MOTION.RewindScrub;
  return level === 'reduced' ? rewind.reduced.durationMs : rewind.durationMs;
}

export function progress(elapsedMs: number, durationMs: number): number {
  return Math.max(0, Math.min(1, elapsedMs / durationMs));
}

export function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

export function easeInOutSine(t: number): number {
  return (1 - Math.cos(t * Math.PI)) / 2;
}

export function springReveal(
  elapsedMs: number,
  durationMs: number,
  spring: SpringParams,
): number {
  const t = progress(elapsedMs, durationMs);
  const seconds = (t * durationMs) / 1000;
  const damping = spring.damping / 2;
  const omega = Math.sqrt(spring.stiffness - damping * damping);
  const angle = seconds * omega;
  const amount =
    1 -
    Math.exp(-damping * seconds) *
      (Math.cos(angle) + (damping / omega) * Math.sin(angle));
  return amount * (1 - t) + t;
}
