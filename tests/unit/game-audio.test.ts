import { expect, it, vi } from 'vitest';
import { GameAudio } from '../../src/audio/game-audio';
import { EVENT } from '../../src/core/types';
import type { SimEvent } from '../../src/core/types';

function fakeAudio() {
  const gains: {
    gain: { value: number };
    connect: ReturnType<typeof vi.fn>;
  }[] = [];
  const voices: {
    buffer?: AudioBuffer;
    playbackRate: { value: number };
    onended?: () => void;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
  }[] = [];
  const compressor = { connect: vi.fn() };
  const context = {
    state: 'suspended',
    destination: {},
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    close: vi.fn(async () => {
      context.state = 'closed';
    }),
    createDynamicsCompressor: () => compressor,
    createGain() {
      const node = { gain: { value: 1 }, connect: vi.fn() };
      gains.push(node);
      return node;
    },
    createBuffer(_channels: number, length: number) {
      const buffer = new Float32Array(length);
      return { getChannelData: () => buffer };
    },
    createBufferSource() {
      const voice = {
        playbackRate: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
      };
      voices.push(voice);
      return voice;
    },
  };
  const extra = { close: vi.fn(async () => {}) };
  const buildSamples = vi.fn(() => [0.1, -0.1, 0]);
  const audio = new GameAudio(
    () => context as unknown as AudioContext,
    async () => ({
      ZZFX: {
        audioContext: extra as unknown as AudioContext,
        sampleRate: 44100,
        buildSamples,
      },
    }),
  );
  return { audio, context, extra, gains, compressor, voices, buildSamples };
}

it('unlocks on gesture, routes generated audio through the gain chain and bounds voices', async () => {
  const { audio, context, extra, gains, compressor, voices, buildSamples } =
    fakeAudio();
  audio.play('start');
  expect(voices).toHaveLength(0);
  await audio.unlock();
  expect(context.resume).toHaveBeenCalledOnce();
  expect(extra.close).toHaveBeenCalledOnce();
  expect(voices).toHaveLength(1);
  expect(voices[0]?.connect).toHaveBeenCalledWith(gains[1]);
  expect(gains[1]?.connect).toHaveBeenCalledWith(gains[0]);
  expect(gains[0]?.connect).toHaveBeenCalledWith(compressor);
  expect(compressor.connect).toHaveBeenCalledWith(context.destination);
  for (let i = 0; i < 12; i++) audio.play('dash');
  expect(voices).toHaveLength(8);
  expect(buildSamples).toHaveBeenCalledTimes(2);
  voices[0]?.onended?.();
  audio.play('dash');
  expect(voices).toHaveLength(9);
  audio.applySettings({ master: 0.75, sfx: 0.4, muted: true });
  expect(gains.map(({ gain }) => gain.value)).toEqual([0, 0.4]);
  audio.play('dash');
  expect(voices).toHaveLength(9);
  audio.destroy();
  expect(context.close).toHaveBeenCalledOnce();
});

it('coalesces cuts within 30 ms while escalating semitone pitch up to +12', async () => {
  const { audio, voices } = fakeAudio();
  await audio.unlock();
  const slice: SimEvent = {
    type: EVENT.EnemySliced,
    tick: 1,
    slot: 0,
    entity: 1,
    kind: 2,
    x: 100,
    y: 100,
    value: 0,
  };
  audio.onEvent(slice, 100);
  audio.onEvent(slice, 129);
  expect(voices).toHaveLength(1);
  expect(voices[0]?.playbackRate.value).toBe(1);
  audio.onEvent({ ...slice, tick: 2 }, 130);
  expect(voices[1]?.playbackRate.value).toBeCloseTo(2 ** (2 / 12));
  for (let i = 0; i < 15; i++) audio.onEvent({ ...slice, tick: 3 }, 140);
  audio.onEvent({ ...slice, tick: 4 }, 160);
  expect(voices[2]?.playbackRate.value).toBe(2);
  audio.onEvent({ ...slice, tick: 80 }, 200);
  expect(voices[3]?.playbackRate.value).toBe(1);
  audio.destroy();
});

it('ignores unavailable Web Audio and generates finite samples with the installed ZzFX', async () => {
  const unavailable = new GameAudio(() => {
    throw new Error('No audio device');
  });
  await expect(unavailable.unlock()).resolves.toBeUndefined();
  unavailable.play('slice');
  unavailable.destroy();

  vi.stubGlobal('AudioContext', class AudioContext {});
  try {
    const { ZZFX } = await import('zzfx');
    const samples = ZZFX.buildSamples(
      0.85,
      0,
      165,
      0.001,
      0.025,
      0.15,
      3,
      1.5,
      -3,
    );
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(samples.some((sample) => sample !== 0)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
