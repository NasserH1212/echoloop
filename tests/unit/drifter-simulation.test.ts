import { expect, it } from 'vitest';
import { loadGreybox } from '../../src/app/load-greybox';
import { ARENA_WIDTH } from '../../src/core/sim/arena';
import {
  DrifterSimulation,
  SIM_SYSTEM_ORDER,
} from '../../src/core/sim/drifter-simulation';
import { ROUND_TICKS } from '../../src/core/time';
import {
  ENTITY_KIND,
  EVENT,
  INPUT_BIT,
  NULL_ENTITY,
} from '../../src/core/types';
import type {
  EnemySpawn,
  EventWriter,
  InputFrame,
  WaveConfig,
} from '../../src/core/types';

const tuning = loadGreybox().tuning;
const { Up, Right, Left, Dash } = INPUT_BIT;

function drifter(x: number, y: number, vx = 0, vy = 0): EnemySpawn {
  return {
    kind: 'drifter',
    position: { x, y },
    radius: 10,
    pattern: { kind: 'drift', velocity: { x: vx, y: vy } },
  };
}

function fixture(
  enemies: readonly EnemySpawn[] = [drifter(1200, 750)],
  actorCount = 1,
  dashSpeed = tuning.dashPerTick,
) {
  const wave: WaveConfig = {
    id: 1,
    seed: 7,
    actorSpawn: { x: 100, y: 500 },
    enemies,
  };
  const sim = new DrifterSimulation({
    ...tuning,
    actorRadius: 10,
    dashPerTick: dashSpeed,
  });
  const emitted: {
    type: number;
    slot: number;
    entity: number;
    value: number;
    tick: number;
  }[] = [];
  const events: EventWriter = {
    emit(type, slot, entity, _kind, _x, _y, value) {
      emitted.push({ type, slot, entity, value, tick: sim.tick });
    },
  };
  sim.reset(wave, actorCount);
  return {
    sim,
    wave,
    emitted,
    step(...frames: InputFrame[]) {
      sim.step(
        Array.from({ length: actorCount }, (_, slot) => ({
          frameAt: () => frames[slot] ?? 0,
        })),
        events,
      );
    },
  };
}

it('loads the locked arena tuning and updates previous transforms before moving', () => {
  expect(tuning).toMatchObject({
    pips: 3,
    dashTicks: 7,
    cooldownTicks: 36,
    hitInvulnTicks: 45,
  });
  const game = fixture();
  const { view } = game.sim;
  game.step(Right | Up);
  const dx = view.x[0]! - view.previousX[0]!;
  const dy = view.y[0]! - view.previousY[0]!;
  expect(view.previousX[0]).toBe(100);
  expect(view.previousY[0]).toBe(500);
  expect(Math.hypot(dx, dy)).toBeCloseTo(tuning.movePerTick);
  expect(dx).toBeGreaterThan(0);
  expect(dy).toBeLessThan(0);
  for (let i = 0; i < 40; i++) game.step(Left);
  expect(view.x[0]).toBe(10);
  expect(view.kind[0]).toBe(ENTITY_KIND.Actor);
});

it('moves on the rising edge and allows the next dash after seven active and 36 cooldown ticks', () => {
  const game = fixture();
  game.step(Dash | Right);
  expect(game.sim.view.x[0]).toBe(100 + tuning.dashPerTick);
  for (let i = 1; i <= 6; i++) game.step(Dash | Left);
  expect(game.sim.view.x[0]).toBe(100 + 7 * tuning.dashPerTick);
  expect(game.sim.view.dashTicks[0]).toBe(1);
  for (let tick = 7; tick < 42; tick++) game.step(Dash);
  game.step(0);
  expect(game.sim.view.dashTicks[0]).toBe(0);
  game.step(Dash);
  expect(game.emitted.map(({ type, tick }) => [type, tick])).toEqual([
    [EVENT.DashStarted, 0],
    [EVENT.DashStarted, 43],
  ]);
});

it('requires a fresh press even if Dash stays held after cooldown', () => {
  const game = fixture();
  for (let tick = 0; tick < 70; tick++) game.step(Dash);
  expect(
    game.emitted.filter(({ type }) => type === EVENT.DashStarted),
  ).toHaveLength(1);
  game.step(0);
  game.step(Dash);
  expect(game.emitted.at(-1)?.tick).toBe(71);
});

