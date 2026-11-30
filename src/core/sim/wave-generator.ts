import { DIR_X, DIR_Y, length, lengthSq } from '../math/vector';
import { createRng } from '../rng/sfc32';
import type { Rng } from '../rng/sfc32';
import { ROUND_TICKS } from '../time';
import type {
  EnemyKind,
  EnemyPattern,
  EnemySpawn,
  Point,
  WaveConfig,
} from '../types';
import { ARENA_HEIGHT, ARENA_WIDTH } from './arena';
import { MAX_ROUNDS } from './wave-runner';
import type { DrifterTuning } from './drifter-simulation';

export const ACT_COUNT = 3;
export const WAVES_PER_ACT = 4;
export const WAVE_COUNT = ACT_COUNT * WAVES_PER_ACT;
export const WAVE_RULES_VERSION = 1;
export const ENEMY_KINDS = ['drifter', 'shield', 'splitter', 'sync'] as const;
const FIRST_WAVE = { drifter: 1, shield: 4, splitter: 7, sync: 9 };
const DIRECTIONS = [1, 2, 4, 5, 6, 8, 9, 10] as const;

export interface LayoutRules {
  readonly radius: Readonly<Record<EnemyKind, number>>;
  readonly attemptsPerSpawn: number;
  readonly minimumActorGap: number;
  readonly minimumEnemyGap: number;
  readonly maximumEnemies: number;
  readonly patrolOffset: number;
  readonly patrolSpeed: number;
  readonly driftMinSpeed: number;
  readonly driftMaxSpeed: number;
  readonly orbitRadius: number;
  readonly orbitCos: number;
  readonly orbitSin: number;
}

export type EnemyCounts = Readonly<Record<EnemyKind, number>>;

export function generateWave(
  id: number,
  seed: number,
  actorSpawn: Point,
  counts: EnemyCounts,
  rules: LayoutRules,
  tuning: DrifterTuning,
): WaveConfig {
  if (!Number.isInteger(id) || id < 1 || id > WAVE_COUNT)
    throw new RangeError(`waves.json: invalid wave ${id}.`);
  for (const kind of ENEMY_KINDS) {
    const count = counts[kind];
    if (
      !Number.isInteger(count) ||
      count < 0 ||
      (count > 0 && id < FIRST_WAVE[kind])
    )
      throw new RangeError(
        `waves.json: wave ${id} has an invalid ${kind} count.`,
      );
  }
  const initialCount =
    counts.drifter + counts.shield + counts.splitter + counts.sync;
  if (!initialCount || initialCount + counts.splitter > rules.maximumEnemies)
    throw new RangeError(
      `waves.json: wave ${id} exceeds the enemy count bounds.`,
    );
  // Budget one distinct Echo per Sync and a live actor on the last round.
  if (counts.sync > MAX_ROUNDS - 1)
    throw new RangeError(
      `waves.json: wave ${id} exceeds the Sync round budget.`,
    );

  // Each wave ID deterministically selects a layout stream from the campaign seed.
  const seedCheck = createRng(seed);
  let waveSeed = seedCheck.nextU32();
  for (let index = 1; index < id; index++) waveSeed = seedCheck.nextU32();
  const rng = createRng(waveSeed);
  const enemies: EnemySpawn[] = [];
  const dashCycle = tuning.dashTicks + tuning.cooldownTicks;
  let estimatedTicks = 0;
  for (const kind of ENEMY_KINDS) {
    for (let index = 0; index < counts[kind]; index++) {
      const spawn = placeEnemy(
        rng,
        kind,
        id,
        index,
        rules,
        tuning,
        actorSpawn,
        enemies,
      );
      const { position, pattern } = spawn;
      const patternReach =
        pattern.kind === 'orbit'
          ? 2 * rules.orbitRadius
          : pattern.kind === 'patrol'
            ? 2 * rules.patrolOffset
            : 0;
      const routeLength =
        length(position.x - actorSpawn.x, position.y - actorSpawn.y) +
        patternReach;
      const approach = Math.ceil(routeLength / tuning.movePerTick);
      const visits = kind === 'splitter' ? 3 : kind === 'sync' ? 2 : 1;
      const wait = kind === 'splitter' ? tuning.enemies!.splitGraceTicks : 0;
      if (approach + dashCycle + wait >= ROUND_TICKS)
        throw new RangeError(
          `waves.json: wave ${id} exceeds the per-target timing budget.`,
        );
      estimatedTicks += visits * (approach + dashCycle) + wait;
      enemies.push(spawn);
    }
  }
  if (estimatedTicks > ROUND_TICKS * MAX_ROUNDS)
    throw new RangeError(
      `waves.json: wave ${id} exceeds the wave timing budget.`,
    );
  return { id, seed, actorSpawn, enemies };
}

