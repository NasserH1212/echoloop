import { describe, expect, it } from 'vitest';
import { loadCampaign } from '../../src/app/load-campaign';
import { RewindHistory } from '../../src/app/rewind-history';
import { ENTITY_CAPACITY } from '../../src/core/ecs/entity-pool';
import { DrifterSimulation } from '../../src/core/sim/drifter-simulation';
import type { DrifterTuning } from '../../src/core/sim/drifter-simulation';
import {
  ENTITY_KIND,
  EVENT,
  INPUT_BIT,
  NULL_ENTITY,
} from '../../src/core/types';
import type { EnemyKind, EnemySpawn, EventType } from '../../src/core/types';

const { tuning: defaults, wave } = loadCampaign().configFor(1);
const { Dash, Down, Left, Right, Up } = INPUT_BIT;
const origin = wave.actorSpawn;

function stationary(kind: EnemyKind, dx = 20, dy = 0): EnemySpawn {
  return {
    kind,
    radius: 18,
    position: { x: origin.x + dx, y: origin.y + dy },
    pattern: { kind: 'drift', velocity: { x: 0, y: 0 } },
  };
}

function setup(
  enemies: readonly EnemySpawn[],
  actors: number,
  tuning: Partial<DrifterTuning> = {},
) {
  const sim = new DrifterSimulation({
    ...defaults,
    dashPerTick: 0,
    dashTicks: 1,
    cooldownTicks: 1,
    ...tuning,
  });
  const input = { ...wave, enemies };
  sim.reset(input, actors);
  const step = (...frames: number[]) => {
    const events: [EventType, number, number, number][] = [];
    sim.step(
      frames.map((frame) => ({ frameAt: () => frame })),
      {
        emit(type, slot, entity, kind) {
          events.push([type, slot, entity, kind]);
        },
      },
    );
    return events;
  };
  return { sim, step, input };
}

describe('Shield', () => {
  const enemies = { ...defaults.enemies!, shieldTurnBlend: 0 };

  it('rejects a front cut even when the dash ends behind the Shield', () => {
    const { sim, step } = setup([stationary('shield', 80)], 1, {
      enemies,
      dashPerTick: 140,
    });
    expect(step(Right | Dash).map(([type]) => type)).toEqual([
      EVENT.DashStarted,
    ]);
    expect(sim.view.x[0]).toBeGreaterThan(sim.view.x[1]!);
    expect(sim.remainingEnemies).toBe(1);
  });

  it('rejects an exactly tangent start', () => {
    const { sim, step } = setup([stationary('shield', 0, 0)], 2, {
      enemies,
      dashPerTick: 45,
    });
    expect(step(0, Up | Dash).map(([type]) => type)).toEqual([
      EVENT.DashStarted,
      EVENT.PlayerHit,
    ]);
    expect(sim.remainingEnemies).toBe(1);
  });

  it('allows a back cut by an Echo while the live player baits the facing', () => {
    const { sim, step } = setup([stationary('shield', 90)], 2, {
      movePerTick: 40,
      dashPerTick: 130,
      enemies: { ...enemies, shieldTurnBlend: 1 },
    });
    for (let tick = 0; tick < 4; tick++) step(Right, 0);
    expect(sim.view.facingX[2]).toBe(1);
    const handle = sim.view.entityAt(2);
    expect(step(0, Right | Dash)[1]).toEqual([
      EVENT.EnemySliced,
      1,
      handle,
      ENTITY_KIND.Shield,
    ]);
    expect(sim.outcome).toBe('cleared');
  });

  it('changes facing with the live player but preserves its drift path', () => {
    const enemy: EnemySpawn = {
      ...stationary('shield', 60),
      pattern: { kind: 'drift', velocity: { x: 1, y: 0 } },
    };
    const tuning = {
      movePerTick: 80,
      enemies: { ...enemies, shieldTurnBlend: 1 },
    };
    const a = setup([enemy], 2, tuning);
    const b = setup([enemy], 2, tuning);
    a.step(Right, Left);
    b.step(Left, Right);
    expect(a.sim.view.x[2]).toBe(b.sim.view.x[2]);
    expect(a.sim.view.x[2]).toBe(origin.x + 61);
    expect(a.sim.view.facingX[2]).toBe(1);
    expect(b.sim.view.facingX[2]).toBe(-1);
  });
});

