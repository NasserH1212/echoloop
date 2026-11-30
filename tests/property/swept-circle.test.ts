import fc from 'fast-check';
import { expect, it } from 'vitest';
import { sweptCircleHits } from '../../src/core/sim/collision';

it('includes tangencies at the middle and ends of the sweep and rejects near misses', () => {
  expect(sweptCircleHits(0, 0, 1000, 0, 10, 500, 20, 10)).toBe(true);
  expect(sweptCircleHits(0, 0, 1000, 0, 10, 500, 20.001, 10)).toBe(false);
  expect(sweptCircleHits(0, 0, 1000, 0, 10, 1020, 0, 10)).toBe(true);
  expect(sweptCircleHits(0, 0, 1000, 0, 10, 1018, 18, 10)).toBe(false);
  expect(sweptCircleHits(0, 0, 0, 0, 10, -12, -16, 10)).toBe(true);
  expect(sweptCircleHits(0, 0, 300, 400, 10, 134, 212, 10)).toBe(true);
});

it('matches an independent integer capsule test, including whole-arena steps', () => {
  const position = fc.integer({ min: 0, max: 1600 });
  const radius = fc.integer({ min: 1, max: 250 });
  fc.assert(
    fc.property(
      position,
      position,
      position,
      position,
      radius,
      position,
      position,
      radius,
      (ax, ay, bx, by, ar, cx, cy, cr) => {
        const dx = BigInt(bx - ax);
        const dy = BigInt(by - ay);
        const u = BigInt(cx - ax);
        const v = BigInt(cy - ay);
        const denominator = dx === 0n && dy === 0n ? 1n : dx ** 2n + dy ** 2n;
        const projection = dx * u + dy * v;
        const nearest =
          projection < 0n
            ? 0n
            : projection > denominator
              ? denominator
              : projection;
        const x = u * denominator - nearest * dx;
        const y = v * denominator - nearest * dy;
        const hit = x ** 2n + y ** 2n <= (BigInt(ar + cr) * denominator) ** 2n;
        expect(sweptCircleHits(ax, ay, bx, by, ar, cx, cy, cr)).toBe(hit);
      },
    ),
    { numRuns: 2000 },
  );
});
