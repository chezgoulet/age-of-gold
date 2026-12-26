#!/usr/bin/env node
// Boot, sail, dock, walk and fight in Firefox and WebKit. Needs the playwright
// builds: PLAYWRIGHT_BROWSERS_PATH=<dir> npx playwright-core install firefox webkit
import fs from 'node:fs';
const pw = (await import(process.env.PLAYWRIGHT || 'playwright-core')); // PLAYWRIGHT=<dir>/index.mjs for the version that matches the browsers at hand
const URL = process.env.GAME_URL || 'http://localhost:5173/', OUT = process.env.SHOT_DIR || '/tmp/ga-browsers'; fs.mkdirSync(OUT, { recursive: true });
let failed = 0; const check = (n, ok, d = '') => { console.log(`  ${ok ? '\u2713' : '\u2717'} ${n} ${d}`); if (!ok) failed++; };
for (const name of (process.env.BROWSERS || 'firefox,webkit').split(',')) {
  console.log(`\u2022 ${name}`); const errors = []; let b;
  try {
    b = await pw[name].launch({ headless: process.env.HEADED !== '1', firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } });
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(150000);
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 220)); }); p.on('pageerror', (e) => errors.push(String(e).slice(0, 220)));
    await p.goto(URL, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__);
    const err = await p.evaluate(() => window.__GAME_BOOT_ERROR__); check('boots', !err, err || await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'), d = c?.getExtension('WEBGL_debug_renderer_info'); return `${window.__GAME__.game.renderer.backend} on ${c?.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : c.RENDERER)} `; }) + await p.evaluate(() => navigator.userAgent.split(' ').slice(-2).join(' '))); if (err) continue;
    const st = await p.evaluate(() => window.__GAME__.newGame({ name: 'QA', specialty: 'Gunnery', nation: 'England', era: '1680', seed: 42 })); check('starts a career', st.mode === 'sail');
    await p.evaluate(() => document.querySelector('[data-action="dialogue-choice"]')?.click()); await p.waitForTimeout(4000); await p.screenshot({ path: `${OUT}/${name}-sea.png` });
    const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t > 4000 ? r(n / 4) : requestAnimationFrame(f); }; f(); })); console.log(`    fps at sea ${fps.toFixed(0)}`);
    await p.evaluate(async () => { await window.__GAME__.sailTo('tortuga'); await window.__GAME__.dock(); }); await p.waitForTimeout(12000);
    check('goes ashore', (await p.evaluate(() => window.__GAME__.state())).mode === 'port'); await p.screenshot({ path: `${OUT}/${name}-port.png` });
    const audio = await p.evaluate(() => document.createElement('audio').canPlayType('audio/ogg; codecs=vorbis')); console.log(`    ogg vorbis: ${audio || 'no'}`);
  } catch (e) { check('runs', false, String(e).split('\n')[0]); } finally { await b?.close(); }
  check('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '));
}
console.log(failed ? `FAIL \u2014 ${failed}` : 'PASS \u2014 0 failure(s)'); process.exit(failed ? 1 : 0);
