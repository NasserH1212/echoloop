import { Container } from 'pixi.js';
import { expect, it } from 'vitest';
import { CombatClock } from '../../src/app/combat-clock';
import {
  DEFAULT_FEEDBACK,
  parseFeedbackSettings,
} from '../../src/app/feedback-settings';
import { GameLoop } from '../../src/app/loop/game-loop';
import {
  MOTION,
  rewindDuration,
  springReveal,
} from '../../src/app/motion-registry';
import { ReducedMotionPolicy } from '../../src/app/reduced-motion-policy';
import { EVENTS_PER_TICK, EventPool } from '../../src/core/events/event-pool';
import { EVENT } from '../../src/core/types';
import type { SimEvent } from '../../src/core/types';
import { CombatEffects, SLICE_RING_CAP } from '../../src/fx/combat-effects';
import { rewindSeparation } from '../../src/render/arena-post-effects';

const SLICE: SimEvent = {
  type: EVENT.EnemySliced,
  tick: 41,
  slot: 0,
  entity: 4097,
  kind: 2,
  x: 700,
  y: 450,
  value: 0,
};

it('pools 256 ordered records per tick and counts overflow without replaying stale events', () => {
  const pool = new EventPool();
  pool.beginTick(SLICE.tick);
  for (let index = 0; index < 260; index++)
    pool.emit(
      SLICE.type,
      SLICE.slot,
      SLICE.entity + index,
      SLICE.kind,
      SLICE.x,
      SLICE.y,
      index,
    );
  const values: number[] = [];
  let first: Readonly<SimEvent> | undefined;
  pool.drain((event) => {
    first ??= event;
    expect(event.tick).toBe(SLICE.tick);
    values.push(event.value);
  });
  expect(values).toEqual(
    Array.from({ length: EVENTS_PER_TICK }, (_, index) => index),
  );
  expect(pool.dropped).toBe(4);
  pool.drain(() => {
    throw new Error('Unexpected stale event');
  });
  pool.beginTick(42);
  pool.emit(EVENT.PlayerHit, 0, 4096, 1, 704, 450, 2);
  pool.drain((event) => {
    expect(event).toBe(first);
    expect(event.tick).toBe(42);
    expect(event.type).toBe(EVENT.PlayerHit);
  });
  pool.reset();
  expect(pool.dropped).toBe(0);
});

it('coalesces hit stops, caps every rolling second and scales only the overlapped portion of a frame', () => {
  const clock = new CombatClock();
  expect(clock.stopAt(0)).toBe(true);
  expect(clock.stopAt(18)).toBe(false);
  expect(clock.frameScale(70, 20)).toBe(0.5);
  expect(clock.stopAt(120)).toBe(true);
  expect(clock.stopAt(500)).toBe(false);
  expect(clock.stopAt(1059)).toBe(false);
  expect(clock.stopAt(1060)).toBe(true);
  const slowStart = clock.slowAt(1060);
  expect(slowStart).toBe(1120);
  expect(clock.frameScale(1140, 40)).toBe(0.125);
  expect(clock.frameScale(1180, 40)).toBe(0.25);
  clock.cancel(1180);
  expect(clock.frameScale(1200, 20)).toBe(1);
});

it('halts the rest of a multi-step presentation frame and resumes fixed ticks without catch-up', () => {
  const clock = new CombatClock();
  let now = 0;
  let callback: () => void = () => {};
  const sequence: number[] = [];
  const loop = new GameLoop({
    now: () => now,
    requestFrame(frame) {
      callback = frame;
      return 1;
    },
    cancelFrame() {},
    frameScale: (time, delta) => clock.frameScale(time, delta),
    shouldYieldAfterStep: (time) => clock.isStopped(time),
    onStep(tick) {
      sequence.push(tick);
      if (tick === 0) clock.stopAt(now);
    },
    onRender() {},
  });
  loop.start();
  for (const frameTime of [0, 70, 80, 120, 140]) {
    now = frameTime;
    callback();
  }
  expect(sequence).toEqual([0]);
  now = 145;
  callback();
  expect(sequence).toEqual([0, 1]);
  loop.stop();
});

it('resolves explicit preferences first and keeps Minimal rewind within 120 ms', () => {
  const policy = new ReducedMotionPolicy(false);
  expect(policy.level).toBe('full');
  policy.apply(true, 'system');
  expect(policy.level).toBe('reduced');
  policy.apply(true, 'full');
  expect(policy.level).toBe('full');
  policy.apply(false, 'minimal');
  expect(policy.level).toBe('minimal');
  expect(rewindDuration(policy.level)).toBe(120);
  expect(
    parseFeedbackSettings({ schemaVersion: 99, motion: 'minimal' }),
  ).toEqual(DEFAULT_FEEDBACK);
  expect(
    parseFeedbackSettings({
      schemaVersion: 1,
      motion: 'minimal',
      master: 0.3,
      sfx: NaN,
      muted: true,
    }),
  ).toMatchObject({
    motion: 'minimal',
    master: 0.3,
    sfx: DEFAULT_FEEDBACK.sfx,
    muted: true,
  });
});

