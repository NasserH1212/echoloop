import {
  MOTION,
  MINIMAL_FADE_MS,
  progress,
  springReveal,
} from '../app/motion-registry';
import type { MotionLevel } from '../app/reduced-motion-policy';

export function animateScoped(
  node: HTMLElement,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  signal: AbortSignal,
): Animation {
  const animation = node.animate(frames, options);
  const cancel = () => animation.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  animation.addEventListener(
    'finish',
    () => signal.removeEventListener('abort', cancel),
    { once: true },
  );
  return animation;
}

export function revealTitle(
  surface: HTMLElement,
  panel: HTMLElement,
  level: MotionLevel,
  signal: AbortSignal,
): void {
  const duration =
    level === 'full'
      ? MOTION.BootReveal.durationMs
      : level === 'reduced'
        ? MOTION.BootReveal.reduced.durationMs
        : MINIMAL_FADE_MS;
  if (level === 'full')
    animateScoped(
      surface,
      [
        { clipPath: 'circle(0% at center)' },
        { clipPath: 'circle(75% at center)' },
      ],
      { duration, easing: 'cubic-bezier(.16,1,.3,1)' },
      signal,
    );
  animateScoped(
    panel,
    [{ opacity: 0 }, { opacity: 1 }],
    { duration, easing: 'ease-out' },
    signal,
  );
}

export function hoverStart(
  button: HTMLElement,
  signal: AbortSignal,
): Animation {
  const { durationMs, easing } = MOTION.StartHover;
  const keyframes = Array.from({ length: 9 }, (_, index) => ({
    transform: `scaleX(${1 + 0.038 * springReveal((index * durationMs) / 8, durationMs, easing)})`,
    backgroundPosition: `${100 - index * 12.5}% 50%`,
  }));
  return animateScoped(button, keyframes, { duration: durationMs }, signal);
}

export function enterArena(
  panel: HTMLElement,
  button: HTMLElement,
  surface: HTMLElement,
  level: MotionLevel,
  signal: AbortSignal,
): Animation {
  if (level === 'full') {
    animateScoped(
      button,
      [
        { transform: 'scale(1)', offset: 0 },
        { transform: 'scale(.94)', offset: 90 / MOTION.StartPress.durationMs },
        { transform: 'scale(1.06)', offset: 0.67 },
        { transform: 'scale(1)' },
      ],
      { duration: MOTION.StartPress.durationMs },
      signal,
    );
    const ring = button.querySelector<HTMLElement>('span');
    if (ring)
      animateScoped(
        ring,
        [
          { opacity: 0.4, transform: 'scale(.94)' },
          { opacity: 0, transform: 'scale(1.55)' },
        ],
        { duration: MOTION.StartPress.durationMs, easing: 'ease-out' },
        signal,
      );
  } else {
    animateScoped(
      surface,
      [{ opacity: 0.65 }, { opacity: 1 }],
      {
        duration:
          level === 'reduced'
            ? MOTION.ArenaDive.reduced.durationMs
            : MINIMAL_FADE_MS,
        easing: 'ease-out',
      },
      signal,
    );
  }
  return animateScoped(
    panel,
    [
      { opacity: 1 },
      {
        opacity: 0,
        transform: level === 'full' ? 'translateX(-0.9rem)' : 'none',
      },
    ],
    {
      duration:
        level === 'full' ? MOTION.StartPress.durationMs : MINIMAL_FADE_MS,
      fill: 'forwards',
      easing: 'ease-out',
    },
    signal,
  );
}

export function cameraDive(elapsedMs: number): number {
  const t = progress(elapsedMs, MOTION.ArenaDive.durationMs);
  return 0.94 + 0.06 * (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
}
