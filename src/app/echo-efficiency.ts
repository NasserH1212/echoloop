import { WAVE_COUNT, WAVE_RULES_VERSION } from '../core/sim/wave-generator';
import { MAX_ROUNDS } from '../core/sim/wave-runner';
import { SIM_VERSION } from '../core/types';

export type Rank = 'S' | 'A' | 'B';

const STORAGE_KEY = 'echoloop.efficiency';
const SCHEMA_VERSION = 1;
const RESULTS_VERSION = `${SIM_VERSION}/${WAVE_RULES_VERSION}`;
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

function validCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < MAX_ROUNDS
  );
}

export function echoRank(echoes: number, par: number): Rank {
  if (!validCount(echoes) || !validCount(par))
    throw new RangeError('Echoes and par must both be valid Echo counts.');
  if (echoes <= par) return 'S';
  return echoes === par + 1 ? 'A' : 'B';
}

export class EchoEfficiency {
  private storage: StoragePort | undefined;
  private readonly best = new Map<string, number>();

  constructor(getStorage: () => StoragePort = () => window.localStorage) {
    try {
      this.storage = getStorage();
      const data: unknown = JSON.parse(
        this.storage.getItem(STORAGE_KEY) ?? 'null',
      );
      if (
        typeof data !== 'object' ||
        data === null ||
        !('schemaVersion' in data) ||
        data.schemaVersion !== SCHEMA_VERSION ||
        !('resultsVersion' in data) ||
        data.resultsVersion !== RESULTS_VERSION ||
        !('best' in data) ||
        typeof data.best !== 'object' ||
        data.best === null ||
        Array.isArray(data.best)
      )
        return;
      for (const [key, value] of Object.entries(data.best)) {
        const match = /^(\d+)\/(\d+)$/.exec(key);
        if (
          match &&
          Number(match[1]) <= 0xffffffff &&
          Number(match[2]) >= 1 &&
          Number(match[2]) <= WAVE_COUNT &&
          validCount(value)
        )
          this.best.set(this.key(Number(match[1]), Number(match[2])), value);
      }
    } catch {
      // Storage may be unavailable or contain invalid JSON.
    }
  }

  recordClear(seed: number, waveId: number, echoes: number): number {
    if (!validCount(echoes))
      throw new RangeError('Invalid cleared-wave Echo count.');
    const key = this.key(seed, waveId);
    const previous = this.best.get(key);
    if (previous !== undefined && previous <= echoes) return previous;
    this.best.set(key, echoes);
    try {
      this.storage?.setItem(
        STORAGE_KEY,
        JSON.stringify({
          schemaVersion: SCHEMA_VERSION,
          resultsVersion: RESULTS_VERSION,
          best: Object.fromEntries(this.best),
        }),
      );
    } catch {
      // Keep the best result in memory when a write is blocked.
    }
    return echoes;
  }

  bestFor(seed: number, waveId: number): number | undefined {
    return this.best.get(this.key(seed, waveId));
  }

  private key(seed: number, waveId: number): string {
    return `${seed >>> 0}/${waveId}`;
  }
}
