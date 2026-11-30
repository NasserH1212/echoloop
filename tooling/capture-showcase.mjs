/* global document, window */
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const fps = 24;
const frameCount = 7 * fps;
const output = resolve(process.argv[2] ?? 'docs/media/echoloop.gif');
const frames = await mkdtemp(join(tmpdir(), 'echoloop-frames-'));
const server = await createServer({
  server: { host: '127.0.0.1', port: 5178 },
  appType: 'custom',
});
try {
  await server.listen();
  const base = new URL(server.resolvedUrls.local[0]);
  const url = new URL('?capture=1', base);
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 800, height: 500 },
    });
    await page.route(url.href, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><meta charset="utf-8">' +
          '<link rel="stylesheet" href="' +
          base.pathname +
          'src/ui/landing.css">' +
          '<main id="arena"><div id="arena-surface"></div></main>',
      }),
    );
    await page.goto(url.href);
    await page.evaluate(async (basePath) => {
      const [
        { loadShowcaseWave },
        { TapeCodec },
        { GreyboxSession },
        { mountLanding },
      ] = await Promise.all([
        import(basePath + 'src/app/attract-wave.ts'),
        import(basePath + 'src/core/replay/tape-codec.ts'),
        import(basePath + 'src/app/greybox-session.ts'),
        import(basePath + 'src/render/landing.ts'),
      ]);
      const response = await fetch(
        basePath + 'tests/golden/fixtures/five-echo-showcase.json',
      );
      if (!response.ok) throw new Error('The showcase fixture could not load.');
      const fixture = await response.json();
      const config = loadShowcaseWave(fixture.seed);
      const tapes = fixture.rounds.map((tape) => TapeCodec.decode(tape));
      const host = document.getElementById('arena-surface');
      const renderer = await mountLanding(host);
      const discard = () => {};
      let game;
      let time = 0;
      let budget = 0;
      let clip;

      function prepare(next) {
        clip = next;
        budget = 0;
        renderer.clearEffects();
        renderer.resetTrails();
        game = new GreyboxSession(config, 'full');
        game.play();
        const round = clip === 'rewind' ? 5 : 6;
        for (let index = 1; index < round; index++) {
          const tape = tapes[index - 1];
          for (let tick = 0; tick < tape.length; tick++)
            game.step(tape.at(tick));
          game.drainEvents(discard);
          game.advanceRewind(1200);
          game.drainEvents(discard);
        }
        if (clip === 'rewind') {
          for (let tick = 0; tick < 1176; tick++) game.step(tapes[4].at(tick));
          game.drainEvents(discard);
        }
      }

      function consume(event) {
        renderer.onEvent(event, time, 'full');
      }

      window.renderCaptureFrame = (index, cadence) => {
        const elapsed = index * cadence;
        const next =
          elapsed < 3000
            ? 'opening-cut'
            : elapsed < 4700
              ? 'rewind'
              : 'final-cut';
        if (clip !== next) prepare(next);
        time = elapsed;
        if (game.phase === 'rewind') {
          game.advanceRewind(cadence);
          if (game.phase === 'run') {
            renderer.clearEffects();
            renderer.resetTrails();
            game.drainEvents(consume);
          }
        } else if (game.phase === 'run') {
          budget += cadence;
          while (budget >= 1000 / 60 && game.phase === 'run') {
            budget -= 1000 / 60;
            game.step(tapes[game.round - 1].at(game.tick) ?? 0);
            game.drainEvents(consume);
            renderer.recordTrails(game.view, game.tick);
          }
        }
        renderer.draw(
          game.displayView,
          1,
          game.echoes,
          game.tick,
          true,
          false,
          undefined,
          time,
          'full',
          0.4,
          game.phase === 'rewind' ? game.rewindProgress : undefined,
        );
        return [game.round, game.phase, game.echoes, game.outcome];
      };
    }, base.pathname);

    const observed = new Set();
    for (let frame = 0; frame < frameCount; frame++) {
      const state = await page.evaluate(
        ({ index, interval }) => window.renderCaptureFrame(index, interval),
        { index: frame, interval: 1000 / fps },
      );
      observed.add(state.join('/'));
      await page.screenshot({
        path: join(frames, 'frame-' + String(frame).padStart(3, '0') + '.png'),
      });
    }
    if (
      !observed.has('6/results/5/cleared') ||
      !observed.has('5/rewind/4/round-ended')
    )
      throw new Error(
        'The capture missed a six-actor clear or the preceding rewind.',
      );
  } finally {
    await browser.close();
  }
  await mkdir(dirname(output), { recursive: true });
  const pattern = join(frames, 'frame-%03d.png');
  const palette = join(frames, 'palette.png');
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(fps),
    '-i',
    pattern,
    '-vf',
    'palettegen=max_colors=128:stats_mode=diff',
    '-frames:v',
    '1',
    palette,
  ]);
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(fps),
    '-i',
    pattern,
    '-i',
    palette,
    '-lavfi',
    'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
    '-loop',
    '0',
    output,
  ]);
  console.log(
    'Captured ' + frameCount + ' frames at ' + fps + ' fps → ' + output,
  );
} finally {
  await server.close();
  for (const file of await readdir(frames)) await unlink(join(frames, file));
  await rmdir(frames);
}
