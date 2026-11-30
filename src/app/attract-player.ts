import fixture from '../data/attract/three-echo-attract.json';
import { EventPool } from '../core/events/event-pool';
import { TAPE_VERSION, TapePlayer } from '../core/replay/input-tape';
import { TapeCodec } from '../core/replay/tape-codec';
import { DrifterSimulation } from '../core/sim/drifter-simulation';
import { ROUND_TICKS } from '../core/time';
import { SIM_VERSION } from '../core/types';
import type { SimEvent } from '../core/types';
import { ATTRACT_WAVE_ID, loadAttractWave } from './attract-wave';
import { FIXTURE_VERSION } from './replay-fixture';

const CLEAR_HOLD_TICKS = 90;

export class AttractPlayer {
  private readonly config = loadAttractWave(fixture.seed);
  private readonly simulation = new DrifterSimulation(this.config.tuning);
  private readonly events = new EventPool();
  private readonly sources: readonly TapePlayer[];
  private readonly clipLength: number;
  private hold = 0;

  constructor() {
    if (
      fixture.fixtureVersion !== FIXTURE_VERSION ||
      fixture.simVersion !== SIM_VERSION ||
      fixture.tapeVersion !== TAPE_VERSION ||
      fixture.waveId !== ATTRACT_WAVE_ID ||
      fixture.rounds.length !== 4 ||
      fixture.expectedOutcome !== 'cleared'
    )
      throw new RangeError(
        'data/attract/three-echo-attract.json: invalid replay metadata.',
      );
    const rounds = fixture.rounds.map(
      (encoded) => new TapePlayer(TapeCodec.decode(encoded)),
    );
    this.sources = [rounds[3]!, rounds[0]!, rounds[1]!, rounds[2]!];
    this.clipLength = fixture.ticks - ROUND_TICKS * 3;
    if (this.clipLength < 1 || this.clipLength > ROUND_TICKS)
      throw new RangeError(
        'data/attract/three-echo-attract.json: invalid clip length.',
      );
    this.reset();
  }

  get view() {
    return this.simulation.view;
  }
  get tick() {
    return this.simulation.tick;
  }
  get outcome() {
    return this.simulation.outcome;
  }
  get echoes() {
    return this.sources.length - 1;
  }

  /** Returns true on the frame where the demo returns to its start. */
  step(): boolean {
    if (this.outcome === 'running' && this.tick < this.clipLength) {
      this.events.beginTick(this.tick);
      this.simulation.step(this.sources, this.events);
      return false;
    }
    if (++this.hold < CLEAR_HOLD_TICKS) return false;
    this.reset();
    return true;
  }

  drain(visit: (event: Readonly<SimEvent>) => void): void {
    this.events.drain(visit);
  }

  private reset(): void {
    this.hold = 0;
    this.events.reset();
    this.simulation.reset(this.config.wave, this.sources.length);
  }
}
