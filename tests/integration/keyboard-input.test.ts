import { expect, it } from 'vitest';
import { GameLoop, runWhileVisible } from '../../src/app/loop/game-loop';
import { InputRecorder, TapePlayer } from '../../src/core/replay/input-tape';
import { TapeCodec } from '../../src/core/replay/tape-codec';
import { INPUT_BIT } from '../../src/core/types';
import { attachKeyboard } from '../../src/input/keyboard';

function surfaces() {
  const windowTarget = new EventTarget();
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  return {
    windowTarget,
    visibility,
    key(type: 'keydown' | 'keyup', code: string, repeat = false) {
      const event = Object.assign(new Event(type, { cancelable: true }), {
        code,
        key: 'ض',
        repeat,
      });
      windowTarget.dispatchEvent(event);
      return event.defaultPrevented;
    },
    hide(hidden: boolean) {
      visibility.hidden = hidden;
      visibility.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

it('latches a short tap for one fixed tick, records it, and plays it back', () => {
  const browser = surfaces();
  const keyboard = attachKeyboard(browser.windowTarget, browser.visibility);
  const recorder = new InputRecorder();
  const scheduled = new Map<number, () => void>();
  let now = 0;
  let frameId = 0;
  const loop = new GameLoop({
    now: () => now,
    requestFrame(callback) {
      scheduled.set(++frameId, callback);
      return frameId;
    },
    cancelFrame: (id) => scheduled.delete(id),
    onStep: () => recorder.record(keyboard.sample()),
    onRender() {},
  });
  const stop = runWhileVisible(loop, browser.visibility);
  function present(timestamp: number): void {
    expect(scheduled.size).toBe(1);
    const [id, callback] = scheduled.entries().next().value!;
    scheduled.delete(id);
    now = timestamp;
    callback();
  }

  present(0);
  browser.key('keydown', 'Space');
  browser.key('keyup', 'Space');
  browser.key('keydown', 'KeyW');
  present(8);
  expect(recorder.finish().length).toBe(0);
  present(35);
  browser.key('keyup', 'KeyW');
  browser.key('keydown', 'Space');
  browser.hide(true);
  expect(scheduled.size).toBe(0);
  browser.hide(false);
  present(10035);
  present(10052);

  const tape = TapeCodec.decode(TapeCodec.encode(recorder.finish()));
  expect(tape.length).toBe(3);
  const player = new TapePlayer(tape);
  expect([0, 1, 2].map((tick) => player.frameAt(tick))).toEqual([
    INPUT_BIT.Up | INPUT_BIT.Dash,
    INPUT_BIT.Up,
    0,
  ]);
  stop();
  keyboard.dispose();
});

it('keeps an action held while either physical binding is down and suppresses repeats', () => {
  const browser = surfaces();
  const keyboard = attachKeyboard(browser.windowTarget, browser.visibility);
  expect(browser.key('keydown', 'KeyA')).toBe(true);
  browser.key('keydown', 'ArrowLeft');
  expect(keyboard.sample()).toBe(INPUT_BIT.Left);
  browser.key('keyup', 'KeyA');
  expect(keyboard.sample()).toBe(INPUT_BIT.Left);
  browser.key('keydown', 'ArrowLeft', true);
  browser.key('keyup', 'ArrowLeft');
  expect(keyboard.sample()).toBe(0);
  keyboard.dispose();
});

it('clears held keys and queued taps on blur and ignores events outside RUN', () => {
  const browser = surfaces();
  expect(browser.key('keydown', 'Space')).toBe(false);
  const keyboard = attachKeyboard(browser.windowTarget, browser.visibility);
  expect(browser.key('keydown', 'KeyQ')).toBe(false);
  browser.key('keydown', 'KeyS');
  browser.key('keydown', 'Space');
  browser.key('keyup', 'Space');
  browser.windowTarget.dispatchEvent(new Event('blur'));
  browser.key('keydown', 'KeyS', true);
  expect(keyboard.sample()).toBe(0);
  browser.hide(true);
  expect(browser.key('keydown', 'Space')).toBe(false);
  browser.hide(false);
  expect(keyboard.sample()).toBe(0);
  browser.key('keydown', 'Space');
  keyboard.dispose();
  expect(keyboard.sample()).toBe(0);
  expect(browser.key('keydown', 'Space')).toBe(false);
  expect(browser.key('keyup', 'Space')).toBe(false);
});

it('takes a full set of custom code bindings', () => {
  const browser = surfaces();
  const keyboard = attachKeyboard(browser.windowTarget, browser.visibility, {
    Up: ['KeyI'],
    Down: ['KeyK'],
    Left: ['KeyJ'],
    Right: ['KeyL'],
    Dash: ['KeyF'],
  });
  expect(browser.key('keydown', 'KeyW')).toBe(false);
  expect(browser.key('keydown', 'KeyL')).toBe(true);
  expect(browser.key('keydown', 'KeyF')).toBe(true);
  expect(keyboard.sample()).toBe(INPUT_BIT.Right | INPUT_BIT.Dash);
  keyboard.dispose();
});