function placeEnemy(
  rng: Rng,
  kind: EnemyKind,
  waveId: number,
  ordinal: number,
  rules: LayoutRules,
  tuning: DrifterTuning,
  actorSpawn: Point,
  enemies: readonly EnemySpawn[],
): EnemySpawn {
  const radius = rules.radius[kind];
  // Keep the first act simple. Later acts introduce waypoint loops and orbits.
  const hasOrbit = waveId > 8 && ordinal % 3 === 2;
  const hasPatrol = !hasOrbit && waveId > 4 && ordinal % 2 === 1;
  const margin = Math.ceil(
    radius +
      (hasOrbit ? rules.orbitRadius : hasPatrol ? rules.patrolOffset : 0),
  );
  const width = ARENA_WIDTH - 2 * margin + 1;
  const height = ARENA_HEIGHT - 2 * margin + 1;
  const orbitSpeed =
    rules.orbitRadius * length(rules.orbitCos - 1, rules.orbitSin);
  if (
    width < 1 ||
    height < 1 ||
    (hasOrbit && orbitSpeed >= tuning.movePerTick) ||
    (hasPatrol && rules.patrolSpeed >= tuning.movePerTick) ||
    (!hasOrbit && !hasPatrol && rules.driftMaxSpeed >= tuning.movePerTick)
  )
    throw new RangeError(
      `waves.json: wave ${waveId} has an unreachable ${kind} pattern.`,
    );

  for (let attempt = 0; attempt < rules.attemptsPerSpawn; attempt++) {
    const x = margin + rng.nextInt(width);
    const y = margin + rng.nextInt(height);
    const position = hasOrbit ? { x: x + rules.orbitRadius, y } : { x, y };
    const safe = tuning.actorRadius + radius + rules.minimumActorGap;
    if (
      lengthSq(position.x - actorSpawn.x, position.y - actorSpawn.y) <
      safe * safe
    )
      continue;
    if (
      enemies.some((enemy) => {
        const spacing = radius + enemy.radius + rules.minimumEnemyGap;
        return (
          lengthSq(
            position.x - enemy.position.x,
            position.y - enemy.position.y,
          ) <
          spacing * spacing
        );
      })
    )
      continue;

    let pattern: EnemyPattern;
    if (hasOrbit) {
      pattern = {
        kind: 'orbit',
        center: { x, y },
        cosPerTick: rules.orbitCos,
        sinPerTick: rules.orbitSin,
      };
    } else if (hasPatrol) {
      const reach = rules.patrolOffset;
      pattern = {
        kind: 'patrol',
        waypoints: [
          { x: x + reach, y },
          { x, y: y + reach },
          { x: x - reach, y },
        ],
        speedPerTick: rules.patrolSpeed,
      };
    } else {
      const direction = DIRECTIONS[rng.nextInt(DIRECTIONS.length)]!;
      const speed =
        rules.driftMinSpeed +
        rng.nextFloat() * (rules.driftMaxSpeed - rules.driftMinSpeed);
      pattern = {
        kind: 'drift',
        velocity: {
          x: DIR_X[direction]! * speed,
          y: DIR_Y[direction]! * speed,
        },
      };
    }
    return { kind, position, radius, pattern };
  }
  throw new RangeError(
    `waves.json: wave ${waveId} exhausted its ${kind} placement budget.`,
  );
}
