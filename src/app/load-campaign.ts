import { ENTITY_CAPACITY } from '../core/ecs/entity-pool';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../core/sim/arena';
import {
  ACT_COUNT,
  generateWave,
  WAVE_COUNT,
  WAVE_RULES_VERSION,
  WAVES_PER_ACT,
} from '../core/sim/wave-generator';
import type { EnemyCounts, LayoutRules } from '../core/sim/wave-generator';
import { MAX_ROUNDS } from '../core/sim/wave-runner';
import { TICK_RATE } from '../core/time';
import { SIM_VERSION } from '../core/types';
import campaignTuning from '../data/campaign/tuning.json';
import wavesJson from '../data/waves.json';
import { duration, integerIn, numberIn, record, seedAt } from './config-values';
import { loadGreybox } from './load-greybox';
import type { GreyboxConfig } from './load-greybox';

interface WaveProof {
  readonly waveId: number;
  readonly seed: number;
  readonly fixtureName: string;
  readonly echoes: number;
}

function arrayOfLength(
  value: unknown,
  path: string,
  length: number,
): unknown[] {
  if (!Array.isArray(value) || value.length !== length)
    throw new RangeError(`${path}: expected ${length} entries.`);
  return value;
}

function loadCampaignTuning(data: unknown) {
  const path = 'campaign/tuning.json';
  const file = record(data, path);
  integerIn(file.schemaVersion, `${path}.schemaVersion`, 1, 1);
  const radiusPath = `${path}.radius`;
  const radii = record(file.radius, radiusPath);
  const radiusLimit = (ARENA_HEIGHT - 1) / 2;
  const radius = {
    drifter: numberIn(radii.drifter, `${radiusPath}.drifter`, 1, radiusLimit),
    shield: numberIn(radii.shield, `${radiusPath}.shield`, 1, radiusLimit),
    splitter: numberIn(
      radii.splitter,
      `${radiusPath}.splitter`,
      1,
      radiusLimit,
    ),
    sync: numberIn(radii.sync, `${radiusPath}.sync`, 1, radiusLimit),
  };
  const splitChildRadius = numberIn(
    file.splitChildRadius,
    `${path}.splitChildRadius`,
    1,
    radiusLimit,
  );
  const layoutPath = `${path}.layout`;
  const layout = record(file.layout, layoutPath);
  const maxSpeed = ARENA_WIDTH * TICK_RATE;
  const driftMin = numberIn(
    layout.driftMinSpeedPerSecond,
    `${layoutPath}.driftMinSpeedPerSecond`,
    1,
    maxSpeed,
  );
  const orbitCos = numberIn(layout.orbitCos, `${layoutPath}.orbitCos`, -1, 1);
  const orbitSin = numberIn(layout.orbitSin, `${layoutPath}.orbitSin`, -1, 1);
  if (Math.abs(orbitCos * orbitCos + orbitSin * orbitSin - 1) > 1e-12)
    throw new RangeError(
      `${layoutPath}.orbitCos/orbitSin: expected a unit rotation.`,
    );
  const rules: LayoutRules = {
    radius,
    attemptsPerSpawn: integerIn(
      layout.attemptsPerSpawn,
      `${layoutPath}.attemptsPerSpawn`,
      1,
      256,
    ),
    minimumActorGap: numberIn(
      layout.minimumActorGap,
      `${layoutPath}.minimumActorGap`,
      0,
      ARENA_WIDTH,
    ),
    minimumEnemyGap: numberIn(
      layout.minimumEnemyGap,
      `${layoutPath}.minimumEnemyGap`,
      0,
      ARENA_WIDTH,
    ),
    maximumEnemies: integerIn(
      layout.maximumEnemies,
      `${layoutPath}.maximumEnemies`,
      1,
      ENTITY_CAPACITY - MAX_ROUNDS,
    ),
    patrolOffset: numberIn(
      layout.patrolOffset,
      `${layoutPath}.patrolOffset`,
      1,
      ARENA_HEIGHT,
    ),
    patrolSpeed:
      numberIn(
        layout.patrolSpeedPerSecond,
        `${layoutPath}.patrolSpeedPerSecond`,
        1,
        maxSpeed,
      ) / TICK_RATE,
    driftMinSpeed: driftMin / TICK_RATE,
    driftMaxSpeed:
      numberIn(
        layout.driftMaxSpeedPerSecond,
        `${layoutPath}.driftMaxSpeedPerSecond`,
        driftMin,
        maxSpeed,
      ) / TICK_RATE,
    orbitRadius: numberIn(
      layout.orbitRadius,
      `${layoutPath}.orbitRadius`,
      1,
      ARENA_HEIGHT,
    ),
    orbitCos,
    orbitSin,
  };
  return {
    rules,
    enemies: {
      largestRadius: Math.max(...Object.values(radius), splitChildRadius),
      shieldTurnBlend: numberIn(
        file.shieldTurnBlend,
        `${path}.shieldTurnBlend`,
        0,
        1,
      ),
      splitOffset: numberIn(
        file.splitOffset,
        `${path}.splitOffset`,
        1,
        ARENA_HEIGHT,
      ),
      splitChildRadius,
      splitChildSpeed:
        numberIn(
          file.splitChildSpeedPerSecond,
          `${path}.splitChildSpeedPerSecond`,
          1,
          maxSpeed,
        ) / TICK_RATE,
      splitGraceTicks: duration(file.splitGraceMs, `${path}.splitGraceMs`),
      syncWindowTicks: duration(file.syncWindowMs, `${path}.syncWindowMs`),
    },
  };
}

