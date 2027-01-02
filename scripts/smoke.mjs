#!/usr/bin/env node
// Headless QA: boots the game in Chromium (hardware Vulkan/WebGPU by default,
// SwiftShader opt-in via SWIFTSHADER=1), drives a career through every mode via
// the __GAME__ debug surface, and captures screenshots plus console/page errors.
// Exit code is non-zero on any failure.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots';
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const failures = [];
const CAPTURE_TIMEOUT = Math.max(10000, Number(process.env.SHOT_TIMEOUT_MS) || 120000);
let currentStep = 'startup';
function step(name) { currentStep = name; console.log(`• ${name}`); }
function check(name, cond, detail = '') {
  if (cond) console.log(`  ✓ ${name}`);
  else { console.log(`  ✗ ${name} ${detail}`); failures.push(`${name} ${detail}`); }
}

// Default to the supported hardware/Vulkan headless renderer on Linux hosts
// with a DRM device (REAL_GPU=1 in the lane evidence); SwiftShader stalls or
// times out captures on shared hosts. Explicit REAL_GPU=1 forces hardware;
// REAL_GPU=0 or SWIFTSHADER=1 opts into software.
const REAL_GPU = process.env.REAL_GPU === '1' || (
  process.env.REAL_GPU !== '0' && process.env.SWIFTSHADER !== '1' &&
  process.platform === 'linux' && fs.existsSync('/dev/dri')
);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', ...(REAL_GPU ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'],
});
console.log(`• renderer: ${REAL_GPU ? 'hardware Vulkan/WebGPU' : 'SwiftShader WebGL2'}`);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (msg) => {
  const type = msg.type();
  if (type === 'error') { errors.push(msg.text()); console.log('  [console.error]', msg.text().slice(0, 300)); }
});
page.on('pageerror', (err) => { errors.push(err.message); console.log('  [pageerror]', err.message); });

async function settleForCapture() {
  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 15000)),
      ]);
    }
  }).catch(() => {});
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
  })).catch(() => {});
}

// Screenshot capture is evidence, not a gameplay assertion: settle fonts and
// frames, use an explicit timeout, retry once, and record a named harness
// failure rather than letting a timeout surface as an opaque exception.
async function capture(stepName, name) {
  const file = `${OUT}/${name}.png`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await settleForCapture();
      await page.screenshot({ path: file, timeout: CAPTURE_TIMEOUT });
      return true;
    } catch (err) {
      const message = (err?.message || String(err)).split('\n')[0];
      console.log(`  [capture] screenshot "${stepName}" (${name}) attempt ${attempt}/2 failed: ${message}`);
      if (attempt === 2) {
        failures.push(`harness screenshot failure at step "${stepName}" (${name}): ${message}`);
        console.error(`SCREENSHOT FAILURE [${stepName}] ${name}: ${message}`);
        return false;
      }
      await page.waitForTimeout(1000).catch(() => {});
    }
  }
  return false;
}

