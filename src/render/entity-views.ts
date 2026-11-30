import { Graphics, GraphicsContext, Text } from 'pixi.js';
import type { Container } from 'pixi.js';
import {
  ENTITY_KIND,
  EVENT,
  MAX_ROUNDS,
  NULL_ENTITY,
} from '../app/greybox-session';
import type { SimEvent, WorldView } from '../app/greybox-session';
import type { MotionLevel } from '../app/reduced-motion-policy';
import { actorOpacity, drawActor } from './actor-style';

const SHAPE_RADIUS = 18;
const COLORS: Readonly<Partial<Record<number, number>>> = {
  [ENTITY_KIND.Drifter]: 0x747b84,
  [ENTITY_KIND.Shield]: 0x8e9a73,
  [ENTITY_KIND.Splitter]: 0xaa8f76,
  [ENTITY_KIND.Sync]: 0x9686b0,
};

export function enemyColor(kind: number): number {
  return COLORS[kind] ?? 0x747b84;
}

function enemyGeometry(
  contrast: boolean,
): Readonly<Partial<Record<number, GraphicsContext>>> {
  const polygon = (kind: number, points: number[]) =>
    new GraphicsContext()
      .poly(points)
      .fill(contrast ? 0x525868 : enemyColor(kind))
      .stroke({
        color: contrast ? 0xf4f1ea : 0xbfc6cc,
        width: contrast ? 3 : 1.5,
      });
  return {
    [ENTITY_KIND.Drifter]: polygon(
      ENTITY_KIND.Drifter,
      [18, 0, 9, 15.6, -9, 15.6, -18, 0, -9, -15.6, 9, -15.6],
    ),
    [ENTITY_KIND.Shield]: polygon(
      ENTITY_KIND.Shield,
      [16, -12, 16, 12, -5, 17, -18, 0, -5, -17],
    )
      .moveTo(16, -12)
      .lineTo(16, 12)
      .stroke({ color: 0xf4f1ea, width: contrast ? 5 : 3 }),
    [ENTITY_KIND.Splitter]: polygon(
      ENTITY_KIND.Splitter,
      [0, -19, 17, 12, -17, 12],
    ),
    [ENTITY_KIND.Sync]: polygon(
      ENTITY_KIND.Sync,
      [-12, -12, 12, -12, 12, 12, -12, 12],
    ),
  };
}

interface EchoReveal {
  readonly spawningSlot: number;
  readonly echoScale: number;
  readonly echoAlpha: number;
}

interface EntityLayers {
  readonly echoes: Container;
  readonly enemies: Container;
  readonly player: Container;
  readonly hitboxes: Container;
}

export class EntityViews {
  private readonly layers: EntityLayers;
  private readonly shapes: Graphics[] = [];
  private readonly circles: Graphics[] = [];
  private readonly rings: Graphics[] = [];
  private readonly priming = new Map<
    number,
    { tick: number; duration: number }
  >();
  private readonly actorGeometry = Array.from(
    { length: MAX_ROUNDS },
    (_, slot) => {
      const context = new GraphicsContext();
      drawActor(context, SHAPE_RADIUS, slot);
      return context;
    },
  );
  private readonly enemyGeometry = enemyGeometry(false);
  private readonly contrastGeometry = enemyGeometry(true);
  private readonly ringGeometry = new GraphicsContext()
    .circle(0, 0, 21)
    .stroke({ color: 0xf4f1ea, width: 1.8 });
  private readonly hitboxGeometry = new GraphicsContext()
    .circle(0, 0, SHAPE_RADIUS)
    .stroke({ color: 0xf4f1ea, width: 1, alpha: 0.55 });
  private readonly liveLabel = new Text({
    text: 'YOU',
    style: {
      fontFamily: 'JetBrains Mono',
      fontSize: 16,
      fontWeight: '700',
      fill: 0xf4f1ea,
      stroke: { color: 0x07080c, width: 5, join: 'round' },
    },
  });

  constructor(layers: EntityLayers) {
    this.layers = layers;
    this.liveLabel.anchor.set(0.5);
    this.liveLabel.visible = false;
  }

  onEvent(event: Readonly<SimEvent>): void {
    if (event.type === EVENT.SyncPrimed)
      this.priming.set(event.entity, {
        tick: event.tick,
        duration: event.value,
      });
  }

  resetEffects(): void {
    this.priming.clear();
  }

