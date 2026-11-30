import { WAVE_COUNT } from '../core/sim/wave-generator';

export function launchOptions(query: URLSearchParams, defaultSeed: number) {
  const capture = query.get('capture') === '1';
  const rawSeed = query.get('seed') ?? '';
  const seed = /^-?\d+$/.test(rawSeed) ? Number(rawSeed) : NaN;
  const rawWave = query.get('wave') ?? '';
  const wave = /^\d+$/.test(rawWave) ? Number(rawWave) : NaN;
  return {
    capture,
    debug: !capture && query.get('debug') === '1',
    seed:
      !capture &&
      Number.isInteger(seed) &&
      seed >= -2147483648 &&
      seed <= 0xffffffff
        ? seed
        : defaultSeed,
    wave: Number.isInteger(wave) && wave >= 1 && wave <= WAVE_COUNT ? wave : 1,
  };
}
