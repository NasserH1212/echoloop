import { expect, it } from 'vitest';
import { AdaptiveQuality } from '../../src/app/loop/adaptive-quality';
import { FrameStats } from '../../src/app/loop/frame-stats';
import { echoOverlapScale } from '../../src/render/entity-views';

it('requires two seconds over budget and restores only after sustained headroom', () => {
  const stats = new FrameStats();
  const quality = new AdaptiveQuality();
  const observe = (interval: number, count: number) => {
    for (let index = 0; index < count; index++) {
      stats.recordFrame(interval, 0);
      quality.observe(interval, stats);
    }
  };
  observe(20, 90);
  expect(quality.low).toBe(false);
  observe(20, 20);
  expect(quality.low).toBe(true);
  stats.reset();
  quality.resetTiming();
  observe(16, 450);
  expect(quality.low).toBe(true);
  stats.reset();
  quality.resetTiming();
  observe(14, 410);
  expect(quality.low).toBe(true);
  observe(14, 35);
  expect(quality.low).toBe(false);
});

it('enlarges an overlapping Echo without shifting its simulation center', () => {
  expect(echoOverlapScale(0, 0, 36)).toBeCloseTo(1.38);
  expect(echoOverlapScale(18, 0, 36)).toBeCloseTo(1.19);
  expect(echoOverlapScale(0, -36, 36)).toBe(1);
  expect(echoOverlapScale(60, 0, 36)).toBe(1);
});
