import { Graphics, GraphicsContext } from 'pixi.js';
import type { Container } from 'pixi.js';
import { ENTITY_KIND, MAX_ROUNDS } from '../app/greybox-session';
import type { WorldView } from '../app/greybox-session';
import { actorColor, actorOpacity } from './actor-style';

export const TRAIL_TICKS = 8;
const POINT_COUNT = MAX_ROUNDS * TRAIL_TICKS;

export class DashTrails {
  private readonly time = new Float64Array(POINT_COUNT).fill(-Infinity);
  private readonly x = new Float64Array(POINT_COUNT);
  private readonly y = new Float64Array(POINT_COUNT);
  private readonly radius = new Float64Array(POINT_COUNT);
  private readonly geometry = new GraphicsContext()
    .circle(0, 0, 1)
    .fill(0xffffff);
  private readonly points: Graphics[] = [];
  private readonly layer: Container;

  constructor(layer: Container) {
    this.layer = layer;
  }

  clear(): void {
    this.time.fill(-Infinity);
  }

  record(view: WorldView, tick: number): void {
    for (let index = 0; index < Math.min(MAX_ROUNDS, view.highWater); index++) {
      if (view.kind[index] !== ENTITY_KIND.Actor || view.dashTicks[index] === 0)
        continue;
      const x = view.previousX[index]!;
      const y = view.previousY[index]!;
      if (x === view.x[index] && y === view.y[index]) continue;
      const slot = view.actorSlot[index]!;
      const point = slot * TRAIL_TICKS + (tick % TRAIL_TICKS);
      this.time[point] = tick;
      this.x[point] = x;
      this.y[point] = y;
      this.radius[point] = view.radius[index]!;
    }
  }

  draw(
    tick: number,
    alpha: number,
    echoes: number,
    visible: boolean,
    reduced = false,
  ): void {
    this.layer.visible = visible;
    if (!visible) return;
    const duration = reduced ? TRAIL_TICKS / 2 : TRAIL_TICKS;
    for (let index = 0; index < POINT_COUNT; index++) {
      const slot = Math.floor(index / TRAIL_TICKS);
      const age = tick + alpha - this.time[index]!;
      let point = this.points[index];
      if (slot > echoes || age < 0 || age >= duration) {
        if (point) point.visible = false;
        continue;
      }
      if (!point) {
        point = this.points[index] = new Graphics(this.geometry);
        point.tint = actorColor(slot);
        this.layer.addChild(point);
      }
      const life = 1 - age / duration;
      point.visible = true;
      point.position.set(this.x[index]!, this.y[index]!);
      point.scale.set(this.radius[index]! * (0.17 + life * 0.28));
      point.alpha = life * actorOpacity(slot, echoes) * 0.45;
    }
  }

  destroy(): void {
    for (const point of this.points) point?.destroy({ context: false });
    this.geometry.destroy();
  }
}
