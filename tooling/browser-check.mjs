/* global document, getComputedStyle, performance, window */
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/echoloop/');
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    let now = 1000;
    let token = 0;
    const queued = new Map();
    window.requestAnimationFrame = (callback) => (
      queued.set(++token, callback),
      token
    );
    window.cancelAnimationFrame = (id) => queued.delete(id);
    Object.defineProperty(performance, 'now', { value: () => now });
    window.advanceFrames = (count, interval = 1000 / 60) => {
      for (let i = 0; i < count; i++) {
        now += interval;
        const frame = [...queued.values()];
        queued.clear();
        for (const callback of frame) callback(now);
      }
    };
  });
  const advance = (count = 1) =>
    page.evaluate((frames) => window.advanceFrames(frames), count);
  const phase = () => page.locator('#arena').getAttribute('data-phase');
  const waitTitle = () => page.locator('#arena[data-phase="title"]').waitFor();
  const read = (id) => page.locator('#' + id).textContent();
  await page.goto(base.href);
  await waitTitle();
  const start = page.getByRole('button', { name: 'Start wave' });
  assert.match(
    await page.locator('.hero-objective').textContent(),
    /Dash through every enemy/,
  );
  await page.keyboard.press('Tab');
  assert.equal(
    await start.evaluate((button) => button === document.activeElement),
    true,
  );
  await page.keyboard.press('Enter');
  await advance();
  assert.equal(await phase(), 'run');
  assert.match(await read('run-hint'), /Space to dash through enemies/);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ArrowRight');
  await advance(22);
  await page.keyboard.down('Space');
  await advance(12);
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowRight');
  assert.match(await read('round-pips'), /ENEMIES LEFT 2/);
  assert.match(await read('dash-cooldown'), /DASH 0/);

  await page.keyboard.press('Escape');
  assert.equal(await phase(), 'pause');
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  assert.equal(await dialog.isVisible(), true);
  assert.equal(
    await dialog
      .getByRole('button', { name: 'Close' })
      .evaluate((node) => node === document.activeElement),
    true,
  );
  await dialog.getByRole('button', { name: /Dash primary key/ }).click();
  await page.keyboard.press('f');
  assert.match(await read('key-status'), /Dash set to F/);
  await dialog.getByLabel('High contrast').check();
  await dialog.getByLabel('Text size').selectOption('1.5');
  await dialog.getByLabel('Motion').selectOption('reduced');
  assert.equal(
    await page.locator('#arena').getAttribute('data-high-contrast'),
    '',
  );
  assert.equal(
    await page
      .locator('html')
      .evaluate((root) => getComputedStyle(root).fontSize),
    '24px',
  );
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await advance();
  await page.evaluate(() => {
    const arena = document.getElementById('arena');
    for (let i = 0; i < 320 && arena.dataset.phase !== 'rewind'; i++)
      window.advanceFrames(1, 1000 / 15);
    window.advanceFrames(10, 50);
  });
  assert.equal(await phase(), 'run');
  assert.match(await read('round-number'), /ROUND 2\/6 · ECHOES 1/);
  assert.match(await read('echo-legend'), /YOU is filled/);
  assert.match(await read('run-hint'), /Take another path/);
  await page.keyboard.down('f');
  await advance(2);
  await page.keyboard.up('f');
  assert.match(await read('dash-cooldown'), /DASH 0/);

  const capture = new URL(base);
  capture.search = '?capture=1&debug=1&wave=9&seed=10';
  await page.goto(capture.href);
  await waitTitle();
  await start.click();
  await advance();
  assert.match(await read('wave-number'), /WAVE 9/);
  for (const selector of [
    '#round-hud',
    '#fixture-panel',
    '#run-hint',
    '#arena-timer',
  ])
    assert.equal(await page.locator(selector).isVisible(), false);

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await mobile.goto(base.href);
  await mobile.locator('#arena[data-phase="title"]').waitFor();
  assert.equal(await mobile.locator('#mobile-note').isVisible(), true);
  assert.match(
    await mobile.locator('#mobile-note').textContent(),
    /keyboard required/,
  );
  assert.deepEqual(pageErrors, []);
  console.log(
    'Passed Chromium keyboard start, movement/attack, pause/settings and focus, remapping, contrast, text sizing, rewind/Echo coaching, capture and mobile notice.',
  );
} finally {
  await browser.close();
}
