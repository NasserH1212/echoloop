import { AttractPlayer } from './app/attract-player';
import { CombatClock } from './app/combat-clock';
import { EchoEfficiency, echoRank } from './app/echo-efficiency';
import { readGameSettings, writeGameSettings } from './app/game-settings';
import type { GameSettings } from './app/game-settings';
import {
  EVENT,
  GreyboxSession,
  MAX_ROUNDS,
  TICK_RATE,
} from './app/greybox-session';
import type { SimEvent } from './app/greybox-session';
import { DEFAULT_BINDINGS, KEY_ACTIONS, keyLabel } from './app/key-bindings';
import { launchOptions } from './app/launch-options';
import { loadCampaign } from './app/load-campaign';
import { AdaptiveQuality } from './app/loop/adaptive-quality';
import { FrameStats } from './app/loop/frame-stats';
import { GameLoop, runWhileVisible } from './app/loop/game-loop';
import { MINIMAL_FADE_MS, MOTION, springReveal } from './app/motion-registry';
import { ReducedMotionPolicy } from './app/reduced-motion-policy';
import { SceneHost } from './app/scene-host';
import type { SceneName } from './app/scene-host';
import { GameAudio } from './audio/game-audio';
import type { Scene, SceneContext } from './core/types';
import { attachKeyboard } from './input/keyboard';
import type { KeyboardInput } from './input/keyboard';
import { POST_EFFECT_NAMES } from './render/arena-post-effects';
import { mountLanding } from './render/landing';
import { isTimerUrgent, RoundTimer } from './ui/round-timer';
import {
  animateScoped,
  cameraDive,
  enterArena,
  hoverStart,
  revealTitle,
} from './ui/scene-motion';
import { SettingsPanel } from './ui/settings-panel';
import { TickReadout } from './ui/tick-readout';
import './ui/landing.css';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const target = document.querySelector<T>('#' + id);
  if (!target) throw new Error('Required element #' + id + ' is missing.');
  return target;
}

const arena = element('arena');
const surface = element('arena-surface');
const bootStatus = element('boot-status');
const status = element('render-status');
const title = element('start-panel');
const start = element<HTMLButtonElement>('start-round');
const mobileNote = element('mobile-note');
const panel = element('round-panel');
const action = element<HTMLButtonElement>('round-action');
const message = element('round-message');
const detail = element('round-detail');
const hint = element('run-hint');
const hud = element('round-hud');
const time = element('round-time');
const roundNumber = element('round-number');
const waveNumber = element('wave-number');
const echoLegend = element('echo-legend');
const pips = element('round-pips');
const dash = element('dash-cooldown');
const rewindBanner = element('rewind-banner');
const rewindShade = element('rewind-shade');
const fixturePanel = element('fixture-panel');
const fixtureHash = element('fixture-hash');
const debugCounts = element('debug-counts');
const debugTiming = element('debug-timing');
const gridButton = element<HTMLButtonElement>('toggle-spatial-grid');
const hitboxesButton = element<HTMLButtonElement>('toggle-hitboxes');
const trailsButton = element<HTMLButtonElement>('toggle-trails');
const postButtons = POST_EFFECT_NAMES.map((name) => ({
  name,
  button: element<HTMLButtonElement>('toggle-' + name),
}));
const roundTimer = new RoundTimer(element('arena-timer'));
const readout = new TickReadout(element('tick-readout'));
const stats = new FrameStats();
const quality = new AdaptiveQuality();
const combatClock = new CombatClock();
const audio = new GameAudio();
const efficiency = new EchoEfficiency();
const rootScope = new AbortController();
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const pointerQuery = window.matchMedia('(pointer: coarse)');
let settings = readGameSettings();
const motion = new ReducedMotionPolicy(
  motionQuery.matches,
  settings.feedback.motion,
);
const settingsPanel = new SettingsPanel(
  element('settings-panel'),
  () => settings,
  applySettings,
);

