import { Container, Graphics } from 'pixi.js';
import { expect, it } from 'vitest';
import { GreyboxSession } from '../../src/app/greybox-session';
import { loadGreybox } from '../../src/app/load-greybox';
import { GameLoop } from '../../src/app/loop/game-loop';
import { INPUT_BIT } from '../../src/core/types';
import tuningData from '../../src/data/tuning.json';
import { DashTrails, TRAIL_TICKS } from '../../src/render/dash-trails';
import { EntityViews } from '../../src/render/entity-views';

const config = loadGreybox({
  ...tuningData,
  greybox: {
    ...tuningData.greybox,
    drifters: [{ x: 300, y: 150, vx: 0, vy: 0 }],
  },
});
const DASH_AT = 20;

function setupViews() {
  const stage = new Container();
  const echoes = new Container();
  const enemies = new Container();
  const player = new Container();
  const hitboxes = new Container();
  stage.addChild(echoes, enemies, player, hitboxes);
  return {
    stage,
    echoes,
    enemies,
    player,
    hitboxes,
    views: new EntityViews({ echoes, enemies, player, hitboxes }),
  };
}

function playFirstRound(session: GreyboxSession): void {
  for (let tick = 0; tick < 1200; tick++)
    session.step(
      tick === DASH_AT ? INPUT_BIT.Right | INPUT_BIT.Dash : INPUT_BIT.Right,
    );
  expect(session.phase).toBe('rewind');
  session.advanceRewind(300);
  expect(session.phase).toBe('run');
}

it.each([60, 120, 144])(
  'interpolates actual player and Echo scene objects on a synthetic %i Hz clock',
  (hz) => {
    const session = new GreyboxSession(config, 'reduced');
    const { views, stage, player, echoes } = setupViews();
    session.play();
    playFirstRound(session);
    let time = 0;
    let pending: (() => void) | undefined;
    let frames = 0;
    const loop = new GameLoop({
      now: () => time,
      requestFrame(callback) {
        pending = callback;
        return 1;
      },
      cancelFrame() {
        pending = undefined;
      },
      onStep: () =>
        session.step(
          session.tick === DASH_AT
            ? INPUT_BIT.Left | INPUT_BIT.Dash
            : INPUT_BIT.Left,
        ),
      onRender(alpha, interval) {
        if (interval > 0) frames++;
        views.draw(session.view, alpha, session.echoes, false);
        // Fixed-step interpolation trails the presentation clock by one tick.
        const elapsedTicks = Math.max(0, (time * 60) / 1000 - 1);
        const dashTicks = Math.min(
          config.tuning.dashTicks,
          Math.max(0, elapsedTicks - DASH_AT),
        );
        const travel =
          config.tuning.movePerTick * (elapsedTicks - dashTicks) +
          config.tuning.dashPerTick * dashTicks;
        expect(player.children[0]?.x).toBeCloseTo(
          config.wave.actorSpawn.x - travel,
          8,
        );
        expect(echoes.children[0]?.x).toBeCloseTo(
          config.wave.actorSpawn.x + travel,
          8,
        );
      },
    });
    loop.start();
    for (let frame = 0; frame <= hz; frame++) {
      time = (frame * 1000) / hz;
      expect(pending).toBeDefined();
      pending!();
    }
    expect(frames).toBe(hz);
    expect(session.tick).toBe(60);
    loop.stop();
    views.destroy();
    stage.destroy({ children: true });
  },
);

it('reuses an index view across the reset and distinguishes overlapping actors by shape and layer', () => {
  const session = new GreyboxSession(config, 'reduced');
  const { stage, views, player, enemies, echoes } = setupViews();
  session.play();
  views.draw(session.view, 1, 0, false);
  const oldIndexOne = enemies.children[0];
  playFirstRound(session);
  const beforeRender = session.hash();
  views.draw(session.view, 1, 1, true);
  const solid = player.children[0] as Graphics;
  const outline = echoes.children[0] as Graphics;
  expect(outline).toBe(oldIndexOne);
  expect(outline.position.x).toBe(solid.position.x);
  expect(outline.position.y).toBe(solid.position.y);
  expect(solid.context.instructions.map(({ action }) => action)).toEqual([
    'fill',
  ]);
  expect(outline.context.instructions.map(({ action }) => action)).toEqual([
    'stroke',
  ]);
  expect(outline.context.bounds.width).toBeGreaterThan(
    solid.context.bounds.width,
  );
  expect(solid.alpha).toBe(1);
  expect(outline.alpha).toBe(0.7);
  expect(stage.children.indexOf(echoes)).toBeLessThan(
    stage.children.indexOf(player),
  );
  expect(session.hash()).toBe(beforeRender);
  views.destroy();
  stage.destroy({ children: true });
});

it('ages trail views on ticks plus alpha and reuses the points after reset', () => {
  const session = new GreyboxSession(config, 'reduced');
  const stage = new Container();
  const trails = new DashTrails(stage);
  session.play();
  session.step(INPUT_BIT.Right | INPUT_BIT.Dash);
  trails.record(session.view, session.tick);
  trails.draw(1, 0.25, 0, true);
  expect(stage.children).toHaveLength(1);
  const point = stage.children[0]!;
  expect(point.x).toBe(config.wave.actorSpawn.x);
  const youngAlpha = point.alpha;
  trails.draw(1, 0.75, 0, true);
  expect(point.alpha).toBeLessThan(youngAlpha);
  trails.draw(1 + TRAIL_TICKS, 0, 0, true);
  expect(point.visible).toBe(false);
  trails.clear();
  trails.draw(1, 0, 0, true);
  expect(point.visible).toBe(false);
  trails.record(session.view, 1);
  trails.draw(1, 0, 0, true);
  expect(stage.children[0]).toBe(point);
  expect(point.visible).toBe(true);
  trails.destroy();
  stage.destroy();
});
