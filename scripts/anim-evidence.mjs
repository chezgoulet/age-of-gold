// Real-input 60fps evidence capture for the character-animation gate.
// Usage: node scripts/anim-evidence.mjs <gameURL> <label> <rawOutDir>
// Normal UI + keyboard/mouse/touch drive all motion. Only the fixed side/front/three-quarter
// duel camera is positioned through the existing debug camera hook; the in-game duel camera
// clip is unstaged and is the acceptance clip for combat.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const [URL, LABEL, OUT] = process.argv.slice(2);
if (!URL || !LABEL || !OUT) { console.error('usage: node scripts/anim-evidence.mjs <url> <label> <rawOutDir>'); process.exit(2); }
const VIEWPORT = { width: 1280, height: 720 };
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now();
const log = (...a) => console.log(`[${LABEL} ${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|WebGPU|Failed to load resource/i.test(m.text())) log('CONSOLE', m.text().slice(0, 200)); });
const cdp = await ctx.newCDPSession(page);

const read = () => page.evaluate(() => {
  const g = window.__GAME__?.game; if (!g) return { boot: false };
  const d = g.duel;
  return {
    mode: g.mode, crossing: !!g.crossing, panel: g.ui?.currentPanel || null,
    dlg: !!g.ui?.dialogueEl && !g.ui.dialogueEl.classList.contains('hidden'),
    charPos: g.charPos ? { x: g.charPos.x, z: g.charPos.z } : null,
    heading: g.charHeading, yaw: g.cameraYaw, drift: g._drift,
    quality: g.renderer?.quality, backend: g.renderer?.backend,
    port: g.world?.flags?.atPort, charState: g.playerChar?.state,
    duel: d ? { active: d.active, hp: d.player.hp, ehp: d.enemy.hp, guard: d.player.guard, eguard: d.enemy.guard,
      attackQueued: d.enemy.attackQueued, stance: d.enemy.telegraphStance, windup: d.enemy.windup, windupMax: d.enemy.windupMax,
      heavy: d.enemy.heavy, feint: d.enemy.feint, pStagger: d.player.stagger, eStagger: d.enemy.stagger,
      eBroken: d.enemy.guardBroken, pParry: d.player.parryTimer, outcome: d.outcome, time: d.time } : null,
  };
});

// ---------- normal input helpers ----------
async function turnTo(target) {
  for (let tries = 0; tries < 6; tries++) {
    const s = await read(); const err = wrap(target - s.yaw);
    if (Math.abs(err) < 0.006) return;
    let px = err / 0.0022;
    while (Math.abs(px) > 0.5) {
      const chunk = Math.max(-220, Math.min(220, px));
      await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' });
      await page.mouse.move(640 + chunk, 360, { steps: 5 }); await page.mouse.up({ button: 'right' });
      px -= chunk; await sleep(35);
    }
  }
}
async function goTo(tx, tz, stop = 0.65, limit = 55000) {
  const end = Date.now() + limit; let down = false, last = null, stuck = 0;
  while (Date.now() < end) {
    const s = await read(); if (s.mode !== 'port' || !s.charPos) break;
    const dx = tx - s.charPos.x, dz = tz - s.charPos.z, dist = Math.hypot(dx, dz);
    if (dist < stop) break;
    // path waypoint from the town nav mesh (read-only)
    const wp = await page.evaluate(([x, z]) => {
      const g = window.__GAME__.game, nav = g.portVisual?.life?.nav, me = g.charPos;
      let p = nav?.path(me, { x, z }) || [{ x, z }];
      while (p.length > 1 && Math.hypot(p[0].x - me.x, p[0].z - me.z) < 1.15) p.shift();
      return p[0] || { x, z };
    }, [tx, tz]);
    const bearing = Math.atan2(wp.x - s.charPos.x, wp.z - s.charPos.z);
    const err = wrap(bearing - s.yaw);
    if (Math.abs(err) > 0.045) await turnTo(bearing);
    if (!down) { await page.keyboard.down('KeyW'); down = true; }
    await sleep(Math.min(240, Math.max(90, dist / 5.2 * 1000)));
    if (last && Math.hypot(s.charPos.x - last.x, s.charPos.z - last.z) < 0.06) { if (++stuck > 16) { await page.keyboard.up('KeyW'); down = false; await page.keyboard.down('KeyD'); await sleep(450); await page.keyboard.up('KeyD'); stuck = 0; } } else stuck = 0;
    last = s.charPos;
  }
  if (down) await page.keyboard.up('KeyW');
  await sleep(300);
}

// ---------- setup via normal UI and sailing ----------
log('boot', URL);
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 120000 });
if (await page.evaluate(() => window.__GAME_BOOT_ERROR__)) throw new Error('boot error: ' + await page.evaluate(() => window.__GAME_BOOT_ERROR__));
await page.waitForTimeout(600);
await page.locator('[data-action="new-game"]').first().click(); await sleep(350);
await page.locator('[data-action="start-career"]').first().click();
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /family back/i.test(b.innerText)), null, { timeout: 120000 });
await sleep(300); await page.locator('[data-action="dialogue-choice"]').first().click(); await sleep(450);
await page.locator('[data-action="dialogue-choice"]').first().click(); // Stand by me (lesson goal guides normal sailing)
await sleep(800);
log('new career: sailing to home port by keys');
let heldTurn = null;
const setTurn = async (k) => { if (heldTurn === k) return; if (heldTurn) await page.keyboard.up(heldTurn); heldTurn = k; if (k) await page.keyboard.down(k); };
for (let i = 0; i < 1200; i++) {
  const s = await page.evaluate(() => {
    const g = window.__GAME__.game; const q = g.lessons?.now?.goal?.(g, g.world.flags.voyage);
    return { mode: g.mode, crossing: !!g.crossing, dlg: !g.ui.dialogueEl.classList.contains('hidden'), dock: g.dockCandidate?.id || null,
      prompt: document.querySelector('#hud-prompt')?.innerText || '', x: g.body?.x, z: g.body?.z, h: g.body?.heading, sail: g.body?.sailState,
      q: q ? { x: q.x, z: q.z } : null };
  });
  if (s.mode === 'port' && !s.crossing) break;
  if (s.crossing) { await sleep(180); continue; }
  if (s.dlg) { await page.locator('[data-action="dialogue-choice"]').first().click().catch(() => {}); await sleep(300); continue; }
  if (s.dock) { await setTurn(null); await page.keyboard.press('KeyE'); await sleep(900); continue; }
  if (s.mode === 'sail') {
    if (s.sail < 2) await page.keyboard.press('KeyR');
    if (s.q) {
      const e = wrap(Math.atan2(s.q.x - s.x, s.q.z - s.z) - s.h);
      if (Math.abs(e) > 0.09) await setTurn(e > 0 ? 'KeyD' : 'KeyA'); else await setTurn(null);
    }
    await sleep(125);
  } else await sleep(160);
}
await setTurn(null);
log('reached port, waiting for town to settle');
await page.waitForFunction(() => { const g = window.__GAME__.game; return g.mode === 'port' && !g.crossing && g.portVisual?.peopleReady === true && !g._raising && !g.mainland?.due; }, null, { timeout: 60000 }).catch(() => {});
await sleep(1500);
// dismiss the quartermaster through the pause menu (normal UI)
await page.keyboard.press('Escape'); await sleep(450);
if (await page.locator('[data-action="dismiss-quartermaster"]').count()) { await page.locator('[data-action="dismiss-quartermaster"]').first().click(); await sleep(450); }
if ((await read()).panel) { await page.keyboard.press('Escape'); await sleep(300); }
// set quality low in the Settings screen for a steady capture
await page.keyboard.press('Escape'); await sleep(350);
await page.locator('[data-action="open-settings"]').first().click(); await sleep(400);
await page.locator('select[data-input="quality"]').selectOption('low'); await sleep(500);
await page.locator('[data-action="close-settings"]').first().click(); await sleep(400);
if ((await read()).panel) { await page.keyboard.press('Escape'); await sleep(250); }
await sleep(1200);
log('port ready', JSON.stringify(await read()));

const SKIP_MOTION = !!process.env.SKIP_MOTION;
let E_YAW = 0.262, H_EAST = Math.atan2(0.9659, -0.2588);
if (!SKIP_MOTION) {
  // walk to the long clear street/plateau line at (-20, 41.3) by normal input
  await goTo(-20, 41.3, 0.75);
  // align heading to the line's east bearing (H_E = atan2(0.966,-0.259))
  await turnTo(E_YAW); await page.keyboard.down('KeyD'); await sleep(420); await page.keyboard.up('KeyD'); await sleep(1200);
  let st = await read(); log('at start line', JSON.stringify({ pos: st.charPos, heading: +st.heading.toFixed(3), yaw: +st.yaw.toFixed(3), state: st.charState }));

}

// ---------- recorder ----------
async function recordClip(name, duration, action) {
  const dir = path.join(OUT, name); fs.mkdirSync(dir, { recursive: true });
  const meta = { name, label: LABEL, url: URL, viewport: VIEWPORT, start: 0, end: 0, frames: [], events: [], raf: null };
  let idx = 0;
  const handler = (ev) => {
    const file = `f_${String(idx).padStart(6, '0')}.jpg`; idx++;
    fs.writeFileSync(path.join(dir, file), Buffer.from(ev.data, 'base64'));
    meta.frames.push({ file, t: Date.now() / 1000, m: ev.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
  };
  await page.evaluate(() => { window.__rafN = 0; window.__rafStop = false; window.__rafStart = performance.now(); const tick = () => { if (!window.__rafStop) { window.__rafN++; requestAnimationFrame(tick); } }; requestAnimationFrame(tick); });
  cdp.on('Page.screencastFrame', handler);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 84, maxWidth: VIEWPORT.width, maxHeight: VIEWPORT.height, everyNthFrame: 1 });
  await sleep(180);
  meta.start = Date.now() / 1000;
  const logEv = (type, extra = {}) => meta.events.push({ type, t: Date.now() / 1000, ...extra });
  activeLog = logEv;
  await action(logEv);
  const remain = duration - (Date.now() / 1000 - meta.start);
  if (remain > 0) await sleep(remain * 1000);
  meta.end = Date.now() / 1000;
  activeLog = null;
  meta.raf = await page.evaluate(() => { window.__rafStop = true; return { n: window.__rafN, dt: (performance.now() - window.__rafStart) / 1000 }; });
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', handler);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta));
  const rf = meta.raf.n / meta.raf.dt;
  log('clip', name, `${(meta.end - meta.start).toFixed(1)}s ${meta.frames.length}f rAF ${rf.toFixed(1)}fps`);
  return meta;
}
let activeLog = null;

let stickCenter = null;
if (!SKIP_MOTION) {
  // ---------- idle: three-quarter, front, side, back (15 s each) ----------
  const hNow = (await read()).heading;
  const views = { front: hNow + Math.PI, threequarter: hNow + Math.PI + Math.PI / 4, side: hNow + Math.PI / 2, back: hNow };
  for (const [v, yaw] of Object.entries(views)) {
    await turnTo(yaw); await sleep(400);
    await recordClip(`idle-${v}`, 15, async (ev) => { ev('idle', { view: v }); await sleep(200); });
  }

  // ---------- touch helpers for walk/run/sprint ----------
  const touch = async (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  async function activateTouch() {
    await touch('touchStart', [{ x: 900, y: 240, id: 9 }]); await sleep(25); await touch('touchEnd', []);
    await sleep(420);
    const r = await page.evaluate(() => { const e = document.getElementById('touch-stick'); const b = e?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, hidden: e.classList.contains('hidden') } : null; });
    if (!r || r.hidden) throw new Error('touch stick not visible');
    return r;
  }
  async function toggleSprintTouch(logEv) {
    const r = await page.evaluate(() => { const e = document.querySelector('[data-do="sprint"]'); const b = e?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; });
    if (!r) throw new Error('no touch sprint button');
    await touch('touchStart', [{ x: r.x, y: r.y, id: 7 }]); await sleep(30); await touch('touchEnd', []); await sleep(160);
    logEv?.('touchSprintToggle');
  }
  async function stickSegment(dx, dy, ms, label, logEv, extra = {}) {
    // dx/dy in px relative to stick center; partial 20px => walk, full 55px => run/sprint
    await touch('touchStart', [{ x: stickCenter.x, y: stickCenter.y, id: 2 }]);
    await touch('touchMove', [{ x: stickCenter.x + dx, y: stickCenter.y + dy, id: 2 }]);
    await sleep(120);
    const s0 = await read();
    logEv(`${label}Start`, { x: s0.charPos?.x, z: s0.charPos?.z, state: s0.charState, ...extra });
    await sleep(Math.max(0, ms - 120));
    const s1 = await read();
    logEv(`${label}Steady`, { x: s1.charPos?.x, z: s1.charPos?.z, heading: s1.heading, ...extra });
    await touch('touchEnd', []);
    await sleep(40);
    logEv(`${label}Stop`, { x: s1.charPos?.x, z: s1.charPos?.z, ...extra });
  }

  // ---------- locomotion: side view (A/D along line, 2 directions) ----------
  await turnTo(E_YAW); await sleep(250);
  await activateTouch(); stickCenter = await page.evaluate(() => { const b = document.getElementById('touch-stick').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  await recordClip('locomotion-side', 20, async (logEv) => {
    logEv('idle', { view: 'side' });
    await stickSegment(20, 0, 2800, 'walk', logEv); await sleep(600);
    await stickSegment(-20, 0, 2800, 'walk', logEv); await sleep(700);
    await stickSegment(55, 0, 2100, 'run', logEv); await sleep(650);
    await stickSegment(-55, 0, 2100, 'run', logEv); await sleep(700);
    await toggleSprintTouch(logEv);
    await stickSegment(55, 0, 1600, 'sprint', logEv); await sleep(650);
    await stickSegment(-55, 0, 1600, 'sprint', logEv);
    await toggleSprintTouch(logEv); await sleep(600);
  });

  // ---------- locomotion: three-quarter front view, moving east along line ----------
  await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(641, 360, { steps: 1 }); await page.mouse.up({ button: 'right' }); await sleep(250); // clear touch mode
  await goTo(-22, 41.8, 0.8);
  await turnTo(H_EAST - 3 * Math.PI / 4); await sleep(250);
  await activateTouch(); stickCenter = await page.evaluate(() => { const b = document.getElementById('touch-stick').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  await recordClip('locomotion-threequarter', 20, async (logEv) => {
    logEv('idle', { view: 'threequarter' });
    await stickSegment(14, 14, 2800, 'walk', logEv); await sleep(600);
    await stickSegment(40, 40, 2400, 'run', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(40, 40, 1600, 'sprint', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(14, 14, 2400, 'walk', logEv); await sleep(550);
    await stickSegment(40, 40, 1900, 'run', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(40, 40, 1300, 'sprint', logEv);
    await toggleSprintTouch(logEv); await sleep(500);
  });

  // ---------- locomotion: front view, moving east toward camera ----------
  await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(641, 360, { steps: 1 }); await page.mouse.up({ button: 'right' }); await sleep(250);
  await goTo(-22, 41.8, 0.8);
  const FRONT_YAW = -1.309; await turnTo(FRONT_YAW); await sleep(250);
  await activateTouch(); stickCenter = await page.evaluate(() => { const b = document.getElementById('touch-stick').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  await recordClip('locomotion-front', 20, async (logEv) => {
    logEv('idle', { view: 'front' });
    await stickSegment(0, 20, 2800, 'walk', logEv); await sleep(600);
    await stickSegment(0, 55, 2400, 'run', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(0, 55, 1600, 'sprint', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(0, 20, 2400, 'walk', logEv); await sleep(550);
    await stickSegment(0, 55, 1900, 'run', logEv); await sleep(650);
    await toggleSprintTouch(logEv);
    await stickSegment(0, 55, 1300, 'sprint', logEv);
    await toggleSprintTouch(logEv); await sleep(500);
  });
  await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(641, 360, { steps: 1 }); await page.mouse.up({ button: 'right' }); await sleep(250); // clear touch UI

}

// ---------- trigger a real watch duel in town ----------
log('triggering watch duel');
for (let attempt = 0; attempt < 4; attempt++) {
  const target = await page.evaluate(() => {
    const g = window.__GAME__.game, me = g.charPos;
    const guards = (g.portVisual?.guards || []).map((c) => ({ x: c.x, z: c.z, kind: 'guard' }));
    const all = guards.length ? guards : (g.portVisual?.crowd || []).map((c) => ({ x: c.x, z: c.z, kind: c.role }));
    all.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    return all[0] || null;
  });
  if (!target) throw new Error('no townsperson found');
  log('nearest townsperson', JSON.stringify(target));
  await goTo(target.x, target.z, 1.35, 25000);
  // face the live target and strike with the sword via real keys
  for (let k = 0; k < 10; k++) {
    const info = await page.evaluate(() => {
      const g = window.__GAME__.game, me = g.charPos;
      const gs = g.portVisual?.guards || []; const all = (gs.length ? gs : (g.portVisual?.crowd || [])).map((c) => ({ x: c.x, z: c.z }));
      all.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
      const t = all[0]; return { t, dist: t ? Math.hypot(t.x - me.x, t.z - me.z) : 99, x: me.x, z: me.z, watch: g.watchmen?.on || false, mode: g.mode, panel: g.ui.currentPanel };
    });
    if (info.mode === 'duel' || info.panel === 'watch') break;
    if (info.dist > 1.25 && info.t) { await goTo(info.t.x, info.t.z, 1.1, 3500); }
    const p = await read(); const t2 = (await page.evaluate(() => { const g = window.__GAME__.game, me = g.charPos; const gs = g.portVisual?.guards || []; const all = (gs.length ? gs : (g.portVisual?.crowd || [])).map((c) => ({ x: c.x, z: c.z })); all.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)); return all[0]; })) || info.t;
    if (t2) await turnTo(Math.atan2(t2.x - p.charPos.x, t2.z - p.charPos.z));
    await page.keyboard.press('KeyQ'); await sleep(650);
    await page.keyboard.press('Space'); await sleep(400);
    const logNow = await page.evaluate(() => window.__GAME__.game.portCombat?.log?.slice(-2) || []);
    if (logNow.some((l) => l.type === 'sword' && l.hit)) break;
  }
  // wait for guards to challenge (normal UI panel)
  for (let w = 0; w < 250; w++) {
    const s = await read(); if (s.panel === 'watch' || s.mode === 'duel') break; await sleep(100);
  }
  const s = await read();
  if (s.panel === 'watch') { await page.locator('[data-action="watch"][data-value="fight"]').first().click(); await sleep(500); }
  if ((await read()).mode === 'duel') break;
  await sleep(400);
}
await page.waitForFunction(() => window.__GAME__.game.mode === 'duel' && window.__GAME__.game.duel?.active, null, { timeout: 20000 });
log('duel active', JSON.stringify((await read()).duel));

// fixed staged duel cameras (debug camera hook; combat input stays normal keys)
async function duelCamera(view) {
  await page.evaluate((view) => {
    const g = window.__GAME__.game; if (view === 'normal') { g.freeCamera = false; return; }
    const [p0, p1] = g.duelMarks; let fx = p1.x - p0.x, fz = p1.z - p0.z; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    const rx = fz, rz = -fx; let dx, dz;
    if (view === 'side') { dx = rx; dz = rz; }
    else if (view === 'front') { dx = fx + rx * 0.22; dz = fz + rz * 0.22; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
    else { dx = fx * 0.72 + rx * 0.69; dz = fz * 0.72 + rz * 0.69; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
    const c = g.duelCenter, horiz = 4.6, up = 1.55, rad = Math.hypot(horiz, up);
    g.freeCamera = true; g.camera.lowerRadiusLimit = 1;
    g.camera.target.set(c.x, c.y + 0.1, c.z); g.camera.radius = rad; g.camera.beta = Math.acos(up / rad); g.camera.alpha = Math.atan2(dz, dx);
  }, view);
  await sleep(250);
}

// ---------- duel fight driver: real WASD guard, H parry, cut keys, defeat ----------
const KEY_FOR_LINE = { high: 'KeyW', low: 'KeyS', left: 'KeyA', right: 'KeyD' };
const CUT_FOR_STANCE = { high: 'KeyI', mid: 'KeyJ', low: 'KeyK', left: 'KeyU', right: 'KeyO' };
const STANCE_FOR_CUT = { KeyI: 'high', KeyJ: 'mid', KeyK: 'low', KeyU: 'left', KeyO: 'right' };
let heldGuard = null, prev = null, attackOpen = false, attackIntent = null, parriedThis = false, cutIdx = 0, nextCut = Date.now() + 900;
let hitCount = 0, lastHitAt = 0, heavySeen = 0, parryCount = 0, blockCount = 0, cutCount = 0, enemyHits = 0, safeAfter = 0;
let suicide = false, driverStop = false, defeatLogged = false, attackSeq = 0;
const driverState = { getDefeat: () => defeatLogged, getHeavy: () => heavySeen, getHp: () => prev?.duel?.hp ?? 100, setSuicide: (v) => { suicide = v; }, stop: () => { driverStop = true; } };
async function setGuard(line) {
  if (heldGuard === line) return;
  if (heldGuard) await page.keyboard.up(KEY_FOR_LINE[heldGuard]).catch(() => {});
  heldGuard = line;
  if (line) await page.keyboard.down(KEY_FOR_LINE[line]).catch(() => {});
}
async function duelDriver() {
  while (!driverStop) {
    let s; try { s = await read(); } catch { break; }
    if (s.mode !== 'duel' || !s.duel) { await sleep(50); continue; }
    const d = s.duel;
    const logEv = (t, extra = {}) => activeLog && activeLog(t, extra);
    if (prev) {
      if (d.hp < prev.duel.hp) { hitCount++; lastHitAt = Date.now(); logEv('playerHit', { damage: prev.duel.hp - d.hp, hp: d.hp }); }
      if (d.ehp < prev.duel.ehp) { enemyHits++; logEv('enemyHit', { damage: prev.duel.ehp - d.ehp, ehp: d.ehp }); }
      if (d.pStagger > 0.05 && prev.duel.pStagger <= 0.05) logEv('playerStagger', {});
      if (d.eStagger > 0.05 && prev.duel.eStagger <= 0.05) { logEv('enemyStagger', {}); safeAfter = Date.now() + 500; }
      if (d.outcome && !prev.duel.outcome) { logEv('outcome', { outcome: d.outcome }); if (d.outcome === 'loss') { defeatLogged = true; } }
    }
    if (d.outcome === 'loss' || d.outcome === 'win' || !d.active) { await setGuard(null); prev = s; await sleep(40); continue; }
    if (d.eStagger > 0.02 || d.eBroken > 0.02 || d.attackQueued || d.pParry > 0) safeAfter = Math.max(safeAfter, Date.now() + 180);

    if (suicide) {
      await setGuard(null);
      prev = s; await sleep(35); continue;
    }
    // rising edge of enemy attack
    if (d.attackQueued && !attackOpen) {
      attackOpen = true; attackSeq++; parriedThis = false;
      const age = Date.now() - lastHitAt;
      const intent = (d.heavy || attackSeq % 4 === 2) ? 'parry' : (hitCount < 3 && age > 4000 && attackSeq % 5 === 0) ? 'hit' : (attackSeq % 3 === 0 ? 'block' : 'parry');
      attackIntent = intent;
      logEv('enemyAttack', { stance: d.stance, heavy: !!d.heavy, intent });
      if (d.heavy) heavySeen++;
    }
    if (!d.attackQueued) { attackOpen = false; attackIntent = null; await setGuard(null); }
    else if (attackIntent) {
      if (attackIntent === 'hit') {
        // hold a wrong line (or none) so the blow lands, to show hit/stagger
        const wrong = d.stance === 'mid' ? null : null;
        await setGuard(null);
      } else {
        await setGuard(d.stance);
        if (attackIntent === 'parry' && d.windup <= 0.28 && d.windup > 0.02 && !parriedThis) {
          parriedThis = true; parryCount++;
          await page.keyboard.press('KeyH', { delay: 25 }).catch(() => {});
          logEv('parryPress', { stance: d.stance, heavy: !!d.heavy });
        }
        if (attackIntent === 'block' && d.windup <= 0.18 && !parriedThis) { parriedThis = true; blockCount++; logEv('blockGuard', { stance: d.stance }); }
      }
    }
    // our cuts: keep the enemy alive (at most two unguarded hits over the whole duel; otherwise blocked cuts only)
    const canCut = !d.attackQueued && d.pStagger <= 0.05 && d.eStagger <= 0.05 && d.eBroken <= 0.05 && d.ehp > 45 && Date.now() > safeAfter;
    if (canCut && Date.now() >= nextCut) {
      nextCut = Date.now() + 1450 + Math.random() * 250;
      const cycle = ['KeyI', 'KeyJ', 'KeyK', 'KeyU', 'KeyO'];
      let useKey = cycle[cutIdx++ % cycle.length];
      const wantHit = enemyHits < 2 && d.ehp > 60;
      const match = Object.entries(STANCE_FOR_CUT).find(([k, st]) => st === d.eguard);
      if (!wantHit) { if (match) useKey = match[0]; }
      else if (match && STANCE_FOR_CUT[useKey] === d.eguard) { useKey = cycle.find((k) => STANCE_FOR_CUT[k] !== d.eguard) || useKey; }
      await page.keyboard.press(useKey, { delay: 30 }).catch(() => {});
      cutCount++;
      logEv('cut', { key: useKey, stance: STANCE_FOR_CUT[useKey], eguard: d.eguard, wantHit });
    }
    prev = s;
    await sleep(32);
  }
  await setGuard(null).catch(() => {});
}
// start at staged side view
await duelCamera('side');
const driverPromise = duelDriver();

// staged side, front, three-quarter (15 s each)
await recordClip('duel-side-staged', 15, async (ev) => { ev('duelSegment', { view: 'side', stagedCamera: true }); await sleep(200); });
await duelCamera('front');
await recordClip('duel-front-staged', 15, async (ev) => { ev('duelSegment', { view: 'front', stagedCamera: true }); await sleep(200); });
await duelCamera('threequarter');
await recordClip('duel-threequarter-staged', 15, async (ev) => { ev('duelSegment', { view: 'threequarter', stagedCamera: true }); await sleep(200); });

// in-game duel camera (unstaged acceptance clip): fight, then lose to show defeat
await duelCamera('normal');
await recordClip('duel-normal-camera', 15, async (ev) => {
  ev('duelSegment', { view: 'normal', stagedCamera: false });
  const t0 = Date.now(), evT0 = t0 / 1000;
  // fight normally, then let the sergeant win for the defeat shot
  while (Date.now() - t0 < 12000) {
    const el = Date.now() - t0;
    if (el > 5000 && (heavySeen > 0 || el > 7000)) break;
    if (driverState.getDefeat()) break;
    await sleep(120);
  }
  driverState.setSuicide(true); ev('suicideStart', { hp: driverState.getHp(), heavySeen });
  const t1 = Date.now();
  while (!driverState.getDefeat() && Date.now() - t1 < 22000) { if (await read().then((s) => s.mode !== 'duel')) break; await sleep(70); }
  if (driverState.getDefeat()) { ev('defeatObserved', { hp: driverState.getHp() }); const elNow = Date.now() / 1000 - evT0; await sleep(Math.max(800, Math.min(1700, (29.4 - elNow) * 1000))); }
  else ev('defeatTimeout', { hp: driverState.getHp() });
  const total = Date.now() / 1000 - evT0; if (total < 15) await sleep((15 - total) * 1000);
});
driverState.stop();
await driverPromise.catch(() => {});
await page.keyboard.up('KeyW').catch(() => {}); await page.keyboard.up('KeyA').catch(() => {}); await page.keyboard.up('KeyS').catch(() => {}); await page.keyboard.up('KeyD').catch(() => {});
log('done', JSON.stringify({ heavySeen, parryCount, blockCount, cutCount, hitCount, defeat: driverState.getDefeat() }));
fs.writeFileSync(path.join(OUT, 'session.json'), JSON.stringify({ label: LABEL, url: URL, viewport: VIEWPORT, heavySeen, parryCount, blockCount, cutCount, hitCount, defeat: driverState.getDefeat(), chrome: CHROME }));
await browser.close();