type Renderer = Awaited<ReturnType<typeof mountLanding>>;
let renderer: Renderer | undefined;
let campaign: ReturnType<typeof loadCampaign>;
let launch: ReturnType<typeof launchOptions>;
let session: GreyboxSession | undefined;
let attract: AttractPlayer | undefined;
let keyboard: KeyboardInput | undefined;
let waveId = 1;
let debugOpen = false;
let showGrid = false;
let showHitboxes = false;
let showTrails = true;
let bloomDebug = true;
let droppedEventTick = -1;
let eventTime = 0;
let lastDebugRefresh = -Infinity;
let introStart = -Infinity;
let titleLeaving = false;
let firstSlice = false;
let coachedEcho = false;
let coachingEcho = false;
let movementHint = '';
let resultScope: AbortSignal | undefined;
const pose = {
  zoom: 1,
  playerScale: 1,
  offsetX: 0,
  offsetY: 0,
  highContrast: settings.highContrast,
  playerLabel: false,
};
let targetX = 0;
let targetY = 0;

function scoped(
  enter: (context: SceneContext, signal: AbortSignal) => void,
  update: Scene['update'] = () => {},
): Scene {
  let scope: AbortController;
  return {
    enter(context) {
      scope = new AbortController();
      enter(context, scope.signal);
    },
    update,
    exit() {
      scope.abort();
    },
  };
}

function listen(
  node: HTMLElement,
  event: string,
  handler: () => void,
  signal: AbortSignal,
): void {
  node.addEventListener(event, handler, { signal });
}

function showError(text: string, error: unknown): void {
  status.textContent = text;
  status.hidden = false;
  bootStatus.hidden = true;
  start.disabled = true;
  action.disabled = true;
  rewindShade.hidden = true;
  console.error(text, error);
}

