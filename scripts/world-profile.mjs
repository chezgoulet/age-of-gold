#!/usr/bin/env node
// Uncapped GPU cost breakdown of a town: disables one system at a time.
// Usage: PORT_ID=tortuga node scripts/world-profile.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
let gpuErrs = 0;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('console', (m) => { if (/validation|WebGPU unc|shader/i.test(m.text()) && ++gpuErrs < 3) console.log('[gpu]', m.text().slice(0, 400)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 120000 });
const rows = await page.evaluate(async (port) => {
  const G = window.__GAME__, g = G.game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await G.newGame({ name: 'Surveyor', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
  g.ui.hideDialogue(); g._tutorialStep = 99; g.world.time.hour = 10;
  g.qualityController.update = () => 'high'; g.renderer.setQuality('high');
  await G.sailTo(port); await G.dock(); while (!g.portVisual?.peopleReady) await wait(200); await wait(4000);
  const sc = g.renderer.scene, out = [];
  const ms = async () => { let n = 0; const t0 = performance.now(); const o = sc.onAfterRenderObservable.add(() => n++); await wait(1500); o.remove(); return +((performance.now() - t0) / n).toFixed(2); };
  const test = async (name, off, on) => { off(); await wait(300); const v = await ms(); on(); await wait(200); out.push([name, v]); };
  out.push(['baseline', await ms()]);
  const vis = (f) => { let l = []; return [() => { l = sc.meshes.filter((m) => m.isVisible && f(m)); l.forEach((m) => { m.isVisible = false; }); }, () => l.forEach((m) => { m.isVisible = true; })]; };
  const sh = g.renderer.sun; await test('no shadows', () => { sh.shadowEnabled = false; const s = g.renderer.shadows; g.__rl = s.getShadowMap().renderList; s.getShadowMap().renderList = []; }, () => { sh.shadowEnabled = true; g.renderer.shadows.getShadowMap().renderList = g.__rl; });
  await test('no near flora', ...vis((m) => m.gaFlora && g.portVisual.root.getChildMeshes().includes(m)));
  await test('no far islands', () => { for (const v of g.islandVisuals.values()) { v.__e = v.root.isEnabled(); v.root.setEnabled(false); } }, () => { for (const v of g.islandVisuals.values()) v.root.setEnabled(v.__e); });
  await test('no skinned', ...vis((m) => !!m.skeleton));
  await test('no ocean', ...vis((m) => m.name.startsWith('ocean')));
  await test('no terrain', ...vis((m) => m.name.startsWith('island_')));
  await test('no architecture', ...vis((m) => m.gaArch));
  await test('no props', ...vis((m) => m.name.startsWith('prop')));
  await test('no lamps', () => g.portVisual.lights.forEach((l) => l.setEnabled(false)), () => g.portVisual.lights.forEach((l) => l.setEnabled(true)));
  await test('no post', () => { g.__pp = sc.postProcessesEnabled; sc.postProcessesEnabled = false; }, () => { sc.postProcessesEnabled = g.__pp; });
  let paused; await test('no sim update', () => { paused = g.update; g.update = () => {}; }, () => { g.update = paused; });
  const cost = {}; const a = sc.getActiveMeshes(); for (let i = 0; i < a.length; i++) { const m = a.data[i], k = m.skeleton ? 'skinned' : m.name.replace(/[_\d].*/, ''); const c = (cost[k] ||= [0, 0]); c[0]++; c[1] += (m.getTotalIndices() / 3) * (m.thinInstanceCount || 1); }
  return { out, cost: Object.entries(cost).sort((x, y) => y[1][1] - x[1][1]).slice(0, 14), casters: g.renderer.shadows.getShadowMap().renderList.length, casterTris: g.renderer.shadows.getShadowMap().renderList.reduce((s, m) => s + (m.getTotalIndices() / 3) * (m.thinInstanceCount || 1), 0), lights: sc.lights.map((l) => [l.name, l.intensity, l.isEnabled()]) };
}, process.env.PORT_ID || 'tortuga');
for (const r of rows.out) console.log(r[0].padEnd(20), r[1], 'ms');
console.log(JSON.stringify(rows.cost)); console.log('casters', rows.casters, Math.round(rows.casterTris)); console.log(JSON.stringify(rows.lights));
if (gpuErrs) { console.log(`INVALID TIMINGS: ${gpuErrs} GPU errors`); process.exitCode = 1; }
await browser.close();
