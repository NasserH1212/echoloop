export const KEY_ACTIONS = ['Up', 'Down', 'Left', 'Right', 'Dash'] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number];
export type KeyboardBindings = Readonly<Record<KeyAction, readonly string[]>>;

export const DEFAULT_BINDINGS: KeyboardBindings = {
  Up: ['KeyW', 'ArrowUp'],
  Down: ['KeyS', 'ArrowDown'],
  Left: ['KeyA', 'ArrowLeft'],
  Right: ['KeyD', 'ArrowRight'],
  Dash: ['Space'],
};

export function isBindableKey(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    /^(Key[A-Z]|Digit\d|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Numpad\d)$/.test(
      code,
    )
  );
}

export function keyLabel(code: string): string {
  if (code.startsWith('Arrow'))
    return (
      (
        {
          ArrowUp: '↑',
          ArrowDown: '↓',
          ArrowLeft: '←',
          ArrowRight: '→',
        } as Record<string, string>
      )[code] ?? code
    );
  return code
    .replace(/^(Key|Digit)/, '')
    .replace('ShiftLeft', 'Left Shift')
    .replace('ShiftRight', 'Right Shift');
}

export function parseBindings(value: unknown): KeyboardBindings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return DEFAULT_BINDINGS;
  const data = value as Record<string, unknown>;
  const keys = { ...DEFAULT_BINDINGS };
  const assigned = new Set<string>();
  for (const action of KEY_ACTIONS) {
    const codes = data[action];
    if (!Array.isArray(codes) || codes.length < 1 || codes.length > 2)
      return DEFAULT_BINDINGS;
    const valid: string[] = [];
    for (const code of codes as unknown[]) {
      if (!isBindableKey(code) || assigned.has(code)) return DEFAULT_BINDINGS;
      assigned.add(code);
      valid.push(code);
    }
    keys[action] = valid;
  }
  return keys;
}

export function remap(
  keys: KeyboardBindings,
  action: KeyAction,
  slot: 0 | 1,
  code: string,
): KeyboardBindings | undefined {
  if (!isBindableKey(code)) return undefined;
  if (keys[action][slot] === code) return keys;
  if (KEY_ACTIONS.some((name) => keys[name].includes(code))) return undefined;
  const updated = [...keys[action]];
  updated[slot] = code;
  return { ...keys, [action]: updated };
}