function text(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

function settingsOpen(): void {
  audio.play('ui');
  settingsPanel.open();
}

function syncMotion(): void {
  const previous = motion.level;
  motion.apply(motionQuery.matches, settings.feedback.motion);
  surface.dataset.motion = motion.level;
  arena.dataset.motion = motion.level;
  trailsButton.disabled = motion.level === 'minimal';
  if (previous === motion.level) return;
  session?.setMotionLevel(motion.level);
  renderer?.clearEffects();
  combatClock.cancel(performance.now());
  droppedEventTick = -1;
}

function applySettings(next: GameSettings): void {
  settings = next;
  writeGameSettings(settings);
  syncMotion();
  applyAppearance();
  audio.play('ui');
}

function applyAppearance(): void {
  document.documentElement.style.fontSize = settings.textScale * 100 + '%';
  arena.toggleAttribute('data-high-contrast', settings.highContrast);
  surface.style.setProperty(
    '--grid-period',
    MOTION.GridPulse.durationMs + 'ms',
  );
  pose.highContrast = settings.highContrast;
  renderer?.setPostEffect('bloom', settings.bloom && bloomDebug);
  audio.applySettings(settings.feedback);
  const directions = KEY_ACTIONS.slice(0, 4);
  const keys = settings.keys;
  const standard = directions.every(
    (key) => keys[key].join() === DEFAULT_BINDINGS[key].join(),
  );
  const move = standard
    ? 'WASD or arrows'
    : directions.map((key) => keyLabel(keys[key][0]!)).join('/');
  movementHint =
    move +
    ' to move · ' +
    keyLabel(keys.Dash[0]!) +
    ' to dash through enemies.';
}

function openWave(id: number): GreyboxSession {
  const config = campaign.configFor(id, launch.seed);
  waveId = id;
  text(waveNumber, 'WAVE ' + id + '/' + campaign.waveCount);
  return new GreyboxSession(config, motion.level);
}

function layout(phase: SceneName): void {
  arena.dataset.phase = phase;
  const inGame =
    phase === 'run' ||
    phase === 'pause' ||
    phase === 'rewind' ||
    phase === 'results';
  title.hidden = phase !== 'title';
  title.inert = phase !== 'title';
  if (phase === 'title') title.removeAttribute('aria-hidden');
  else title.setAttribute('aria-hidden', 'true');
  hud.hidden = !inGame || launch.capture;
  hint.hidden = true;
  panel.hidden = true;
  fixturePanel.hidden = !inGame || launch.capture || !debugOpen;
  rewindBanner.hidden = phase !== 'rewind' || launch.capture;
  rewindShade.hidden = true;
  element('tick-readout').hidden = launch.capture;
}

function drawHud(game: GreyboxSession): void {
  if (hud.hidden) return;
  const ticks = game.remainingTicks;
  const seconds = (Math.ceil((ticks * 10) / TICK_RATE) / 10).toFixed(1);
  text(time, 'TIME ' + seconds);
  time.toggleAttribute('data-urgent', isTimerUrgent(ticks));
  text(
    roundNumber,
    'ROUND ' + game.round + '/' + MAX_ROUNDS + ' · ECHOES ' + game.echoes,
  );
  text(
    pips,
    'PIPS ' +
      game.pips +
      '/' +
      game.maxPips +
      ' · ENEMIES LEFT ' +
      game.remainingEnemies,
  );
  const cooldown = game.dashReadyIn;
  text(
    dash,
    cooldown === 0
      ? 'DASH READY'
      : 'DASH ' +
          (Math.ceil((cooldown * 10) / TICK_RATE) / 10).toFixed(1) +
          's',
  );
  dash.toggleAttribute('data-ready', cooldown === 0);
  echoLegend.hidden = game.echoes === 0;
}

function drawHint(game: GreyboxSession): void {
  if (launch.capture || scenes.name !== 'run') return;
  let copy = '';
  if (coachingEcho && game.round === 2 && game.tick < 240)
    copy =
      'Your Echo repeats your last round. Take another path and cut enemies together.';
  else if (game.round === 1) {
    if (game.remainingTicks <= 180 || (firstSlice && game.tick < 300))
      copy = 'Enemies left when time runs out? This run returns as an Echo.';
    else if (!firstSlice) {
      copy = movementHint;
    } else if (game.tick < 540) {
      if (waveId === 4) copy = 'Dash through Shields from behind.';
      if (waveId === 7)
        copy =
          'Splitters leave two protected children. Give them a moment before cutting again.';
      if (waveId === 9)
        copy = 'A Sync needs two different actors to cut it almost together.';
    }
  } else if (!firstSlice) copy = movementHint;
  hint.hidden = !copy;
  text(hint, copy);
}

function resultText(game: GreyboxSession): string {
  const best = efficiency.bestFor(launch.seed, waveId);
  const par = campaign.parFor(waveId, launch.seed);
  const used = 'Echoes used ' + game.echoes;
  if (par === undefined) return used + ' · par unproven';
  return (
    used +
    ' · par ' +
    par +
    ' · rank ' +
    echoRank(game.echoes, par) +
    ' · best ' +
    echoRank(best ?? game.echoes, par)
  );
}

function showPanel(phase: 'pause' | 'results', signal: AbortSignal): void {
  const game = session!;
  panel.hidden = false;
  const cleared = game.outcome === 'cleared';
  const won = cleared && waveId === campaign.waveCount;
  text(
    message,
    phase === 'pause'
      ? 'Round paused'
      : won
        ? launch.wave === 1
          ? 'Campaign cleared'
          : 'Final wave cleared'
        : cleared
          ? 'Wave cleared'
          : game.pips
            ? 'Out of rounds'
            : 'Out of pips',
  );
  text(
    action,
    phase === 'pause'
      ? 'Resume'
      : won
        ? 'Replay wave'
        : cleared
          ? 'Next wave'
          : 'Retry',
  );
  detail.hidden = !cleared;
  if (cleared) text(detail, resultText(game));
  drawHud(game);
  if (document.hasFocus()) action.focus({ preventScroll: true });
  if (motion.level === 'full') {
    const duration =
      phase === 'pause'
        ? MOTION.MenuTransition.durationMs
        : won
          ? MOTION.WinSequence.durationMs
          : cleared
            ? MOTION.WaveClearCard.durationMs
            : MOTION.LoseSequence.durationMs;
    animateScoped(
      panel,
      won
        ? [
            { opacity: 0.6, transform: 'translateY(0.55rem) scale(.98)' },
            {
              opacity: 1,
              transform: 'none',
              borderColor: '#3fe0ff',
              offset: 0.25,
            },
            { opacity: 1, transform: 'none', borderColor: '#657181' },
          ]
        : [
            { opacity: 0.25, transform: 'translateY(0.55rem)' },
            { opacity: 1, transform: 'none' },
          ],
      { duration, easing: MOTION.MenuTransition.easing },
      signal,
    );
  } else if (phase === 'pause' || !cleared) {
    animateScoped(
      panel,
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: MINIMAL_FADE_MS, easing: 'ease-out' },
      signal,
    );
  }
}

