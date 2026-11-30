import { lerp } from '../core/math/vector';
import { ROUND_TICKS } from '../core/time';
import { NULL_ENTITY } from '../core/types';
import type { WorldView } from '../core/types';

export const REWIND_SAMPLE_INTERVAL = 2;
const SAMPLE_COUNT = Math.floor(ROUND_TICKS / REWIND_SAMPLE_INTERVAL) + 1;
const FIELD_COUNT = 10;

/** Presentation snapshots keyed by the full entity handle. */
export class RewindHistory {
  private readonly samples: Float64Array;
  private readonly handle: Uint32Array;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly facingX: Float64Array;
  private readonly facingY: Float64Array;
  private readonly dashTicks: Float64Array;
  private readonly kind: Float64Array;
  private readonly actorSlot: Float64Array;
  private readonly radius: Float64Array;
  private readonly primedSlotPlusOne: Float64Array;
  private readonly stride: number;
  private highWater = 0;
  private next = 0;
  private count = 0;
  private sampledAge = -1;
  private readonly view: WorldView;

  constructor(capacity: number) {
    this.stride = capacity * FIELD_COUNT;
    this.samples = new Float64Array(SAMPLE_COUNT * this.stride);
    this.handle = new Uint32Array(capacity);
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.facingX = new Float64Array(capacity);
    this.facingY = new Float64Array(capacity);
    this.dashTicks = new Float64Array(capacity);
    this.kind = new Float64Array(capacity);
    this.actorSlot = new Float64Array(capacity);
    this.radius = new Float64Array(capacity);
    this.primedSlotPlusOne = new Float64Array(capacity);

    const readHighWater = () => this.highWater;
    this.view = {
      get highWater() {
        return readHighWater();
      },
      entityAt: (index) =>
        index < this.highWater
          ? (this.handle[index] ?? NULL_ENTITY)
          : NULL_ENTITY,
      x: this.x,
      y: this.y,
      previousX: this.x,
      previousY: this.y,
      facingX: this.facingX,
      facingY: this.facingY,
      dashTicks: this.dashTicks,
      kind: this.kind,
      actorSlot: this.actorSlot,
      radius: this.radius,
      primedSlotPlusOne: this.primedSlotPlusOne,
    };
  }

  start(view: WorldView): void {
    this.highWater = 0;
    this.next = 0;
    this.count = 0;
    this.sampledAge = -1;
    this.record(view);
  }

  record(view: WorldView): void {
    if (view.highWater > this.handle.length)
      throw new RangeError('Rewind capacity exceeded.');
    const base = this.next * this.stride;
    let offset = base;
    this.highWater = Math.max(this.highWater, view.highWater);
    for (let index = 0; index < view.highWater; index++) {
      this.samples[offset++] = view.entityAt(index);
      this.samples[offset++] = view.x[index]!;
      this.samples[offset++] = view.y[index]!;
      this.samples[offset++] = view.facingX[index]!;
      this.samples[offset++] = view.facingY[index]!;
      this.samples[offset++] = view.dashTicks[index]!;
      this.samples[offset++] = view.kind[index]!;
      this.samples[offset++] = view.actorSlot[index]!;
      this.samples[offset++] = view.radius[index]!;
      this.samples[offset++] = view.primedSlotPlusOne[index]!;
    }
    this.samples.fill(0, offset, base + this.stride);
    this.next = (this.next + 1) % SAMPLE_COUNT;
    this.count = Math.min(SAMPLE_COUNT, this.count + 1);
    this.sampledAge = -1;
  }

  scrub(progress: number): WorldView {
    const age = progress * (this.count - 1);
    if (this.sampledAge === age) return this.view;
    this.sampledAge = age;
    const youngerAge = Math.floor(age);
    const olderAge = Math.min(youngerAge + 1, this.count - 1);
    const alpha = age - youngerAge;
    let younger = this.offsetAt(youngerAge);
    let older = this.offsetAt(olderAge);
    for (let index = 0; index < this.highWater; index++) {
      const selected = alpha < 0.5 ? younger : older;
      this.handle[index] = this.samples[selected]!;
      if (this.samples[younger] === this.samples[older]) {
        this.x[index] = lerp(
          this.samples[younger + 1]!,
          this.samples[older + 1]!,
          alpha,
        );
        this.y[index] = lerp(
          this.samples[younger + 2]!,
          this.samples[older + 2]!,
          alpha,
        );
      } else {
        // A destroyed entity reappears at a snapshot boundary, without
        // blending its position with an empty column.
        this.x[index] = this.samples[selected + 1]!;
        this.y[index] = this.samples[selected + 2]!;
      }
      this.facingX[index] = this.samples[selected + 3]!;
      this.facingY[index] = this.samples[selected + 4]!;
      this.dashTicks[index] = this.samples[selected + 5]!;
      this.kind[index] = this.samples[selected + 6]!;
      this.actorSlot[index] = this.samples[selected + 7]!;
      this.radius[index] = this.samples[selected + 8]!;
      this.primedSlotPlusOne[index] = this.samples[selected + 9]!;
      younger += FIELD_COUNT;
      older += FIELD_COUNT;
    }
    return this.view;
  }

  private offsetAt(age: number): number {
    return ((this.next - 1 - age + SAMPLE_COUNT) % SAMPLE_COUNT) * this.stride;
  }
}
