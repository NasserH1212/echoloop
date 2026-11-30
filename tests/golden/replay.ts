import { loadCampaign } from '../../src/app/load-campaign';
import {
  ATTRACT_WAVE_ID,
  loadAttractWave,
  SHOWCASE_WAVE_ID,
  loadShowcaseWave,
} from '../../src/app/attract-wave';
import { GREYBOX_SIM_VERSION, loadGreybox } from '../../src/app/load-greybox';
import { FIXTURE_VERSION } from '../../src/app/replay-fixture';
import type { ReplayFixture } from '../../src/app/replay-fixture';
import { TAPE_VERSION } from '../../src/core/replay/input-tape';
import { TapeCodec } from '../../src/core/replay/tape-codec';
import { DrifterWaveRunner, MAX_ROUNDS } from '../../src/core/sim/wave-runner';
import { ROUND_TICKS } from '../../src/core/time';
import { SIM_VERSION } from '../../src/core/types';
import type { EventWriter } from '../../src/core/types';

const greybox = loadGreybox();
const campaign = loadCampaign();
const DISCARD_EVENTS: EventWriter = { emit() {} };

export function parseFixture(
  data: unknown,
  supportedSimVersion = SIM_VERSION,
): ReplayFixture {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new TypeError('Expected a replay fixture object.');
  const {
    fixtureVersion,
    simVersion,
    tapeVersion,
    name,
    waveId,
    seed,
    rounds,
    ticks,
    expectedOutcome,
    expectedHash,
  } = data as Record<string, unknown>;
  for (const [key, actual, supported] of [
    ['fixtureVersion', fixtureVersion, FIXTURE_VERSION],
    ['simVersion', simVersion, supportedSimVersion],
    ['tapeVersion', tapeVersion, TAPE_VERSION],
  ] as const) {
    if (actual !== supported)
      throw new RangeError(
        `${key}: re-record required (expected ${supported}).`,
      );
  }
  if (
    typeof waveId !== 'number' ||
    !Number.isInteger(waveId) ||
    (supportedSimVersion === GREYBOX_SIM_VERSION
      ? waveId !== greybox.wave.id
      : waveId !== ATTRACT_WAVE_ID &&
        waveId !== SHOWCASE_WAVE_ID &&
        (waveId < 1 || waveId > campaign.waveCount))
  )
    throw new RangeError('Unsupported fixture waveId.');
  if (
    typeof seed !== 'number' ||
    !Number.isInteger(seed) ||
    seed < -2147483648 ||
    seed > 0xffffffff
  )
    throw new RangeError('Fixture seed must be an int32 or uint32.');
  if (typeof name !== 'string' || name.trim() === '')
    throw new TypeError('Fixture name must be nonempty.');
  if (
    typeof ticks !== 'number' ||
    !Number.isInteger(ticks) ||
    ticks < 0 ||
    ticks > MAX_ROUNDS * ROUND_TICKS
  )
    throw new RangeError('Invalid fixture tick count.');
  if (
    expectedOutcome !== 'running' &&
    expectedOutcome !== 'round-ended' &&
    expectedOutcome !== 'cleared' &&
    expectedOutcome !== 'failed'
  )
    throw new TypeError('Invalid fixture outcome.');
  if (
    expectedHash !== null &&
    (typeof expectedHash !== 'string' ||
      expectedHash.length !== 8 ||
      !/^[0-9a-f]{8}$/.test(expectedHash))
  )
    throw new TypeError('Expected an eight-digit lowercase hash or null.');
  if (!Array.isArray(rounds) || rounds.length < 1 || rounds.length > MAX_ROUNDS)
    throw new RangeError('A fixture requires one to six round tapes.');
  const strings = rounds.map((item: unknown) => {
    if (typeof item !== 'string')
      throw new TypeError('Expected a serialized round tape.');
    return item;
  });
  return {
    fixtureVersion: FIXTURE_VERSION,
    simVersion: supportedSimVersion,
    tapeVersion: TAPE_VERSION,
    name,
    waveId,
    seed,
    rounds: strings,
    ticks,
    expectedOutcome,
    expectedHash,
  };
}

export function replayFixture(fixture: ReplayFixture, events = DISCARD_EVENTS) {
  if (
    fixture.simVersion !== GREYBOX_SIM_VERSION &&
    fixture.simVersion !== SIM_VERSION
  )
    throw new RangeError('simVersion: re-record required.');
  const { wave, tuning } =
    fixture.simVersion === GREYBOX_SIM_VERSION
      ? greybox
      : fixture.waveId === ATTRACT_WAVE_ID
        ? loadAttractWave(fixture.seed)
        : fixture.waveId === SHOWCASE_WAVE_ID
          ? loadShowcaseWave(fixture.seed)
          : campaign.configFor(fixture.waveId, fixture.seed);
  const runner = new DrifterWaveRunner(tuning);
  runner.start({ ...wave, seed: fixture.seed });
  for (const [index, encoded] of fixture.rounds.entries()) {
    if (index > 0) {
      if (runner.outcome !== 'round-ended')
        throw new Error(
          `Round ${index} must time out before the next recording.`,
        );
      runner.nextRound(events);
    }
    const tape = TapeCodec.decode(encoded);
    for (let tick = 0; tick < tape.length; tick++) {
      if (runner.outcome !== 'running')
        throw new Error(`Round ${runner.round} contains input after it ended.`);
      runner.step(tape.at(tick)!, events);
    }
  }
  if (runner.totalTicks !== fixture.ticks)
    throw new Error(
      `Expected ${fixture.ticks} ticks, replay ran ${runner.totalTicks}.`,
    );
  if (runner.outcome !== fixture.expectedOutcome)
    throw new Error(
      `Expected ${fixture.expectedOutcome}, replay ended as ${runner.outcome}.`,
    );
  const digest = runner.hash();
  if (fixture.expectedHash !== null && fixture.expectedHash !== digest)
    throw new Error(
      `Hash mismatch for ${fixture.name}: expected ${fixture.expectedHash}, got ${digest}.`,
    );
  return digest;
}
