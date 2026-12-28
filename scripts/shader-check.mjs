#!/usr/bin/env node
// Opens every mode and room at every graphics level and fails if WebGPU refuses a shader or a pipeline.
// The frame rate stays healthy when that happens and the screen looks nearly right (the engine draws with whatever
// shader it had before), so nothing else notices: the ballroom's portraits hung black for days.
// Usage: GAME_URL=http://localhost:5194/ REAL_GPU=1 scripts/gpu-job.sh node scripts/shader-check.mjs [low medium high]
import { chromium } from 'playwright-core';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const levels = process.argv.slice(2).length ? process.argv.slice(2) : ['low', 'medium', 'high'];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=vulkan', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU,WebGPUDeveloperFeatures'] });
const STOPS = {
  sea: async () => {}, battle: async (G) => { const id = await G.spawnEnemy('pirate'), g = G.game; await G.step(1 / 30, 3); g.enterBattle(g.world.entities.find((e) => e.id === id)); },
  duel: async (G) => { await G.startDuel({ enemySkill: 2, enemyHp: 5000 }); }, port: async (G) => { await G.sailTo('port_royale'); await G.dock(); },
  tavern: async (G) => { await G.sailTo('port_royale'); await G.dock(); await G.openTavern(); }, governor: async (G) => { await G.sailTo('port_royale'); await G.dock(); await G.openGovernor(); }, shipyard: async (G) => { await G.sailTo('port_royale'); await G.dock(); await G.openShipyard(); },
  dance: async (G) => { await G.sailTo('port_royale'); await G.dock(); await G.startDance(); }, raid: async (G) => { await G.startStealth('havana'); }, landing: async (G) => { await G.startLand('havana'); }, treasure: async (G) => { await G.startTreasure('treasure_1'); },
  city: async (G) => { (G.game.world.cityState.xibalba ||= {}).discovered = true; await G.startCity('xibalba'); },
};
let bad = 0, stops = 0;
for (const level of levels) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); let where = 'boot'; const told = new Map();
  await page.addInitScript((q) => { try { localStorage.setItem('golden-age:settings:v1', JSON.stringify({ quality: q })); } catch { /* ignore */ } }, level);
  page.on('console', (m) => { const t = m.text(); if (/while parsing WGSL|\[Invalid (ShaderModule|RenderPipeline|ComputePipeline)|Unable to compile effect/.test(t)) { const l = told.get(where) || []; l.push(t.replace(/\s+/g, ' ').slice(0, 260)); told.set(where, l); } });
  page.on('pageerror', (e) => { told.set(where, [...(told.get(where) || []), `page error: ${e.message.slice(0, 200)}`]); });
  await page.goto(process.env.GAME_URL || 'http://localhost:5194/', { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 180000 });
  const backend = await page.evaluate(() => window.GOLDEN_AGE.renderer.backend); if (backend !== 'webgpu' && level !== 'low') { /* low runs on WebGL2 by choice */ console.log(`FAIL ${level}: running on ${backend}, so nothing was checked`); bad++; await page.close(); continue; }
  for (const [name, open] of Object.entries(STOPS)) {
    where = name; stops++;
    try {
      await page.evaluate(async (q) => { const G = window.__GAME__, g = G.game; await G.newGame({ name: 'Check', era: '1680', nation: 'England', seed: 77 }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons?.begin(false); g.qualityController.update = () => q; g.qualityController.level = q; g.renderer.setQuality(q); await G.step(1 / 30, 3); }, level);
      await page.evaluate(`(${open})(window.__GAME__)`); await page.waitForTimeout(3500);
    } catch (e) { told.set(name, [...(told.get(name) || []), `could not open: ${String(e.message).split('\n')[0].slice(0, 200)}`]); }
    const l = told.get(name); if (l) { bad++; console.log(`FAIL ${level} ${name}: ${l.length} complaints; first: ${l[0]}`); } else console.log(`ok   ${level} ${name} (${await page.evaluate(() => window.__GAME__.game.mode)})`);
  }
  if (told.has('boot')) { bad++; console.log(`FAIL ${level} boot: ${told.get('boot')[0]}`); }
  await page.close();
}
await browser.close(); console.log(`shaders: ${stops} stops, ${bad} bad`); process.exitCode = bad ? 1 : 0;
