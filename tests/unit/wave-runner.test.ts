import { expect, it } from 'vitest';
import { loadGreybox } from '../../src/app/load-greybox';
import { DrifterSimulation } from '../../src/core/sim/drifter-simulation';
import { DrifterWaveRunner, MAX_ROUNDS } from '../../src/core/sim/wave-runner';
import { ROUND_TICKS } from '../../src/core/time';
import { EVENT, INPUT_BIT, NULL_ENTITY } from '../../src/core/types';
import type {
  EnemySpawn,
  EventType,
  EventWriter,
  WaveConfig,
} from '../../src/core/types';

const { tuning, wave } = loadGreybox();
const NO_EVENTS: EventWriter = { emit() {} };

function staticDrifter(x: number, y: number): EnemySpawn {
  return {
    kind: 'drifter',
    position: { x, y },
    radius: 20,
    pattern: { kind: 'drift', velocity: { x: 0, y: 0 } },
  };
}

it('restores all drifters and timers before replaying the finished tape from its first tick', () => {
  const runner = new DrifterWaveRunner(tuning);
  const events: EventType[] = [];
  const writer: EventWriter = {
    emit(type) {
      events.push(type);
    },
  };
  runner.start(wave);
  const original = runner.hash();
  runner.step(INPUT_BIT.Right | INPUT_BIT.Dash, writer);
  for (let tick = 1; tick < ROUND_TICKS; tick++) runner.step(0, writer);
  expect(runner.outcome).toBe('round-ended');
  expect(runner.remainingEnemies).toBe(wave.enemies.length - 1);
  expect(runner.tapes).toHaveLength(0);
  expect(events.at(-1)).toBe(EVENT.RoundEnded);
  runner.step(INPUT_BIT.Left, writer);
  expect(events.filter((event) => event === EVENT.RoundEnded)).toHaveLength(1);

  runner.nextRound(writer);
  const fresh = new DrifterSimulation(tuning);
  fresh.reset(wave, 2);
  expect(runner.hash()).toBe(fresh.hashRound(2, 'running'));
  expect(runner.remainingEnemies).toBe(wave.enemies.length);
  expect(runner.view.dashTicks[1]).toBe(0);
  expect(runner.pips).toBe(3);
  expect(runner.tapes[0]?.at(0)).toBe(INPUT_BIT.Right | INPUT_BIT.Dash);
  expect(runner.tapes[0]?.length).toBe(1200);
  expect(Object.isFrozen(runner.tapes)).toBe(true);
  expect(events.at(-1)).toBe(EVENT.EchoSpawned);
  runner.step(INPUT_BIT.Left, writer);
  expect(runner.view.dashTicks[1]).toBe(7);
  expect(runner.view.x[1]).toBe(wave.actorSpawn.x + tuning.dashPerTick);
  expect(runner.view.x[0]).toBe(wave.actorSpawn.x - tuning.movePerTick);

  runner.start(wave);
  expect(runner.hash()).toBe(original);
  expect(runner.round).toBe(1);
  expect(runner.view.entityAt(wave.enemies.length + 1)).toBe(NULL_ENTITY);
  expect(runner.tapes).toHaveLength(0);
  expect(runner.captureTapes()[0]?.length).toBe(0);
});

it('adds five Echoes and emits WaveFailed once on the sixth timeout', () => {
  const runner = new DrifterWaveRunner(tuning);
  const events: EventType[] = [];
  const writer: EventWriter = {
    emit(type) {
      events.push(type);
    },
  };
  runner.start({ ...wave, enemies: [staticDrifter(300, 300)] });
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    expect(runner.round).toBe(round);
    expect(runner.tapes).toHaveLength(round - 1);
    for (let tick = 0; tick < ROUND_TICKS; tick++) runner.step(0, writer);
    if (round < MAX_ROUNDS) runner.nextRound(writer);
  }
  expect(runner.outcome).toBe('failed');
  expect(runner.totalTicks).toBe(7200);
  expect(runner.captureTapes()).toHaveLength(6);
  expect(runner.captureTapes().every((tape) => tape.length === 1200)).toBe(
    true,
  );
  expect(events).toEqual([
    ...Array.from({ length: 5 }, () => [
      EVENT.RoundEnded,
      EVENT.EchoSpawned,
    ]).flat(),
    EVENT.WaveFailed,
  ]);
  expect(() => runner.nextRound(writer)).toThrow();
  runner.step(INPUT_BIT.Dash, writer);
  expect(events).toHaveLength(11);
});

it('keeps a sixth-round clear on the last tick and never adds a new Echo', () => {
  const runner = new DrifterWaveRunner(tuning);
  const testWave: WaveConfig = {
    ...wave,
    enemies: [staticDrifter(wave.actorSpawn.x + 60, wave.actorSpawn.y)],
  };
  runner.start(testWave);
  for (let round = 1; round < MAX_ROUNDS; round++) {
    for (let tick = 0; tick < ROUND_TICKS; tick++) runner.step(0, NO_EVENTS);
    runner.nextRound(NO_EVENTS);
  }
  for (let tick = 0; tick < ROUND_TICKS - 1; tick++) runner.step(0, NO_EVENTS);
  runner.step(INPUT_BIT.Dash, NO_EVENTS);
  expect(runner.outcome).toBe('cleared');
  expect(runner.totalTicks).toBe(7200);
  expect(runner.tapes).toHaveLength(5);
});

it('stops recording on early depletion of pips and rejects illegal transitions', () => {
  const runner = new DrifterWaveRunner(tuning);
  expect(() => runner.step(0, NO_EVENTS)).toThrow('Start a wave');
  expect(() => runner.nextRound(NO_EVENTS)).toThrow('must expire');
  const { x, y } = wave.actorSpawn;
  runner.start({ ...wave, enemies: [staticDrifter(x, y)] });
  expect(() => runner.nextRound(NO_EVENTS)).toThrow('must expire');
  expect(() => runner.step(32, NO_EVENTS)).toThrow('0 to 31');
  expect(runner.totalTicks).toBe(0);
  for (let tick = 0; tick < 500; tick++) runner.step(0, NO_EVENTS);
  expect(runner.outcome).toBe('failed');
  expect(runner.pips).toBe(0);
  expect(runner.captureTapes()[0]?.length).toBe(91);
  expect(runner.tapes).toHaveLength(0);
});
