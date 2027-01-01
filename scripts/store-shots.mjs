// The pictures for the software shops, taken from the game as it is played.   GAME_URL=http://localhost:5194/ node scripts/store-shots.mjs [outdir]
import fs from 'node:fs'; import { chromium } from 'playwright-core';
const out = process.argv[2] || 'packaging/screenshots'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); await p.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 180000 });
const shut = () => p.evaluate(() => { const g = window.__GAME__.game; g._panelReturn = null; g.ui.hideScreen(); g.ui.hideDialogue(); });
const scenes = { sail: async () => { const g = window.__GAME__.game; g.world.ship.sailSetting = 1; }, port: () => window.__GAME__.dock('port_royal'), battle: async () => { const g = window.__GAME__.game, id = await window.__GAME__.spawnEnemy(); g.enterBattle(g.world.entities.find((e) => e.id === id)); }, duel: async () => { await window.__GAME__.startDuel({ enemyName: 'Captain Roche' }); } };
for (const [name, go] of Object.entries(scenes).filter(([n]) => !process.argv[3] || n === process.argv[3])) {
  await p.evaluate(() => window.__GAME__.newGame({ seed: 7, era: '1680', nation: 'England' })); await p.waitForTimeout(1200); await shut(); await p.evaluate(go); await p.waitForTimeout(3000); await shut();
  await p.evaluate(() => { const c = window.__GAME__.game.world.calendar; if (c && 'hour' in c) c.hour = 9; }); await p.waitForTimeout(name === 'sail' ? 14000 : 5000); await p.screenshot({ path: `${out}/${name}.png` }); console.log(name, await p.evaluate(() => window.__GAME__.game.mode));
}
await b.close();
