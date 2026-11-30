import { expect, it } from 'vitest';
import { GreyboxSession } from '../../src/app/greybox-session';
import { loadGreybox } from '../../src/app/load-greybox';
import { GameLoop, runWhileVisible } from '../../src/app/loop/game-loop';
import { TapeCodec } from '../../src/core/replay/tape-codec';
import { EVENT, INPUT_BIT, NULL_ENTITY } from '../../src/core/types';
import type { SimEvent } from '../../src/core/types';
import tuning from '../../src/data/tuning.json';
import { attachKeyboard } from '../../src/input/keyboard';
import { parseFixture, replayFixture } from '../golden/replay';

it('starts, moves and cuts in the shipped arena, then pauses and resumes on a fresh frame', () => {
  const session = new GreyboxSession();
  const target = new EventTarget();
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const keyboard = attachKeyboard(target, visibility);
  const frames = new Map<number, () => void>();
  let time = 0;
  let id = 0;
  const loop = new GameLoop({
    now: () => time,
    requestFrame(callback) {
      frames.set(++id, callback);
      return id;
    },
    cancelFrame: (handle) => {
      frames.delete(handle);
    },
    onStep: () => session.step(keyboard.sample()),
    onRender() {},
  });
  visibility.addEventListener('visibilitychange', () => {
    if (visibility.hidden) session.pause();
  });
  const stop = runWhileVisible(loop, visibility);
  function render(now: number) {
    const next = frames.entries().next().value!;
    frames.delete(next[0]);
    time = now;
    next[1]();
  }
  function keys(type: string, code: string): void {
    target.dispatchEvent(
      Object.assign(new Event(type, { cancelable: true }), {
        code,
        repeat: false,
      }),
    );
  }

  expect(session.phase).toBe('title');
  session.play();
  const openingDrifter = session.view.entityAt(1);
  expect(openingDrifter).not.toBe(NULL_ENTITY);
  expect(session.pips).toBe(3);
  render(0);
  keys('keydown', 'Space');
  keys('keyup', 'Space');
  for (let tick = 1; tick <= 7; tick++) render((tick * 1000) / 60);
  expect(session.view.x[0]).toBe(tuning.greybox.actorSpawn.x + 7 * 47);
  expect(session.view.entityAt(1)).toBe(NULL_ENTITY);
  expect(session.pips).toBe(3);

  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  expect(session.phase).toBe('pause');
  expect(frames.size).toBe(0);
  const beforePause = session.remainingTicks;
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  render(10000);
  render(10020);
  expect(session.remainingTicks).toBe(beforePause);
  session.resume();
  loop.stop();
  loop.start();
  render(20000);
  expect(session.remainingTicks).toBe(beforePause);
  render(20017);
  expect(session.remainingTicks).toBe(beforePause - 1);
  stop();
  keyboard.dispose();
});

it('rewinds presentation separately, resets the wave, and plays the first Echo', () => {
  const config = loadGreybox({
    ...tuning,
    greybox: {
      ...tuning.greybox,
      drifters: [{ x: 300, y: 300, vx: 0, vy: 0 }],
    },
  });
  const session = new GreyboxSession(config);
  session.play();
  for (let tick = 0; tick < 1200; tick++)
    session.step(tick < 100 ? INPUT_BIT.Right : 0);
  session.step(INPUT_BIT.Right);
  expect(session.phase).toBe('rewind');
  expect(session.outcome).toBe('round-ended');
  expect(session.remainingTicks).toBe(0);
  const beforeRewind = session.hash();
  expect(session.displayView.x[0]).toBe(tuning.greybox.actorSpawn.x + 700);
  session.advanceRewind(1150);
  expect(session.displayView.x[0]).toBeLessThan(
    tuning.greybox.actorSpawn.x + 100,
  );
  expect(session.hash()).toBe(beforeRewind);
  session.advanceRewind(50);
  expect(session.phase).toBe('run');
  expect(session.round).toBe(2);
  expect(session.echoes).toBe(1);
  expect(session.remainingTicks).toBe(1200);
  expect(session.pips).toBe(3);
  expect(session.view.x[0]).toBe(tuning.greybox.actorSpawn.x);
  expect(session.view.x[1]).toBe(tuning.greybox.actorSpawn.x);
  session.step(INPUT_BIT.Left);
  expect(session.view.x[0]).toBe(tuning.greybox.actorSpawn.x - 7);
  expect(session.view.x[1]).toBe(tuning.greybox.actorSpawn.x + 7);
});

it('exports the finished and in-progress tapes after reduced-motion rewind', () => {
  const config = loadGreybox();
  const session = new GreyboxSession(config, 'reduced');
  session.play();
  for (let tick = 0; tick < 1200; tick++) session.step(0);
  expect(session.phase).toBe('rewind');
  session.advanceRewind(150);
  expect(session.rewindFade).toBe(0.5);
  expect(session.displayView).toBe(session.view);
  session.advanceRewind(149);
  expect(session.phase).toBe('rewind');
  session.advanceRewind(1);
  expect(session.phase).toBe('run');
  session.step(INPUT_BIT.Right);
  const fixture = session.exportFixture();
  expect(fixture).toMatchObject({
    fixtureVersion: 1,
    simVersion: 2,
    tapeVersion: 1,
    seed: config.wave.seed,
    waveId: config.wave.id,
    ticks: 1201,
    expectedOutcome: 'running',
    expectedHash: null,
  });
  const [complete, current] = fixture.rounds.map(TapeCodec.decode);
  expect(complete?.length).toBe(1200);
  expect(complete?.at(1199)).toBe(0);
  expect(current?.length).toBe(1);
  expect(current?.at(0)).toBe(INPUT_BIT.Right);
  expect(replayFixture(parseFixture(fixture, 2))).toBe(session.hash());
});

it('reports bad tuning fields with their configuration path', () => {
  expect(() => loadGreybox({ ...tuning, schemaVersion: 2 })).toThrow(
    'tuning.json.schemaVersion',
  );
  expect(() =>
    loadGreybox({ ...tuning, dash: { ...tuning.dash, durationMs: '120' } }),
  ).toThrow('tuning.json.dash.durationMs');
  expect(() =>
    loadGreybox({
      ...tuning,
      greybox: {
        ...tuning.greybox,
        drifters: [{ x: 800, y: 4, vx: 0, vy: 0 }],
      },
    }),
  ).toThrow('tuning.json.greybox.drifters[0].y');
});

it('drains matching combat events and leaves the same digest at every motion level', () => {
  const hashes: string[] = [];
  for (const level of ['full', 'reduced', 'minimal'] as const) {
    const session = new GreyboxSession(undefined, level);
    session.play();
    const events: SimEvent[] = [];
    for (let tick = 0; tick < 7; tick++) {
      session.step(tick === 0 ? INPUT_BIT.Right | INPUT_BIT.Dash : 0);
      session.drainEvents((event) => events.push({ ...event }));
    }
    expect(events.map(({ type }) => type)).toEqual([
      EVENT.DashStarted,
      EVENT.EnemySliced,
    ]);
    expect(events[0]?.tick).toBe(0);
    expect(events[1]?.tick).toBeLessThan(7);
    expect(session.droppedEvents).toBe(0);
    hashes.push(session.hash());
  }
  expect(new Set(hashes).size).toBe(1);
});
