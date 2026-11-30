/* global document, navigator, performance, requestAnimationFrame, WebGLRenderingContext, WebGL2RenderingContext, window */
import { cpus, release, totalmem } from 'node:os';
import process from 'node:process';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/echoloop/');
url.searchParams.set('debug', '1');
const browser = await chromium.launch({
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-precise-memory-info',
  ],
});

try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 620 },
    deviceScaleFactor: 1,
  });
  await page.addInitScript(() => {
    const telemetry = { draws: 0, gpu: '' };
    window.echoloopPerf = telemetry;
    for (const Context of [WebGLRenderingContext, WebGL2RenderingContext]) {
      for (const method of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
      ]) {
        if (!Object.hasOwn(Context.prototype, method)) continue;
        const draw = Context.prototype[method];
        Context.prototype[method] = function (...args) {
          if (!telemetry.gpu) {
            const extension = this.getExtension('WEBGL_debug_renderer_info');
            telemetry.gpu = this.getParameter(
              extension?.UNMASKED_RENDERER_WEBGL ?? this.RENDERER,
            );
          }
          telemetry.draws++;
          return draw.apply(this, args);
        };
      }
    }
  });
  await page.goto(url.href);
  const start = page.getByRole('button', { name: 'Start wave' });
  await start.waitFor();
  await start.click();

  const play = async () => {
    const directions = [
      ['ArrowUp', 'ArrowRight'],
      ['ArrowDown', 'ArrowLeft'],
      ['ArrowUp'],
      ['ArrowRight'],
      ['ArrowDown'],
      ['ArrowLeft'],
    ];
    for (let turn = 0; turn < 12; turn++) {
      const keys = directions[turn % directions.length];
      for (const key of keys) await page.keyboard.down(key);
      await page.waitForTimeout(turn === 0 ? 370 : 270);
      await page.keyboard.press('Space', { delay: 50 });
      await page.waitForTimeout(370);
      for (const key of keys) await page.keyboard.up(key);
    }
  };
  const measure = page.evaluate(
    () =>
      new Promise((resolve) => {
        const telemetry = window.echoloopPerf;
        const counts = document.getElementById('debug-counts');
        const timing = document.getElementById('debug-timing');
        const dt = [];
        const draws = [];
        const steps = [];
        const renders = [];
        const heapMiB = [];
        const quality = new Set();
        let peakEntities = 0;
        let peakParticles = 0;
        let previous = 0;
        let previousDraws = telemetry.draws;
        let sampled = -Infinity;
        const started = performance.now();
        function frame(now) {
          if (previous && now > previous) {
            dt.push(now - previous);
            draws.push(telemetry.draws - previousDraws);
          }
          previous = now;
          previousDraws = telemetry.draws;
          if (now - sampled >= 250) {
            sampled = now;
            const summary = counts.textContent;
            peakEntities = Math.max(
              peakEntities,
              Number(summary.match(/ENTITIES (\d+)/)?.[1] ?? 0),
            );
            peakParticles = Math.max(
              peakParticles,
              Number(summary.match(/PARTICLES (\d+)/)?.[1] ?? 0),
            );
            quality.add(summary.match(/QUALITY (\w+)/)?.[1] ?? 'baseline');
            const times = timing.textContent.match(
              /SIM ([\d.]+) ms · RENDER ([\d.]+) ms/,
            );
            if (times) {
              steps.push(Number(times[1]));
              renders.push(Number(times[2]));
            }
            if (performance.memory)
              heapMiB.push(performance.memory.usedJSHeapSize / 1024 ** 2);
          }
          if (now - started < 8000) requestAnimationFrame(frame);
          else
            resolve({
              ms: now - started,
              samples: dt.length,
              dt,
              draws,
              steps,
              renders,
              peakEntities,
              peakParticles,
              heapStartMiB: heapMiB[0],
              heapEndMiB: heapMiB.at(-1),
              heapPeakMiB: heapMiB.length ? Math.max(...heapMiB) : undefined,
              quality: [...quality],
              gpu: telemetry.gpu,
              userAgent: navigator.userAgent,
            });
        }
        requestAnimationFrame(frame);
      }),
  );
  const [, sample] = await Promise.all([play(), measure]);
  const { dt, draws, steps, renders, ...rest } = sample;
  function quantiles(values) {
    const ordered = [...values].sort((a, b) => a - b);
    return {
      p50: ordered[Math.ceil(ordered.length * 0.5) - 1],
      p95: ordered[Math.ceil(ordered.length * 0.95) - 1],
    };
  }
  console.log(
    JSON.stringify(
      {
        url: url.href,
        machine: {
          cpu: cpus()[0]?.model,
          logicalCores: cpus().length,
          osRelease: release(),
          memoryGiB: totalmem() / 1024 ** 3,
          browser: browser.version(),
        },
        viewport: page.viewportSize(),
        ...rest,
        frameMs: quantiles(dt),
        drawCalls: quantiles(draws),
        sampledSimStepMs: quantiles(steps),
        sampledRenderMs: quantiles(renders),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