it('bounds the shard pool and applies reduced and minimal variants', () => {
  const particles = new Container();
  const effects = new Container();
  const fx = new CombatEffects(particles, effects);
  for (let i = 0; i < 40; i++) fx.onEvent(SLICE, 100, 'full', 0x747b84);
  fx.draw(110, 'full', 1);
  expect(fx.particleCount).toBe(600);
  expect(particles.children).toHaveLength(600);
  expect(effects.children).toHaveLength(7); // six rings and the damage outline
  fx.clear();
  fx.onEvent(SLICE, 200, 'reduced', 0x747b84);
  fx.draw(210, 'reduced', 1);
  expect(fx.particleCount).toBe(6);
  fx.clear();
  fx.onEvent(SLICE, 300, 'minimal', 0x747b84);
  fx.onEvent({ ...SLICE, type: EVENT.PlayerHit }, 300, 'minimal', 0);
  fx.onEvent({ ...SLICE, type: EVENT.WaveCleared }, 300, 'minimal', 0);
  fx.draw(310, 'minimal', 1);
  expect(fx.particleCount).toBe(0);
  expect(effects.children.every((child) => !child.visible)).toBe(true);
  expect([fx.cameraX, fx.cameraY, fx.zoom]).toEqual([0, 0, 1]);
  expect(fx.holdsResult(310)).toBe(false);
  fx.destroy();
  particles.destroy();
  effects.destroy();
});

it('halves reduced shake and settles the Echo spring to its ordinary scale', () => {
  const particles = new Container();
  const effects = new Container();
  const fx = new CombatEffects(particles, effects);
  const hit = { ...SLICE, type: EVENT.PlayerHit };
  fx.onEvent(hit, 100, 'full', 0);
  fx.draw(125, 'full', 0.6);
  const fullX = fx.cameraX;
  expect(Math.abs(fullX)).toBeGreaterThan(0);
  fx.clear();
  fx.onEvent(hit, 100, 'reduced', 0);
  fx.draw(125, 'reduced', 0.6);
  expect(fx.cameraX).toBeCloseTo(fullX / 2);
  const spawn = MOTION.EchoSpawn;
  expect(springReveal(0, spawn.durationMs, spawn.easing)).toBe(0);
  expect(springReveal(spawn.durationMs, spawn.durationMs, spawn.easing)).toBe(
    1,
  );
  expect(springReveal(75, spawn.durationMs, spawn.easing)).toBeGreaterThan(0);
  fx.destroy();
  particles.destroy();
  effects.destroy();
});

it('packs at most six active slice rings and clears expired or reset refractions', () => {
  const particles = new Container();
  const effects = new Container();
  const fx = new CombatEffects(particles, effects);
  const waves = new Float32Array(SLICE_RING_CAP * 4);
  for (let index = 0; index <= SLICE_RING_CAP; index++) {
    fx.onEvent({ ...SLICE, x: index, y: 75 }, 100, 'full', 0xffffff);
  }
  fx.draw(100, 'full', 0);
  expect(fx.writeSliceRings(waves)).toBe(6);
  expect(waves[0]).toBe(6); // the seventh slice replaces the first
  expect(waves[1]).toBe(75);
  expect(waves[2]).toBeCloseTo(24 * 0.45);
  expect(waves[3]).toBeCloseTo(0.64);
  fx.draw(100 + MOTION.SliceShockwave.durationMs, 'full', 0);
  expect(fx.writeSliceRings(waves)).toBe(0);
  fx.onEvent(SLICE, 500, 'full', 0xffffff);
  fx.draw(500, 'full', 0);
  fx.clear();
  expect(fx.writeSliceRings(waves)).toBe(0);
  fx.destroy();
  particles.destroy();
  effects.destroy();
});

it('envelopes the rewind color shift and returns zero outside the scrub', () => {
  expect(rewindSeparation(-1)).toBe(0);
  expect(rewindSeparation(0)).toBe(0);
  expect(rewindSeparation(0.5)).toBeCloseTo(3.5);
  expect(rewindSeparation(0.25)).toBeCloseTo(rewindSeparation(0.75));
  expect(rewindSeparation(1)).toBe(0);
  expect(rewindSeparation(2)).toBe(0);
});
