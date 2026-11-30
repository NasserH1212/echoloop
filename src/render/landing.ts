import { Application, Container, Graphics } from 'pixi.js';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../app/greybox-session';
import type {
  SimEvent,
  SpatialGridView,
  WorldView,
} from '../app/greybox-session';
import type { MotionLevel } from '../app/reduced-motion-policy';
import { CombatEffects } from '../fx/combat-effects';
import { ArenaPostEffects } from './arena-post-effects';
import type { PostEffectName } from './arena-post-effects';
import { DashTrails } from './dash-trails';
import { enemyColor, EntityViews } from './entity-views';
import { SpatialGridOverlay } from './spatial-grid';

export interface PresentationPose {
  readonly zoom: number;
  readonly playerScale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly highContrast: boolean;
  readonly playerLabel: boolean;
}

export async function mountLanding(host: HTMLElement) {
  const app = new Application();

  await app.init({
    width: 1,
    height: 1,
    autoDensity: true,
    backgroundAlpha: 0,
    antialias: true,
    autoStart: false,
    preference: 'webgl',
  });

  const scene = new Container();
  const viewport = new Container();
  const world = new Container();
  const centerX = ARENA_WIDTH / 2;
  const centerY = ARENA_HEIGHT / 2;
  world.pivot.set(centerX, centerY);
  world.position.set(centerX, centerY);
  const frame = new Graphics()
    .rect(1, 1, ARENA_WIDTH - 2, ARENA_HEIGHT - 2)
    .stroke({ color: 0x55565b, width: 2 });
  const grid = new Container();
  const trailsLayer = new Container();
  const echoes = new Container();
  const enemies = new Container();
  const player = new Container();
  const particles = new Container();
  const effects = new Container();
  const hitboxes = new Container();
  world.addChild(
    frame,
    grid,
    trailsLayer,
    echoes,
    enemies,
    player,
    particles,
    effects,
    hitboxes,
  );
  viewport.addChild(world);
  scene.addChild(viewport);
  app.stage.addChild(scene);
  const gridOverlay = new SpatialGridOverlay(grid);
  const trails = new DashTrails(trailsLayer);
  const views = new EntityViews({ echoes, enemies, player, hitboxes });
  const feedback = new CombatEffects(particles, effects);
  let lowQuality = false;
  let postEffects: ArenaPostEffects | undefined;
  const renderer = app.renderer;
  if (
    'gl' in renderer &&
    typeof WebGL2RenderingContext !== 'undefined' &&
    renderer.gl instanceof WebGL2RenderingContext
  ) {
    try {
      postEffects = new ArenaPostEffects(scene, renderer.screen, renderer.gl);
    } catch (error) {
      console.warn('Arena post-processing is unavailable.', error);
    }
  }

  app.canvas.setAttribute('aria-hidden', 'true');
  host.prepend(app.canvas);

  let resizePending = true;
  let width = 0;
  let height = 0;
  let resolution = 0;
  function requestResize(): void {
    resizePending = true;
  }
  const observer = new ResizeObserver(requestResize);
  observer.observe(host);
  window.addEventListener('resize', requestResize);

  function resize(): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (!resizePending && dpr === resolution) return;
    resizePending = false;
    const bounds = host.getBoundingClientRect();
    const nextWidth = Math.round(bounds.width);
    const nextHeight = Math.round(bounds.height);
    if (nextWidth < 1 || nextHeight < 1) return;
    if (nextWidth === width && nextHeight === height && dpr === resolution)
      return;
    width = nextWidth;
    height = nextHeight;
    resolution = dpr;
    app.renderer.resize(width, height, resolution);
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    viewport.scale.set(width / ARENA_WIDTH, height / ARENA_HEIGHT);
  }

  return {
    get particleCount() {
      return feedback.particleCount;
    },
    get postEffectsAvailable() {
      return postEffects !== undefined;
    },
    get activePostEffects() {
      return postEffects?.activeNames;
    },
    setPostEffect(name: PostEffectName, enabled: boolean) {
      postEffects?.enable(name, enabled);
    },
    setLowQuality(low: boolean) {
      lowQuality = low;
      feedback.setLowQuality(low);
    },
    holdsResult(now: number) {
      return feedback.holdsResult(now);
    },
    onEvent(event: Readonly<SimEvent>, now: number, level: MotionLevel) {
      feedback.onEvent(event, now, level, enemyColor(event.kind));
      views.onEvent(event);
    },
    clearEffects() {
      feedback.clear();
      views.resetEffects();
    },
    recordTrails(view: WorldView, tick: number) {
      trails.record(view, tick);
    },
    resetTrails() {
      trails.clear();
    },
    draw(
      view: WorldView | undefined,
      alpha: number,
      echoes: number,
      tick: number,
      showTrails: boolean,
      showHitboxes: boolean,
      spatial: SpatialGridView | undefined,
      now: number,
      level: MotionLevel,
      shake: number,
      rewindProgress: number | undefined,
      pose?: PresentationPose,
    ) {
      resize();
      feedback.draw(now, level, shake);
      world.position.set(
        centerX + feedback.cameraX + (pose?.offsetX ?? 0) / viewport.scale.x,
        centerY + feedback.cameraY + (pose?.offsetY ?? 0) / viewport.scale.y,
      );
      world.scale.set(feedback.zoom * (pose?.zoom ?? 1));
      gridOverlay.draw(spatial);
      trails.draw(tick, alpha, echoes, showTrails, level === 'reduced');
      views.draw(
        view,
        alpha,
        echoes,
        showHitboxes,
        tick,
        level,
        rewindProgress !== undefined,
        feedback,
        pose?.highContrast,
        pose?.playerScale,
        pose?.playerLabel,
      );
      postEffects?.prepare(
        view !== undefined,
        level,
        rewindProgress ?? 0,
        feedback,
        world,
        viewport,
        !lowQuality,
      );
      try {
        app.render();
      } catch (error) {
        if (!postEffects?.active) throw error;
        postEffects.destroy();
        postEffects = undefined;
        console.warn(
          'Arena post-processing stopped. Rendering without filters.',
          error,
        );
        app.render();
      }
    },
    destroy() {
      observer.disconnect();
      window.removeEventListener('resize', requestResize);
      postEffects?.destroy();
      trails.destroy();
      views.destroy();
      feedback.destroy();
      app.destroy({ removeView: true }, { children: true });
    },
  };
}
