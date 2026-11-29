import { StateHasher } from '../hash/state-hasher';
import type { Rng } from '../rng/sfc32';
import type {
  ActorSlot,
  EntityId,
  Tick,
  WaveOutcome,
  WorldView,
} from '../types';
import { ENTITY_CAPACITY, EntityPool } from './entity-pool';

// The order is part of the state-hash contract.
const STORE_KEYS = [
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
type WorldStores = Record<(typeof STORE_KEYS)[number], Float64Array>;

const OUTCOME_WORD = {
  running: 0,
  'round-ended': 1,
  cleared: 2,
  failed: 3,
} as const satisfies Record<WaveOutcome, number>;

export interface WorldHashState {
  readonly tick: Tick;
  readonly round: number;
  readonly waveId: number;
  readonly actorCount: number;
  readonly enemiesRemaining: number;
  readonly outcome: WaveOutcome;
}

export class World {
  private readonly entities = new EntityPool();
  private readonly hasher = new StateHasher();
  private readonly rngWords = new Uint32Array(4);
  private readonly dashHits = Array.from(
    { length: 6 },
    () => new Uint32Array(ENTITY_CAPACITY),
  );
  private readonly dashHitBytes = this.dashHits.map(
    (row) => new Uint8Array(row.buffer),
  );
  private readonly storeList = STORE_KEYS.map(
    () => new Float64Array(ENTITY_CAPACITY),
  );
  private readonly storeBytes = this.storeList.map(
    (store) => new Uint8Array(store.buffer),
  );
  readonly stores = Object.freeze(
    Object.fromEntries(
      STORE_KEYS.map((key, index) => [key, this.storeList[index]!]),
    ),
  ) as Readonly<WorldStores>;
  readonly view: WorldView;

  constructor() {
    const entities = this.entities;
    const {
      kind,
      actorSlot,
      x,
      y,
      previousX,
      previousY,
      radius,
      facingX,
      facingY,
      dashTicks,
      primedSlotPlusOne,
    } = this.stores;
    this.view = Object.freeze({
      get highWater() {
        return entities.highWater;
      },
      entityAt: (index: number) => entities.entityAt(index),
      kind,
      actorSlot,
      x,
      y,
      previousX,
      previousY,
      radius,
      facingX,
      facingY,
      dashTicks,
      primedSlotPlusOne,
    });
  }

  get skippedSpawns(): number {
    return this.entities.skippedSpawns;
  }

  create(): EntityId {
    return this.entities.create();
  }

  indexOf(entity: EntityId): number {
    return this.entities.indexOf(entity);
  }

  destroy(entity: EntityId): boolean {
    const index = this.entities.indexOf(entity);
    if (index < 0) return false;
    this.entities.destroy(entity);
    for (const store of this.storeList) store[index] = 0;
    for (const row of this.dashHits) row[index] = 0;
    return true;
  }

  hasDashHit(slot: ActorSlot, entity: EntityId): boolean {
    const index = this.entities.indexOf(entity);
    return index >= 0 && this.dashHits[slot]![index] === entity;
  }

  markDashHit(slot: ActorSlot, entity: EntityId): boolean {
    const index = this.entities.indexOf(entity);
    if (index < 0) return false;
    this.dashHits[slot]![index] = entity;
    return true;
  }

  clearDashHits(slot: ActorSlot): void {
    this.dashHits[slot]!.fill(0);
  }

  reset(): void {
    this.entities.reset();
    for (const store of this.storeList) store.fill(0);
    for (const row of this.dashHits) row.fill(0);
  }

  hash(state: WorldHashState, rng: Pick<Rng, 'writeState'>): string {
    const highWater = this.entities.highWater;
    const hasher = this.hasher;
    hasher.reset();
    this.entities.appendHash(hasher);
    for (const store of this.storeBytes)
      hasher.bytes(store, 0, highWater * Float64Array.BYTES_PER_ELEMENT);
    for (const row of this.dashHitBytes)
      hasher.bytes(row, 0, highWater * Uint32Array.BYTES_PER_ELEMENT);
    hasher.u32(state.tick);
    hasher.u32(state.round);
    rng.writeState(this.rngWords);
    for (const word of this.rngWords) hasher.u32(word);
    hasher.u32(state.waveId);
    hasher.u32(state.actorCount);
    hasher.u32(state.enemiesRemaining);
    hasher.u32(OUTCOME_WORD[state.outcome]);
    return hasher.digestHex();
  }
}
