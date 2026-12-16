// tests/playtest.mjs — Playwright driver for the running game (localhost only).
// Usage: node tests/playtest.mjs [url]   (default http://127.0.0.1:5173/)
// Drives the real page: waits for window.__blazeroads.ready, clicks #drive-btn,
// holds W, steers with D, cycles camera with C, resets with R, then checks
// travelled distance via window.__blazeroads.getState() and that no
// page/console errors were collected. Screenshots land in tests-output/.
// Exit codes: 0 = pass, 1 = failure, 2 = playwright missing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('playwright missing');
  process.exit(2);
}

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests-output');
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const failures = [];
const screenshots = [];

let browser = null;
let distanceKm = null;
let distanceRaw = null;
let distanceKey = null;
let rawState = null;

try {
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message ?? String(err)}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  const shoot = async (name) => {
    await page.screenshot({ path: path.join(outDir, name) });
    screenshots.push(name);
  };

  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__blazeroads?.ready === true, null, { timeout: 30000 });
  await shoot('01-start.png');

  // Coordinate click with retries: locator actionability times out under
  // software-GL load (start-card animation + heavy model), while real
  // mouse-coordinate clicks work (verified by lead probe).
  let startedDriving = false;
  for (let attempt = 0; attempt < 12 && !startedDriving; attempt++) {
    const box = await page.evaluate(() => {
      const el = document.getElementById('drive-btn');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    if (box) await page.mouse.click(box.x, box.y);
    await page.waitForTimeout(700);
    startedDriving = await page.evaluate(() => {
      const el = document.getElementById('start-screen');
      return !!el && (el.hidden || getComputedStyle(el).display === 'none');
    });
  }
  if (!startedDriving) throw new Error('could not start driving via #drive-btn coordinate click');
  await page.waitForTimeout(500);

  // Drive forward until the odometer passes 0.05 km (headless software GL
  // runs far below real-time; poll instead of a fixed wait, 30s cap).
  await page.keyboard.down('KeyW');
  const deadline = Date.now() + 90000;
  let droveKm = 0;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1000);
    droveKm = await page.evaluate(() => window.__blazeroads?.getState()?.distanceKm ?? 0);
    if (droveKm > 0.05) break;
  }
  await shoot('02-driving.png');
  await page.keyboard.up('KeyW');

  // Keep driving and steer right for 1s.
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1000);
  await shoot('03-steer.png');
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyW');

  // Cycle camera, then reset.
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(300);
  await shoot('04-camera.png');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(300);

  rawState = await page.evaluate(() => {
    const api = window.__blazeroads;
    return api && typeof api.getState === 'function' ? api.getState() : null;
  });

  await context.close();
} catch (err) {
  failures.push(`playtest error: ${err?.message ?? String(err)}`);
} finally {
  if (browser) {
    try { await browser.close(); } catch { /* ignore close errors */ }
  }
}

// Extract travelled distance from getState(). The field name/unit is the
// game's choice; accept common spellings. A value < 10 under a bare
// `distance`/`odometer` key is read as km (dashboard units), larger as metres.
if (rawState && typeof rawState === 'object') {
  const candidates = [
    'distanceKm', 'distance_km', 'distanceKM', 'odometerKm',
    'distance', 'odometer', 'travelledKm', 'distanceTravelled', 'travelled',
  ];
  for (const key of candidates) {
    if (typeof rawState[key] === 'number' && Number.isFinite(rawState[key])) {
      distanceRaw = rawState[key];
      distanceKey = key;
      if (/km/i.test(key)) distanceKm = distanceRaw;
      else distanceKm = distanceRaw < 10 ? distanceRaw : distanceRaw / 1000;
      break;
    }
  }
}

if (distanceKm === null) {
  failures.push('could not read a numeric distance from window.__blazeroads.getState()');
} else if (!(distanceKm > 0.05)) {
  failures.push(`expected distance > 0.05km, got ${distanceKm}km (raw ${distanceKey}=${distanceRaw})`);
}
if (errors.length > 0) {
  failures.push(`${errors.length} page/console error(s) collected`);
}

const summary = {
  url,
  ok: failures.length === 0 && errors.length === 0,
  distanceKm,
  distanceRaw,
  distanceKey,
  screenshots,
  errors,
  failures,
  state: rawState,
};
console.log(JSON.stringify(summary, null, 2));

process.exit(summary.ok ? 0 : 1);
