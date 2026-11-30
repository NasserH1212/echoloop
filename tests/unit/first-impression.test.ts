import { expect, it, vi } from 'vitest';
import { AttractPlayer } from '../../src/app/attract-player';
import {
  DEFAULT_SETTINGS,
  readGameSettings,
  writeGameSettings,
} from '../../src/app/game-settings';
import { DEFAULT_BINDINGS, remap } from '../../src/app/key-bindings';
import { launchOptions } from '../../src/app/launch-options';
import { SceneHost } from '../../src/app/scene-host';
import { EVENT } from '../../src/core/types';
import type { Scene, SceneContext } from '../../src/core/types';

it('invalidates scene tokens before exit and avoids duplicate activation', () => {
  let boot: SceneContext | undefined;
  const enter = vi.fn();
  const noOp: Scene = { enter: () => {}, exit: () => {}, update: () => {} };
  const host = new SceneHost({
    boot: {
      ...noOp,
      enter: (ctx) => {
        boot = ctx;
      },
      exit: () => expect(boot!.isCurrent(boot!.token)).toBe(false),
    },
    title: { ...noOp, enter },
    run: noOp,
    pause: noOp,
    rewind: noOp,
    results: noOp,
  });
  expect(() => host.activate('results')).toThrow('Invalid scene transition');
  host.activate('boot');
  expect(boot!.isCurrent(boot!.token)).toBe(true);
  host.activate('title');
  host.activate('title');
  expect(enter).toHaveBeenCalledTimes(1);
  const context = enter.mock.calls[0]![0] as SceneContext;
  host.dispose();
  expect(context.isCurrent(context.token)).toBe(false);
  expect(host.name).toBeUndefined();
});

it.each([
  [
    'wave=12&seed=-3&debug=1',
    { wave: 12, seed: -3, debug: true, capture: false },
  ],
  [
    'wave=0&seed=1.5&debug=true',
    { wave: 1, seed: 2026, debug: false, capture: false },
  ],
  [
    'wave=9&seed=99&debug=1&capture=1',
    { wave: 9, seed: 2026, debug: false, capture: true },
  ],
] as const)('validates the published launch flags (%s)', (query, expected) => {
  expect(launchOptions(new URLSearchParams(query), 2026)).toEqual(expected);
});

it('migrates the earlier feedback record, stores remaps and keeps controls on unavailable storage', () => {
  const data = new Map<string, string>([
    [
      'echoloop.feedback',
      JSON.stringify({
        ...DEFAULT_SETTINGS.feedback,
        motion: 'minimal',
        muted: true,
      }),
    ],
  ]);
  const port = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
  const old = readGameSettings(() => port);
  expect(old.feedback).toMatchObject({ motion: 'minimal', muted: true });
  const keys = remap(old.keys, 'Dash', 1, 'KeyF')!;
  writeGameSettings({ ...old, keys, textScale: 1.25 }, () => port);
  expect(readGameSettings(() => port)).toMatchObject({
    keys: { Dash: ['Space', 'KeyF'] },
    textScale: 1.25,
  });
  expect(remap(keys, 'Left', 0, 'KeyF')).toBeUndefined();
  expect(remap(keys, 'Dash', 0, 'Escape')).toBeUndefined();
  expect(
    readGameSettings(() => {
      throw new Error('Denied');
    }),
  ).toEqual(DEFAULT_SETTINGS);
  expect(data.has('echoloop.feedback')).toBe(true);
  expect(DEFAULT_BINDINGS.Dash).toEqual(['Space']);
});

it('plays the shipped showcase with three Echo kills in the same tick and loops canonically', () => {
  const demo = new AttractPlayer();
  const hits: number[][] = [];
  expect(demo.echoes).toBe(3);
  for (let tick = 0; tick < 76; tick++) {
    expect(demo.step()).toBe(false);
    demo.drain((event) => {
      if (event.type === EVENT.EnemySliced) hits.push([event.slot, event.tick]);
    });
  }
  expect(demo.outcome).toBe('cleared');
  expect(hits).toEqual([
    [1, 75],
    [2, 75],
    [3, 75],
  ]);
  for (let i = 0; i < 89; i++) expect(demo.step()).toBe(false);
  expect(demo.step()).toBe(true);
  expect(demo.tick).toBe(0);
  expect(demo.outcome).toBe('running');
});
