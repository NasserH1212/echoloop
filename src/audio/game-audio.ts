import type { FeedbackSettings } from '../app/feedback-settings';
import { DEFAULT_FEEDBACK } from '../app/feedback-settings';
import { ENTITY_KIND, EVENT } from '../app/greybox-session';
import type { SimEvent } from '../app/greybox-session';

// ZzFX parameters begin with volume, randomness, frequency and envelope.
const SOUNDS = {
  hover: [0.22, 0, 470, 0.002, 0.018, 0.03],
  start: [0.55, 0, 310, 0.004, 0.07, 0.11, 1, 1.4, 3],
  dash: [0.48, 0, 210, 0.003, 0.04, 0.12, 2, 1.25, 7, 0, 0, 0, 0, 0.25],
  slice: [0.85, 0, 165, 0.001, 0.025, 0.15, 3, 1.5, -3, 0, 0, 0, 0, 0.18],
  hit: [0.65, 0, 88, 0.003, 0.06, 0.16, 2, 1.9, -1, 0, 0, 0, 0, 0.15],
  sync: [0.45, 0, 430, 0.003, 0.12, 0.15, 0, 1, 0, 0, 220, 0.07],
  rewind: [0.42, 0, 490, 0.03, 0.19, 0.28, 0, 1.2, -1.6],
  echo: [0.44, 0, 520, 0.004, 0.095, 0.14, 0, 1, 1.9],
  clear: [0.56, 0, 390, 0.004, 0.18, 0.2, 0, 1.2, 0, 0, 195, 0.09],
  victory: [0.55, 0, 520, 0.005, 0.2, 0.3, 0, 1.2, 0, 0, 260, 0.1],
  fail: [0.48, 0, 160, 0.008, 0.12, 0.19, 1, 1.6, -1.3],
  ui: [0.22, 0, 630, 0.001, 0.008, 0.023, 1, 1.9],
} satisfies Record<string, number[]>;

type Cue = keyof typeof SOUNDS;
type Synth = typeof import('zzfx').ZZFX;
type AudioSettings = Pick<FeedbackSettings, 'master' | 'sfx' | 'muted'>;

const VOICE_LIMIT = 8;
const COMBO_TICKS = 60;
const SLICE_GAP_MS = 30;

export class GameAudio {
  private readonly buffers = new Map<Cue, AudioBuffer>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private sfx: GainNode | undefined;
  private synth: Synth | undefined;
  private loading: Promise<void> | undefined;
  private settings: AudioSettings = DEFAULT_FEEDBACK;
  private queuedStart = false;
  private disposed = false;
  private sliceTick = -Infinity;
  private lastSliceAt = -Infinity;
  private combo = 0;
  private readonly createContext: () => AudioContext;
  private readonly loadSynth: () => Promise<{ ZZFX: Synth }>;

  constructor(
    createContext: () => AudioContext = () => new AudioContext(),
    loadSynth: () => Promise<{ ZZFX: Synth }> = () => import('zzfx'),
  ) {
    this.createContext = createContext;
    this.loadSynth = loadSynth;
  }

  async unlock(): Promise<void> {
    if (
      this.disposed ||
      (this.context?.state === 'running' && this.synth && !this.queuedStart)
    )
      return;
    try {
      const context = this.context ?? this.connect();
      // Resume before awaiting the imported synth so this stays a user gesture.
      const resume =
        context.state === 'running' ? Promise.resolve() : context.resume();
      const loaded = (this.loading ??= this.loadSynth()
        .then(({ ZZFX }) => {
          // ZzFX constructs its own context for its convenience playback API.
          if (ZZFX.audioContext !== context)
            void ZZFX.audioContext.close().catch(() => {});
          if (!this.disposed) this.synth = ZZFX;
        })
        .catch(() => {
          this.loading = undefined;
        }));
      await Promise.all([resume, loaded]);
      if (this.queuedStart && context.state === 'running' && this.synth) {
        this.queuedStart = false;
        this.play('start');
      }
    } catch {
      // Web Audio is optional. A future user gesture can retry resuming.
    }
  }

  applySettings(settings: AudioSettings): void {
    this.settings = settings;
    if (this.master)
      this.master.gain.value = settings.muted ? 0 : settings.master;
    if (this.sfx) this.sfx.gain.value = settings.sfx;
    if (settings.muted) this.queuedStart = false;
  }

  resetCombo(): void {
    this.sliceTick = -Infinity;
    this.combo = 0;
  }

  onEvent(event: Readonly<SimEvent>, now: number): void {
    switch (event.type) {
      case EVENT.DashStarted:
        this.play('dash');
        break;
      case EVENT.EnemySliced: {
        const gap = event.tick - this.sliceTick;
        this.combo =
          gap >= 0 && gap <= COMBO_TICKS ? Math.min(12, this.combo + 1) : 0;
        this.sliceTick = event.tick;
        if (event.kind === ENTITY_KIND.Sync) {
          this.play('sync', 1.25);
        } else if (now - this.lastSliceAt >= SLICE_GAP_MS) {
          this.lastSliceAt = now;
          this.play('slice', 2 ** (this.combo / 12));
        }
        break;
      }
      case EVENT.PlayerHit:
        this.play('hit');
        break;
      case EVENT.SyncPrimed:
        this.play('sync');
        break;
      case EVENT.RoundEnded:
        this.play('rewind');
        break;
      case EVENT.EchoSpawned:
        this.resetCombo();
        this.play('echo');
        break;
      case EVENT.WaveCleared:
        this.play('clear');
        break;
      case EVENT.WaveFailed:
        this.play('fail');
        break;
    }
  }

  play(cue: Cue, rate = 1): void {
    if (this.disposed || this.settings.muted) return;
    const context = this.context;
    if (!context || context.state !== 'running' || !this.synth || !this.sfx) {
      if (cue === 'start') this.queuedStart = true;
      return;
    }
    if (this.voices.size >= VOICE_LIMIT) return;
    let source: AudioBufferSourceNode | undefined;
    try {
      let buffer = this.buffers.get(cue);
      if (!buffer) {
        const samples = this.synth.buildSamples(...SOUNDS[cue]);
        buffer = context.createBuffer(1, samples.length, this.synth.sampleRate);
        buffer.getChannelData(0).set(samples);
        this.buffers.set(cue, buffer);
      }
      source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(this.sfx);
      const voice = source;
      voice.onended = () => {
        this.voices.delete(voice);
        voice.disconnect();
      };
      this.voices.add(voice);
      voice.start();
    } catch {
      if (source) this.voices.delete(source);
    }
  }

  destroy(): void {
    this.disposed = true;
    this.voices.clear();
    this.buffers.clear();
    if (this.context) void this.context.close().catch(() => {});
  }

  private connect(): AudioContext {
    const context = this.createContext();
    this.context = context;
    this.master = context.createGain();
    this.sfx = context.createGain();
    const compressor = context.createDynamicsCompressor();
    this.sfx.connect(this.master);
    this.master.connect(compressor);
    compressor.connect(context.destination);
    this.applySettings(this.settings);
    return context;
  }
}
