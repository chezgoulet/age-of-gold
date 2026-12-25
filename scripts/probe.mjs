#!/usr/bin/env node
// Scripted camera probe: node scripts/probe.mjs steps.mjs outdir
// steps.mjs default-exports [{ name, run: 'async JS using G, g, cam, scene, look(eye, at)', wait, play: async (page, say) => real keys and clicks }]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { chromium } from 'playwright-core';
const [, , stepsFile, OUT] = process.argv; fs.mkdirSync(OUT, { recursive: true });
const steps = (await import(pathToFileURL(path.resolve(stepsFile)))).default;
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const args = ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: CHROME, headless: true, args }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
if (process.env.BACKEND === 'webgl2') await p.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }));
const seen = new Set(); const say = (t) => { t = t.slice(0, 500); if (!seen.has(t)) { seen.add(t); console.log(t); } };
p.on('pageerror', (e) => say(`[pageerror] ${e.message} ${e.stack?.split('\n')[1] || ''}`)); p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /WebGPU|shader|ERROR|unavailable|failed/.test(m.text()))) say(`[${m.type()}] ${m.text()}`); });
await p.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 180000 });
await p.evaluate(async (q) => {
  const G = window.__GAME__, g = G.game;
  await G.newGame({ name: 'Surveyor', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
  document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.(); g.ui.toast = () => {};
  g.world.time.hour = 10; Object.assign(g.world.weather, { storm: 0, rain: 0, cloud: 0.3, windDir: 0.9, windSpeed: 14 });
  g.qualityController.update = () => q; g.qualityController.level = q; g.renderer.setQuality(q);
  const scene = g.renderer.scene, cam = g.renderer.camera; let hook = null;
  // World-space camera; pass null to hand it back to the game. fn may return [eye, at] per frame.
  const look = (eye, at) => { if (hook) scene.onBeforeRenderObservable.remove(hook); hook = null; g.freeCamera = !!eye; if (!eye) return; hook = scene.onBeforeRenderObservable.add(() => { const [e, a] = typeof eye === 'function' ? eye() : [eye, at]; cam.lowerRadiusLimit = 0.1; cam.upperRadiusLimit = 9000; cam.upperBetaLimit = 3.1; cam.target.set(...a); const to = cam.position.clone(); to.set(...e); cam.setPosition(to); cam.computeWorldMatrix(true); }); };
  const ship = (r, u, y, at = [0, 8, 0]) => look(() => { const s = g.playerVisual.root.position, h = g.playerVisual.root.rotation.y, t = (x, z) => [s.x + x * Math.cos(h) + z * Math.sin(h), s.z - x * Math.sin(h) + z * Math.cos(h)]; const e = t(r, u), a = t(at[0], at[2]); return [[e[0], y, e[1]], [a[0], at[1], a[1]]]; });
  window.__P = { G, g, scene, cam, look, ship, hud: (v) => { document.getElementById('hud').style.display = v ? '' : 'none'; } };
}, process.env.QUALITY || 'high');
for (const s of steps) {
  const r = await p.evaluate(async (src) => { const { G, g, scene, cam, look, ship, hud } = window.__P; return await (new (Object.getPrototypeOf(async () => {}).constructor)('G', 'g', 'scene', 'cam', 'look', 'ship', 'hud', src))(G, g, scene, cam, look, ship, hud); }, s.run || '').catch((e) => `ERR ${e.message.slice(0, 400)}`);
  if (s.play) await s.play(p, (...a) => console.log(s.name || '-', ...a)).catch((e) => console.log(s.name || '-', `PLAY ERR ${e.message.slice(0, 300)}`));
  await p.waitForTimeout(s.wait ?? 1500);
  if (s.name) await p.screenshot({ path: path.join(OUT, `${s.name}.jpg`), type: 'jpeg', quality: 88 });
  if (r !== undefined) console.log(s.name || '-', typeof r === 'string' ? r : JSON.stringify(r));
}
await b.close();
