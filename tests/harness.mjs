// Opens game.html in headless Chromium in test mode (?test) and hands tests a page with window.__test ready.
// Software WebGL is slow (a frame or two per second), so tests step the game with __test.step() instead of
// waiting in real time: stepping without drawing runs thousands of frames a second.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'tests', 'output');
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.txt': 'text/plain' };

// A tiny static server for the repository folder
function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = path.join(ROOT, rel);
      if (path.relative(ROOT, file).startsWith('..') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const LOAD_TIMEOUT = Number(process.env.GAME_LOAD_TIMEOUT) || 240000;
export const waitForGame = page => page.waitForFunction(() => window.__test && window.__start, null, { timeout: LOAD_TIMEOUT });

let browser, server;
export async function openPage({ phone = false, relay = null, relayPort = null, testSave = false } = {}) {
  if (!server) server = await serve();
  if (!browser) {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  }
  const ctx = await browser.newContext(phone
    ? { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  // A shared CI runner can take a minute or more to load the 10 MB game with software WebGL
  page.setDefaultTimeout(LOAD_TIMEOUT);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e && e.stack || e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // Chromium's resource console messages don't distinguish blocked services from broken local files.
  const base = `http://127.0.0.1:${server.address().port}/`;
  page.on('response', response => {
    if (response.url().startsWith(base) && response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', request => {
    if (request.url().startsWith(base)) errors.push(`${request.failure().errorText} ${request.url()}`);
  });
  // Only the integration test lets a real socket reach the local relay.
  const mp = relay || relayPort ? `ws://127.0.0.1:${relayPort || 8080}` : 'off';
  const health = `http://127.0.0.1:${relayPort || 8080}/`;
  await ctx.route(url => !url.href.startsWith(base) && !(relayPort && url.href === health), r => r.abort());
  if (mp !== 'off' || testSave) await page.addInitScript(() => localStorage.setItem('elkGfx', 'low'));
  if (mp !== 'off') {
    if (relay) await ctx.route(health, r => r.fulfill({ json: { players: relay.count() }, headers: { 'Access-Control-Allow-Origin': '*' } }));
    page.on('console', m => { if (m.type() === 'warning' && m.text().startsWith('[NET]')) errors.push(m.text()); });
  }
  await ctx.routeWebSocket(url => !relayPort || url.href !== `${mp}/ws`, relay ? relay.connect : ws => ws.close());
  return { page, errors, base, mp, close: () => ctx.close() };
}

export async function openGame({ phone = false, seed = 1, manual = true, relay = null, relayPort = null, testSave = false, query = '' } = {}) {
  const { page, errors, base, mp, close } = await openPage({ phone, relay, relayPort, testSave });
  // Take over the clock before the first animation frame for scripted minigame inputs.
  if (manual) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => window.__test.step(0)));
  const t0 = Date.now();
  await page.goto(`${base}game.html?test=${seed}&mp=${mp}${testSave ? '&testSave' : ''}${query}`, { waitUntil: 'domcontentloaded' });
  await waitForGame(page);
  console.log(`# game loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s (${phone ? 'phone' : 'desktop'})`);
  const game = {
    page, errors,
    start: () => page.evaluate(() => window.__start()),
    step: (n, dt = 1 / 60, draw = false) => page.evaluate(([n, dt, draw]) => window.__test.step(n, dt, draw), [n, dt, draw]),
    seconds: s => page.evaluate(s => window.__test.step(Math.round(s * 60)), s),
    state: () => page.evaluate(() => window.__test.state()),
    call: (fn, ...args) => page.evaluate(([fn, args]) => window.__test[fn](...args), [fn, args]),
    // Hold keys (KeyboardEvent.code names) while the game runs for s seconds
    async hold(codes, s) {
      for (const c of codes) await page.keyboard.down(c);
      await game.seconds(s);
      for (const c of [...codes].reverse()) await page.keyboard.up(c);
    },
    // Run the game until fn(state) is true, also letting the page's real-time timers (fades, delays) fire
    async until(fn, what, s = 20) {
      const end = Date.now() + s * 1000;
      for (let round = 0; ; round++) {   // at least 50 rounds: on a slow machine the page can be stuck drawing for all of s, with its timers waiting
        const st = await game.state();
        if (fn(st)) return st;
        if (Date.now() > end && round >= 50) throw new Error('timed out waiting for ' + what);
        await game.step(5);
        await page.waitForTimeout(100);
      }
    },
    async press(code) { await page.keyboard.press(code); await game.step(2); },
    async shot(name) {
      await game.step(1, 1 / 60, true);
      await page.screenshot({ path: path.join(OUT, name + '.jpg'), quality: 75 });
    },
    close,
  };
  return game;
}

export async function shutdown() {
  if (browser) await browser.close();
  if (server) server.close();
  browser = server = null;
}
