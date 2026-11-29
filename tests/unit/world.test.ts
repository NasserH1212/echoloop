import { expect, expectTypeOf, it } from 'vitest';
import {
  ENTITY_CAPACITY,
  EntityPool,
  MAX_GENERATION,
} from '../../src/core/ecs/entity-pool';
import { World } from '../../src/core/ecs/world';
import type { WorldHashState } from '../../src/core/ecs/world';
import { StateHasher } from '../../src/core/hash/state-hasher';
import { createRng } from '../../src/core/rng/sfc32';
import { ENTITY_KIND, NULL_ENTITY } from '../../src/core/types';

const initial = {
  tick: 0,
  round: 1,
  waveId: 1,
  actorCount: 1,
  enemiesRemaining: 0,
  outcome: 'running',
} as const satisfies WorldHashState;

it('reuses a slot with the next generation and rejects stale and invalid IDs', () => {
  const pool = new EntityPool();
  const first = pool.create();
  expect(first).toBe(0x1000);
  expect(pool.create()).toBe(0x1001);
  expect(pool.destroy(first)).toBe(true);
  expect(pool.entityAt(0)).toBe(NULL_ENTITY);
  expect(pool.create()).toBe(0x2000);
  for (const invalid of [
    first,
    0,
    -1,
    0x1800,
    0x80000000,
    0x100002000,
    8192.5,
    NaN,
  ]) {
    expect(pool.indexOf(invalid)).toBe(-1);
    expect(pool.destroy(invalid)).toBe(false);
  }
  expect(pool.indexOf(0x2000)).toBe(0);
  expect(pool.entityAt(0.5)).toBe(NULL_ENTITY);
});

it('uses exactly 2048 slots, counts skipped spawns and restores canonical allocation on reset', () => {
  const pool = new EntityPool();
  for (let index = 0; index < ENTITY_CAPACITY; index++)
    expect(pool.create()).toBe(0x1000 | index);
  expect(pool.highWater).toBe(2048);
  expect(pool.create()).toBe(NULL_ENTITY);
  expect(pool.create()).toBe(NULL_ENTITY);
  expect(pool.skippedSpawns).toBe(2);
  pool.reset();
  expect(pool.skippedSpawns).toBe(0);
  expect(pool.highWater).toBe(0);
  expect(pool.entityAt(2047)).toBe(NULL_ENTITY);
  expect([pool.create(), pool.create()]).toEqual([0x1000, 0x1001]);
});

it('retires a slot before the 19-bit generation can overflow', () => {
  const pool = new EntityPool();
  for (let generation = 1; generation < MAX_GENERATION; generation++)
    pool.destroy(pool.create());
  const last = pool.create();
  expect(last).toBe(0x7ffff000);
  expect(pool.destroy(last)).toBe(true);
  expect(pool.create()).toBe(0x1001);
  expect(pool.entityAt(0)).toBe(NULL_ENTITY);
  for (let index = 2; index < ENTITY_CAPACITY; index++) pool.create();
  expect(pool.create()).toBe(NULL_ENTITY);
});

it('borrows live current and previous transforms and iterates live IDs in index order', () => {
  const world = new World();
  const view = world.view;
  const ids = [world.create(), world.create(), world.create(), world.create()];
  world.destroy(ids[2]!);
  world.destroy(ids[0]!);
  const reused = world.create();
  world.stores.kind[0] = ENTITY_KIND.Actor;
  world.stores.x[0] = 52.5;
  world.stores.previousX[0] = 40;
  expect(view).toBe(world.view);
  expect(view.kind[0]).toBe(ENTITY_KIND.Actor);
  expect(view.x[0]).toBe(52.5);
  expect(view.previousX[0]).toBe(40);
  expectTypeOf(view.x).not.toHaveProperty('set');
  expectTypeOf(view.x).not.toHaveProperty('subarray');
  const active = Array.from({ length: view.highWater }, (_, index) =>
    view.entityAt(index),
  ).filter((entity) => entity !== NULL_ENTITY);
  expect(active).toEqual([reused, ids[1], ids[3]]);
});

