import { length } from '../math/vector';
import type { EnemySpawn } from '../types';
import type { World } from '../ecs/world';

type Stores = World['stores'];
const ORBIT_CORRECTION_INTERVAL = 60;

export function movePattern(
  stores: Stores,
  index: number,
  spawn: EnemySpawn,
  tick: number,
): void {
  const { pattern } = spawn;
  const { x, y, waypointIndex } = stores;
  if (pattern.kind === 'patrol') {
    const next = waypointIndex[index]!;
    const target = pattern.waypoints[next]!;
    const dx = target.x - x[index]!;
    const dy = target.y - y[index]!;
    const distance = length(dx, dy);
    if (distance <= pattern.speedPerTick) {
      x[index] = target.x;
      y[index] = target.y;
      waypointIndex[index] = (next + 1) % pattern.waypoints.length;
    } else {
      const scale = pattern.speedPerTick / distance;
      x[index] = x[index]! + dx * scale;
      y[index] = y[index]! + dy * scale;
    }
  } else if (pattern.kind === 'orbit') {
    const { center, cosPerTick, sinPerTick } = pattern;
    const dx = x[index]! - center.x;
    const dy = y[index]! - center.y;
    let rx = dx * cosPerTick - dy * sinPerTick;
    let ry = dx * sinPerTick + dy * cosPerTick;
    if ((tick + 1) % ORBIT_CORRECTION_INTERVAL === 0) {
      const radius = length(
        spawn.position.x - center.x,
        spawn.position.y - center.y,
      );
      const scale = radius === 0 ? 0 : radius / length(rx, ry);
      rx *= scale;
      ry *= scale;
    }
    x[index] = center.x + rx;
    y[index] = center.y + ry;
  }
}

export function facePlayer(stores: Stores, index: number, blend: number): void {
  const { x, y, facingX, facingY } = stores;
  const dx = x[0]! - x[index]!;
  const dy = y[0]! - y[index]!;
  const distance = length(dx, dy);
  if (distance === 0) return;
  const fx = facingX[index]! * (1 - blend) + (dx / distance) * blend;
  const fy = facingY[index]! * (1 - blend) + (dy / distance) * blend;
  const magnitude = length(fx, fy);
  if (magnitude === 0) return;
  facingX[index] = fx / magnitude;
  facingY[index] = fy / magnitude;
}