it('hits every drifter on a wall-clamped high-speed sweep in enemy index then actor slot order', () => {
  const game = fixture(
    [drifter(900, 500), drifter(380, 520), drifter(1300, 500)],
    2,
    1e9,
  );
  const ids = [2, 3, 4].map((index) => game.sim.view.entityAt(index));
  game.step(Dash | Right, Dash | Right);
  expect(game.sim.view.x[0]).toBe(ARENA_WIDTH - 10);
  expect(game.emitted.map(({ type }) => type)).toEqual([
    EVENT.DashStarted,
    EVENT.DashStarted,
    EVENT.EnemySliced,
    EVENT.EnemySliced,
    EVENT.EnemySliced,
    EVENT.WaveCleared,
  ]);
  expect(
    game.emitted
      .filter(({ type }) => type === EVENT.EnemySliced)
      .map(({ slot, entity }) => [slot, entity]),
  ).toEqual(ids.map((entity) => [0, entity]));
  expect(game.sim.view.entityAt(2)).toBe(NULL_ENTITY);
  expect(game.sim.pips).toBe(3);
  game.step(Dash, Dash);
  expect(game.emitted).toHaveLength(6);
});

it('reflects drifters at walls independently of the input or actor position', () => {
  const wave = [drifter(1587, 20, 5, -15)];
  const a = fixture(wave);
  const b = fixture(wave);
  a.step(Right);
  b.step(Left);
  expect([a.sim.view.x[1], a.sim.view.y[1]]).toEqual([1588, 15]);
  a.step(Left);
  b.step(Up);
  expect([a.sim.view.x[1], a.sim.view.y[1]]).toEqual([1583, 30]);
  expect([a.sim.view.x[1], a.sim.view.y[1]]).toEqual([
    b.sim.view.x[1],
    b.sim.view.y[1],
  ]);
});

it('applies one contact hit at a time, with 45 ticks between hits and no knockback', () => {
  const game = fixture([drifter(100, 500), drifter(119, 500)], 2);
  for (let tick = 0; tick <= 90; tick++) game.step();
  expect(
    game.emitted.map(({ type, value, tick }) => [type, value, tick]),
  ).toEqual([
    [EVENT.PlayerHit, 2, 0],
    [EVENT.PlayerHit, 1, 45],
    [EVENT.PlayerHit, 0, 90],
    [EVENT.WaveFailed, 2, 90],
  ]);
  expect(game.sim.view.x[0]).toBe(100);
  expect(game.sim.outcome).toBe('failed');
  expect(game.sim.tick).toBe(91);
});

it('excludes same-tick sliced contact, even when the live player does not dash', () => {
  const game = fixture([drifter(100, 500)], 2);
  game.step(0, Dash);
  expect(game.emitted.map(({ type }) => type)).toEqual([
    EVENT.DashStarted,
    EVENT.EnemySliced,
    EVENT.WaveCleared,
  ]);
  expect(game.sim.pips).toBe(3);
});

it('checks the drifter at its end-of-tick position rather than its previous position', () => {
  const game = fixture([drifter(400, 500, -250)], 1);
  expect(game.sim.spatialGrid?.cellSize).toBe(20);
  expect(SIM_SYSTEM_ORDER.slice(5, 8)).toEqual([
    'moveEnemies',
    'rebuildSpatialHash',
    'resolveSlices',
  ]);
  game.step(Dash);
  expect(game.sim.pips).toBe(3);
  expect(game.emitted.map(({ type }) => type)).toEqual([
    EVENT.DashStarted,
    EVENT.EnemySliced,
    EVENT.WaveCleared,
  ]);
});

it('stops the attempt after 1200 ticks', () => {
  const game = fixture();
  for (let tick = 0; tick < ROUND_TICKS - 1; tick++) game.step();
  expect(game.sim.outcome).toBe('running');
  game.step();
  game.step(Right);
  expect(game.sim.tick).toBe(1200);
  expect(game.sim.outcome).toBe('round-ended');
  expect(game.emitted).toHaveLength(0);
});

it('lets a final-tick cut clear the round before evaluating timeout', () => {
  const game = fixture([drifter(150, 500)]);
  for (let tick = 0; tick < ROUND_TICKS - 1; tick++) game.step();
  game.step(Dash | Right);
  expect(game.sim.tick).toBe(ROUND_TICKS);
  expect(game.sim.outcome).toBe('cleared');
  expect(game.emitted.at(-1)).toMatchObject({
    type: EVENT.WaveCleared,
    tick: 1199,
  });
  expect(game.emitted.some(({ type }) => type === EVENT.RoundEnded)).toBe(
    false,
  );
  expect(SIM_SYSTEM_ORDER.slice(-3)).toEqual([
    'evaluateWave',
    'advanceTick',
    'evaluateRound',
  ]);
});

it('resets the mutated attempt to the fresh hash and repeats identical inputs deterministically', () => {
  const game = fixture([drifter(150, 500), drifter(1000, 200, 5, 8)]);
  const fresh = fixture(game.wave.enemies);
  expect(game.sim.hash()).toBe(fresh.sim.hash());
  const frames = [Dash | Right, Left, 0, Up, Up];
  for (const frame of frames) game.step(frame);
  const played = game.sim.hash();
  expect(played).not.toBe(fresh.sim.hash());
  game.sim.reset(game.wave, 1);
  expect(game.sim.hash()).toBe(fresh.sim.hash());
  for (const frame of frames) game.step(frame);
  expect(game.sim.hash()).toBe(played);
});
