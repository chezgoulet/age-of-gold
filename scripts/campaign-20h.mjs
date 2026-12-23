#!/usr/bin/env node
// Endurance campaign QA. Cycles a full career through every gameplay mode,
// (trade, port, dance, battle, boarding, stealth, landing, treasure, city, storm,
// a mid-duel save, retirement and heir), for the requested wall-clock duration. Defaults to a
// literal 20 hours; use HOURS=0.02 CYCLES=1 for a smoke validation.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const HOURS = Number(process.env.HOURS || 20);
const CYCLES = Number(process.env.CYCLES || 0); // 0 = run for HOURS
const OUT = process.env.REPORT_DIR || 'docs/qa';
fs.mkdirSync(OUT, { recursive: true });
const report = { kind: 'campaign', requestedHours: HOURS, started: new Date().toISOString(), cycles: [], errors: [] };
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPUDeveloperFeatures', '--use-angle=vulkan', '--disable-gpu-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => report.errors.push(e.stack || e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|context lost/.test(m.text())) report.errors.push(m.text().slice(0, 200)); });
const start = Date.now();
const deadline = start + HOURS * 3600000;
let n = 0;
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 90000 });
  while (Date.now() < deadline && (CYCLES === 0 || n < CYCLES)) {
    n++;
    const cycle = await page.evaluate(async (seed) => {
      const G = window.__GAME__, g = G.game;
      const step = (frames = 6) => G.step(1 / 30, frames);
      await G.newGame({ name: `Campaign ${seed}`, specialty: ['Navigation', 'Gunnery', 'Swordfighting', 'Wit & Charm', 'Medicine'][seed % 5], nation: 'England', era: ['1600', '1615', '1630', '1645', '1660', '1680'][seed % 6], seed });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
      await step(20);
      let w = g.world; w.player.gold = 6000;
      await G.sailTo('tortuga'); await step(4); await G.dock(); await step(3);
      G.openMarket(); await G.trade('sugar', 5, 'buy'); G.click('close-panel');
      G.openTavern(); G.click('hire-crew', '5'); G.click('close-panel');
      G.openGovernor(); const missions = g.currentGovernorMissions || []; G.click('accept-quest', missions[0]?.id); G.click('close-panel');
      // Mid-duel save/load (the e2e suite covers the boarding variant).
      let boardOk = false, before = null, restored = null;
      await G.startDuel({ enemySkill: 2, enemyHp: 300 });
      await new Promise((r) => setTimeout(r, 500));
      const boardGuard = { mode: g.mode, duel: !!g.duel };
      if (g.duel) {
        before = g.duel.player.hp = 63;
        g.duel.enemy.hp = 211;
        await G.save('campaign-duel');
        await G.load('campaign-duel');
        w = g.world;
        restored = g.duel?.player.hp;
        if (g.duel) { g.duel.enemy.hp = 0; g.duel.finish('win'); }
        await new Promise((r) => setTimeout(r, 2200));
        boardOk = restored === before && before != null;
      }
      // Then every other way of playing, in real time, somewhere different each cycle.
      const ran = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), clean = () => { g.ui.hideScreen(); g.ui.hideDialogue(); };
      const pick = (a, k) => a[(seed * 7 + k * 13) % a.length], ports = Object.keys(w.ports);
      const leg = async (name, fn) => { clean(); try { ran[name] = (await fn()) ?? g.mode; } catch (e) { ran[name] = `ERR ${e.message}`; } clean(); };
      const back = async () => { clean(); if (g.mode === 'port') g.leavePort(); await wait(300); clean(); return g.mode; };
      await leg('port', async () => {
        const id = pick(ports, 1); G.sailTo(id); g.world.time.hour = [10, 21, 18.3][seed % 3]; g.enterPort(id); await wait(3500); const m = g.mode;
        const q = Object.values(g.portVisual.layout.points); for (let i = 0; i < 4; i++) { const p = pick(q, i); clean(); g.charPos = { x: p.x, z: p.z + 3 }; await wait(700); } await back(); return m === 'port' ? 'ok' : m;
      });
      await leg('dance', async () => { G.sailTo('tortuga'); g.enterPort('tortuga'); await wait(1200); clean(); g.startDance('tortuga'); await wait(600); const m = g.mode; for (let i = 0; i < 6; i++) { g.danceHit(['up', 'down', 'left', 'right'][i % 4]); await wait(250); } if (g.dance) g.finishDance(); await wait(300); await back(); return m === 'dance' ? 'ok' : m; });
      await leg('battle', async () => {
        const id = await G.spawnEnemy('pirate'), e = g.world.entities.find((x) => x.id === id); e.x = g.body.x + 120; e.z = g.body.z + 40; g.enterBattle(e); const m = g.mode;
        for (let i = 0; i < 4 && g.mode === 'battle'; i++) { g.reloadTimer = 0; g.fireBroadside(e); await wait(700); } if (g.mode !== 'battle') return 'ok';
        e.hull = e.hullMax * 0.2; e.crew = 6; g.startBoarding(e); await wait(900); const d = g.mode; if (g.duel) { for (let i = 0; i < 4; i++) { g.duelAction('attack', ['high', 'mid', 'low'][i % 3]); await wait(300); } if (g.duel) G.winDuel(); } await wait(2200); clean(); return m === 'battle' && d === 'duel' ? 'ok' : `${m}/${d}`;
      });
      await leg('stealth', async () => { g.startStealth(pick(['havana', 'santo_domingo', 'cartagena', 'san_juan'].filter((p) => g.world.ports[p]), 2)); await wait(3000); const m = g.mode; if (g.mode === 'stealth') g.finishStealth(seed % 2 === 0); await wait(300); return m === 'stealth' ? 'ok' : m; });
      await leg('landing', async () => { g.world.ship.crew = 60; g.startLandBattle(pick(['havana', 'santo_domingo', 'cartagena', 'san_juan'].filter((p) => g.world.ports[p]), 3)); await wait(5000); const m = g.mode; if (g.landBattle && g.landBattle.status === 'active') g.landBattle.status = seed % 3 ? 'victory' : 'defeat'; await wait(3300); await back(); return m === 'land' ? 'ok' : m; });
      await leg('treasure', async () => { const ids = Object.keys(g.world.treasureState); g.startTreasure(pick(ids, 4)); await wait(2500); const m = g.mode; if (g.mode === 'treasure') g.finishTreasure(false); await wait(200); return m === 'treasure' ? 'ok' : m; });
      await leg('city', async () => { const ids = Object.keys(g.world.cityState); const id = pick(ids, 5); g.world.cityState[id].discovered = true; g.startCity(id); await wait(3000); const m = g.mode; if (g.cityRun) g.finishCity(seed % 2 === 0); await wait(300); return m === 'city' ? 'ok' : m; });
      await leg('storm', async () => { for (let i = 0; i < 8; i++) { Object.assign(g.world.weather, { storm: 0.95, rain: 0.9, windSpeed: 34 }); g.body.rudder = Math.sin(i); await wait(400); } g.world.weather.storm = 0; return g.mode === 'sail' || g.mode === 'battle' ? 'ok' : g.mode; });
      if (g.mode === 'battle') g.exitBattle(false);
      w = g.world;
      // Retire and continue as heir.
      w.player.fame = Math.max(w.player.fame, 60); g.retire(); await new Promise((r) => setTimeout(r, 300)); g.beginHeir(); await step(6);
      if (globalThis.gc) { gc(); await wait(200); gc(); } // what is left is really held
      const sc = g.scene, res = { heapMB: Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576), meshes: sc.meshes.length, materials: sc.materials.length, textures: sc.textures.length, lights: sc.lights.length, particles: sc.particleSystems.length, skeletons: sc.skeletons.length, dom: document.querySelectorAll('*').length };
      return { seed, ran, res, mode: g.mode, age: g.world.player.age, gen: g.world.dynasty?.generation, fame: g.world.player.fame, boardOk: !!boardOk, boardGuard: { ...boardGuard, before, restored, afterMode: g.mode }, port: g.world.flags.atPort };
    }, n);
    report.cycles.push(cycle);
    if (report.cycles.length > 200) report.cycles.shift();
    fs.writeFileSync(path.join(OUT, 'campaign-inprogress.json'), JSON.stringify(report, null, 1));
    console.log(`  cycle ${n} ${((Date.now() - start) / 3600000).toFixed(2)}h: mode=${cycle.mode} ${Object.entries(cycle.ran).map((e) => e.join('=')).join(' ')} ${JSON.stringify(cycle.res)}`);
    if (n === 1) report.firstResources = cycle.res; report.lastResources = cycle.res; report.total = n;
    for (const [k, v] of Object.entries(cycle.ran)) if (v !== 'ok') report.errors.push(`cycle ${n} ${k}: ${v}`);
    if (cycle.mode !== 'sail') report.errors.push(`cycle ${n} ended in ${cycle.mode}${cycle.cityErr ? ' err=' + cycle.cityErr : ''}`);
    if (!cycle.boardOk) report.errors.push(`cycle ${n} failed mid-duel save/load`);
    if (report.errors.length > 40) break; // carry on past a fault: one early error should not hide the later ones
  }
  report.completedCycles = report.total;
  report.completedHours = +((Date.now() - start) / 3600000).toFixed(3);
  report.finished = new Date().toISOString();
} catch (err) {
  report.errors.push(err.message);
} finally {
  await browser.close();
  fs.writeFileSync(path.join(OUT, `campaign-${report.completedHours || 0}h.json`), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, 'campaign-latest.json'), JSON.stringify(report, null, 1));
}
console.log(JSON.stringify({ requestedHours: HOURS, completedHours: report.completedHours, cycles: report.completedCycles, errors: report.errors.slice(0, 3) }));
console.log(report.errors.length ? 'FAIL' : 'PASS');
process.exit(report.errors.length ? 1 : 0);
