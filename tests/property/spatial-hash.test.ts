import fc from 'fast-check';
import { expect, it } from 'vitest';
import { loadGreybox } from '../../src/app/load-greybox';
import { ENTITY_CAPACITY } from '../../src/core/ecs/entity-pool';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../../src/core/sim/arena';
import { sweptCircleHits } from '../../src/core/sim/collision';
import { DrifterSimulation } from '../../src/core/sim/drifter-simulation';
import { SpatialHash } from '../../src/core/spatial/spatial-hash';
import { EVENT, INPUT_BIT } from '../../src/core/types';
import type { EventWriter, WaveConfig } from '../../src/core/types';

type Sweep = readonly [number, number, number, number, number];

function candidates(grid: SpatialHash, sweep: Sweep): number[] {
  const count = grid.querySweep(...sweep);
  return Array.from({ length: count }, (_, index) => grid.candidateAt(index));
}

const circle = fc.record({
  x: fc.integer({ min: 0, max: 8 * ARENA_WIDTH }).map((x) => x / 8),
  y: fc.integer({ min: 0, max: 8 * ARENA_HEIGHT }).map((y) => y / 8),
  radius: fc.integer({ min: 10, max: 480 }).map((radius) => radius / 10),
});

const sweep = fc.tuple(
  fc.integer({ min: 0, max: ARENA_WIDTH }),
  fc.integer({ min: 0, max: ARENA_HEIGHT }),
  fc.integer({ min: 0, max: ARENA_WIDTH }),
  fc.integer({ min: 0, max: ARENA_HEIGHT }),
  fc.integer({ min: 1, max: 50 }),
);

it('matches brute-force swept hits for variable enemy sizes and random queries', () => {
  fc.assert(
    fc.property(
      fc.array(circle, { maxLength: 140 }),
      fc.array(sweep, { minLength: 2, maxLength: 8 }),
      (circles, sweeps) => {
        const largest = Math.max(1, ...circles.map(({ radius }) => radius));
        const grid = new SpatialHash(
          ARENA_WIDTH,
          ARENA_HEIGHT,
          largest,
          ENTITY_CAPACITY,
        );
        circles.forEach(({ x, y, radius }, index) =>
          grid.insert(index, x, y, radius),
        );
        for (const path of sweeps) {
          const found = candidates(grid, path);
          expect(found).toEqual([...new Set(found)].sort((a, b) => a - b));
          const test = (index: number) => {
            const { x, y, radius } = circles[index]!;
            return sweptCircleHits(...path, x, y, radius);
          };
          expect(found.filter(test)).toEqual(
            circles.map((_, index) => index).filter(test),
          );
        }
      },
    ),
    { numRuns: 500 },
  );
});

it('emits the same ordered kills as a complete post-movement scan in the real simulation', () => {
  const { wave, tuning } = loadGreybox();
  const movingEnemy = fc.record({
    x: fc.integer({ min: 60, max: ARENA_WIDTH - 60 }),
    y: fc.integer({ min: 60, max: ARENA_HEIGHT - 60 }),
    radius: fc.integer({ min: 1, max: 48 }),
    vx: fc.integer({ min: -10, max: 10 }),
    vy: fc.integer({ min: -10, max: 10 }),
  });

  fc.assert(
    fc.property(
      fc.array(movingEnemy, { minLength: 1, maxLength: 80 }),
      fc.constantFrom(
        INPUT_BIT.Right,
        INPUT_BIT.Down,
        INPUT_BIT.Up | INPUT_BIT.Right,
      ),
      fc.integer({ min: 1, max: 3000 }),
      (enemies, direction, dashPerTick) => {
        const config: WaveConfig = {
          ...wave,
          enemies: enemies.map(({ x, y, radius, vx, vy }) => ({
            kind: 'drifter',
            position: { x, y },
            radius,
            pattern: { kind: 'drift', velocity: { x: vx, y: vy } },
          })),
        };
        const sim = new DrifterSimulation({ ...tuning, dashPerTick });
        sim.reset(config, 2);
        const ids = enemies.map((_, index) => sim.view.entityAt(index + 2));
        const hits: [number, number][] = [];
        const events: EventWriter = {
          emit(type, slot, entity) {
            if (type === EVENT.EnemySliced) hits.push([entity, slot]);
          },
        };
        sim.step(
          [
            { frameAt: () => direction | INPUT_BIT.Dash },
            { frameAt: () => INPUT_BIT.Left | INPUT_BIT.Dash },
          ],
          events,
        );

        const expected: [number, number][] = [];
        enemies.forEach(({ x, y, radius, vx, vy }, index) => {
          for (const slot of [0, 1]) {
            if (
              !sweptCircleHits(
                wave.actorSpawn.x,
                wave.actorSpawn.y,
                sim.view.x[slot]!,
                sim.view.y[slot]!,
                tuning.actorRadius,
                x + vx,
                y + vy,
                radius,
              )
            )
              continue;
            expected.push([ids[index]!, slot]);
            break;
          }
        });
        expect(hits).toEqual(expected);
      },
    ),
    { numRuns: 250 },
  );
});

it('covers corner tangencies, partial edge cells, and fast multi-cell sweeps', () => {
  const grid = new SpatialHash(103, 87, 5, 100);
  grid.insert(63, 95, 85, 2);
  grid.insert(1, 25, 20, 5);
  grid.insert(31, 5, 20, 5);
  // The first sweep touches 1 at x=20 and also crosses 31's cells.
  expect(candidates(grid, [5, 20, 15, 20, 5])).toEqual([1, 31]);
  expect(candidates(grid, [80, 85, 102, 85, 2])).toEqual([63]);
  expect(candidates(grid, [7, 4, 102, 85, 9])).toEqual([1, 31, 63]);
  expect(candidates(grid, [108, 85, 112, 85, 1])).toEqual([]);
  expect(candidates(grid, [50, 0, 51, 2, 1])).toEqual([]);
  const beforeCellLine = 14.999999999999996;
  expect(
    candidates(grid, [beforeCellLine, 20, beforeCellLine, 20, 5]),
  ).toContain(1);
  expect(grid.view.cellSize).toBe(10);
  expect(grid.view.columns).toBe(11);
  expect(grid.view.rows).toBe(9);
});

it('deduplicates a grid at full capacity across stamp wraparound and clears old buckets', () => {
  const grid = new SpatialHash(100, 100, 5, ENTITY_CAPACITY);
  for (let index = 0; index < ENTITY_CAPACITY; index++)
    grid.insert(index, 10, 10, 5);
  expect(grid.view.occupiedCount).toBe(4);
  const expected = Array.from({ length: ENTITY_CAPACITY }, (_, index) => index);
  for (let query = 0; query < 260; query++) {
    expect(grid.querySweep(3, 10, 17, 10, 1)).toBe(ENTITY_CAPACITY);
  }
  expect(candidates(grid, [3, 10, 17, 10, 1])).toEqual(expected);
  const revision = grid.view.revision;
  grid.clear();
  expect(grid.view.revision).not.toBe(revision);
  expect(grid.view.occupiedCount).toBe(0);
  expect(candidates(grid, [3, 10, 17, 10, 1])).toEqual([]);
  grid.insert(9, 90, 90, 5);
  expect(candidates(grid, [3, 10, 17, 10, 1])).toEqual([]);
  expect(candidates(grid, [88, 88, 96, 95, 1])).toEqual([9]);
});