function bindPanel(signal: AbortSignal): void {
  listen(action, 'click', startOrResume, signal);
  listen(element('panel-settings'), 'click', settingsOpen, signal);
  listen(
    element('return-title'),
    'click',
    () => {
      settingsPanel.close();
      session = openWave(launch.wave);
      coachedEcho = coachingEcho = false;
      scenes.activate('title');
    },
    signal,
  );
  signal.addEventListener('abort', () => settingsPanel.close(), { once: true });
}

function resetPresentation(): void {
  renderer?.resetTrails();
  renderer?.clearEffects();
  combatClock.cancel(performance.now());
  droppedEventTick = -1;
}

function rebaseLoop(): void {
  loop.stop();
  loop.start();
  stats.reset();
  quality.resetTiming();
  lastDebugRefresh = -Infinity;
}

function drainEvents(game: GreyboxSession): void {
  eventTime = performance.now();
  game.drainEvents(consumeEvent);
}

function consumeEvent(event: Readonly<SimEvent>): void {
  const level = motion.level;
  if (event.type === EVENT.WaveCleared && waveId === campaign.waveCount)
    audio.play('victory');
  else audio.onEvent(event, eventTime);
  if (event.type === EVENT.EnemySliced) {
    if (event.slot === 0) firstSlice = true;
    if (level === 'full' && combatClock.stopAt(eventTime))
      droppedEventTick = session?.tick ?? -1;
  }
  if (event.type === EVENT.EchoSpawned && event.slot === 1 && !coachedEcho) {
    coachedEcho = coachingEcho = true;
  }
  const startsAt =
    event.type === EVENT.WaveCleared && level === 'full'
      ? combatClock.slowAt(eventTime)
      : eventTime;
  renderer?.onEvent(event, startsAt, level);
}

function showAttractEvent(event: Readonly<SimEvent>): void {
  renderer?.onEvent(event, eventTime, motion.level);
}

function startOrResume(): void {
  const phase = scenes.name;
  if (
    !session ||
    !renderer ||
    document.hidden ||
    (phase !== 'title' && phase !== 'pause' && phase !== 'results')
  )
    return;
  void audio.unlock();
  if (phase === 'pause') {
    session.resume();
    audio.play('ui');
  } else {
    if (session.outcome === 'cleared' && waveId < campaign.waveCount) {
      try {
        session = openWave(waveId + 1);
      } catch (error) {
        showError('The next wave could not load.', error);
        return;
      }
    }
    titleLeaving = phase === 'title';
    introStart = performance.now();
    firstSlice = false;
    coachingEcho = false;
    audio.resetCombo();
    audio.play('start');
    session.play();
    resetPresentation();
  }
  rebaseLoop();
  scenes.activate('run');
}

function pause(): void {
  if (scenes.name !== 'run' || !session) return;
  combatClock.cancel(performance.now());
  session.pause();
  scenes.activate('pause');
}

function debugReadouts(game: GreyboxSession, now: number): void {
  if (now - lastDebugRefresh < 250) return;
  lastDebugRefresh = now;
  const { p50, p95, stepMs, renderMs } = stats.snapshot();
  const post = renderer?.activePostEffects;
  for (const { button } of postButtons) button.disabled = post === undefined;
  text(fixtureHash, 'TICK ' + game.tick + ' · HASH ' + game.hash());
  const effects = post?.join(', ') || (post ? 'off' : 'unavailable');
  text(
    debugCounts,
    'ENTITIES ' +
      (game.remainingEnemies + 1 + game.echoes) +
      ' · ECHOES ' +
      game.echoes +
      ' · PARTICLES ' +
      (renderer?.particleCount ?? 0) +
      ' · SKIPPED ' +
      game.skippedSpawns +
      ' · DROPPED ' +
      game.droppedEvents +
      ' · POST ' +
      effects +
      ' · QUALITY ' +
      (quality.low ? 'LOW' : 'NORMAL'),
  );
  text(
    debugTiming,
    'FRAME p50 ' +
      (p50?.toFixed(2) ?? '—') +
      ' / p95 ' +
      (p95?.toFixed(2) ?? '—') +
      ' ms · SIM ' +
      stepMs.toFixed(2) +
      ' ms · RENDER ' +
      renderMs.toFixed(2) +
      ' ms',
  );
}