describe('Splitter', () => {
  const enemies = {
    ...defaults.enemies!,
    splitOffset: 10,
    splitChildSpeed: 0,
  };

  it('spawns plus then minus Drifters before clear and blocks all six grace ticks', () => {
    const { sim, step } = setup([stationary('splitter')], 1, {
      enemies,
      dashTicks: 10,
    });
    const parent = sim.view.entityAt(1);
    expect(step(Dash)).toContainEqual([
      EVENT.EnemySliced,
      0,
      parent,
      ENTITY_KIND.Splitter,
    ]);
    expect(sim.outcome).toBe('running');
    expect(sim.remainingEnemies).toBe(2);
    expect(sim.view.entityAt(1)).not.toBe(parent);
    expect(sim.view.y[1]).toBe(origin.y + 10);
    expect(sim.view.y[2]).toBe(origin.y - 10);
    expect([sim.view.kind[1], sim.view.kind[2]]).toEqual([
      ENTITY_KIND.Drifter,
      ENTITY_KIND.Drifter,
    ]);
    for (let tick = 1; tick <= 6; tick++) {
      expect(step(0)).toEqual([]);
      expect(sim.remainingEnemies).toBe(2);
    }
    expect(step(0).map(([type]) => type)).toEqual([
      EVENT.EnemySliced,
      EVENT.EnemySliced,
      EVENT.WaveCleared,
    ]);
    expect(sim.remainingEnemies).toBe(0);
  });

  it('keeps split order deterministic when multiple parents die in one sweep', () => {
    const { sim, step } = setup(
      [stationary('splitter', 20, -5), stationary('splitter', 25, 5)],
      2,
      { enemies },
    );
    const first = sim.view.entityAt(2);
    const second = sim.view.entityAt(3);
    const sliced = step(Dash, Dash).filter(
      ([type]) => type === EVENT.EnemySliced,
    );
    expect(sliced).toEqual([
      [EVENT.EnemySliced, 0, first, ENTITY_KIND.Splitter],
      [EVENT.EnemySliced, 0, second, ENTITY_KIND.Splitter],
    ]);
    expect(sim.remainingEnemies).toBe(4);
    // Both parents are destroyed before allocating children from the LIFO free list.
    expect([...Array(4).keys()].map((index) => sim.view.y[index + 2])).toEqual([
      origin.y - 15,
      origin.y + 5,
      origin.y + 15,
      origin.y - 5,
    ]);
  });

  it('counts a skipped child at capacity and keeps the plus side', () => {
    const far = stationary('drifter', -500, -300);
    const { sim, step } = setup(
      [
        stationary('splitter'),
        ...Array<EnemySpawn>(ENTITY_CAPACITY - 2).fill(far),
      ],
      1,
      { enemies },
    );
    step(Dash);
    expect(sim.remainingEnemies).toBe(ENTITY_CAPACITY - 1);
    expect(sim.skippedSpawns).toBe(1);
    expect(sim.view.y[1]).toBe(origin.y + 10);
  });

  it('uses the exact split offset at a wall and reflects the child on its first move', () => {
    const { sim, step } = setup([stationary('splitter', 20, 480)], 1, {
      enemies: { ...enemies, splitOffset: 33 },
      movePerTick: 470,
    });
    step(Down);
    step(Right | Dash);
    expect(sim.view.y[1]).toBe(1013);
    expect(sim.view.y[2]).toBe(947);
    step(0);
    expect(sim.view.y[1]).toBe(949);
  });

  it('rewinds across a reused parent index and restores the matching shape', () => {
    const { sim, step } = setup([stationary('splitter')], 1, { enemies });
    const history = new RewindHistory(3);
    const parent = sim.view.entityAt(1);
    history.start(sim.view);
    step(Dash);
    history.record(sim.view);
    expect(history.scrub(0).kind[1]).toBe(ENTITY_KIND.Drifter);
    expect(history.scrub(0).entityAt(2)).not.toBe(NULL_ENTITY);
    expect(history.scrub(1).kind[1]).toBe(ENTITY_KIND.Splitter);
    expect(history.scrub(1).entityAt(1)).toBe(parent);
    expect(history.scrub(1).entityAt(2)).toBe(NULL_ENTITY);
  });
});

