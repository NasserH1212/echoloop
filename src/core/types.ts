import type { InputTape } from './replay/input-tape';

export type Tick = number;
export type EntityId = number;
export const NULL_ENTITY = 0;
export type ActorSlot = 0 | 1 | 2 | 3 | 4 | 5;
export type InputFrame = number;

export const INPUT_BIT = {
  Up: 1,
  Down: 2,
  Left: 4,
  Right: 8,
  Dash: 16,
} as const;

export interface InputSource {
  frameAt(tick: Tick): InputFrame;
}

export type EnemyKind = 'drifter' | 'shield' | 'splitter' | 'sync';
export type WaveOutcome = 'running' | 'round-ended' | 'cleared' | 'failed';
export const SIM_VERSION = 3;

export const EVENT = {
  DashStarted: 1,
  EnemySliced: 2,
  SyncPrimed: 3,
  PlayerHit: 4,
  EchoSpawned: 5,
  RoundEnded: 6,
  WaveCleared: 7,
  WaveFailed: 8,
} as const;
export type EventType = (typeof EVENT)[keyof typeof EVENT];

/** Valid only during the drain callback. Copy any fields you keep. */
export interface SimEvent {
  type: EventType;
  tick: Tick;
  slot: number;
  entity: EntityId;
  kind: number;
  x: number;
  y: number;
  value: number;
}

export interface EventWriter {
  emit(
    type: EventType,
    slot: number,
    entity: EntityId,
    kind: number,
    x: number,
    y: number,
    value: number,
  ): void;
}

export interface EventReader {
  drain(visit: (e: Readonly<SimEvent>) => void): void;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type EnemyPattern =
  | { readonly kind: 'drift'; readonly velocity: Point }
  | {
      readonly kind: 'patrol';
      readonly waypoints: readonly [Point, ...Point[]];
      readonly speedPerTick: number;
    }
  | {
      readonly kind: 'orbit';
      readonly center: Point;
      readonly cosPerTick: number;
      readonly sinPerTick: number;
    };

export interface EnemySpawn {
  readonly kind: EnemyKind;
  readonly position: Point;
  readonly radius: number;
  readonly pattern: EnemyPattern;
}

export interface WaveConfig {
  readonly id: number;
  readonly seed: number;
  readonly actorSpawn: Point;
  readonly enemies: readonly EnemySpawn[];
}

export const ENTITY_KIND = {
  Actor: 1,
  Drifter: 2,
  Shield: 3,
  Splitter: 4,
  Sync: 5,
} as const;

/** Borrowed typed-array view. Values change when the world advances. */
export interface ReadonlyStore {
  readonly length: number;
  readonly [index: number]: number;
}

export interface WorldView {
  readonly highWater: number;
  entityAt(index: number): EntityId;
  readonly kind: ReadonlyStore;
  readonly actorSlot: ReadonlyStore;
  readonly x: ReadonlyStore;
  readonly y: ReadonlyStore;
  readonly previousX: ReadonlyStore;
  readonly previousY: ReadonlyStore;
  readonly radius: ReadonlyStore;
  readonly facingX: ReadonlyStore;
  readonly facingY: ReadonlyStore;
  readonly dashTicks: ReadonlyStore;
  readonly primedSlotPlusOne: ReadonlyStore;
}

export interface Simulation {
  readonly tick: Tick;
  readonly view: WorldView;
  reset(wave: WaveConfig, actorCount: number): void;
  step(sources: readonly InputSource[], events: EventWriter): void;
  hash(): string;
}

export interface WaveRunner {
  readonly round: number;
  readonly tick: Tick;
  readonly outcome: WaveOutcome;
  readonly tapes: readonly InputTape[];
  readonly view: WorldView;
  hash(): string;
  start(wave: WaveConfig): void;
  step(live: InputFrame, events: EventWriter): void;
  nextRound(events: EventWriter): void;
}

export type EasingName =
  | 'linear'
  | 'easeOutExpo'
  | 'easeOutBack'
  | 'easeInOutCubic'
  | 'easeOutQuad'
  | 'easeInOutSine'
  | 'cubic-bezier(.2,.8,.2,1)'
  | 'physical-drag'
  | 'composite';

export interface SpringParams {
  readonly stiffness: number;
  readonly damping: number;
}

export type MotionAlt =
  | {
      readonly kind: 'fade' | 'crossfade' | 'fade-to-black' | 'static-frame';
      readonly durationMs: number;
    }
  | { readonly kind: 'particle-count' | 'shake'; readonly factor: number }
  | {
      readonly kind:
        | 'none'
        | 'color-only'
        | 'short-trail'
        | 'thin-ring'
        | 'static-ring'
        | 'label-only'
        | 'color-shift'
        | 'instant'
        | 'card-only';
    };

export interface MotionSpec {
  readonly name: string;
  readonly durationMs: number;
  readonly easing: EasingName | SpringParams;
  readonly reduced: MotionAlt;
}

export interface SceneContext {
  readonly token: number;
  isCurrent(token: number): boolean;
}

export interface Scene {
  enter(ctx: SceneContext): void;
  update(realDtMs: number, alpha: number): void;
  exit(): void;
}
