import { expect, it } from 'vitest';
import { loadCampaign } from '../../src/app/load-campaign';
import { EVENT, SIM_VERSION } from '../../src/core/types';
import { readFixtureFiles } from './fixture-files';
import { parseFixture, replayFixture } from './replay';

const files = readFixtureFiles();

it('ships ten regression replays and one clear candidate for every campaign wave', () => {
  expect(files.filter(({ proof }) => !proof)).toHaveLength(10);
  const candidates = files.filter(({ proof }) => proof);
  expect(candidates.map(({ fixture }) => fixture.waveId)).toEqual(
    Array.from({ length: loadCampaign().waveCount }, (_, index) => index + 1),
  );
  for (const { fixture } of candidates)
    expect(fixture.expectedOutcome).toBe('cleared');
});

it.each(files)('replays $name through WaveRunner', ({ fixture }) => {
  replayFixture(fixture);
  if (fixture.expectedHash === null) {
    const message = `UNRECORDED: ${fixture.name}. Run npm run golden:record to record it explicitly.`;
    if (process.env.CI) throw new Error(message);
    console.warn(message);
  }
});

it('credits both the first Echo and the live player in the authored clear', () => {
  const fixture = files.find(
    ({ fixture }) => fixture.name === 'first-echo-clear',
  )!.fixture;
  let round = 1;
  const slots: number[] = [];
  replayFixture(fixture, {
    emit(type, slot) {
      if (type === EVENT.EchoSpawned) round++;
      if (type === EVENT.EnemySliced && round === 2) slots.push(slot);
    },
  });
  expect(slots).toEqual([1, 0, 0, 0, 0, 0, 0]);
});

it('rejects fixture, simulation and tape version mismatches', () => {
  const fixture = files.find(
    ({ name }) => name === 'first-echo-clear.json',
  )!.fixture;
  for (const key of ['fixtureVersion', 'simVersion', 'tapeVersion'])
    expect(() =>
      parseFixture({ ...fixture, [key]: -1 }, fixture.simVersion),
    ).toThrow('re-record required');
  expect(() => parseFixture(fixture)).toThrow('re-record required');
  expect(() => replayFixture({ ...fixture, simVersion: -1 })).toThrow(
    're-record required',
  );
  expect(() =>
    parseFixture({ ...fixture, simVersion: SIM_VERSION }, fixture.simVersion),
  ).toThrow('re-record required');
});

it('derives each declared campaign par from a recorded clear for the same wave and seed', () => {
  for (const proof of loadCampaign().proofs) {
    const fixture = files.find(
      ({ name }) => name === proof.fixtureName,
    )?.fixture;
    expect(fixture, proof.fixtureName).toBeDefined();
    expect(fixture!.simVersion).toBe(SIM_VERSION);
    expect(fixture!.waveId).toBe(proof.waveId);
    expect(fixture!.seed >>> 0).toBe(proof.seed);
    expect(fixture!.expectedOutcome).toBe('cleared');
    expect(fixture!.expectedHash).not.toBeNull();
    expect(fixture!.rounds.length - 1).toBe(proof.echoes);
    replayFixture(fixture!);
  }
});

it('rejects mismatched outcomes, tick counts and extra rounds after a clear', () => {
  const fixture = files.find(
    ({ fixture }) => fixture.name === 'first-echo-clear',
  )!.fixture;
  expect(() =>
    replayFixture({ ...fixture, expectedOutcome: 'running' }),
  ).toThrow('replay ended as cleared');
  expect(() => replayFixture({ ...fixture, ticks: fixture.ticks - 1 })).toThrow(
    'replay ran',
  );
  expect(() =>
    replayFixture({
      ...fixture,
      rounds: [...fixture.rounds, fixture.rounds[0]!],
    }),
  ).toThrow('must time out');
});

it('uses the replay digest to accept a matching hash and reject a mismatch', () => {
  const fixture = {
    ...files.find(({ name }) => name === 'first-echo-clear.json')!.fixture,
    expectedHash: null,
  };
  const hash = replayFixture(fixture);
  expect(replayFixture({ ...fixture, expectedHash: hash })).toBe(hash);
  const wrongHash = (hash.startsWith('0') ? '1' : '0') + hash.slice(1);
  expect(() => replayFixture({ ...fixture, expectedHash: wrongHash })).toThrow(
    'Hash mismatch',
  );
});