describe('Sync', () => {
  it('primes with the lowest slot and dies to the next slot on the same tick', () => {
    const { sim, step } = setup([stationary('sync')], 3);
    const handle = sim.view.entityAt(3);
    expect(step(Dash, Dash, Dash).slice(3)).toEqual([
      [EVENT.SyncPrimed, 0, handle, ENTITY_KIND.Sync],
      [EVENT.EnemySliced, 1, handle, ENTITY_KIND.Sync],
      [EVENT.WaveCleared, 0, NULL_ENTITY, 0],
    ]);
    expect(sim.outcome).toBe('cleared');
  });

  it.each([6, 7])(
    'handles another slot at tick %i without refreshing on a same-slot cut',
    (secondTick) => {
      const { sim, step } = setup([stationary('sync')], 2);
      step(Dash, 0);
      expect(sim.view.primedSlotPlusOne[2]).toBe(1);
      step(0, 0);
      expect(step(Dash, 0).map(([type]) => type)).toEqual([EVENT.DashStarted]);
      while (sim.tick < secondTick) step(0, 0);
      const events = step(0, Dash);
      if (secondTick === 6) {
        expect(events.map(([type]) => type)).toContain(EVENT.EnemySliced);
        expect(sim.outcome).toBe('cleared');
      } else {
        expect(events.map(([type]) => type)).toEqual([
          EVENT.DashStarted,
          EVENT.SyncPrimed,
        ]);
        expect(sim.view.primedSlotPlusOne[2]).toBe(2);
        expect(sim.outcome).toBe('running');
      }
    },
  );

  it('expires without another hit and rejects reprime by the same continuing dash', () => {
    const { sim, step } = setup([stationary('sync')], 1, { dashTicks: 10 });
    step(Dash);
    for (let tick = 1; tick <= 6; tick++) {
      expect(step(0)).toEqual([]);
      expect(sim.view.primedSlotPlusOne[1]).toBe(1);
    }
    expect(step(0)).toEqual([]);
    expect(sim.view.primedSlotPlusOne[1]).toBe(0);
    expect(sim.outcome).toBe('running');
  });

  it('tracks separate Syncs, protects from primed contact and resets canonically', () => {
    const enemies = [stationary('sync', 20, -4), stationary('sync', 20, 4)];
    const { sim, step, input } = setup(enemies, 2);
    const primed = step(0, Dash);
    expect(primed.map(([type]) => type)).toEqual([
      EVENT.DashStarted,
      EVENT.SyncPrimed,
      EVENT.SyncPrimed,
    ]);
    expect([
      sim.view.primedSlotPlusOne[2],
      sim.view.primedSlotPlusOne[3],
    ]).toEqual([2, 2]);
    expect(sim.pips).toBe(defaults.pips);
    sim.reset(input, 2);
    expect(sim.hash()).toBe(setup(enemies, 2).sim.hash());
    expect([
      sim.view.primedSlotPlusOne[2],
      sim.view.primedSlotPlusOne[3],
    ]).toEqual([0, 0]);
  });

  it('clears on the final tick when two slots cut together', () => {
    const { sim, step } = setup([stationary('sync', 100)], 2, {
      dashPerTick: 125,
    });
    while (sim.tick < 1199) step(0, 0);
    expect(
      step(Dash, Dash)
        .map(([type]) => type)
        .slice(-3),
    ).toEqual([EVENT.SyncPrimed, EVENT.EnemySliced, EVENT.WaveCleared]);
    expect(sim.tick).toBe(1200);
    expect(sim.outcome).toBe('cleared');
  });
});

it('loops a patrol and preserves the orbit radius through scheduled corrections', () => {
  const patrol: EnemySpawn = {
    ...stationary('drifter', -400),
    pattern: {
      kind: 'patrol',
      speedPerTick: 4,
      waypoints: [
        { x: 402, y: origin.y },
        { x: 396, y: origin.y },
      ],
    },
  };
  const orbit: EnemySpawn = {
    ...stationary('drifter', 452),
    pattern: {
      kind: 'orbit',
      center: { x: 1250, y: origin.y },
      cosPerTick: 0.9995500337489875,
      sinPerTick: 0.02999550020249566,
    },
  };
  const { sim, step } = setup([patrol, orbit], 1);
  for (const x of [402, 398, 396, 400, 402]) {
    step(0);
    expect(sim.view.x[1]).toBe(x);
  }
  while (sim.tick < 120) step(0);
  expect(
    Math.hypot(sim.view.x[2]! - 1250, sim.view.y[2]! - origin.y),
  ).toBeCloseTo(2, 12);
});
