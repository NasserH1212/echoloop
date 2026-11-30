import { InputRecorder, TapePlayer } from '../replay/input-tape';
import type { InputTape } from '../replay/input-tape';
import { ROUND_TICKS } from '../time';
import { ENTITY_KIND, EVENT, NULL_ENTITY } from '../types';
import type {
  EventWriter,
  InputFrame,
  InputSource,
  WaveConfig,
  WaveOutcome,
  WaveRunner,
} from '../types';
import { DrifterSimulation } from './drifter-simulation';
import type { DrifterTuning } from './drifter-simulation';

export const MAX_ROUNDS = 6;
const NO_TAPES: readonly InputTape[] = Object.freeze([]);

export class DrifterWaveRunner implements WaveRunner {
  private readonly sim: DrifterSimulation;
  private readonly recorder = new InputRecorder();
  private sources: InputSource[];
  private liveFrame: InputFrame = 0;
  private completedTapes = NO_TAPES;
  private currentOutcome: WaveOutcome = 'running';
  private wave: WaveConfig | undefined;

  constructor(tuning: DrifterTuning) {
    this.sim = new DrifterSimulation(tuning);
    this.sources = [{ frameAt: () => this.liveFrame }];
  }

  get round(): number {
    return this.sources.length;
  }

  get tick(): number {
    return this.sim.tick;
  }

  get totalTicks(): number {
    return (this.round - 1) * ROUND_TICKS + this.tick;
  }

  get outcome(): WaveOutcome {
    return this.currentOutcome;
  }

  get tapes(): readonly InputTape[] {
    return this.completedTapes;
  }

  get view() {
    return this.sim.view;
  }

  get spatialGrid() {
    return this.sim.spatialGrid;
  }

  get pips(): number {
    return this.sim.pips;
  }

  get dashReadyIn(): number {
    return this.sim.dashReadyIn;
  }

  get remainingEnemies(): number {
    return this.sim.remainingEnemies;
  }

  get skippedSpawns(): number {
    return this.sim.skippedSpawns;
  }

  hash(): string {
    return this.sim.hashRound(this.round, this.outcome);
  }

  start(wave: WaveConfig): void {
    this.sim.reset(wave, 1);
    this.wave = wave;
    this.sources.length = 1;
    this.completedTapes = NO_TAPES;
    this.recorder.reset();
    this.liveFrame = 0;
    this.currentOutcome = 'running';
  }

  step(live: InputFrame, events: EventWriter): void {
    if (!this.wave) throw new Error('Start a wave before stepping it.');
    if (this.outcome !== 'running') return;
    this.recorder.record(live);
    this.liveFrame = live;
    this.sim.step(this.sources, events);
    const outcome = this.sim.outcome;
    this.currentOutcome = outcome;
    if (outcome === 'round-ended') {
      const finalRound = this.round === MAX_ROUNDS;
      if (finalRound) this.currentOutcome = 'failed';
      events.emit(
        finalRound ? EVENT.WaveFailed : EVENT.RoundEnded,
        0,
        NULL_ENTITY,
        0,
        0,
        0,
        this.remainingEnemies,
      );
    }
  }

  nextRound(events: EventWriter): void {
    if (!this.wave || this.outcome !== 'round-ended')
      throw new Error(
        'The current round must expire before starting the next.',
      );
    const tape = this.recorder.finish();
    const slot = this.round;
    this.sim.reset(this.wave, slot + 1);
    this.sources.push(new TapePlayer(tape));
    this.completedTapes = Object.freeze([...this.completedTapes, tape]);
    this.recorder.reset();
    this.liveFrame = 0;
    this.currentOutcome = 'running';
    events.emit(
      EVENT.EchoSpawned,
      slot,
      this.view.entityAt(slot),
      ENTITY_KIND.Actor,
      this.view.x[slot]!,
      this.view.y[slot]!,
      this.round,
    );
  }

  captureTapes(): readonly InputTape[] {
    if (!this.wave) throw new Error('Start a wave before capturing input.');
    return [...this.completedTapes, this.recorder.finish()];
  }
}
