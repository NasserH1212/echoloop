import { expect, it } from 'vitest';
import { EchoEfficiency, echoRank } from '../../src/app/echo-efficiency';

it.each([
  [0, 0, 'S'],
  [1, 2, 'S'],
  [2, 2, 'S'],
  [3, 2, 'A'],
  [4, 2, 'B'],
  [5, 5, 'S'],
] as const)('ranks %i Echoes with par %i as %s', (echoes, par, rank) => {
  expect(echoRank(echoes, par)).toBe(rank);
});

it('persists a clear, preserves the best across retries and scopes it by seed and wave', () => {
  const values = new Map<string, string>();
  const getStorage = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  });
  const scores = new EchoEfficiency(getStorage);
  expect(scores.recordClear(2026, 9, 4)).toBe(4);
  expect(scores.recordClear(2026, 9, 5)).toBe(4);
  expect(scores.recordClear(2026, 9, 1)).toBe(1);
  const restored = new EchoEfficiency(getStorage);
  expect(restored.bestFor(2026, 9)).toBe(1);
  expect(echoRank(restored.bestFor(2026, 9)!, 1)).toBe('S');
  expect(restored.bestFor(2026, 10)).toBeUndefined();
  expect(restored.bestFor(0, 9)).toBeUndefined();
});

it('tolerates malformed or blocked storage and rejects out-of-range scores', () => {
  const scores = new EchoEfficiency(() => ({
    getItem: () => '{',
    setItem: () => {
      throw new Error('Blocked');
    },
  }));
  expect(scores.bestFor(0, 1)).toBeUndefined();
  expect(scores.recordClear(0, 1, 0)).toBe(0);
  expect(scores.bestFor(0, 1)).toBe(0);
  expect(() => scores.recordClear(0, 1, 6)).toThrow(RangeError);
  expect(() => echoRank(0, -1)).toThrow(RangeError);
});
