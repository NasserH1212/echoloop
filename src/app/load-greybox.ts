import { ENTITY_CAPACITY } from '../core/ecs/entity-pool';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../core/sim/arena';
import type { DrifterTuning } from '../core/sim/drifter-simulation';
import { TICK_RATE } from '../core/time';
import type { Point, WaveConfig } from '../core/types';
import rawTuning from '../data/tuning.json';
import { duration, integerIn, numberIn, record, seedAt } from './config-values';

export const GREYBOX_SIM_VERSION = 2;

export interface GreyboxConfig {
  readonly tuning: DrifterTuning;
  readonly wave: WaveConfig;
  readonly simVersion?: number;
}

function point(value: unknown, path: string, radius: number): Point {
  const { x, y } = record(value, path);
  return {
    x: numberIn(x, `${path}.x`, radius, ARENA_WIDTH - radius),
    y: numberIn(y, `${path}.y`, radius, ARENA_HEIGHT - radius),
  };
}

export function loadGreybox(value: unknown = rawTuning): GreyboxConfig {
  const root = 'tuning.json';
  const file = record(value, root);
  integerIn(file.schemaVersion, `${root}.schemaVersion`, 1, 1);
  const actorPath = `${root}.actor`;
  const dashPath = `${root}.dash`;
  const drifterPath = `${root}.drifter`;
  const wavePath = `${root}.greybox`;
  const actor = record(file.actor, actorPath);
  const dash = record(file.dash, dashPath);
  const drifter = record(file.drifter, drifterPath);
  const greybox = record(file.greybox, wavePath);
  const arenaRadius = (ARENA_HEIGHT - 1) / 2;
  const maxVelocity = ARENA_WIDTH * TICK_RATE;
  const tuning: DrifterTuning = {
    actorRadius: numberIn(actor.radius, `${actorPath}.radius`, 1, arenaRadius),
    movePerTick:
      numberIn(
        actor.movePerSecond,
        `${actorPath}.movePerSecond`,
        1,
        maxVelocity,
      ) / TICK_RATE,
    pips: integerIn(actor.pips, `${actorPath}.pips`, 1, 10),
    hitInvulnTicks: duration(actor.hitInvulnMs, `${actorPath}.hitInvulnMs`),
    dashPerTick:
      numberIn(
        dash.speedPerSecond,
        `${dashPath}.speedPerSecond`,
        1,
        maxVelocity,
      ) / TICK_RATE,
    dashTicks: duration(dash.durationMs, `${dashPath}.durationMs`),
    cooldownTicks: duration(dash.cooldownMs, `${dashPath}.cooldownMs`),
  };
  const radius = numberIn(
    drifter.radius,
    `${drifterPath}.radius`,
    1,
    arenaRadius,
  );
  const drifters: unknown = greybox.drifters;
  if (
    !Array.isArray(drifters) ||
    drifters.length < 1 ||
    drifters.length >= ENTITY_CAPACITY
  )
    throw new RangeError(
      `${wavePath}.drifters: expected 1–${ENTITY_CAPACITY - 1} entries.`,
    );
  const wave: WaveConfig = {
    id: integerIn(greybox.waveId, `${wavePath}.waveId`, 1, 0xffffffff),
    seed: seedAt(greybox.seed, `${wavePath}.seed`),
    actorSpawn: point(
      greybox.actorSpawn,
      `${wavePath}.actorSpawn`,
      tuning.actorRadius,
    ),
    enemies: drifters.map((entry: unknown, index) => {
      const path = `${wavePath}.drifters[${index}]`;
      const spawn = record(entry, path);
      return {
        kind: 'drifter',
        position: point(spawn, path, radius),
        radius,
        pattern: {
          kind: 'drift',
          velocity: {
            x:
              numberIn(spawn.vx, `${path}.vx`, -maxVelocity, maxVelocity) /
              TICK_RATE,
            y:
              numberIn(spawn.vy, `${path}.vy`, -maxVelocity, maxVelocity) /
              TICK_RATE,
          },
        },
      };
    }),
  };
  return { tuning, wave, simVersion: GREYBOX_SIM_VERSION };
}
