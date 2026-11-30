import { DEFAULT_FEEDBACK, parseFeedbackSettings } from './feedback-settings';
import type { FeedbackSettings } from './feedback-settings';
import { DEFAULT_BINDINGS, parseBindings } from './key-bindings';
import type { KeyboardBindings } from './key-bindings';

const STORAGE_KEY = 'echoloop.settings';
const LEGACY_KEY = 'echoloop.feedback';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

export interface GameSettings {
  readonly schemaVersion: 1;
  readonly feedback: FeedbackSettings;
  readonly bloom: boolean;
  readonly highContrast: boolean;
  readonly textScale: number;
  readonly keys: KeyboardBindings;
}

export const DEFAULT_SETTINGS: GameSettings = {
  schemaVersion: 1,
  feedback: DEFAULT_FEEDBACK,
  bloom: true,
  highContrast: false,
  textScale: 1,
  keys: DEFAULT_BINDINGS,
};

export function parseGameSettings(value: unknown): GameSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return DEFAULT_SETTINGS;
  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== 1) return DEFAULT_SETTINGS;
  return {
    schemaVersion: 1,
    feedback: parseFeedbackSettings(data.feedback),
    bloom:
      typeof data.bloom === 'boolean' ? data.bloom : DEFAULT_SETTINGS.bloom,
    highContrast: data.highContrast === true,
    textScale:
      typeof data.textScale === 'number' &&
      data.textScale >= 1 &&
      data.textScale <= 1.5
        ? data.textScale
        : 1,
    keys: parseBindings(data.keys),
  };
}

export function readGameSettings(
  getStorage: () => StoragePort = () => window.localStorage,
): GameSettings {
  try {
    const storage = getStorage();
    const current = storage.getItem(STORAGE_KEY);
    if (current) return parseGameSettings(JSON.parse(current));
    const old = storage.getItem(LEGACY_KEY);
    return old
      ? {
          ...DEFAULT_SETTINGS,
          feedback: parseFeedbackSettings(JSON.parse(old)),
        }
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeGameSettings(
  settings: GameSettings,
  getStorage: () => StoragePort = () => window.localStorage,
): void {
  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The current UI state stays usable for this session.
  }
}