function readProofs(value: unknown): readonly WaveProof[] {
  const root = 'waves.json.proofs';
  if (!Array.isArray(value)) throw new TypeError(`${root}: expected an array.`);
  const keys = new Set<string>();
  return value.map((entry: unknown, index) => {
    const path = `${root}[${index}]`;
    const { waveId, seed, fixtureName, echoes } = record(entry, path);
    if (
      typeof fixtureName !== 'string' ||
      !/^[a-zA-Z0-9_-]+\.json$/.test(fixtureName)
    )
      throw new TypeError(`${path}.fixtureName: expected a fixture filename.`);
    const proof = {
      waveId: integerIn(waveId, `${path}.waveId`, 1, WAVE_COUNT),
      seed: seedAt(seed, `${path}.seed`) >>> 0,
      fixtureName,
      echoes: integerIn(echoes, `${path}.echoes`, 0, MAX_ROUNDS - 1),
    };
    const key = `${proof.waveId}/${proof.seed}`;
    if (keys.has(key))
      throw new RangeError(`${path}: duplicate wave and seed.`);
    keys.add(key);
    return proof;
  });
}

export function loadCampaign(
  data: unknown = wavesJson,
  rawTuning: unknown = campaignTuning,
) {
  const path = 'waves.json';
  const file = record(data, path);
  integerIn(file.schemaVersion, `${path}.schemaVersion`, 1, 1);
  integerIn(
    file.rulesVersion,
    `${path}.rulesVersion`,
    WAVE_RULES_VERSION,
    WAVE_RULES_VERSION,
  );
  const seed = seedAt(file.seed, `${path}.seed`);
  const { rules, enemies } = loadCampaignTuning(rawTuning);
  const greybox = loadGreybox();
  const tuning = { ...greybox.tuning, enemies };
  const counts = arrayOfLength(file.acts, `${path}.acts`, ACT_COUNT).flatMap(
    (act, index) =>
      arrayOfLength(act, `${path}.acts[${index}]`, WAVES_PER_ACT).map(
        (entry, wave): EnemyCounts => {
          const prefix = `${path}.acts[${index}][${wave}]`;
          const config = record(entry, prefix);
          return {
            drifter: integerIn(
              config.drifter,
              `${prefix}.drifter`,
              0,
              rules.maximumEnemies,
            ),
            shield: integerIn(
              config.shield,
              `${prefix}.shield`,
              0,
              rules.maximumEnemies,
            ),
            splitter: integerIn(
              config.splitter,
              `${prefix}.splitter`,
              0,
              rules.maximumEnemies,
            ),
            sync: integerIn(
              config.sync,
              `${prefix}.sync`,
              0,
              rules.maximumEnemies,
            ),
          };
        },
      ),
  );
  const proofs = readProofs(file.proofs);
  const actorSpawn = greybox.wave.actorSpawn;
  return {
    seed,
    waveCount: counts.length,
    proofs,
    configFor(waveId: number, layoutSeed = seed): GreyboxConfig {
      const waveCounts = counts[waveId - 1];
      if (!waveCounts) throw new RangeError(`${path}: invalid wave ${waveId}.`);
      return {
        tuning,
        wave: generateWave(
          waveId,
          layoutSeed,
          actorSpawn,
          waveCounts,
          rules,
          tuning,
        ),
        simVersion: SIM_VERSION,
      };
    },
    parFor(waveId: number, layoutSeed: number): number | undefined {
      return proofs.find(
        (proof) => proof.waveId === waveId && proof.seed === layoutSeed >>> 0,
      )?.echoes;
    },
  };
}
