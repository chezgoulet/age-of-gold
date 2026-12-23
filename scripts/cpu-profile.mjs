#!/usr/bin/env node
// Sampled JavaScript profile of a running town: self time per function.
// Usage: PORT_ID=tortuga GAME_URL=... node scripts/cpu-profile.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 120000 });
await page.evaluate(async (port) => {
  const G = window.__GAME__, g = G.game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await G.newGame({ name: 'Surveyor', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
  g.ui.hideDialogue(); g._tutorialStep = 99; g.world.time.hour = 10; g.qualityController.update = () => 'high'; g.renderer.setQuality('high');
  await G.sailTo(port); await G.dock(); while (!g.portVisual?.peopleReady) await wait(200); await wait(4000);
}, process.env.PORT_ID || 'tortuga');
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
const frames = await page.evaluate(() => new Promise((r) => { let n = 0; const sc = window.__GAME__.game.renderer.scene, o = sc.onAfterRenderObservable.add(() => n++); setTimeout(() => { o.remove(); r(n); }, 4000); }));
const { profile } = await cdp.send('Profiler.stop');
const self = new Map(), by = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
const total = new Map(), key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
profile.samples.forEach((id, i) => {
  const dt = profile.timeDeltas[i] / 1000, n = by.get(id); self.set(key(n), (self.get(key(n)) || 0) + dt);
  const seen = new Set(); for (let p = id; p; p = parent.get(p)) { const k = key(by.get(p)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) || 0) + dt); } }
});
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / frames).toFixed(2).padStart(7)} ms  ${k}`).join('\n');
console.log(`frames ${frames} (${(4000 / frames).toFixed(1)} ms each)\n-- self\n${top(self, 14)}\n-- total\n${top(total, 34)}`);
await browser.close();
