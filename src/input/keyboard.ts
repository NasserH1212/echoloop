import { INPUT_BIT, InputLatch } from '../app/input-latch';
import type { InputFrame } from '../app/input-latch';

type Action = keyof typeof INPUT_BIT;
export type KeyboardBindings = Readonly<Record<Action, readonly string[]>>;

const DEFAULT_BINDINGS: KeyboardBindings = {
  Up: ['KeyW', 'ArrowUp'],
  Down: ['KeyS', 'ArrowDown'],
  Left: ['KeyA', 'ArrowLeft'],
  Right: ['KeyD', 'ArrowRight'],
  Dash: ['Space'],
};

export interface KeyboardInput {
  sample(): InputFrame;
  dispose(): void;
}

/** Attach on entering RUN. Sample once per sim tick and dispose on exit. */
export function attachKeyboard(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  visibility: Pick<
    Document,
    'hidden' | 'addEventListener' | 'removeEventListener'
  >,
  bindings: KeyboardBindings = DEFAULT_BINDINGS,
): KeyboardInput {
  const masks = new Map<string, InputFrame>();
  for (const action of Object.keys(INPUT_BIT) as Action[]) {
    for (const code of bindings[action])
      masks.set(code, (masks.get(code) ?? 0) | INPUT_BIT[action]);
  }

  const latch = new InputLatch();
  const down = new Set<string>();
  let held = 0;
  function clear(): void {
    down.clear();
    held = 0;
    latch.clear();
  }

  function keydown(event: KeyboardEvent): void {
    const mask = masks.get(event.code);
    if (mask === undefined || visibility.hidden) return;
    event.preventDefault();
    if (event.repeat || down.has(event.code)) return;
    down.add(event.code);
    held |= mask;
    latch.press(mask);
  }

  function keyup(event: KeyboardEvent): void {
    if (!masks.has(event.code) || visibility.hidden) return;
    event.preventDefault();
    if (!down.delete(event.code)) return;
    held = 0;
    for (const code of down) held |= masks.get(code)!;
  }

  function visibilityChanged(): void {
    if (visibility.hidden) clear();
  }

  target.addEventListener('keydown', keydown);
  target.addEventListener('keyup', keyup);
  target.addEventListener('blur', clear);
  visibility.addEventListener('visibilitychange', visibilityChanged);
  return {
    sample: () => latch.sample(held),
    dispose() {
      target.removeEventListener('keydown', keydown);
      target.removeEventListener('keyup', keyup);
      target.removeEventListener('blur', clear);
      visibility.removeEventListener('visibilitychange', visibilityChanged);
      clear();
    },
  };
}
