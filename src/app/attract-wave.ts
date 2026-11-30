import layout from '../data/attract-wave.json';
import showcase from '../data/showcase-wave.json';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../core/sim/arena';
import { SIM_VERSION } from '../core/types';
import type { EnemySpawn, Point } from '../core/types';
import { integerIn, numberIn, record } from './config-values';
import { loadCampaign } from './load-campaign';
import type { GreyboxConfig } from './load-greybox';

export const ATTRACT_WAVE_ID = 65536;
export const SHOWCASE_WAVE_ID = 65537;

function position(
  data: Record<string, unknown>,
  path: string,
  radius: number,
): Point {
  return {
    x: numberIn(data.x, `${path}.x`, radius, ARENA_WIDTH - radius),
    y: numberIn(data.y, `${path}.y`, radius, ARENA_HEIGHT - radius),
  };
}

export function loadAttractWave(seed: number): GreyboxConfig {
  return loadAuthoredWave(
    seed,
    ATTRACT_WAVE_ID,
    'attract-wave.json',
    layout,
    3,
  );
}

export function loadShowcaseWave(seed: number): GreyboxConfig {
  return loadAuthoredWave(
    seed,
    SHOWCASE_WAVE_ID,
    'showcase-wave.json',
    showcase,
    5,
  );
}

function loadAuthoredWave(
  seed: number,
  id: number,
  path: string,
  source: unknown,
  count: number,
): GreyboxConfig {
  const data = record(source, path);
  integerIn(data.schemaVersion, `${path}.schemaVersion`, 1, 1);
  const tuning = loadCampaign().configFor(1).tuning;
  const actorSpawnPath = `${path}.actorSpawn`;
  const actorSpawn = position(
    record(data.actorSpawn, actorSpawnPath),
    actorSpawnPath,
    tuning.actorRadius,
  );
  if (!Array.isArray(data.enemies) || data.enemies.length !== count)
    throw new TypeError(`${path}.enemies: expected ${count} enemies.`);
  const enemies = data.enemies.map((value: unknown, index): EnemySpawn => {
    const entry = `${path}.enemies[${index}]`;
    const enemy = record(value, entry);
    if (enemy.kind !== 'drifter' && enemy.kind !== 'sync')
      throw new TypeError(`${entry}.kind: expected drifter or sync.`);
    const radius = numberIn(
      enemy.radius,
      `${entry}.radius`,
      1,
      ARENA_HEIGHT / 2 - 1,
    );
    return {
      kind: enemy.kind,
      position: position(enemy, entry, radius),
      radius,
      pattern: { kind: 'drift', velocity: { x: 0, y: 0 } },
    };
  });
  return {
    tuning,
    simVersion: SIM_VERSION,
    wave: { id, seed, actorSpawn, enemies },
  };
}
