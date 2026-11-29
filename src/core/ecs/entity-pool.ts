import type { StateHasher } from '../hash/state-hasher';
import { NULL_ENTITY } from '../types';
import type { EntityId } from '../types';

export const ENTITY_CAPACITY = 2048;
export const MAX_GENERATION = 0x7ffff;
const INDEX_BITS = 12;
const INDEX_MASK = 0xfff;

export class EntityPool {
  private readonly active = new Uint8Array(ENTITY_CAPACITY);
  private readonly generations = new Uint32Array(ENTITY_CAPACITY);
  private readonly free = new Uint16Array(ENTITY_CAPACITY);
  private readonly generationBytes = new Uint8Array(this.generations.buffer);
  private readonly freeBytes = new Uint8Array(this.free.buffer);
  private freeCount = 0;
  private high = 0;
  private skipped = 0;

  constructor() {
    this.reset();
  }

  get highWater(): number {
    return this.high;
  }

  get skippedSpawns(): number {
    return this.skipped;
  }

  create(): EntityId {
    if (this.freeCount === 0) {
      this.skipped = (this.skipped + 1) >>> 0;
      return NULL_ENTITY;
    }
    const index = this.free[--this.freeCount]!;
    const generation = this.generations[index]! + 1;
    this.generations[index] = generation;
    this.active[index] = 1;
    this.high = Math.max(this.high, index + 1);
    return (generation << INDEX_BITS) | index;
  }

  indexOf(entity: EntityId): number {
    if (!Number.isInteger(entity) || entity <= 0 || entity > 0x7fffffff)
      return -1;
    const index = entity & INDEX_MASK;
    return this.entityAt(index) === entity ? index : -1;
  }

  entityAt(index: number): EntityId {
    if (!Number.isInteger(index) || index < 0 || this.active[index] !== 1)
      return NULL_ENTITY;
    return (this.generations[index]! << INDEX_BITS) | index;
  }

  destroy(entity: EntityId): boolean {
    const index = this.indexOf(entity);
    if (index < 0) return false;
    this.active[index] = 0;
    if (this.generations[index]! < MAX_GENERATION)
      this.free[this.freeCount++] = index;
    return true;
  }

  reset(): void {
    this.active.fill(0);
    this.generations.fill(0);
    this.high = 0;
    this.skipped = 0;
    this.freeCount = ENTITY_CAPACITY;
    for (let index = 0; index < ENTITY_CAPACITY; index++)
      this.free[index] = ENTITY_CAPACITY - 1 - index;
  }

  appendHash(hasher: StateHasher): void {
    hasher.u32(this.high);
    hasher.u32(this.freeCount);
    hasher.u32(this.skipped);
    hasher.bytes(this.active, 0, this.high);
    hasher.bytes(
      this.generationBytes,
      0,
      this.high * Uint32Array.BYTES_PER_ELEMENT,
    );
    hasher.bytes(
      this.freeBytes,
      0,
      this.freeCount * Uint16Array.BYTES_PER_ELEMENT,
    );
  }
}
