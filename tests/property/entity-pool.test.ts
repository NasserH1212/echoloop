import fc from 'fast-check';
import { expect, it } from 'vitest';
import { EntityPool } from '../../src/core/ecs/entity-pool';

it('matches a reference allocator through mixed allocation, release and reset sequences', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.oneof(fc.constant('create'), fc.constant('reset'), fc.nat(40)),
        {
          maxLength: 300,
        },
      ),
      (operations) => {
        const pool = new EntityPool();
        const generations: number[] = [];
        const recycled: number[] = [];
        const active = new Map<number, number>();
        let next = 0;
        for (const operation of operations) {
          if (operation === 'reset') {
            pool.reset();
            generations.length = 0;
            recycled.length = 0;
            active.clear();
            next = 0;
          } else if (operation === 'create') {
            const index = recycled.pop() ?? next++;
            const generation = (generations[index] ?? 0) + 1;
            generations[index] = generation;
            const handle = generation * 4096 + index;
            expect(pool.create()).toBe(handle);
            active.set(index, handle);
          } else {
            const handle = active.get(operation) ?? 0;
            expect(pool.destroy(handle)).toBe(handle !== 0);
            if (handle !== 0) {
              active.delete(operation);
              recycled.push(operation);
              expect(pool.indexOf(handle)).toBe(-1);
            }
          }
          expect(pool.highWater).toBe(next);
          for (let index = 0; index < next; index++)
            expect(pool.entityAt(index)).toBe(active.get(index) ?? 0);
        }
      },
    ),
    { numRuns: 150 },
  );
});
