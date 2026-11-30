import { Graphics, GraphicsContext } from 'pixi.js';
import type { Container } from 'pixi.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ENTITY_KIND,
  EVENT,
} from '../app/greybox-session';
import type { SimEvent } from '../app/greybox-session';
import {
  easeOutQuad,
  MOTION,
  progress,
  springReveal,
} from '../app/motion-registry';
import type { MotionLevel } from '../app/reduced-motion-policy';

const SHARD_CAP = 600;
const LOW_SHARD_CAP = 200;
const SHARDS_PER_SLICE = 20;
export const SLICE_RING_CAP = 6;
const NO_TIME = -Infinity;

interface Shard {
  readonly view: Graphics;
  born: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

interface Ring {
  readonly view: Graphics;
  born: number;
}

export class CombatEffects {
  private readonly shardGeometry = new GraphicsContext()
    .poly([0, -4, 3, 4, -3, 3])
    .fill(0xffffff);
  private readonly fullRing = new GraphicsContext()
    .circle(0, 0, 24)
    .stroke({ color: 0xffffff, width: 2.5 })
    .circle(0, 0, 19)
    .stroke({ color: 0xffffff, width: 1, alpha: 0.3 });
  private readonly thinRing = new GraphicsContext()
    .circle(0, 0, 24)
    .stroke({ color: 0xffffff, width: 1 });
  private readonly damageFrame = new Graphics()
    .rect(3, 3, ARENA_WIDTH - 6, ARENA_HEIGHT - 6)
    .stroke({ color: 0xff4a3f, width: 6 });
  private readonly shards: Shard[] = [];
  private readonly rings: Ring[] = [];
  private nextShard = 0;
  private nextRing = 0;
  private shakeAt = NO_TIME;
  private damageAt = NO_TIME;
  private spawnAt = NO_TIME;
  private spawnSlot = 0;
  private lastCutAt = NO_TIME;
  private particles = 0;
  private lowQuality = false;
  private readonly particlesLayer: Container;
  private readonly effectsLayer: Container;
  cameraX = 0;
  cameraY = 0;
  zoom = 1;
  echoScale = 1;
  echoAlpha = 1;

  constructor(particlesLayer: Container, effectsLayer: Container) {
    this.particlesLayer = particlesLayer;
    this.effectsLayer = effectsLayer;
    this.damageFrame.visible = false;
    effectsLayer.addChild(this.damageFrame);
  }

  get particleCount(): number {
    return this.particles;
  }
  get spawningSlot(): number {
    return this.spawnSlot;
  }

  setLowQuality(low: boolean): void {
    if (this.lowQuality === low) return;
    this.lowQuality = low;
    if (!low) return;
    this.nextShard %= LOW_SHARD_CAP;
    for (let index = LOW_SHARD_CAP; index < this.shards.length; index++) {
      const shard = this.shards[index]!;
      shard.born = NO_TIME;
      shard.view.visible = false;
    }
  }

  writeSliceRings(output: Float32Array): number {
    let count = 0;
    for (const ring of this.rings) {
      if (ring.born === NO_TIME || !ring.view.visible) continue;
      const index = count * 4;
      output[index] = ring.view.x;
      output[index + 1] = ring.view.y;
      output[index + 2] = 24 * ring.view.scale.x;
      output[index + 3] = ring.view.alpha;
      count++;
    }
    return count;
  }

  holdsResult(now: number): boolean {
    return now < this.lastCutAt + MOTION.LastCutDilation.durationMs;
  }

  onEvent(
    event: Readonly<SimEvent>,
    now: number,
    level: MotionLevel,
    color: number,
  ): void {
    if (level === 'minimal') return;
    if (event.type === EVENT.EnemySliced) {
      this.ring(event.x, event.y, color, now, level === 'reduced');
      const factor = level === 'reduced' ? MOTION.ShardBurst.reduced.factor : 1;
      this.burst(
        event,
        color,
        now,
        Math.round(SHARDS_PER_SLICE * factor * (this.lowQuality ? 0.4 : 1)),
      );
      if (event.kind === ENTITY_KIND.Sync) this.shakeAt = now;
    } else if (event.type === EVENT.PlayerHit) {
      this.shakeAt = this.damageAt = now;
    } else if (event.type === EVENT.EchoSpawned) {
      this.spawnAt = now;
      this.spawnSlot = event.slot;
    } else if (event.type === EVENT.WaveCleared && level === 'full') {
      this.lastCutAt = now;
    }
  }

  clear(): void {
    for (const shard of this.shards) {
      shard.born = NO_TIME;
      shard.view.visible = false;
    }
    for (const ring of this.rings) {
      ring.born = NO_TIME;
      ring.view.visible = false;
    }
    this.nextShard = this.nextRing = 0;
    this.particles = 0;
    this.shakeAt = this.damageAt = this.spawnAt = this.lastCutAt = NO_TIME;
    this.spawnSlot = 0;
    this.damageFrame.visible = false;
    this.cameraX = this.cameraY = 0;
    this.zoom = this.echoScale = this.echoAlpha = 1;
  }

