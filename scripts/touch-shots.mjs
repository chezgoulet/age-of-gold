// Every place in the game on a phone, worked by fingers. Finds buttons that are cut off, too small or lying on one another.
//   GAME_URL=http://localhost:5194/ node scripts/touch-shots.mjs <outdir> [800x360]
import fs from 'node:fs'; import { chromium } from 'playwright-core';
const OUT = process.argv[2], [W, H] = (process.argv[3] || '800x360').split('x').map(Number), only = process.argv[4]?.split(','); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(); let bad = 0; const fail = (t) => { bad++; console.log('FAIL', t); };
p.on('pageerror', (e) => fail(`page error ${e.message.slice(0, 300)}`));
await p.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 180000 }); await p.waitForTimeout(1200);
/** What a thumb cannot use: off the edge, under 30 px, or covered by something else. */
const faults = () => p.evaluate(() => {
  const out = [], seen = [], W = innerWidth, H = innerHeight; if (document.documentElement.scrollWidth > W + 1) out.push(`page is ${document.documentElement.scrollWidth} wide`);
  const page = document.querySelector('#overlay:not(.hidden)') || document.querySelector('#dialogue:not(.hidden)');
  if (page) { for (const n of page.querySelectorAll('button,select,input')) { const r = n.getBoundingClientRect(); if (!r.width) continue; const t = (n.innerText || n.dataset.input || n.dataset.action || '').slice(0, 24); if (r.left < -1 || r.right > W + 1) out.push(`${t} runs off the side`); if (n.type !== 'checkbox' && r.height < 30) out.push(`${t} only ${Math.round(r.height)} high`); } return [...new Set(out)].slice(0, 8); }
  for (const n of document.querySelectorAll('#touch:not(.hidden) button:not(.hidden),#hud-prompt.show,.squad,#shot-selector:not(.hidden) button,.df-orders span')) {
    const r = n.getBoundingClientRect(); if (!r.width) continue; const t = n.innerText.slice(0, 20).replace(/\n/g, ' '); if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.push(`${t} is off the edge`); if (r.width < 38 || r.height < 30) out.push(`${t} is ${Math.round(r.width)}x${Math.round(r.height)}`);
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (top && top !== n && !n.contains(top) && !top.closest('#turn')) out.push(`${t} is under ${top.id || top.className || top.tagName}`); for (const [q, s] of seen) if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 6 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 6 && !(r.width < 90 && s.width < 90 && Math.hypot(r.left + r.width / 2 - s.left - s.width / 2, r.top + r.height / 2 - s.top - s.height / 2) >= (r.width + s.width) / 2 - 4)) out.push(`${t} lies on ${q}`); seen.push([t, r]);
  }
  return [...new Set(out)];
});
const look = async (name) => { if (only && !only.includes(name)) return; await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 80 }); const f = await faults(), m = await p.evaluate(() => { const g = window.__GAME__.game; return `${g.mode}${g.ui.currentPanel ? '/' + g.ui.currentPanel : ''}${g.held ? ' (turn)' : ''}`; }); console.log(name, m, f.length ? '' : 'ok'); f.forEach((t) => fail(`${name}: ${t}`)); };
const shut = () => p.evaluate(() => { const g = window.__GAME__.game; g._panelReturn = null; g.ui.hideScreen(); g.ui.hideDialogue(); }), G = (fn, a) => p.evaluate(fn, a);
if (!await p.evaluate(() => document.body.classList.contains('touch'))) fail('a phone is not taken for one');
await look('title'); for (const s of ['open-settings', 'open-controls', 'open-codex', 'credits', 'open-load', 'new-game']) { await p.locator(`#overlay [data-action="${s}"]`).first().tap(); await look(s); if (s !== 'new-game') { await p.locator('#overlay :is(.close-x,[data-action="close-panel"],[data-action="to-title"],[data-action="close-settings"])').first().tap(); await p.waitForTimeout(400); } }
await G(() => window.__GAME__.newGame({ seed: 7, era: '1680', nation: 'England' })); await p.waitForTimeout(1500); await look('vow'); await shut(); await p.waitForTimeout(6000); await shut(); await look('sail');
for (const s of ['map', 'log', 'radial', 'pause']) { const at = p.locator(`#touch [data-do="${s}"]`); if (!await at.isVisible()) { if (H < W) fail(`no ${s} button at sea`); continue; } await at.tap(); await look(`sea-${s}`); await shut(); await p.waitForTimeout(250); }
const scenes = [
  ['battle', async () => { const g = window.__GAME__.game, id = await window.__GAME__.spawnEnemy(); g.enterBattle(g.world.entities.find((e) => e.id === id)); }], ['duel', () => window.__GAME__.startDuel()], ['dance', () => window.__GAME__.startDance()],
  ['port', () => window.__GAME__.dock('port_royal')], ['stealth', () => window.__GAME__.startStealth()], ['land', () => window.__GAME__.startLand()], ['treasure', () => window.__GAME__.startTreasure('treasure_1')], ['city', () => { window.__GAME__.game.world.cityState.xibalba = { discovered: true }; return window.__GAME__.startCity('xibalba'); }]];
for (const [n, go] of scenes) {
  if (only && !only.includes(n) && !(n === 'port' && only.some((x) => x.startsWith('p-')))) continue; await G(() => window.__GAME__.newGame({ seed: 7, era: '1680', nation: 'England' })); await p.waitForTimeout(700); await shut(); try { await G(go); } catch (e) { fail(`${n}: ${e.message.slice(0, 200)}`); continue; }
  await p.waitForTimeout(3500); await shut(); await p.waitForTimeout(2500); await look(n);
  if (n === 'port') for (const s of ['Market', 'Tavern', 'Shipyard', 'Governor']) { await G((s) => window.__GAME__[`open${s}`]('port_royal'), s); await p.waitForTimeout(1400); await look(`p-${s}`); await shut(); await p.waitForTimeout(500); }
}
console.log(bad ? `${bad} faults` : 'no faults'); await b.close(); process.exit(bad ? 1 : 0);