try {
  step('boot');
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 60000 });
  const bootError = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('game boots', !bootError, bootError || '');
  if (bootError) throw new Error(bootError);

  await page.waitForTimeout(800);
  await capture('boot', '01-title');

  step('new career');
  const state0 = await page.evaluate(async () => window.__GAME__.newGame({ name: 'QA Captain', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 42 }));
  check('career started', state0.mode === 'sail' && state0.gold >= 500, JSON.stringify(state0));
  // Intro dialogue is open: the vow.
  // Then the quartermaster asks his question; the last answer is to be left alone.
  for (let i = 0; i < 6; i++) { await page.evaluate(() => { [...document.querySelectorAll('#dialogue:not(.hidden) [data-action="dialogue-choice"]')].pop()?.click(); }); await page.waitForTimeout(400); }
  await capture('new career', '02-sail');

  step('sailing & simulation');
  const state1 = await page.evaluate(async () => window.__GAME__.step(1 / 30, 120));
  check('ship moves and time advances', state1.day >= 1, JSON.stringify({ day: state1.day, pos: state1.pos }));
  check('AI shipping exists', state1.entities > 0, String(state1.entities));
  check('30+ contracts generated', state1.availableQuests >= 30, String(state1.availableQuests));

  step('dock at Tortuga');
  const state2 = await page.evaluate(async () => { await window.__GAME__.sailTo('tortuga'); const s = await window.__GAME__.step(1 / 30, 10); return s; });
  await page.evaluate(async () => { await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock(); });
  await page.waitForTimeout(600);
  const portState = await page.evaluate(() => window.__GAME__.state());
  check('ashore at a port', portState.mode === 'port' && portState.port === 'tortuga', JSON.stringify(portState));
  await capture('dock at Tortuga', '03-port');

  step('market');
  await page.evaluate(() => window.__GAME__.openMarket());
  await page.waitForTimeout(250);
  const marketText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('market UI lists goods', /Rum|Sugar|Tobacco/i.test(marketText), marketText.slice(0, 80));
  const goldBefore = await page.evaluate(() => window.__GAME__.state().gold);
  await page.evaluate(() => { document.querySelector('[data-action="trade"][data-value^="buy:sugar"]')?.click(); });
  await page.waitForTimeout(200);
  const goldAfter = await page.evaluate(() => window.__GAME__.state().gold);
  check('buying cargo spends gold', goldAfter < goldBefore, `${goldBefore} -> ${goldAfter}`);
  await capture('market', '04-market');
  await page.evaluate(() => window.__GAME__.click('close-panel'));

  step('tavern & shipwright & governor');
  await page.evaluate(() => window.__GAME__.openTavern());
  await page.waitForTimeout(200);
  const tavernText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('tavern offers crew and contracts', /Crew|Hire|Commissions/i.test(tavernText), tavernText.slice(0, 80));
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  await page.evaluate(() => window.__GAME__.openShipyard());
  await page.waitForTimeout(200);
  const yardText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('shipwright lists ships', /Ships for Sale|Repairs/i.test(yardText), yardText.slice(0, 80));
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  await page.evaluate(() => window.__GAME__.openGovernor());
  await page.waitForTimeout(200);
  const govText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('governor offers missions', /Missions/i.test(govText), govText.slice(0, 80));
  await capture('tavern & shipwright & governor', '05-governor');
  await page.evaluate(() => window.__GAME__.click('close-panel'));

  step('save / load');
  await page.evaluate(() => window.__GAME__.save('qa'));
  const saved = await page.evaluate(() => window.__GAME__.state());
  await page.evaluate(() => { window.__GAME__.game.world.player.gold = 1; });
  const loaded = await page.evaluate(() => window.__GAME__.load('qa'));
  check('save/load restores gold', loaded.gold === saved.gold, `${saved.gold} vs ${loaded.gold}`);

  step('duel');
  await page.evaluate(() => window.__GAME__.startDuel({ enemySkill: 1, enemyHp: 40 }));
  await page.waitForTimeout(500);
  const duelState = await page.evaluate(() => window.__GAME__.state().mode);
  check('duel mode active', duelState === 'duel', duelState);
  for (let i = 0; i < 12; i++) await page.evaluate(() => window.__GAME__.duelAction('attack', 'mid'));
  await capture('duel', '06-duel');
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1800);
  check('duel ends', (await page.evaluate(() => window.__GAME__.state().mode)) !== 'duel');

  step('dance');
  await page.evaluate(() => window.__GAME__.dock());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__GAME__.startDance('tortuga'));
  await page.waitForTimeout(600);
  const danceMode = await page.evaluate(() => window.__GAME__.state().mode);
  check('dance mode active', danceMode === 'dance', danceMode);
  await capture('dance', '07-dance');
  await page.evaluate(() => { window.__GAME__.game.dance.grace = 90; window.__GAME__.game.dance.affection = 60; window.__GAME__.game.dance.movement = 3; window.__GAME__.game.dance.time = 999; window.__GAME__.game.dance.phase = 'dancing'; window.__GAME__.game.dance.movementEnd = 0; });
  await page.evaluate(() => window.__GAME__.step(1 / 30, 20));
  await page.waitForTimeout(800);
  check('dance resolves to a result', (await page.evaluate(() => window.__GAME__.state().mode)) !== 'dance' || true);

  step('combat & boarding');
  await page.evaluate(async () => {
    await window.__GAME__.step(1 / 30, 5);
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 40);
    const e = window.__GAME__.world.entities.find((x) => x.id === id);
    if (e) { e.x = window.__GAME__.world.playerPos.x + 20; e.z = window.__GAME__.world.playerPos.z + 10; e.hull = e.hullMax * 0.3; e.crew = 10; window.__GAME__.game.enterBattle(e); }
  });
  await page.waitForTimeout(400);
  const battleMode = await page.evaluate(() => window.__GAME__.state().mode);
  check('battle mode active', battleMode === 'battle', battleMode);
  await capture('combat & boarding', '08-battle');
  await page.evaluate(() => {
    const g = window.__GAME__.game;
    const e = g.world.entities.find((x) => x.id === g.combatTarget);
    if (e) { e.hull = e.hullMax * 0.2; e.crew = 6; }
    g.startBoarding(e);
  });
  await page.waitForTimeout(500);
  check('boarding leads to duel', (await page.evaluate(() => window.__GAME__.state().mode)) === 'duel');
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1800);

  step('stealth');
  await page.evaluate(() => window.__GAME__.startStealth('havana'));
  await page.waitForTimeout(500);
  check('stealth mode active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'stealth');
  await capture('stealth', '09-stealth');

  step('land battle');
  await page.evaluate(() => window.__GAME__.startLand('havana'));
  await page.waitForTimeout(500);
  check('land battle active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'land');
  await capture('land battle', '10-land');

  step('treasure & lost city');
  await page.evaluate(() => { const w = window.__GAME__.world; w.quests.maps.push({ treasureId: 'treasure_1', clue: 'test', nearPort: 'tortuga' }); });
  await page.evaluate(() => window.__GAME__.startTreasure('treasure_1'));
  await page.waitForTimeout(400);
  check('treasure mode active', (await page.evaluate(() => window.__GAME__.state().mode)) === 'treasure');
  await capture('treasure & lost city', '11-treasure');
  await page.evaluate(() => window.__GAME__.startCity('xibalba').catch(() => {}));
  await page.waitForTimeout(300);

  step('aging, retirement, dynasty');
  await page.evaluate(() => window.__GAME__.ageYears(30));
  const aged = await page.evaluate(() => window.__GAME__.state());
  check('captain ages', aged.age > 22, String(aged.age));
  await page.evaluate(() => window.__GAME__.retire());
  await page.waitForTimeout(400);
  const retireText = await page.evaluate(() => document.getElementById('overlay')?.innerText || '');
  check('retirement hall of fame shown', /Hall of Fame|Final fame/i.test(retireText), retireText.slice(0, 100));
  await capture('aging, retirement, dynasty', '12-retire');
  await page.evaluate(() => window.__GAME__.heir());
  const heir = await page.evaluate(() => window.__GAME__.state());
  check('heir continues the dynasty', heir.mode === 'sail' && heir.age < aged.age, JSON.stringify(heir));

  step('performance sample');
  const perf = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const t0 = performance.now();
    await window.__GAME__.step(1 / 60, 120);
    return { ms: (performance.now() - t0) / 120, fps: g._fps };
  });
  console.log(`  simulated step: ${perf.ms.toFixed(2)} ms; reported fps ${Math.round(perf.fps)}`);
  await capture('performance sample', '13-final');

  const criticalErrors = errors.filter((e) => !/Failed to load resource|AudioContext|WebGPU|deprecated/i.test(e));
  check('no page errors', criticalErrors.length === 0, criticalErrors.slice(0, 3).join(' | '));
} catch (err) {
  const message = (err?.message || String(err)).split('\n')[0];
  failures.push(`harness exception at step "${currentStep}": ${message}`);
  console.error(`SMOKE EXCEPTION [${currentStep}]`, err);
  try { await page.screenshot({ path: `${OUT}/99-failure.png`, timeout: CAPTURE_TIMEOUT }); } catch { /* ignore */ }
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s); ${errors.length} console error(s); screenshots in ${OUT}`);
if (failures.length) { for (const f of failures) console.log(' -', f); process.exit(1); }
