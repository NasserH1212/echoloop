import { Filter, GlProgram, Texture, TexturePool, UniformGroup } from 'pixi.js';
import type {
  Container,
  FilterSystem,
  Rectangle,
  RenderSurface,
} from 'pixi.js';
import { POST_TUNING } from '../app/post-effects-tuning';
import type { MotionLevel } from '../app/reduced-motion-policy';
import { SLICE_RING_CAP } from '../fx/combat-effects';
import type { CombatEffects } from '../fx/combat-effects';
import {
  BLOOM_COMPOSITE,
  BLOOM_EXTRACT,
  FILTER_VERTEX,
  REWIND_CHROMATIC,
  shockwaveFragment,
} from './post-shaders';

export const POST_EFFECT_NAMES = ['bloom', 'shockwave', 'chromatic'] as const;
export type PostEffectName = (typeof POST_EFFECT_NAMES)[number];

const HALF_RESOLUTION = 0.5;

function checkProgram(gl: WebGL2RenderingContext, program: GlProgram): void {
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const linked = gl.createProgram();
  try {
    if (
      !vertex ||
      !fragment ||
      !linked ||
      program.vertex === undefined ||
      program.fragment === undefined
    )
      throw new Error('Could not allocate the post-processing shader.');
    gl.shaderSource(vertex, program.vertex);
    gl.compileShader(vertex);
    gl.shaderSource(fragment, program.fragment);
    gl.compileShader(fragment);
    gl.attachShader(linked, vertex);
    gl.attachShader(linked, fragment);
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS))
      throw new Error(
        gl.getShaderInfoLog(vertex) ||
          gl.getShaderInfoLog(fragment) ||
          gl.getProgramInfoLog(linked) ||
          'Could not link the post-processing shader.',
      );
  } finally {
    gl.deleteProgram(linked);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  }
}

function program(name: string, fragment: string): GlProgram {
  return new GlProgram({
    name,
    vertex: FILTER_VERTEX,
    fragment,
    preferredFragmentPrecision: 'highp',
  });
}

class HalfResolutionBloom extends Filter {
  private readonly extract: Filter;
  private readonly bloomFrame: Float32Array;

  constructor(extract: GlProgram, composite: GlProgram) {
    const frame = new Float32Array(4);
    super({
      glProgram: composite,
      resolution: 'inherit',
      resources: {
        uBloom: Texture.EMPTY.source,
        bloomUniforms: new UniformGroup({
          uBloomFrame: { value: frame, type: 'vec4<f32>' },
          uBloomStrength: { value: POST_TUNING.bloomStrength, type: 'f32' },
        }),
      },
    });
    this.extract = new Filter({
      glProgram: extract,
      resources: {
        extractUniforms: new UniformGroup({
          uThreshold: { value: POST_TUNING.bloomThreshold, type: 'f32' },
          uBlurRadius: { value: POST_TUNING.bloomRadius, type: 'f32' },
        }),
      },
    });
    this.bloomFrame = frame;
  }

  override apply(
    system: FilterSystem,
    input: Texture,
    output: RenderSurface,
    clear: boolean,
  ): void {
    const { width, height } = input.frame;
    const target = TexturePool.getOptimalTexture({
      width,
      height,
      resolution: input.source.resolution * HALF_RESOLUTION,
      scaleMode: 'linear',
    });
    try {
      system.applyFilter(this.extract, input, target, true);
      this.bloomFrame[0] = width / target.source.width;
      this.bloomFrame[1] = height / target.source.height;
      this.bloomFrame[2] = 0.5 / target.source.pixelWidth;
      this.bloomFrame[3] = 0.5 / target.source.pixelHeight;
      this.resources.uBloom = target.source;
      system.applyFilter(this, input, output, clear);
    } finally {
      this.resources.uBloom = Texture.EMPTY.source;
      TexturePool.returnTexture(target);
    }
  }

  override destroy(destroyPrograms = false): void {
    this.extract.destroy(destroyPrograms);
    super.destroy(destroyPrograms);
  }
}

export function rewindSeparation(fraction: number): number {
  if (fraction <= 0 || fraction >= 1) return 0;
  return POST_TUNING.rewindSeparation * Math.sin(Math.PI * fraction);
}