function poseForFrame(now: number): void {
  const full = motion.level === 'full';
  const age = now - introStart;
  const showDive =
    full && scenes.name === 'run' && age < MOTION.ArenaDive.durationMs;
  pose.zoom = showDive ? cameraDive(age) : 1;
  pose.playerScale = showDive
    ? 0.32 +
      0.68 *
        springReveal(age, MOTION.EchoSpawn.durationMs, MOTION.EchoSpawn.easing)
    : 1;
  const parallax = full && scenes.name === 'title';
  pose.offsetX = parallax ? targetX : 0;
  pose.offsetY = parallax ? targetY : 0;
  pose.playerLabel =
    !launch?.capture &&
    (scenes.name === 'run' ||
      scenes.name === 'pause' ||
      scenes.name === 'rewind');
}

const loop: GameLoop = new GameLoop({
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
  frameScale: (now, delta) => combatClock.frameScale(now, delta),
  shouldYieldAfterStep: (now) => combatClock.isStopped(now),
  onStep() {
    if (attract) {
      if (attract.step()) resetPresentation();
      eventTime = performance.now();
      attract.drain(showAttractEvent);
      renderer?.recordTrails(attract.view, attract.tick);
      return;
    }
    if (!session || !keyboard) return;
    const measure = !fixturePanel.hidden;
    const before = measure ? performance.now() : 0;
    session.step(keyboard.sample());
    if (measure) stats.recordStep(performance.now() - before);
    drainEvents(session);
    renderer?.recordTrails(session.view, session.tick);
    if (session.outcome === 'cleared')
      efficiency.recordClear(launch.seed, waveId, session.echoes);
    if (session.phase !== 'run') scenes.activate(session.phase);
  },
  onRender(alpha, realDtMs) {
    scenes.update(realDtMs, alpha);
    const phase = scenes.name;
    const now = performance.now();
    const level = motion.level;
    const game = phase !== 'title' && phase !== 'boot' ? session : undefined;
    const interpolate = phase === 'run' && game?.tick !== droppedEventTick;
    const renderAlpha =
      attract?.outcome === 'running' || interpolate ? alpha : 1;
    if (game && !launch.capture) {
      const fraction = interpolate && game.tick > 0 ? 1 - renderAlpha : 0;
      roundTimer.draw(game.remainingTicks + fraction, level);
    } else {
      roundTimer.draw(undefined, level);
    }
    poseForFrame(now);
    const debug = !fixturePanel.hidden && game !== undefined;
    const startRender = debug ? performance.now() : 0;
    try {
      renderer?.draw(
        attract?.view ?? game?.displayView,
        renderAlpha,
        attract?.echoes ?? game?.echoes ?? 0,
        attract?.tick ?? game?.tick ?? 0,
        showTrails &&
          level !== 'minimal' &&
          (phase === 'run' || phase === 'pause' || !!attract),
        debug && showHitboxes && phase !== 'rewind',
        debug && showGrid ? game.spatialGrid : undefined,
        now,
        level,
        settings.feedback.shake,
        phase === 'rewind' ? game?.rewindProgress : undefined,
        pose,
      );
    } catch (error) {
      pause();
      renderer?.destroy();
      renderer = undefined;
      showError(
        'Graphics could not continue. Check browser graphics support.',
        error,
      );
    }
    if (phase === 'run' || debug) {
      stats.recordFrame(realDtMs, debug ? performance.now() - startRender : 0);
      if (phase === 'run' && quality.observe(realDtMs, stats))
        renderer?.setLowQuality(quality.low);
    }
    if (game && phase === 'run') {
      drawHud(game);
      drawHint(game);
    }
    const fade = renderer ? (game?.rewindFade ?? 0) : 0;
    rewindShade.hidden = fade === 0;
    if (fade > 0) rewindShade.style.opacity = String(fade);
    const completedAt = performance.now();
    if (debug) debugReadouts(game, completedAt);
    readout.frame(completedAt, loop.ticksCompleted);
  },
});