  draw(
    view: WorldView | undefined,
    alpha: number,
    echoes: number,
    showHitboxes: boolean,
    tick = 0,
    level: MotionLevel = 'full',
    rewinding = false,
    reveal?: EchoReveal,
    highContrast = false,
    playerScale = 1,
    showPlayerLabel = false,
  ): void {
    this.layers.hitboxes.visible = showHitboxes;
    this.liveLabel.visible = false;
    const liveX = view ? interpolate(view.previousX[0]!, view.x[0]!, alpha) : 0;
    const liveY = view ? interpolate(view.previousY[0]!, view.y[0]!, alpha) : 0;
    const highWater = view?.highWater ?? 0;
    for (
      let index = 0;
      index < Math.max(highWater, this.shapes.length);
      index++
    ) {
      let shape = this.shapes[index];
      let hitbox = this.circles[index];
      if (this.rings[index]) this.rings[index]!.visible = false;
      if (!view || index >= highWater || view.entityAt(index) === NULL_ENTITY) {
        if (shape) shape.visible = false;
        if (hitbox) hitbox.visible = false;
        continue;
      }
      const kind = view.kind[index]!;
      const actor = kind === ENTITY_KIND.Actor;
      const slot = view.actorSlot[index]!;
      const geometry = actor
        ? this.actorGeometry[slot]!
        : (highContrast ? this.contrastGeometry : this.enemyGeometry)[kind]!;
      const layer = actor
        ? slot === 0
          ? this.layers.player
          : this.layers.echoes
        : this.layers.enemies;
      if (!shape) shape = this.shapes[index] = new Graphics(geometry);
      if (shape.context !== geometry) shape.context = geometry;
      if (shape.parent !== layer) layer.addChild(shape);

      const previousX = view.previousX[index]!;
      const previousY = view.previousY[index]!;
      const x = previousX + (view.x[index]! - previousX) * alpha;
      const y = previousY + (view.y[index]! - previousY) * alpha;
      const scale = view.radius[index]! / SHAPE_RADIUS;
      const stretch = actor && view.dashTicks[index]! > 0 ? 1.22 : 1;
      shape.visible = true;
      shape.position.set(x, y);
      const spawning = actor && slot !== 0 && reveal?.spawningSlot === slot;
      const overlap =
        actor && slot > 0
          ? echoOverlapScale(
              x - liveX,
              y - liveY,
              view.radius[0]! + view.radius[index]!,
            )
          : 1;
      const visualScale =
        scale *
        (spawning ? reveal.echoScale : actor && slot === 0 ? playerScale : 1) *
        overlap;
      shape.scale.set(visualScale * stretch, visualScale);
      shape.rotation =
        actor || kind === ENTITY_KIND.Shield
          ? Math.atan2(view.facingY[index]!, view.facingX[index]!)
          : 0;
      shape.alpha = actor
        ? actorOpacity(slot, echoes) * (spawning ? reveal.echoAlpha : 1)
        : 1;
      if (actor && slot === 0 && showPlayerLabel) {
        if (!this.liveLabel.parent) this.layers.player.addChild(this.liveLabel);
        this.liveLabel.visible = true;
        this.liveLabel.position.set(x, y < 57 ? y + 44 : y - 44);
      }

      if (kind === ENTITY_KIND.Sync && view.primedSlotPlusOne[index]) {
        let ring = this.rings[index];
        if (!ring) {
          ring = this.rings[index] = new Graphics(this.ringGeometry);
          this.layers.enemies.addChild(ring);
        }
        ring.visible = true;
        ring.position.set(x, y);
        ring.scale.set(scale);
        const primed =
          level === 'full' && !rewinding
            ? this.priming.get(view.entityAt(index))
            : undefined;
        ring.alpha = primed
          ? 1 -
            0.65 *
              Math.min(
                1,
                Math.max(0, (tick - 1 - primed.tick) / primed.duration),
              )
          : 1;
      }

      if (showHitboxes) {
        if (!hitbox) {
          hitbox = this.circles[index] = new Graphics(this.hitboxGeometry);
          this.layers.hitboxes.addChild(hitbox);
        }
        hitbox.visible = true;
        hitbox.position.set(x, y);
        hitbox.scale.set(scale);
      }
    }
  }

  destroy(): void {
    for (const shape of this.shapes) shape?.destroy({ context: false });
    for (const hitbox of this.circles) hitbox?.destroy({ context: false });
    for (const ring of this.rings) ring?.destroy({ context: false });
    for (const geometry of this.actorGeometry) geometry.destroy();
    for (const geometry of Object.values(this.enemyGeometry))
      geometry?.destroy();
    for (const geometry of Object.values(this.contrastGeometry))
      geometry?.destroy();
    this.ringGeometry.destroy();
    this.hitboxGeometry.destroy();
    this.liveLabel.destroy();
  }
}

function interpolate(previous: number, current: number, alpha: number): number {
  return previous + (current - previous) * alpha;
}

export function echoOverlapScale(
  dx: number,
  dy: number,
  reach: number,
): number {
  return 1 + 0.38 * Math.max(0, 1 - Math.hypot(dx, dy) / reach);
}
