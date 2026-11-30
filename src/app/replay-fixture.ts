import { TAPE_VERSION } from '../core/replay/input-tape';
import { TapeCodec } from '../core/replay/tape-codec';
import type { DrifterWaveRunner } from '../core/sim/wave-runner';
import { SIM_VERSION } from '../core/types';
import type { WaveConfig, WaveOutcome } from '../core/types';

export const FIXTURE_VERSION = 1;

export interface ReplayFixture {
  readonly fixtureVersion: number;
  readonly simVersion: number;
  readonly tapeVersion: number;
  readonly name: string;
  readonly waveId: number;
  readonly seed: number;
  readonly rounds: readonly string[];
  readonly ticks: number;
  readonly expectedOutcome: WaveOutcome;
  readonly expectedHash: string | null;
}

export function buildReplayFixture(
  wave: WaveConfig,
  runner: DrifterWaveRunner,
  simVersion = SIM_VERSION,
): ReplayFixture {
  return {
    fixtureVersion: FIXTURE_VERSION,
    simVersion,
    tapeVersion: TAPE_VERSION,
    name: `wave-${wave.id}-round-${runner.round}`,
    waveId: wave.id,
    seed: wave.seed,
    rounds: runner.captureTapes().map(TapeCodec.encode),
    ticks: runner.totalTicks,
    expectedOutcome: runner.outcome,
    expectedHash: null,
  };
}