function waitForFonts(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timeout = window.setTimeout(finish, 1500);
    signal.addEventListener('abort', finish, { once: true });
    void Promise.allSettled([
      document.fonts.load('700 1em "Space Grotesk"'),
      document.fonts.load('400 1em "JetBrains Mono"'),
      document.fonts.ready,
    ]).then(finish);
  });
}

async function boot(context: SceneContext, signal: AbortSignal): Promise<void> {
  const loading = window.setTimeout(() => {
    if (context.isCurrent(context.token)) bootStatus.hidden = false;
  }, 300);
  signal.addEventListener('abort', () => window.clearTimeout(loading), {
    once: true,
  });
  try {
    campaign = loadCampaign();
    launch = launchOptions(
      new URLSearchParams(window.location.search),
      campaign.seed,
    );
    debugOpen = launch.debug;
    session = openWave(launch.wave);
    arena.toggleAttribute('data-capture', launch.capture);
    layout('boot');
    syncMotion();
    applyAppearance();
    const [mounted] = await Promise.all([
      mountLanding(surface),
      waitForFonts(signal),
    ]);
    if (!context.isCurrent(context.token)) {
      mounted.destroy();
      return;
    }
    renderer = mounted;
    applyAppearance();
    for (const { button } of postButtons)
      button.disabled = !mounted.postEffectsAvailable;
    bootStatus.hidden = true;
    scenes.activate('title');
  } catch (error) {
    if (context.isCurrent(context.token))
      showError('The arena could not load.', error);
  } finally {
    window.clearTimeout(loading);
  }
}

const scenes = new SceneHost({
  boot: scoped((context, signal) => {
    void boot(context, signal);
  }),
  title: scoped((_, signal) => {
    layout('title');
    resetPresentation();
    try {
      attract = new AttractPlayer();
    } catch (error) {
      console.warn('Attract replay unavailable.', error);
    }
    start.disabled = false;
    const updatePointerNote = () => {
      mobileNote.hidden = !pointerQuery.matches;
    };
    updatePointerNote();
    pointerQuery.addEventListener('change', updatePointerNote, { signal });
    revealTitle(surface, title, motion.level, signal);
    listen(start, 'click', startOrResume, signal);
    listen(element('title-settings'), 'click', settingsOpen, signal);
    let hover: Animation | undefined;
    const onHover = () => {
      audio.play('hover');
      if (motion.level === 'full') {
        hover?.cancel();
        hover = hoverStart(start, signal);
      }
    };
    listen(start, 'pointerenter', onHover, signal);
    listen(start, 'focus', onHover, signal);
    arena.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType !== 'mouse') return;
        const bounds = arena.getBoundingClientRect();
        const x =
          (2 * (event.clientX - bounds.left)) / Math.max(1, bounds.width) - 1;
        const y =
          (2 * (event.clientY - bounds.top)) / Math.max(1, bounds.height) - 1;
        const scale = 8 / Math.max(1, Math.hypot(x, y));
        targetX = x * scale;
        targetY = y * scale;
      },
      { signal },
    );
    listen(
      arena,
      'pointerleave',
      () => {
        targetX = targetY = 0;
      },
      signal,
    );
    signal.addEventListener(
      'abort',
      () => {
        attract = undefined;
        targetX = targetY = 0;
        settingsPanel.close();
        hover?.cancel();
      },
      { once: true },
    );
  }),
  run: scoped((context, signal) => {
    layout('run');
    keyboard = attachKeyboard(window, document, settings.keys);
    arena.focus({ preventScroll: true });
    drawHud(session!);
    drawHint(session!);
    if (titleLeaving) {
      titleLeaving = false;
      title.hidden = false;
      title.dataset.leaving = '';
      const animation = enterArena(title, start, surface, motion.level, signal);
      const finish = () => {
        delete title.dataset.leaving;
        title.hidden = true;
        animation.cancel();
      };
      animation.addEventListener(
        'finish',
        () => {
          if (context.isCurrent(context.token)) finish();
        },
        { once: true },
      );
      signal.addEventListener('abort', finish, { once: true });
    }
    signal.addEventListener(
      'abort',
      () => {
        keyboard?.dispose();
        keyboard = undefined;
        introStart = -Infinity;
      },
      { once: true },
    );
  }),
  pause: scoped((_, signal) => {
    layout('pause');
    bindPanel(signal);
    showPanel('pause', signal);
    window.addEventListener(
      'keydown',
      (event) => {
        if (
          !event.defaultPrevented &&
          event.code === 'Escape' &&
          !event.repeat &&
          !element<HTMLDialogElement>('settings-panel').open
        )
          startOrResume();
      },
      { signal },
    );
  }),
  rewind: scoped(
    () => {
      layout('rewind');
      drawHud(session!);
    },
    (delta) => {
      if (!renderer || !document.hasFocus() || !session) return;
      session.advanceRewind(delta);
      if (session.phase === 'rewind') return;
      resetPresentation();
      drainEvents(session);
      rebaseLoop();
      scenes.activate('run');
    },
  ),
  results: scoped(
    (_, signal) => {
      layout('results');
      bindPanel(signal);
      drawHud(session!);
      resultScope = signal;
    },
    () => {
      if (
        panel.hidden &&
        resultScope &&
        !renderer?.holdsResult(performance.now())
      )
        showPanel('results', resultScope);
    },
  ),
});

