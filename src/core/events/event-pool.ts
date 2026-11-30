import { EVENT, NULL_ENTITY } from '../types';
import type {
  EntityId,
  EventReader,
  EventType,
  EventWriter,
  SimEvent,
  Tick,
} from '../types';

export const EVENTS_PER_TICK = 256;

export class EventPool implements EventReader, EventWriter {
  private readonly storage: SimEvent[] = Array.from(
    { length: EVENTS_PER_TICK },
    () => ({
      type: EVENT.DashStarted,
      tick: 0,
      slot: 0,
      entity: NULL_ENTITY,
      kind: 0,
      x: 0,
      y: 0,
      value: 0,
    }),
  );
  private length = 0;
  private tick = 0;
  private overflow = 0;

  get dropped(): number {
    return this.overflow;
  }

  beginTick(tick: Tick): void {
    this.length = 0;
    this.tick = tick;
  }

  reset(): void {
    this.beginTick(0);
    this.overflow = 0;
  }

  emit(
    type: EventType,
    slot: number,
    entity: EntityId,
    kind: number,
    x: number,
    y: number,
    value: number,
  ): void {
    if (this.length === this.storage.length) {
      this.overflow++;
      return;
    }
    const event = this.storage[this.length++]!;
    event.type = type;
    event.tick = this.tick;
    event.slot = slot;
    event.entity = entity;
    event.kind = kind;
    event.x = x;
    event.y = y;
    event.value = value;
  }

  drain(visit: (event: Readonly<SimEvent>) => void): void {
    const count = this.length;
    try {
      for (let index = 0; index < count; index++) visit(this.storage[index]!);
    } finally {
      this.length = 0;
    }
  }
}