it('clears reclaimed SoA columns and separates dash hits by ActorSlot and generation', () => {
  const world = new World();
  const entity = world.create();
  for (const store of Object.values(world.stores)) store[0] = 19;
  expect(world.markDashHit(0, entity)).toBe(true);
  expect(world.hasDashHit(1, entity)).toBe(false);
  world.markDashHit(1, entity);
  world.clearDashHits(0);
  expect(world.hasDashHit(0, entity)).toBe(false);
  expect(world.hasDashHit(1, entity)).toBe(true);
  expect(world.destroy(entity)).toBe(true);
  const replacement = world.create();
  expect(world.markDashHit(1, entity)).toBe(false);
  expect(world.hasDashHit(1, replacement)).toBe(false);
  expect(Object.values(world.stores).every((store) => store[0] === 0)).toBe(
    true,
  );
});

it('hashes allocator, SoA, dash rows, tick, round, RNG and wave counters in locked order', () => {
  const world = new World();
  const id = world.create();
  const rng = createRng(42);
  const fields = [
    'kind',
    'actorSlot',
    'x',
    'y',
    'previousX',
    'previousY',
    'radius',
    'velocityX',
    'velocityY',
    'facingX',
    'facingY',
    'dashX',
    'dashY',
    'dashTicks',
    'dashCooldownTicks',
    'invulnerableTicks',
    'previousInput',
    'pips',
    'spawnIndex',
    'waypointIndex',
    'splitGraceTicks',
    'primedSlotPlusOne',
    'primedTick',
  ] as const;
  expect(Object.keys(world.stores)).toEqual(fields);
  const expected = new StateHasher();
  expected.u32(1);
  expected.u32(2047);
  expected.u32(0);
  expected.bytes(Uint8Array.of(1));
  expected.u32(1);
  const freeStack = new Uint8Array(2047 * 2);
  const freeView = new DataView(freeStack.buffer);
  for (let index = 0; index < 2047; index++)
    freeView.setUint16(index * 2, 2047 - index, true);
  expected.bytes(freeStack);
  fields.forEach((field, index) => {
    world.stores[field][0] = index + 0.5;
    expected.f64(index + 0.5);
  });
  world.markDashHit(5, id);
  for (const word of [0, 0, 0, 0, 0, id, 120, 2]) expected.u32(word);
  const rngWords = new Uint32Array(4);
  rng.writeState(rngWords);
  for (const word of rngWords) expected.u32(word);
  for (const word of [3, 4, 5, 2]) expected.u32(word);
  expect(
    world.hash(
      {
        tick: 120,
        round: 2,
        waveId: 3,
        actorCount: 4,
        enemiesRemaining: 5,
        outcome: 'cleared',
      },
      rng,
    ),
  ).toBe(expected.digestHex());
});

it('hashes distinct allocator orders and returns to the fresh hash after reset', () => {
  const world = new World();
  const other = new World();
  const rng = createRng(21);
  const a = world.create();
  const b = world.create();
  other.create();
  other.create();
  world.destroy(a);
  world.destroy(b);
  other.destroy(b);
  other.destroy(a);
  expect(world.hash(initial, rng)).not.toBe(other.hash(initial, rng));
  for (let index = 0; index < ENTITY_CAPACITY; index++) world.create();
  world.create();
  for (const store of Object.values(world.stores)) store[2047] = 99;
  world.markDashHit(4, world.view.entityAt(2047));
  world.reset();
  expect(world.hash(initial, rng)).toBe(
    new World().hash(initial, createRng(21)),
  );
  expect(world.skippedSpawns).toBe(0);
  expect(
    Object.values(world.stores).every((store) => store.every((n) => n === 0)),
  ).toBe(true);
  for (let index = 0; index < ENTITY_CAPACITY; index++) world.create();
  expect(world.hasDashHit(4, world.view.entityAt(2047))).toBe(false);
});
