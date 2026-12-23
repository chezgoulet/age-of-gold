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
  const fl={},p=new Set(sc.getActiveMeshes().data.slice(0,sc.getActiveMeshes().length)); for(const m of p) if(m.gaFlora){const f=fl[m.name]||=[0,0,0]; f[0]++; f[1]+=m.thinInstanceCount; f[2]+=m.getTotalIndices()/3*m.thinInstanceCount;} out.push(['fl',JSON.stringify(fl)]);
  const sk={}; for(const m of p) if(m.skeleton){const k=m.name+(m.thinInstanceCount?'*':'')+m.getTotalVertices(); sk[k]=(sk[k]||0)+1;} out.push(['sk',JSON.stringify(sk)]);
  const cost = {}; const a = sc.getActiveMeshes(); for (let i = 0; i < a.length; i++) { const m = a.data[i], k = m.skeleton ? 'skinned' : m.name.replace(/[_\d].*/, ''); const c = (cost[k] ||= [0, 0]); c[0]++; c[1] += (m.getTotalIndices() / 3) * (m.thinInstanceCount || 1); }
  return { out, cost: Object.entries(cost).sort((x, y) => y[1][1] - x[1][1]).sort((x,y)=>y[1][0]-x[1][0]).slice(0, 24), casters: g.renderer.shadows.getShadowMap().renderList.length, casterTris: g.renderer.shadows.getShadowMap().renderList.reduce((s, m) => s + (m.getTotalIndices() / 3) * (m.thinInstanceCount || 1), 0), lights: sc.lights.map((l) => [l.name, l.intensity, l.isEnabled()]) };
}, process.env.PORT_ID || 'tortuga');
for (const r of rows.out) console.log(r[0].padEnd(20), r[1], 'ms');
console.log(JSON.stringify(rows.cost)); console.log('casters', rows.casters, Math.round(rows.casterTris)); console.log(JSON.stringify(rows.lights));
if (gpuErrs) { console.log(`INVALID TIMINGS: ${gpuErrs} GPU errors`); process.exitCode = 1; }
await browser.close();
