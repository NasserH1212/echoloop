import { ENTITY_CAPACITY } from '../core/ecs/entity-pool';
import { EventPool } from '../core/events/event-pool';
import { DrifterWaveRunner, MAX_ROUNDS } from '../core/sim/wave-runner';
import { ROUND_TICKS } from '../core/time';
import type { InputFrame, SimEvent } from '../core/types';
import { loadGreybox } from './load-greybox';
import type { GreyboxConfig } from './load-greybox';
import { buildReplayFixture } from './replay-fixture';
import { REWIND_SAMPLE_INTERVAL, RewindHistory } from './rewind-history';
import { easeInOutSine, progress, rewindDuration } from './motion-registry';
import type { MotionLevel } from './reduced-motion-policy';

export { ARENA_HEIGHT, ARENA_WIDTH } from '../core/sim/arena';
export { MAX_ROUNDS } from '../core/sim/wave-runner';
export type { SpatialGridView } from '../core/spatial/spatial-hash';
export { ROUND_TICKS, TICK_RATE } from '../core/time';
export { ENTITY_KIND, EVENT, NULL_ENTITY } from '../core/types';
export type { SimEvent, WorldView } from '../core/types';

type Phase = 'title' | 'run' | 'pause' | 'rewind' | 'results';

const TRANSITIONS = {
  title: ['run'],
  run: ['pause', 'rewind', 'results'],
  pause: ['run'],
  rewind: ['run'],
  results: ['run'],
} as const satisfies Record<Phase, readonly Phase[]>;

export class GreyboxSession {
  private readonly config: GreyboxConfig;
  private readonly runner: DrifterWaveRunner;
  private readonly history: RewindHistory;
  private readonly events = new EventPool();
  private motionLevel: MotionLevel;
  private currentPhase: Phase = 'title';
  private rewindElapsedMs = 0;

  constructor(config = loadGreybox(), motionLevel: MotionLevel = 'full') {
    this.config = config;
    this.runner = new DrifterWaveRunner(config.tuning);
    this.motionLevel = motionLevel;
    const splitters = config.wave.enemies.filter(
      (enemy) => enemy.kind === 'splitter',
    ).length;
    this.history = new RewindHistory(
      Math.min(
        ENTITY_CAPACITY,
        config.wave.enemies.length + splitters + MAX_ROUNDS,
      ),
    );
  }

  get phase(): Phase {
    return this.currentPhase;
  }

  get view() {
    return this.runner.view;
  }

  get displayView() {
    if (this.phase !== 'rewind' || this.motionLevel !== 'full')
      return this.view;
    return this.history.scrub(easeInOutSine(this.rewindProgress));
  }

  get spatialGrid() {
    if (this.phase === 'title' || this.phase === 'rewind') return undefined;
    return this.runner.spatialGrid;
  }

  get rewindFade(): number {
    return this.motionLevel !== 'full' ? this.rewindProgress : 0;
  }

  get rewindProgress(): number {
    return this.phase === 'rewind'
      ? progress(this.rewindElapsedMs, rewindDuration(this.motionLevel))
      : 0;
  }

  get round(): number {
    return this.runner.round;
  }

  get echoes(): number {
    return this.runner.tapes.length;
  }

  get tick(): number {
    return this.runner.tick;
  }

  get skippedSpawns(): number {
    return this.runner.skippedSpawns;
  }

  get droppedEvents(): number {
    return this.events.dropped;
  }

  setMotionLevel(level: MotionLevel): void {
    if (level === this.motionLevel) return;
    this.rewindElapsedMs =
      progress(this.rewindElapsedMs, rewindDuration(this.motionLevel)) *
      rewindDuration(level);
    this.motionLevel = level;
  }

  drainEvents(visit: (event: Readonly<SimEvent>) => void): void {
    this.events.drain(visit);
  }

  get remainingEnemies(): number {
    return this.runner.remainingEnemies;
  }

  get pips(): number {
    return this.runner.pips;
  }

  get maxPips(): number {
    return this.config.tuning.pips;
  }

  get dashReadyIn(): number {
    return this.runner.dashReadyIn;
  }

  get remainingTicks(): number {
    return ROUND_TICKS - this.runner.tick;
  }

  get outcome() {
    return this.runner.outcome;
  }

  hash(): string {
    return this.runner.hash();
  }

  exportFixture() {
    return buildReplayFixture(
      this.config.wave,
      this.runner,
      this.config.simVersion,
    );
  }

  play(): void {
    if (this.phase === 'title' || this.phase === 'results') {
      this.runner.start(this.config.wave);
      this.events.reset();
      this.history.start(this.view);
      this.transition('run');
    }
  }

  pause(): void {
    if (this.phase === 'run') this.transition('pause');
  }

  resume(): void {
    if (this.phase === 'pause') this.transition('run');
  }

  step(frame: InputFrame): void {
    if (this.phase !== 'run') return;
    this.events.beginTick(this.runner.tick);
    this.runner.step(frame, this.events);
    if (this.runner.tick % REWIND_SAMPLE_INTERVAL === 0)
      this.history.record(this.view);
    if (this.outcome === 'round-ended') {
      this.rewindElapsedMs = 0;
      this.transition('rewind');
    } else if (this.outcome !== 'running') {
      this.transition('results');
    }
  }

  advanceRewind(realDtMs: number): void {
    if (this.phase !== 'rewind') return;
    const duration = rewindDuration(this.motionLevel);
    this.rewindElapsedMs = Math.min(duration, this.rewindElapsedMs + realDtMs);
    if (this.rewindElapsedMs < duration) return;

    this.events.reset();
    this.runner.nextRound(this.events);
    this.history.start(this.view);
    this.transition('run');
  }

  private transition(next: Phase): void {
    const legal: readonly Phase[] = TRANSITIONS[this.phase];
    if (legal.includes(next)) {
      this.currentPhase = next;
    } else {
      const message = `Invalid scene transition ${this.phase} → ${next}.`;
      if (import.meta.env.DEV) throw new Error(message);
      console.error(message);
    }
  }
}
