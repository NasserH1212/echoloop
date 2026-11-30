import { INPUT_BIT, InputLatch } from '../app/input-latch';
import type { InputFrame } from '../app/input-latch';
import { DEFAULT_BINDINGS, KEY_ACTIONS } from '../app/key-bindings';
import type { KeyboardBindings } from '../app/key-bindings';

export type { KeyboardBindings } from '../app/key-bindings';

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
  for (const action of KEY_ACTIONS) {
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
    if (
      typeof HTMLElement !== 'undefined' &&
      event.target instanceof HTMLElement &&
      event.target.closest(
        'button,input,select,textarea,a[href],[contenteditable]',
      )
    )
      return;
    event.preventDefault();
    if (event.repeat || down.has(event.code)) return;
    down.add(event.code);
    held |= mask;
    latch.press(mask);
  }

  function keyup(event: KeyboardEvent): void {
    if (!masks.has(event.code) || visibility.hidden) return;
    if (!down.delete(event.code)) return;
    event.preventDefault();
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
