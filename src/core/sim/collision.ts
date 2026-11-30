import { cross, dot, lengthSq } from '../math/vector';

/** AABB of the swept capsule against the circle, then the exact distance test. */
export function sweptCircleHits(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  actorRadius: number,
  enemyX: number,
  enemyY: number,
  enemyRadius: number,
): boolean {
  const reach = actorRadius + enemyRadius;
  if (
    enemyX < Math.min(startX, endX) - reach ||
    enemyX > Math.max(startX, endX) + reach ||
    enemyY < Math.min(startY, endY) - reach ||
    enemyY > Math.max(startY, endY) + reach
  )
    return false;

  const dx = endX - startX;
  const dy = endY - startY;
  const x = enemyX - startX;
  const y = enemyY - startY;
  const reachSq = reach * reach;
  const along = dot(x, y, dx, dy);
  if (along <= 0) return lengthSq(x, y) <= reachSq;
  const segmentSq = lengthSq(dx, dy);
  if (along >= segmentSq) return lengthSq(x - dx, y - dy) <= reachSq;
  const area = cross(dx, dy, x, y);
  return area * area <= reachSq * segmentSq;
}