export class ArenaPostEffects {
  private readonly layer: Container;
  private readonly bloom: HalfResolutionBloom;
  private readonly shockwave: Filter;
  private readonly chromatic: Filter;
  private readonly waves = new Float32Array(SLICE_RING_CAP * 4);
  private readonly shockUniforms = new UniformGroup({
    uWaves: { value: this.waves, type: 'vec4<f32>', size: SLICE_RING_CAP },
    uWaveCount: { value: 0, type: 'i32' },
    uBandWidth: { value: POST_TUNING.shockBand, type: 'f32' },
    uMaxShift: { value: POST_TUNING.shockLimit, type: 'f32' },
  });
  private readonly rewindUniforms = new UniformGroup({
    uSeparation: { value: 0, type: 'f32' },
  });
  private readonly switches: Record<PostEffectName, boolean> = {
    bloom: true,
    shockwave: true,
    chromatic: true,
  };

  constructor(layer: Container, area: Rectangle, gl: WebGL2RenderingContext) {
    const extract = program('bloom-extract', BLOOM_EXTRACT);
    const composite = program('bloom-composite', BLOOM_COMPOSITE);
    const shockwave = program(
      'slice-refraction',
      shockwaveFragment(SLICE_RING_CAP),
    );
    const chromatic = program('rewind-chromatic', REWIND_CHROMATIC);
    try {
      for (const candidate of [extract, composite, shockwave, chromatic])
        checkProgram(gl, candidate);
    } catch (error) {
      for (const candidate of [extract, composite, shockwave, chromatic])
        candidate.destroy();
      throw error;
    }

    this.layer = layer;
    this.bloom = new HalfResolutionBloom(extract, composite);
    this.shockwave = new Filter({
      glProgram: shockwave,
      resolution: 'inherit',
      resources: { shockUniforms: this.shockUniforms },
    });
    this.chromatic = new Filter({
      glProgram: chromatic,
      resolution: 'inherit',
      resources: { rewindUniforms: this.rewindUniforms },
    });
    this.bloom.enabled =
      this.shockwave.enabled =
      this.chromatic.enabled =
        false;
    layer.filterArea = area;
    layer.filters = [this.bloom, this.shockwave, this.chromatic];
  }

  get active(): boolean {
    return (
      this.bloom.enabled || this.shockwave.enabled || this.chromatic.enabled
    );
  }

  get activeNames(): readonly PostEffectName[] {
    return POST_EFFECT_NAMES.filter((name) => this[name].enabled);
  }

  enable(name: PostEffectName, enabled: boolean): void {
    this.switches[name] = enabled;
  }

  prepare(
    visible: boolean,
    level: MotionLevel,
    rewind: number,
    feedback: CombatEffects,
    world: Container,
    viewport: Container,
    allowBloom = true,
  ): void {
    const full = visible && level === 'full';
    const waveCount =
      full && this.switches.shockwave
        ? feedback.writeSliceRings(this.waves)
        : 0;
    const shift =
      full && this.switches.chromatic ? rewindSeparation(rewind) : 0;
    this.bloom.enabled = full && this.switches.bloom && allowBloom;
    this.shockwave.enabled = waveCount > 0;
    this.chromatic.enabled = shift > 0;
    this.rewindUniforms.uniforms.uSeparation = shift;
    this.shockUniforms.uniforms.uWaveCount = waveCount;
    if (waveCount === 0) return;

    const scale = world.scale.x;
    const xOffset = world.x - world.pivot.x * scale;
    const yOffset = world.y - world.pivot.y * scale;
    for (let i = 0; i < waveCount * 4; i += 4) {
      this.waves[i] = (this.waves[i]! * scale + xOffset) * viewport.scale.x;
      this.waves[i + 1] =
        (this.waves[i + 1]! * scale + yOffset) * viewport.scale.y;
      this.waves[i + 2] = this.waves[i + 2]! * scale * viewport.scale.x;
      this.waves[i + 3] = this.waves[i + 3]! * POST_TUNING.shockGain;
    }
  }

  destroy(): void {
    this.layer.filters = null;
    this.bloom.destroy(true);
    this.shockwave.destroy(true);
    this.chromatic.destroy(true);
  }
}
