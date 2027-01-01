#!/usr/bin/env node
// Hardware-GPU captures of named world views at 1920x1080, with frame pacing.
// Usage: node scripts/world-shots.mjs [view ...]   (OUT=dir BACKEND=webgpu|webgl2 PORT_ID=tortuga HOUR=10)
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.OUT || 'docs/screenshots/world';
const BACKEND = process.env.BACKEND || 'webgpu';
const PORT = process.env.PORT_ID || 'tortuga';
const HOUR = Number(process.env.HOUR || 10);
const QUALITY = process.env.QUALITY || 'high';
const SHIP = process.env.SHIP || null;
const VIEWS = {
  sea: { mode: 'sea', cam: [-2.2, 1.32, 62] },
  seaclose: { mode: 'sea', cam: [-0.9, 1.42, 26] },
  coast: { mode: 'coast' },
  town: { mode: 'port' },
  aerial: { mode: 'port', eye: [70, 62, 120], at: [0, 6, -10] },
  street: { mode: 'port', eye: [14, 4.0, 30], at: [-14, 5, -14] },
  market: { mode: 'port', eye: [-14, 4.0, 24], at: [-30, 3.4, 8] },
  dock: { mode: 'port', eye: [9, 4.2, 88], at: [-4, 5, 30] },
  jungle: { mode: 'port', eye: [-88, 0, -40, 2.2], at: [-130, 0, -75, 5] },
  beach: { mode: 'port', eye: [120, 0, 100, 2.4], at: [165, 0, 40, 2] },
  people: { mode: 'port', eye: [3, 4.0, 22], at: [-1, 3.4, 10] },
};
const want = process.argv.slice(2).length ? process.argv.slice(2) : ['sea', 'coast', 'town', 'aerial', 'street', 'dock'];
fs.mkdirSync(OUT, { recursive: true });
const args = ['--no-sandbox', '--use-angle=vulkan', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--enable-gpu',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures'];
if (process.env.UNCAPPED) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
if (BACKEND === 'webgl2') await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }));
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message.slice(0, 600)); });
page.on('console', (m) => { if (m.type() === 'error' || /validation|WebGPU|shader|compil/i.test(m.type() === 'warning' ? m.text() : '') || (process.env.VERBOSE && m.type() !== 'debug')) { errors.push(m.text()); console.log(`[${m.type()}]`, m.text().slice(0, 900)); } });
const t0 = Date.now();
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 180000 });
console.log('boot', Date.now() - t0, 'ms', await page.evaluate(() => window.__GAME_BOOT_ERROR__ || window.GOLDEN_AGE.renderer.backend));
await page.evaluate(async ({ hour, quality, ship }) => {
  const G = window.__GAME__, g = G.game;
  await G.newGame({ name: 'Surveyor', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
  document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.(); g.ui.toast = () => {};
  document.getElementById('toasts').innerHTML = '';
  if (ship && g.world.player?.ship) { g.world.player.ship.classId = ship; g.world.player.ship.class = ship; }
  g.world.time.hour = hour; Object.assign(g.world.weather, { storm: 0, rain: 0, cloud: 0.3, windDir: 0.9, windSpeed: 14 });
  g.qualityController.update = () => quality; g.qualityController.level = quality; g.renderer.setQuality(quality);
  await G.step(1 / 60, 30);
}, { hour: HOUR, quality: QUALITY, ship: SHIP });
let mode = 'sea';
for (const name of want) {
  const v = VIEWS[name];
  if (v.mode === 'coast') {
    await page.evaluate(async (p) => { const G = window.__GAME__; if (G.game.mode === 'port') G.game.leavePort(); await G.sailTo(p); await G.step(1 / 30, 20); }, PORT);
    mode = 'coast'; await page.waitForTimeout(3000);
  } else if (v.mode === 'port' && mode !== 'port') {
    await page.evaluate(async (p) => { const G = window.__GAME__; await G.sailTo(p); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2); }, PORT);
    await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady, null, { timeout: 90000 });
    mode = 'port'; await page.waitForTimeout(4500);
  }
  await page.evaluate(({ v, hour }) => {
    const G = window.__GAME__, g = G.game, cam = g.renderer.camera;
    g.world.time.hour = hour; g.world.weather.storm = 0; g.world.weather.rain = 0;
    document.getElementById('hud')?.style.setProperty('display', v.eye ? 'none' : '');
    window.__viewHook && g.renderer.scene.onBeforeRenderObservable.remove(window.__viewHook); window.__viewHook = null;
    g.freeCamera = !!v.eye;
    if (v.eye) {
      const pv = g.portVisual, o = pv.root.position, h = (x, z) => pv.layout.heightAt(x, z);
      const f = (p) => ({ x: o.x + p[0], y: p.length > 3 ? h(p[0], p[2]) + p[3] : p[1], z: o.z + p[2] });
      // Never from inside a house: its far walls are not drawn, and its hidden middle looks like a fault. Step towards the view until clear.
      const eye = [...v.eye], dx = v.at[0] - eye[0], dz = v.at[2] - eye[2], far = Math.hypot(dx, dz) || 1, inside = () => pv.layout.buildings.some((b) => !b.open && Math.abs(eye[0] - b.x) < b.w / 2 + 2.8 && Math.abs(eye[2] - b.z) < b.d / 2 + 2.8);
      for (let i = 0; i < far - 4 && inside(); i++) { eye[0] += dx / far; eye[2] += dz / far; }
      const e = f(eye), a = f(v.at);
      window.__viewHook = g.renderer.scene.onBeforeRenderObservable.add(() => {
        cam.lowerRadiusLimit = 0.1; cam.upperRadiusLimit = 4000; cam.upperBetaLimit = 3.1;
        cam.target.set(a.x, a.y, a.z); const at = cam.position.clone(); at.set(e.x, e.y, e.z); cam.setPosition(at);
        cam.computeWorldMatrix(true);
      });
    } else if (v.cam && v.mode === 'sea') { [cam.alpha, cam.beta, cam.radius] = v.cam; }
  }, { v, hour: HOUR });
  await page.waitForTimeout(1800);
  const st = await page.evaluate(async () => {
    const G = window.__GAME__; G.resetFrameStats(); await new Promise((r) => setTimeout(r, 2000));
    const s = await G.frameStats(); const sc = G.game.renderer.scene;
    return { fps: s.fps, p95: s.p95Ms, max: s.maxMs, active: sc.getActiveMeshes().length, tris: Math.round(sc.getActiveIndices() / 3) };
  });
  const file = path.join(OUT, `${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  // A lost pipeline leaves the canvas blank while fps still looks healthy.
  const { size } = fs.statSync(file);
  if (size < 90000) { errors.push(`${name} looks blank`); console.log(`[blank?] ${name} is only ${size} bytes`); }
  console.log(name, JSON.stringify(st), file);
}
if (errors.length) { console.log(`${errors.length} console/page errors`); process.exitCode = 1; }
await browser.close();
