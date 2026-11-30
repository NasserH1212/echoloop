import type { GraphicsContext } from 'pixi.js';

const ACTOR_COLORS = [
  0xf4f1ea, 0x3fe0ff, 0xff3f8e, 0xffb23f, 0x5cffb0, 0x9b7bff,
];
const DASHED = [
  [0.03, 0.34],
  [0.54, 0.87],
] as const;
const DOTTED = [
  [0.12, 0.16],
  [0.42, 0.46],
  [0.72, 0.76],
] as const;
const DASH_DOT = [
  [0.08, 0.48],
  [0.68, 0.74],
] as const;

export function actorColor(slot: number): number {
  return ACTOR_COLORS[slot]!;
}

export function actorOpacity(slot: number, echoes: number): number {
  return slot === 0 ? 1 : 0.7 - (echoes - slot) * 0.0375;
}

function diamond(radius: number): number[] {
  return [
    radius,
    0,
    -0.15 * radius,
    radius * 0.72,
    -0.78 * radius,
    0,
    -0.15 * radius,
    -radius * 0.72,
  ];
}

export function drawActor(
  context: GraphicsContext,
  radius: number,
  slot: number,
): void {
  const color = actorColor(slot);
  if (slot === 0) {
    context.poly(diamond(radius)).fill(color);
    return;
  }
  const outline = diamond(radius * 1.24);
  if (slot === 1 || slot === 4) {
    context.poly(outline).stroke({ color, width: 4 });
    if (slot === 4)
      context.poly(diamond(radius * 0.9)).stroke({ color, width: 2.5 });
    return;
  }
  const pattern = slot === 2 ? DASHED : slot === 3 ? DOTTED : DASH_DOT;
  for (let index = 0; index < outline.length; index += 2) {
    const next = (index + 2) % outline.length;
    const x = outline[index]!;
    const y = outline[index + 1]!;
    const dx = outline[next]! - x;
    const dy = outline[next + 1]! - y;
    for (const [start, end] of pattern)
      context
        .moveTo(x + dx * start, y + dy * start)
        .lineTo(x + dx * end, y + dy * end);
  }
  context.stroke({ color, width: 4, cap: 'round' });
}