function downloadFixture(): void {
  if (!session || scenes.name === 'title' || launch.capture) return;
  const fixture = session.exportFixture();
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(fixture, null, 2) + '\n'], {
      type: 'application/json',
    }),
  );
  const link = document.createElement('a');
  link.download = fixture.name + '.json';
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toggle(button: HTMLButtonElement): boolean {
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(enabled));
  return enabled;
}

const { signal } = rootScope;
listen(element('export-fixture'), 'click', downloadFixture, signal);
listen(
  gridButton,
  'click',
  () => {
    showGrid = toggle(gridButton);
  },
  signal,
);
listen(
  hitboxesButton,
  'click',
  () => {
    showHitboxes = toggle(hitboxesButton);
  },
  signal,
);
listen(
  trailsButton,
  'click',
  () => {
    showTrails = toggle(trailsButton);
  },
  signal,
);
for (const { name, button } of postButtons)
  listen(
    button,
    'click',
    () => {
      const value = toggle(button);
      if (name === 'bloom') bloomDebug = value;
      renderer?.setPostEffect(
        name,
        value && (name !== 'bloom' || settings.bloom),
      );
      lastDebugRefresh = -Infinity;
    },
    signal,
  );
const unlockAudio = () => {
  void audio.unlock();
};
window.addEventListener('pointerdown', unlockAudio, { signal, capture: true });
window.addEventListener('keydown', unlockAudio, { signal, capture: true });
window.addEventListener('blur', pause, { signal });
window.addEventListener(
  'keydown',
  (event) => {
    if (event.defaultPrevented || event.repeat) return;
    const phase = scenes.name;
    if (phase === 'run' && event.code === 'Escape') {
      event.preventDefault();
      pause();
    } else if (
      phase !== 'boot' &&
      phase !== 'title' &&
      event.code === 'F1' &&
      !launch.capture
    ) {
      event.preventDefault();
      debugOpen = !debugOpen;
      fixturePanel.hidden = !debugOpen;
      stats.reset();
      lastDebugRefresh = -Infinity;
    }
  },
  { signal },
);
document.addEventListener(
  'visibilitychange',
  () => {
    if (document.hidden) pause();
  },
  { signal },
);
motionQuery.addEventListener('change', syncMotion, { signal });
const stop = runWhileVisible(loop, document);
scenes.activate('boot');

if (import.meta.hot)
  import.meta.hot.dispose(() => {
    scenes.dispose();
    rootScope.abort();
    stop();
    renderer?.destroy();
    audio.destroy();
  });