  draw(now: number, level: MotionLevel, shake: number): void {
    if (level === 'minimal') return;
    this.particles = 0;
    const damping = MOTION.ShardBurst.durationMs / 1000;
    for (const shard of this.shards) {
      if (shard.born === NO_TIME) continue;
      const t = progress(
        this.age(now, shard.born),
        MOTION.ShardBurst.durationMs,
      );
      shard.view.visible = t < 1;
      if (t >= 1) {
        shard.born = NO_TIME;
        continue;
      }
      const distance = (damping * (1 - Math.exp(-3 * t))) / 3;
      shard.view.position.set(
        shard.x + shard.vx * distance,
        shard.y + shard.vy * distance,
      );
      shard.view.rotation = shard.angle + 3 * t;
      shard.view.alpha = 0.78 * (1 - t);
      this.particles++;
    }
    for (const ring of this.rings) {
      if (ring.born === NO_TIME) continue;
      const t = progress(
        this.age(now, ring.born),
        MOTION.SliceShockwave.durationMs,
      );
      ring.view.visible = t < 1;
      if (t >= 1) {
        ring.born = NO_TIME;
        continue;
      }
      ring.view.scale.set(0.45 + 2.35 * easeOutQuad(t));
      ring.view.alpha = (level === 'reduced' ? 0.48 : 0.64) * (1 - t) * (1 - t);
    }

    const reduced = level === 'reduced';
    const shakeAge = now - this.shakeAt;
    const trauma = 1 - progress(shakeAge, MOTION.CameraShake.durationMs);
    const offset =
      12 *
      shake *
      trauma *
      trauma *
      (reduced ? MOTION.CameraShake.reduced.factor : 1);
    this.cameraX = offset === 0 ? 0 : Math.sin(shakeAge * 0.1) * offset;
    this.cameraY = offset === 0 ? 0 : Math.sin(shakeAge * 0.13) * offset * 0.65;
    const damage = progress(
      now - this.damageAt,
      reduced
        ? MOTION.DamageVignette.reduced.durationMs
        : MOTION.DamageVignette.durationMs,
    );
    this.damageFrame.visible = damage < 1;
    this.damageFrame.alpha = reduced ? 0.5 : 0.68 * (1 - easeOutQuad(damage));

    const lastCut = progress(
      now - this.lastCutAt,
      MOTION.LastCutDilation.durationMs,
    );
    this.zoom =
      reduced || this.lastCutAt === NO_TIME
        ? 1
        : 1 + 0.06 * (1 - easeOutQuad(lastCut));
    const spawnAge = now - this.spawnAt;
    const spawn = MOTION.EchoSpawn;
    this.echoAlpha = reduced ? progress(spawnAge, spawn.reduced.durationMs) : 1;
    this.echoScale = reduced
      ? 1
      : 0.86 + 0.14 * springReveal(spawnAge, spawn.durationMs, spawn.easing);
  }

  destroy(): void {
    for (const shard of this.shards) shard.view.destroy({ context: false });
    for (const ring of this.rings) ring.view.destroy({ context: false });
    this.shardGeometry.destroy();
    this.fullRing.destroy();
    this.thinRing.destroy();
    this.damageFrame.destroy();
  }

  private ring(
    x: number,
    y: number,
    color: number,
    now: number,
    reduced: boolean,
  ): void {
    const index = this.nextRing;
    this.nextRing = (index + 1) % SLICE_RING_CAP;
    const geometry = reduced ? this.thinRing : this.fullRing;
    let ring = this.rings[index];
    if (!ring) {
      ring = this.rings[index] = { view: new Graphics(geometry), born: now };
      this.effectsLayer.addChild(ring.view);
    } else if (ring.view.context !== geometry) {
      ring.view.context = geometry;
    }
    ring.born = now;
    ring.view.position.set(x, y);
    ring.view.tint = reduced ? color : 0xf4f1ea;
  }

  private burst(
    event: Readonly<SimEvent>,
    color: number,
    now: number,
    count: number,
  ): void {
    const limit = this.lowQuality ? LOW_SHARD_CAP : SHARD_CAP;
    for (let i = 0; i < count; i++) {
      const index = this.nextShard;
      this.nextShard = (index + 1) % limit;
      let shard = this.shards[index];
      if (!shard) {
        shard = this.shards[index] = {
          view: new Graphics(this.shardGeometry),
          born: now,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          angle: 0,
        };
        this.particlesLayer.addChild(shard.view);
      }
      const angle =
        (i / count) * Math.PI * 2 + ((event.entity + event.tick) % 17) * 0.31;
      const speed = 160 + ((i * 31 + event.entity) % 100);
      shard.born = now;
      shard.x = event.x;
      shard.y = event.y;
      shard.vx = Math.cos(angle) * speed;
      shard.vy = Math.sin(angle) * speed;
      shard.angle = angle;
      shard.view.tint = color;
    }
  }

  private age(now: number, born: number): number {
    if (this.lastCutAt === NO_TIME) return now - born;
    const last = Math.min(
      now,
      this.lastCutAt + MOTION.LastCutDilation.durationMs,
    );
    return (
      now - born - 0.75 * Math.max(0, last - Math.max(this.lastCutAt, born))
    );
  }
}
