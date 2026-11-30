import { describe, expect, it } from 'vitest';
import { loadCampaign } from '../../src/app/load-campaign';
import { GreyboxSession } from '../../src/app/greybox-session';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../../src/core/sim/arena';
import { generateWave, WAVE_COUNT } from '../../src/core/sim/wave-generator';
import type {
  EnemyCounts,
  LayoutRules,
} from '../../src/core/sim/wave-generator';
import { SIM_VERSION } from '../../src/core/types';
import type { WaveConfig } from '../../src/core/types';
import campaignTuning from '../../src/data/campaign/tuning.json';
import wavesJson from '../../src/data/waves.json';
import { parseFixture, replayFixture } from '../golden/replay';

const campaign = loadCampaign();
const first = campaign.configFor(1);
const ids = Array.from({ length: WAVE_COUNT }, (_, index) => index + 1);

function assertLayout(wave: WaveConfig): void {
  const { minimumActorGap, minimumEnemyGap, maximumEnemies } =
    campaignTuning.layout;
  const counts = { drifter: 0, shield: 0, splitter: 0, sync: 0 };
  for (const [index, enemy] of wave.enemies.entries()) {
    counts[enemy.kind]++;
    const { x, y } = enemy.position;
    expect(
      Math.hypot(x - wave.actorSpawn.x, y - wave.actorSpawn.y),
    ).toBeGreaterThanOrEqual(
      first.tuning.actorRadius + enemy.radius + minimumActorGap,
    );
    const inArena = (px: number, py: number, margin = enemy.radius) =>
      px >= margin &&
      px <= ARENA_WIDTH - margin &&
      py >= margin &&
      py <= ARENA_HEIGHT - margin;
    expect(inArena(x, y)).toBe(true);
    for (const other of wave.enemies.slice(0, index)) {
      expect(
        Math.hypot(x - other.position.x, y - other.position.y),
      ).toBeGreaterThanOrEqual(enemy.radius + other.radius + minimumEnemyGap);
    }
    if (enemy.pattern.kind === 'patrol')
      expect(
        enemy.pattern.waypoints.every((point) => inArena(point.x, point.y)),
      ).toBe(true);
    if (enemy.pattern.kind === 'orbit') {
      const { center } = enemy.pattern;
      const orbitRadius = Math.hypot(x - center.x, y - center.y);
      expect(inArena(center.x, center.y, enemy.radius + orbitRadius)).toBe(
        true,
      );
    }
  }
  expect(wave.enemies.length + counts.splitter).toBeLessThanOrEqual(
    maximumEnemies,
  );
  expect(counts).toEqual(
    wavesJson.acts[Math.floor((wave.id - 1) / 4)]![(wave.id - 1) % 4],
  );
}

