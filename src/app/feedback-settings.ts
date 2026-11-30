import type { MotionPreference } from './reduced-motion-policy';

export interface FeedbackSettings {
  readonly schemaVersion: 1;
  readonly motion: MotionPreference;
  readonly master: number;
  readonly sfx: number;
  readonly shake: number;
  readonly muted: boolean;
}

export const DEFAULT_FEEDBACK: FeedbackSettings = {
  schemaVersion: 1,
  motion: 'system',
  master: 0.65,
  sfx: 0.8,
  shake: 0.65,
  muted: false,
};
const KEY = 'echoloop.feedback';

export function isMotionPreference(value: unknown): value is MotionPreference {
  return (
    value === 'system' ||
    value === 'full' ||
    value === 'reduced' ||
    value === 'minimal'
  );
}

function fraction(value: unknown, fallback: number): number {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
    ? value
    : fallback;
}

export function parseFeedbackSettings(value: unknown): FeedbackSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return DEFAULT_FEEDBACK;
  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== 1) return DEFAULT_FEEDBACK;
  return {
    schemaVersion: 1,
    motion: isMotionPreference(data.motion)
      ? data.motion
      : DEFAULT_FEEDBACK.motion,
    master: fraction(data.master, DEFAULT_FEEDBACK.master),
    sfx: fraction(data.sfx, DEFAULT_FEEDBACK.sfx),
    shake: fraction(data.shake, DEFAULT_FEEDBACK.shake),
    muted:
      typeof data.muted === 'boolean' ? data.muted : DEFAULT_FEEDBACK.muted,
  };
}

export function readFeedbackSettings(): FeedbackSettings {
  try {
    return parseFeedbackSettings(
      JSON.parse(window.localStorage.getItem(KEY) ?? 'null'),
    );
  } catch {
    return DEFAULT_FEEDBACK;
  }
}

export function writeFeedbackSettings(settings: FeedbackSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Settings remain usable in this session when storage is blocked.
  }
}
