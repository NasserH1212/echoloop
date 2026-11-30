import { expect, it } from 'vitest';
import { FrameStats } from '../../src/app/loop/frame-stats';
import { RewindHistory } from '../../src/app/rewind-history';
import { World } from '../../src/core/ecs/world';
import { NULL_ENTITY } from '../../src/core/types';

it('measures nearest-rank p50 and p95 from the 120 most recent frame intervals', () => {
  const stats = new FrameStats();
  stats.recordFrame(0, 0.3);
  expect(stats.snapshot().p50).toBeUndefined();
  for (let i = 0; i < 12; i++) stats.recordFrame(100, 0.2);
  for (let i = 0; i < 114; i++) stats.recordFrame(7, 0.3);
  for (let i = 0; i < 6; i++) stats.recordFrame(18, 0.4);
  stats.recordStep(0.1);
  expect(stats.snapshot()).toEqual({
    p50: 7,
    p95: 7,
    stepMs: 0.1,
    renderMs: 0.4,
  });
  stats.recordFrame(19, 0.5);
  expect(stats.snapshot().p95).toBe(18);
  stats.reset();
  expect(stats.snapshot()).toEqual({
    p50: undefined,
    p95: undefined,
    stepMs: 0,
    renderMs: 0,
  });
});

it('blends rewind positions between samples and keeps killed entities discrete', () => {
  const world = new World();
  world.create();
  const enemy = world.create();
  world.stores.x[0] = 100;
  world.stores.x[1] = 300;
  const history = new RewindHistory(2);
  history.start(world.view);
  world.stores.x[0] = 128;
  world.destroy(enemy);
  history.record(world.view);
  const presentation = history.scrub(0.25);
  expect(presentation.x[0]).toBe(121);
  expect(presentation.entityAt(1)).toBe(NULL_ENTITY);
  expect(history.scrub(0.75)).toBe(presentation);
  expect(presentation.x[0]).toBe(107);
  expect(presentation.entityAt(1)).toBe(enemy);
  expect(presentation.x[1]).toBe(300);
  expect(world.stores.x[0]).toBe(128);
  expect(world.view.entityAt(1)).toBe(NULL_ENTITY);
});