describe('campaign layouts', () => {
  it('reproduces all 12 waves for 64 seeds in two independent generation orders', () => {
    const seeds = [
      campaign.seed,
      -2147483648,
      0xffffffff,
      ...Array.from({ length: 61 }, (_, index) => index * 9973),
    ];
    const fresh = loadCampaign();
    for (const seed of seeds) {
      const ascending = ids.map((id) => campaign.configFor(id, seed).wave);
      for (const id of [...ids].reverse())
        expect(fresh.configFor(id, seed).wave).toEqual(ascending[id - 1]);
      for (const wave of ascending) assertLayout(wave);
    }
    expect(campaign.configFor(9, 0).wave.enemies).not.toEqual(
      campaign.configFor(9, 1).wave.enemies,
    );
  });

  it('unlocks Shield at 4, Splitter at 7 and Sync at 9', () => {
    const waves = ids.map((id) => campaign.configFor(id).wave);
    for (const [kind, index] of [
      ['shield', 4],
      ['splitter', 7],
      ['sync', 9],
    ] as const) {
      expect(
        waves.find((wave) => wave.enemies.some((enemy) => enemy.kind === kind))
          ?.id,
      ).toBe(index);
    }
    expect(
      waves[11]!.enemies.some((enemy) => enemy.pattern.kind === 'orbit'),
    ).toBe(true);
    expect(
      waves[11]!.enemies.some((enemy) => enemy.pattern.kind === 'patrol'),
    ).toBe(true);
  });

  it('checks the data versions, shape and tuning', () => {
    expect(() => loadCampaign({ ...wavesJson, rulesVersion: 2 })).toThrow(
      'waves.json.rulesVersion',
    );
    expect(() => loadCampaign({ ...wavesJson, acts: [[]] })).toThrow(
      'waves.json.acts',
    );
    expect(() =>
      loadCampaign(wavesJson, { ...campaignTuning, splitGraceMs: -1 }),
    ).toThrow('campaign/tuning.json.splitGraceMs');
  });

  it('uses only the matching wave and seed when looking up proof metadata', () => {
    const fixtureName = 'example.json';
    const proof = { waveId: 9, seed: 2, fixtureName, echoes: 3 };
    const catalog = loadCampaign({ ...wavesJson, proofs: [proof] });
    expect(catalog.parFor(9, 2)).toBe(3);
    expect(catalog.parFor(9, 1)).toBeUndefined();
    expect(catalog.parFor(8, 2)).toBeUndefined();
    expect(() =>
      loadCampaign({ ...wavesJson, proofs: [proof, proof] }),
    ).toThrow('duplicate wave and seed');
  });

  it('replays a generated wave export through the versioned replay path', () => {
    const config = campaign.configFor(12, 0);
    const session = new GreyboxSession(config);
    session.play();
    for (let tick = 0; tick < 12; tick++) session.step(0);
    const fixture = session.exportFixture();
    expect(fixture).toMatchObject({
      simVersion: SIM_VERSION,
      waveId: 12,
      seed: 0,
      ticks: 12,
    });
    expect(replayFixture(parseFixture(fixture))).toBe(session.hash());
  });
});

describe('bounded layout heuristic', () => {
  const layout: LayoutRules = {
    radius: campaignTuning.radius,
    attemptsPerSpawn: 2,
    minimumActorGap: 0,
    minimumEnemyGap: 0,
    maximumEnemies: 18,
    patrolOffset: 40,
    patrolSpeed: 1,
    driftMinSpeed: 1,
    driftMaxSpeed: 2,
    orbitRadius: 50,
    orbitCos: campaignTuning.layout.orbitCos,
    orbitSin: campaignTuning.layout.orbitSin,
  };
  const counts: EnemyCounts = { drifter: 1, shield: 0, splitter: 0, sync: 0 };
  const generate = (
    count: EnemyCounts,
    rules = layout,
    tuning = first.tuning,
    waveId = 9,
  ) => generateWave(waveId, 2026, first.wave.actorSpawn, count, rules, tuning);

  it('rejects pre-unlock counts, excess children and excess Syncs', () => {
    expect(() =>
      generate({ ...counts, shield: 1 }, layout, first.tuning, 3),
    ).toThrow('shield count');
    expect(() =>
      generate({ ...counts, splitter: 2 }, { ...layout, maximumEnemies: 4 }),
    ).toThrow('enemy count bounds');
    expect(() => generate({ ...counts, sync: 6 })).toThrow('Sync round budget');
  });

  it('rejects impossible spawn separation, movement and timing within finite budgets', () => {
    expect(() =>
      generate(counts, { ...layout, minimumActorGap: 2000 }),
    ).toThrow('placement budget');
    expect(() =>
      generate({ ...counts, drifter: 2 }, { ...layout, minimumEnemyGap: 2000 }),
    ).toThrow('placement budget');
    expect(() =>
      generate(counts, { ...layout, driftMaxSpeed: first.tuning.movePerTick }),
    ).toThrow('unreachable');
    expect(() =>
      generate(counts, layout, { ...first.tuning, cooldownTicks: 1200 }),
    ).toThrow('timing budget');
  });
});
