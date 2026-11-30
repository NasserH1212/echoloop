import { expect, it } from 'vitest';
import { ROUND_TICKS, TICK_RATE } from '../../src/app/greybox-session';
import {
  isTimerUrgent,
  sampleTimerPath,
  timerInkOpacity,
} from '../../src/ui/round-timer';

it('depletes the rectangular perimeter by distance and resets to a full ring', () => {
  const spans = new Float64Array(5);
  sampleTimerPath(ROUND_TICKS, spans);
  expect([...spans]).toEqual([1, 1, 1, 1, 1]);
  sampleTimerPath(ROUND_TICKS / 2, spans);
  expect([...spans]).toEqual([1, 1, 0.5, 0, 0]);
  sampleTimerPath(0, spans);
  expect([...spans]).toEqual([0, 0, 0, 0, 0]);
  sampleTimerPath(ROUND_TICKS, spans);
  expect([...spans]).toEqual([1, 1, 1, 1, 1]);
});

it('keeps the rail clamped between empty and full', () => {
  const spans = new Float64Array(5);
  sampleTimerPath(-1, spans);
  expect([...spans]).toEqual([0, 0, 0, 0, 0]);
  sampleTimerPath(ROUND_TICKS + 1, spans);
  expect([...spans]).toEqual([1, 1, 1, 1, 1]);
});

it('pulses only in Full during the final three seconds and repeats every 400 ms', () => {
  const start = 3 * TICK_RATE;
  expect(isTimerUrgent(start + 1)).toBe(false);
  expect(isTimerUrgent(start)).toBe(true);
  expect(timerInkOpacity(start + 1, 'full')).toBe(1);
  expect(timerInkOpacity(start, 'full')).toBe(0.72);
  expect(timerInkOpacity(start - 12, 'full')).toBe(1);
  expect(timerInkOpacity(start - 24, 'full')).toBe(0.72);
  for (const level of ['reduced', 'minimal'] as const) {
    expect(timerInkOpacity(start, level)).toBe(1);
    expect(timerInkOpacity(1, level)).toBe(1);
  }
});
