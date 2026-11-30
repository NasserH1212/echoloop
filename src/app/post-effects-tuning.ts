import data from '../data/render/tuning.json';
import { integerIn, numberIn, record } from './config-values';

function loadPostEffectsTuning(value: unknown) {
  const path = 'render/tuning.json';
  const root = record(value, path);
  integerIn(root.schemaVersion, `${path}.schemaVersion`, 1, 1);
  const bloom = record(root.bloom, `${path}.bloom`);
  const shockwave = record(root.shockwave, `${path}.shockwave`);
  const rewind = record(root.rewind, `${path}.rewind`);
  return {
    bloomStrength: numberIn(bloom.strength, `${path}.bloom.strength`, 0, 1),
    bloomThreshold: numberIn(
      bloom.threshold,
      `${path}.bloom.threshold`,
      0,
      0.9,
    ),
    bloomRadius: numberIn(
      bloom.blurRadiusPx,
      `${path}.bloom.blurRadiusPx`,
      1,
      12,
    ),
    shockBand: numberIn(shockwave.bandPx, `${path}.shockwave.bandPx`, 1, 24),
    shockGain: numberIn(shockwave.gainPx, `${path}.shockwave.gainPx`, 0, 12),
    shockLimit: numberIn(
      shockwave.maxShiftPx,
      `${path}.shockwave.maxShiftPx`,
      1,
      8,
    ),
    rewindSeparation: numberIn(
      rewind.maxSeparationPx,
      `${path}.rewind.maxSeparationPx`,
      0,
      6,
    ),
  };
}

export const POST_TUNING = loadPostEffectsTuning(data);
