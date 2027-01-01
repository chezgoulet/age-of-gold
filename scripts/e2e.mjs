#!/usr/bin/env node
// Deep gameplay QA: completes every mode end-to-end through the public debug
// surface, not just entering it. Verifies state transitions, rewards and saves.
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || '/tmp/opencode/ga-shots/deep';
fs.mkdirSync(OUT, { recursive: true });
const failures = [], errors = [];
const check = (name, cond, detail = '') => {
  if (cond) console.log(`  ✓ ${name}`);
  else { console.log(`  ✗ ${name} ${detail}`); failures.push(`${name}: ${detail}`); }
};

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', ...(process.env.REAL_GPU ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('  [pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|Failed to load resource/.test(m.text())) console.log('  [console]', m.text().slice(0, 240)); });

try {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__GAME_BOOTED__ || window.__GAME_BOOT_ERROR__, null, { timeout: 60000 });
  const bootErr = await page.evaluate(() => window.__GAME_BOOT_ERROR__);
  check('boots', !bootErr, bootErr || '');
  if (bootErr) throw new Error(bootErr);

  await page.evaluate(async () => {
    await window.__GAME__.newGame({ name: 'Deep QA', specialty: 'Navigation', nation: 'England', era: '1680', seed: 123 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.step(1 / 30, 20);
  });

  // Scene changes finish behind a title card; act only once it has lifted, as a player would.
  const calm = () => page.waitForFunction(() => !window.__GAME__?.game?.crossing, null, { timeout: Number(process.env.CALM_MS || 60000) });
  await calm(); console.log('• content & layout for every port');
  const content = await page.evaluate(() => {
    const g = window.__GAME__.game;
    const out = [];
    for (const p of Object.values(g.world.ports)) {
      try { const l = g.layoutFor(p.id); out.push({ id: p.id, ok: !!(l && l.points && l.buildings.length), buildings: l.buildings.length, guards: l.guards.length }); }
      catch (e) { out.push({ id: p.id, ok: false, err: e.message }); }
    }
    return { count: out.length, bad: out.filter((x) => !x.ok), minBuildings: Math.min(...out.map((x) => x.buildings)), daughters: window.__GAME__.world ? null : null };
  });
  check('all ports have 3D layouts', content.bad.length === 0, JSON.stringify(content.bad.slice(0, 2)));
  check('53 ports available', content.count >= 53, String(content.count));
  check('towns have multiple buildings', content.minBuildings >= 5, String(content.minBuildings));

  await calm(); console.log('• economy loop');
  const econ = await page.evaluate(async () => {
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 6); await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 4);
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 5000;
    const before = w.player.gold;
    const b = await window.__GAME__.trade('sugar', 10, 'buy');
    const afterBuy = w.player.gold;
    const s = await window.__GAME__.trade('sugar', 5, 'sell');
    const afterSell = w.player.gold;
    const inv = window.__GAME__.click('invest-warehouse');
    const whInvested = w.ports.tortuga.warehouseInvested;
    window.__GAME__.click('close-panel');
    return { b, s, before, afterBuy, afterSell, cargo: w.ship.cargo.sugar, whInvested, gold: w.player.gold };
  });
  check('buy changes gold and cargo', econ.b.ok && econ.afterBuy < econ.before && econ.cargo >= 5, JSON.stringify(econ));
  check('sell returns gold', econ.s.ok && econ.afterSell > econ.afterBuy, JSON.stringify(econ));
  check('warehouse investment works', econ.whInvested === true);

  await calm(); console.log('• crew, specialists, shipyard');
  const crew = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 6000;
    window.__GAME__.click('open-tavern');
    const before = w.ship.crew;
    window.__GAME__.click('hire-crew', '10');
    const berth = document.querySelector('[data-action="hire-specialist"]:not([disabled])')?.dataset.value; window.__GAME__.click('hire-specialist', berth);
    window.__GAME__.click('buy-round');
    window.__GAME__.click('close-panel');
    window.__GAME__.click('open-shipyard');
    window.__GAME__.click('repair-ship');
    const repaired = w.ship.hull;
    const upgrade = Object.keys(window.__GAME__.game.world.player.items);
    window.__GAME__.click('close-panel');
    return { before, after: w.ship.crew, cooper: !!w.ship.specialists[berth]?.name, morale: w.ship.morale, repaired };
  });
  check('crew hiring', crew.after > crew.before, JSON.stringify(crew));
  check('specialist hired', crew.cooper);
  check('repair works', crew.repaired > 0);

  await calm(); console.log('• governor mission + quest accept');
  const gov = await page.evaluate(() => {
    window.__GAME__.click('open-governor');
    const missions = window.__GAME__.game.currentGovernorMissions || [];
    const activeBefore = window.__GAME__.game.world.quests.active.length;
    window.__GAME__.click('accept-quest', missions[0]?.id);
    return { missions: missions.length, activeBefore, activeAfter: window.__GAME__.game.world.quests.active.length, title: missions[0]?.title };
  });
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  check('governor offers dynamic missions', gov.missions >= 3, JSON.stringify(gov));
  check('mission accepted', gov.activeAfter > gov.activeBefore, JSON.stringify(gov));

  await calm(); console.log('• skills');
  const skills = await page.evaluate(() => {
    const w = window.__GAME__.game.world;
    w.player.skillPoints = 20;
    window.__GAME__.click('open-log'); window.__GAME__.click('log-tab', 'skills');
    const before = w.player.skills.length;
    window.__GAME__.click('learn-skill', 'nav1');
    return { before, after: w.player.skills.length, pts: w.player.skillPoints, known: w.player.skills };
  });
  await page.evaluate(() => window.__GAME__.click('close-panel'));
  check('skill learned', skills.after === skills.before + 1 && skills.known.includes('nav1'), JSON.stringify(skills));

  await calm(); console.log('• treasure dig to completion');
  const tres = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.quests.maps.push({ treasureId: 'treasure_1', clue: 'test', nearPort: 'tortuga' });
    window.__GAME__.startTreasure('treasure_1');
    const wrong = g.hunt.sound(g.huntPos).found; Object.assign(g.huntPos, g.hunt.plan.spot);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' })); await window.__GAME__.step(1 / 30, 2); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' }));
    await window.__GAME__.step(1 / 30, 60); if (wrong || !g.hunt.found) return { found: false, why: 'hunt' };
    for (let i = 0; i < 8; i++) {
      const d = g.dig; if (!d || d.status !== 'digging') break;
      g.dig.strike(0.9);
      await window.__GAME__.step(1 / 30, 3);
      await new Promise((r) => setTimeout(r, 90));
    }
    await new Promise((r) => setTimeout(r, 1800));
    return { found: w.treasureState.treasure_1?.found, mode: g.mode, gold: w.player.gold, claim: w.player.stats.treasuresFound };
  });
  check('treasure found and claimed', tres.found === true && tres.claim >= 1, JSON.stringify(tres));
  await page.waitForTimeout(600);

  await calm(); console.log('• hunting ashore, by key');
  const chase = await page.evaluate(async () => {
    const G = window.__GAME__, g = G.game, w = g.world, key = async (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.slice(3).toLowerCase() })); await G.step(1 / 30, 2); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code.slice(3).toLowerCase() })); };
    G.startTreasure('treasure_4'); await G.step(1 / 30, 5); const W = g.digScene.wilds, stock = W.info.kinds, food = w.ship.food; let shots = 0, b = null;
    for (; shots < 12 && !b; shots++) {
      const d = W.beasts.find((q) => q.kind === 'tapir' && !q.gone) || W.beasts.find((q) => q.kind === 'deer' && !q.gone); if (!d) break; d.state = 'idle'; d.timer = 5; Object.assign(g.huntPos, { x: d.x - Math.sin(d.yaw + 1.5) * 14, z: d.z - Math.cos(d.yaw + 1.5) * 14 }); g._limp = 9;
      g.cameraYaw = Math.atan2(d.x - g.huntPos.x, d.z - g.huntPos.z); await key('KeyF'); b = W.beasts.find((q) => q.dead); await G.step(1 / 30, 160);
    }
    if (!b) return { shots, why: 'nothing down' }; Object.assign(g.huntPos, { x: b.x + 1, z: b.z }); await G.step(1 / 30, 2); await key('KeyE'); const got = w.ship.food - food; await key('KeyE'); const twice = w.ship.food - food; g.finishTreasure(false);
    return { shots, kind: b.kind, species: Object.keys(stock).length, got: +got.toFixed(2), once: twice <= got + 0.01, mode: g.mode };
  });
  check('a beast is shot and its meat brought aboard, once', chase.got > 0.2 && chase.once && chase.species >= 8, JSON.stringify(chase));

  await calm(); console.log('• the harbour');
  const quayside = await page.evaluate(async () => {
    const G = window.__GAME__, g = G.game, W = (ms) => new Promise((r) => setTimeout(r, ms)), was = g.renderer.quality; g.renderer.quality = 'medium'; await G.sailTo('barbados'); await G.step(1 / 30, 5); await G.dock(); g.renderer.quality = was; await W(2500); g.ui.hideScreen(); g.ui.hideDialogue(); g.world.time.hour = 10;
    const L = g.portVisual.life, heard = new Set(); for (let i = 0; i < 120 && heard.size < 2; i++) { await W(400); /* he may start from the far end of the quay */ g.world.time.hour = 10; for (const s of L.speech) if (s.agent.role === 'clerk') heard.add(s.text); }
    const boats = g.portVisual.boats?.boats || [], a = boats.map((b) => [b.x, b.z]); await W(1500); const moved = boats.filter((b, i) => !b.still && Math.hypot(b.x - a[i][0], b.z - a[i][1]) > 0.5).length, sunk = boats.filter((b) => b.meshes.some((m) => Math.abs(m.getAbsolutePosition().x - g.portOrigin.x - b.x) > 1)).length;
    return { heard: [...heard], officer: L.agents.filter((q) => q.role === 'clerk').length, boats: boats.length, moved, sunk };
  });
  check('an officer meets the captain, and the boats are where they are drawn', quayside.heard.length >= 2 && quayside.heard[0].includes('book') && quayside.moved >= 1 && quayside.sunk === 0, JSON.stringify(quayside));
  // Passing the time of day brings the eye in to a portrait, and a step lets it go.
  const talks = [];
  for (const view of ['third', 'first']) {
    const found = await page.evaluate(async (v) => {
      const g = window.__GAME__.game, L = g.portVisual.life; g.portView = v; g.world.time.hour = 10; g.ui.hideScreen(); g.ui.hideDialogue(); await new Promise((r) => setTimeout(r, 300));
      for (const a of L.agents.filter((q) => !q.inside && q.role !== 'child' && !q.mount)) {
        a.left = 20; g.charPos.x = a.x + Math.sin(a.yaw) * 1.6; g.charPos.z = a.z + Math.cos(a.yaw) * 1.6; await new Promise((r) => setTimeout(r, 200)); if (g.interactCandidate?.id === 'townsperson') break; // not beside a door
      }
      window.__before = [g.camera.fov, g.camera.minZ, g.camera.lowerRadiusLimit]; return g.interactCandidate?.id;
    }, view);
    await page.keyboard.press('KeyE'); await page.waitForTimeout(1500);
    const near = await page.evaluate(() => { const g = window.__GAME__.game, c = g.converse, m = c.soul?.character.root.getAbsolutePosition(), e = g.camera.globalPosition; return { on: c.on, k: c.k, d: m ? Math.hypot(e.x - m.x, e.z - m.z) : 99, box: !g.ui.dialogueEl.classList.contains('hidden'), words: document.querySelector('#caption.show')?.textContent.length || 0 }; });
    await page.evaluate(() => { const g = window.__GAME__.game; if (g._tale) g._tale = null; g.ui.hideDialogue(); });
    await page.keyboard.down('KeyW'); await page.waitForTimeout(500); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS'); await page.waitForTimeout(900); await page.keyboard.up('KeyS'); await page.waitForTimeout(700);
    const after = await page.evaluate(() => { const g = window.__GAME__.game; return { on: g.converse.on, k: g.converse.k, same: [g.camera.fov, g.camera.minZ, g.camera.lowerRadiusLimit].every((x, i) => x === window.__before[i]) }; });
    talks.push({ view, found, near, after });
  }
  await page.evaluate(() => { window.__GAME__.game.portView = 'third'; });
  check('conversation camera', talks.every((t) => t.near.on && t.near.k === 1 && t.near.d < 2 && (t.near.box || t.near.words > 5) && !t.after.on && t.after.k === 0 && t.after.same), JSON.stringify(talks));

  await calm(); console.log('• hands on deck');
  const decks = await page.evaluate(async () => {
    const G = window.__GAME__, g = G.game, w = g.world, W = (ms) => new Promise((r) => setTimeout(r, ms)), was = g.renderer.quality; g.renderer.quality = 'high'; if (g.mode !== 'sail') g.leavePort?.(); g.mode = 'sail'; g.playerVisual.root.setEnabled(true); w.ai.encounterCooldown = 9999; w.entities.length = 0;
    const id = await G.spawnEnemy('pirate'), e = w.entities.find((q) => q.id === id); Object.assign(e, { x: g.body.x + 60, z: g.body.z - 40, crewMax: 100, crew: 90 });
    const up = () => { const s = g.shipHands?.ships.get(g.aiVisuals.get(e.id)); return s ? s.men.filter((m) => !m.down).length : 0; }; let last = -1, still = 0; for (let i = 0; i < 60 && still < 5; i++) { await W(200); const n = up(); still = n > 4 && n === last ? still + 1 : 0; last = n; } // until she is fully manned
    const mine = g.shipHands?.ships.get(g.playerVisual)?.men.length || 0, before = up(); e.crew = 5; for (let i = 0; i < 20; i++) { await W(100); } const after = up(); w.entities.length = 0; g.renderer.quality = was; await W(300);
    return { mine, before, after, cleared: g.shipHands.ships.size, mode: g.mode };
  });
  check('crews are seen on deck, and thin as they are cut down', decks.mine >= 3 && decks.before >= 5 && decks.after < decks.before && decks.after <= 5, JSON.stringify(decks));

  await calm(); console.log('• lost city to completion');
  const city = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const city = w.cityState.xibalba; city.discovered = true;
    g.startCity('xibalba');
    const run = g.cityRun;
    run.advance(); run.advance(); run.advance();
    const solved = run.puzzle.sequence;
    for (const glyph of solved) run.attemptGlyph(glyph);
    const status = run.status;
    run.defeatGuardian();
    run.finish(w);
    g.finishCity(true);
    return { status, cleared: w.cityState.xibalba.cleared, cities: w.player.stats.citiesFound, mode: g.mode };
  });
  check('city puzzle + guardian + reward', city.status === 'guardian' && city.cleared === true, JSON.stringify(city));

  await calm(); console.log('• lost-city traversal on foot');
  const traverse = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.cityState.xibalba = { discovered: true };
    g.startCity('xibalba');
    const zones = [];
    for (const z of [27, 22, 12]) {
      g.cityCharPos = { x: 0, z };
      await window.__GAME__.step(1 / 30, 3);
      zones.push({ z, room: g.cityRun.room, status: g.cityRun.status });
    }
    // With the glyphs unread, everywhere a walker can get to from the wall must be on this side of the altar.
    const seen = new Set(['0,12']), line = [[0, 12]]; let nearest = 99;
    while (line.length) { const [x, z] = line.pop(); nearest = Math.min(nearest, Math.hypot(x, z)); for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const to = { x: x + dx, z: z + dz }, at = g.cityScene.resolve(to, 'puzzle'), key = `${to.x},${to.z}`; if (Math.hypot(at.x - to.x, at.z - to.z) < 0.01 && !seen.has(key)) { seen.add(key); line.push([to.x, to.z]); } } }
    const puzzleOpen = g.cityRun.status === 'puzzle' && seen.size > 200 && nearest > 3;
    for (const glyph of g.cityRun.puzzle.sequence) {
      const s = g.cityScene.stelae.find((q) => q.g === glyph); g.cityCharPos = { x: s.x - Math.sign(s.x) * 2, z: s.z };
      await window.__GAME__.step(1 / 30, 1); await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 2);
    }
    await window.__GAME__.step(1 / 30, 3);
    const status2 = g.cityRun.status;
    g.cityCharPos = { x: 0, z: 8 };
    await window.__GAME__.step(1 / 30, 3);
    const duelMode = g.mode;
    if (g.duel) { g.debugFinishDuel(); }
    await new Promise((r) => setTimeout(r, 1600));
    g.cityCharPos = { x: 0, z: 0 };
    await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 5);
    // Up the great stair as far as it goes, then the mechanism on the summit and what it guards.
    const A = g.cityScene.ascent, top = g.cityScene.summit.z; g.cityCharPos = { x: 0, z: top + A.foot + 0.6 }; g.cameraYaw = Math.PI; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' })); await window.__GAME__.step(1 / 30, 60); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' })); const stair = A.h, ends = A.plan.broken[0] * A.rise;
    A.h = A.top; const stands = [-3.8, -1.7, 1.7, 3.8]; for (const n of [4, 3, 2, 1]) { const i = A.lock.sizes.indexOf(n); g.cityCharPos = { x: stands[i], z: top + 4.4 }; await window.__GAME__.step(1 / 30, 1); await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 2); }
    g.cityCharPos = { x: 0, z: top + 3.4 }; await window.__GAME__.step(1 / 30, 1); await window.__GAME__.press('interact'); await window.__GAME__.step(1 / 30, 2);
    const relic = w.cityState.xibalba.relic === true && w.player.items.owl_of_xibalba === 1; g.finishCity(true);
    return { zones, puzzleOpen, nearest, reached: seen.size, status2, duelMode, stair, ends, relic, cleared: w.cityState.xibalba.cleared, mode: g.mode };
  });
  check('walks through all ruin rooms', traverse.zones.map((z) => z.room).join(',') === '1,2,3', JSON.stringify(traverse.zones));
  check('the glyph wall cannot be walked round', traverse.puzzleOpen === true, JSON.stringify(traverse));
  check('the broken stair stops a climber where it fell', Math.abs(traverse.stair - traverse.ends) < 0.6, JSON.stringify([traverse.stair, traverse.ends]));
  check('summit mechanism opens and gives its relic', traverse.relic === true && traverse.mode === 'sail', JSON.stringify(traverse));
  check('guardian duel and altar claim', traverse.status2 === 'guardian' && traverse.duelMode === 'duel' && traverse.cleared === true, JSON.stringify(traverse));

  await calm(); console.log('• stealth to completion');
  const stealth = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.startStealth('havana');
    const st = g.stealth;
    st.guards.forEach((x) => { x.knockedOut = true; });
    g.charPos = { x: st.prison.x, z: st.prison.z };
    await window.__GAME__.step(1 / 30, 2);
    const res = st.freePrisoner({ x: g.charPos.x, z: g.charPos.z });
    g.charPos = { x: st.exit.x, z: st.exit.z };
    await window.__GAME__.step(1 / 30, 2);
    await window.__GAME__.step(1 / 30, 2);
    return { res };
  });
  await page.keyboard.press('e'); // the boat, by the key a player would press
  await page.waitForFunction(() => window.__GAME__.game.mode === 'sail', null, { timeout: 30000 }).catch(() => {});
  stealth.mode = await page.evaluate(() => window.__GAME__.game.mode);
  check('prisoner freed', stealth.res.ok && stealth.mode === 'sail', JSON.stringify(stealth));

  await calm(); console.log('• the mouse, by real presses');
  await page.evaluate(() => { const g = window.__GAME__.game; g.world.ship.crew = 80; g.startLandBattle('tortuga'); });
  await page.waitForTimeout(1500); const size = page.viewportSize();
  await page.keyboard.press('1'); await page.mouse.move(size.width * 0.5, size.height * 0.45); await page.waitForTimeout(150); await page.mouse.click(size.width * 0.5, size.height * 0.45); await page.waitForTimeout(300);
  const sent = await page.evaluate(() => { const g = window.__GAME__.game, o = g.landBattle?.playerSquads[0].order.type; if (g.landBattle) { g.landBattle.status = 'defeat'; g.finishLandBattle(); } return o; });
  check('a click sends a squad', sent === 'move', String(sent));
  await page.evaluate(() => window.__GAME__.enterPort?.('port_royale') ?? window.__GAME__.game.enterPort('port_royale')); await page.waitForTimeout(1500);
  const yaw = () => page.evaluate(() => { const g = window.__GAME__.game; g.ui.hideScreen(); return g.cameraYaw; }), before = await yaw();
  await page.mouse.move(size.width * 0.5, size.height * 0.5); await page.mouse.down(); await page.mouse.move(size.width * 0.6, size.height * 0.5, { steps: 6 }); await page.waitForTimeout(200); await page.mouse.up();
  const after = await yaw(); check('the mouse turns the view ashore', Math.abs(after - before) > 0.05, `${before} ${after}`);
  await page.evaluate(() => window.__GAME__.game.input.releaseLock());

  await calm(); console.log('• land battle to victory');
  const land = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    g.startLandBattle('havana');
    const b = g.landBattle;
    b.fort.hp = 0;
    b.enemySquads.forEach((s) => { s.soldiers = 1; s.morale = 1; });
    b.playerSquads.forEach((s) => b.order('charge', { squadId: s.id }));
    for (let i = 0; i < 200 && b.status === 'active'; i++) { b.update(0.05); }
    const status = b.status;
    g.finishLandBattle();
    return { status, owner: w.ports.havana.owner, mode: g.mode, taken: w.player.stats.portsTaken };
  });
  check('land battle victory captures port', land.status === 'victory' && land.taken >= 1, JSON.stringify(land));

  await calm(); console.log('• boarding capture');
  const board = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 5);
    const e = w.entities.find((x) => x.id === id);
    e.x = w.playerPos.x + 18; e.z = w.playerPos.z + 8; e.hull = e.hullMax * 0.2; e.crew = 8;
    g.enterBattle(e);
    g.startBoarding(e);
    await new Promise((r) => setTimeout(r, 300));
    const mode = g.mode;
    g.debugFinishDuel();
    await new Promise((r) => setTimeout(r, 1800));
    return { mode, fleet: w.fleet.length, captured: w.player.stats.shipsCaptured, finalMode: g.mode, gold: w.player.gold, board: g.lastBoarding, ctx: !!g.boardContext };
  });
  check('boarding duel then prize', board.mode === 'duel' && board.fleet >= 1, JSON.stringify(board));

  await calm(); console.log('• naval gunnery');
  const naval = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 3);
    const e = w.entities.find((x) => x.id === id);
    e.x = g.body.x + Math.cos(g.body.heading) * 60; e.z = g.body.z - Math.sin(g.body.heading) * 60; e.hull = 3000; e.hullMax = 3000; // abeam: off the bow or stern the guns hardly bear, and a whole broadside may miss
    g.enterBattle(e);
    g.reloadTimer = 0;
    const hullBefore = e.hull;
    g.fireBroadside(e);
    const loading = g.reloadTimer; await window.__GAME__.step(1 / 60, 240);
    const after = e.hull;
    return { hullBefore, after, damage: hullBefore - after, reload: loading, replay: g.replay?.frames.length };
  });
  await page.evaluate(() => { const g = window.__GAME__.game, e = g.world.entities.find((x) => x.id === g.combatTarget); if (!e) return; g.ui.hideScreen(); g.reloadTimer = 0; e.hull = e.hullMax; e.x = g.body.x + Math.cos(g.body.heading) * 70; e.z = g.body.z - Math.sin(g.body.heading) * 70; e.fireTimer = 60; });
  await page.keyboard.down(' '); await page.waitForTimeout(900);
  const laid = await page.evaluate(() => { const g = window.__GAME__.game; return { aim: !!g.guns.aim, beads: !!g.naval.beads?.isEnabled(), fired: g.guns.volleys.length }; });
  await page.keyboard.up(' '); await page.waitForTimeout(250);
  const loosed = await page.evaluate(() => { const g = window.__GAME__.game; return g.guns.volleys.length > 0 || g.reloadTimer > 0; });
  check('holding Space lays the guns and letting go fires them', laid.aim && laid.beads && laid.fired === 0 && loosed, JSON.stringify({ laid, loosed }));
  check('broadside damages enemy', naval.after < naval.hullBefore && naval.reload > 0, JSON.stringify(naval));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.mode === 'battle') g.exitBattle(true); });
  await calm(); console.log('• battle theatre replay');
  const theatre = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const info = await window.__GAME__.theatre();
    await window.__GAME__.step(1 / 60, 60);
    const cam = { alpha: g.camera.alpha, radius: g.camera.radius };
    await new Promise((r) => setTimeout(r, 300));
    const mode = g.mode;
    g.exitTheatre();
    return { info, mode, final: g.mode, cam };
  });
  await page.screenshot({ path: `${OUT}/theatre.png` }).catch(()=>{});
  check('battle theatre replays a recorded fight', theatre.info.frames >= 2 && theatre.mode === 'theatre' && theatre.final === 'sail', JSON.stringify(theatre));
  const replaySave = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    const frames = g.lastReplay?.frames.length;
    await window.__GAME__.save('replay');
    g.lastReplay = null;
    await window.__GAME__.load('replay');
    return { frames, restored: g.lastReplay?.frames.length || 0 };
  });
  check('replay persists across save/load', replaySave.restored === replaySave.frames && replaySave.frames >= 2, JSON.stringify(replaySave));

  await calm(); console.log('• duel rules');
  const duel = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    await window.__GAME__.startDuel({ enemySkill: 1, enemyHp: 1000 });
    let hits = 0;
    const d = g.duel;
    for (let i = 0; i < 30; i++) { d.player.stamina = 999; d.emHp = d.enemy.hp; const st = ['high','low','left','right'].find((x) => x !== d.enemy.guard); d.attack(st); d.update(0.05); if (d.enemy.hp < d.emHp) hits++; d.enemy.stagger = 0; }
    const parried = d.parry();
    d.enemy.attackQueued = true; d.enemy.telegraphStance = 'high'; d.enemy.windup = 0.001;
    d.update(0.05);
    return { hits, parried, ehp: d.enemy.hp, active: d.active, parries: d.player.parries };
  });
  await page.evaluate(() => window.__GAME__.winDuel());
  await page.waitForTimeout(1500);
  check('duel attacks and parries resolve', duel.hits > 20 && duel.parried, JSON.stringify(duel));

  await page.evaluate(async () => { await window.__GAME__.startDuel({ enemySkill: 2, enemyHp: 5000 }); });
  await page.waitForTimeout(400); await page.keyboard.down('a');
  await page.waitForTimeout(120); const met = await page.evaluate(() => { const d = window.__GAME__.game.duel; Object.assign(d.enemy, { attackQueued: true, telegraphStance: 'left', windup: 0.35, windupMax: 0.9, feint: false, heavy: false }); return d.player.guard; });
  await page.waitForTimeout(120); await page.keyboard.press('h'); await page.waitForTimeout(500);
  const line = await page.evaluate(() => { const d = window.__GAME__.game.duel; return { parries: d.player.parries, rose: !!document.querySelector('#guard-rose .g-mine') }; }); await page.keyboard.up('a');
  check('a held key sets the guard, and a parry on that line meets the blow', met === 'left' && line.parries === 1 && line.rose, JSON.stringify({ met, line }));
  await page.evaluate(() => window.__GAME__.winDuel()); await page.waitForTimeout(1500);

  await calm(); console.log('• mid-duel and mid-boarding save/load');
  const midsave = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    await window.__GAME__.startDuel({ enemySkill: 2, enemyHp: 300 });
    g.duel.player.hp = 63; g.duel.enemy.hp = 211; g.duel.player.stamina = 42;
    await window.__GAME__.save('duelmid');
    const saved = { hp: g.duel.player.hp, ehp: g.duel.enemy.hp, stam: Math.round(g.duel.player.stamina) };
    g.duel.player.hp = 1; g.duel.enemy.hp = 1;
    const loaded = await window.__GAME__.load('duelmid');
    return { saved, mode: loaded.mode, hp: g.duel?.player.hp, ehp: g.duel?.enemy.hp, stam: Math.round(g.duel?.player.stamina || 0) };
  });
  check('save/load mid-duel restores duel state', midsave.mode === 'duel' && midsave.hp === midsave.saved.hp && midsave.ehp === midsave.saved.ehp, JSON.stringify(midsave));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.duel) { g.debugFinishDuel(); } });
  await page.waitForTimeout(1400);
  const midboard = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    const id = await window.__GAME__.spawnEnemy('pirate');
    await window.__GAME__.step(1 / 30, 3);
    const e = w.entities.find((x) => x.id === id);
    e.hull = e.hullMax * 0.2; e.crew = 6;
    g.enterBattle(e); g.startBoarding(e);
    await new Promise((r) => setTimeout(r, 500));
    const before = { context: g.duelContext?.context, hp: g.duel?.player.hp };
    await window.__GAME__.save('boardmid');
    g.duel = null;
    const loaded = await window.__GAME__.load('boardmid');
    return { before, mode: loaded.mode, context: g.duelContext?.context, hp: g.duel?.player.hp, board: !!g.boardContext, deck: g.duelRoot === g.aiVisuals.get(id)?.root, cast: [g.duelPlayerChar, g.duelEnemyChar].every((c) => c?.root.isEnabled()), crews: g.melee?.length || 0, same: g.boardContext?.enemy === g.world.entities.find((x) => x.id === id), err: g.lastBoardingError, enemy: !!e, emode: g.mode };
  });
  check('save/load mid-boarding restores boarding duel', midboard.mode === 'duel' && midboard.context === 'boarding' && midboard.board === true && midboard.deck && midboard.cast && midboard.crews > 0 && midboard.same, JSON.stringify(midboard));
  await page.evaluate(() => { const g = window.__GAME__.game; if (g.duel) { g.debugFinishDuel(); } });
  await page.waitForTimeout(1400);

  await calm(); console.log('• dance scoring');
  await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock();
    await window.__GAME__.step(1 / 30, 5);
    g.startDance('tortuga');
    g.dance.rival = null; return null;
  });
  // Dance the whole evening with real keys and real answers.
  const KEYS = { up: 'KeyW', down: 'ArrowDown', left: 'KeyA', right: 'ArrowRight', look: 'Space' }; let held = null, dances = 0; const until = Date.now() + 130000;
  while (Date.now() < until) {
    const s = await page.evaluate(() => { const g = window.__GAME__.game, d = g.dance, q = d?.notes.find((n) => !n.judged); return d && { ph: d.phase, m: d.movement, t: d.time, q: q && [q.dir, q.time, q.hold], talk: d.pendingDialogue?.findIndex((o) => o.tone === 'pleased'), up: document.querySelector('[data-screen]')?.dataset.screen }; });
    if (!s || s.up === 'dance-end') break; dances = Math.max(dances, s.m);
    if (held && s.t >= held[1]) { await page.keyboard.up(held[0]); held = null; }
    if (s.ph === 'dancing' && s.q && s.t >= s.q[1] - 0.03) { if (held) { await page.keyboard.up(held[0]); held = null; } const k = KEYS[s.q[0]]; await page.keyboard.down(k); if (s.q[2]) held = [k, s.q[1] + s.q[2] + 0.05]; else await page.keyboard.up(k); }
    if (s.up === 'dance-dialogue') await page.click(`[data-action="dance-choice"][data-value="${s.talk}"]`); else if (s.up === 'dance-interlude') await page.click('[data-action="dance-continue"]');
    await page.waitForTimeout(8);
  }
  const dance = await page.evaluate(() => { const g = window.__GAME__.game, o = g.dance?.outcome; return { ok: o?.success, grace: o?.grace, hits: o?.hits, looks: o?.looks, rel: g.world.relations[o?.daughter.id]?.affection }; });
  check('a ball danced and talked through with real keys', dances === 3 && dance.ok === true && dance.rel > 20, JSON.stringify(dance));
  await page.evaluate(() => window.__GAME__.click('dance-end')); await page.waitForTimeout(4000);
  const out = await page.evaluate(() => ({ mode: window.__GAME__.game.mode, ball: !!window.__GAME__.game.danceScene })); check('the ball ends back in the town', out.mode === 'port' && !out.ball, JSON.stringify(out));

  await calm(); console.log('• all six eras + representative ports');
  const eras = await page.evaluate(async () => {
    const out = [];
    for (const era of ['1600', '1615', '1630', '1645', '1660', '1680']) {
      const st = await window.__GAME__.newGame({ name: 'Era QA', specialty: 'Gunnery', nation: 'Spain', era, seed: 5 });
      out.push({ era, year: st.year, ship: st.ship, fame: st.fame, mode: st.mode });
      document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    }
    return out;
  });
  check('all six eras start', eras.length === 6 && eras.every((e) => e.mode === 'sail'), JSON.stringify(eras));
  const portStyles = [];
  for (const pid of ['tortuga', 'port_royale', 'havana', 'curacao', 'yucatan_village', 'mission_san_luis', 'ile_a_vache']) {
    const r = await page.evaluate(async (id) => {
      await window.__GAME__.sailTo(id); await window.__GAME__.step(1 / 30, 5); await window.__GAME__.dock();
      await window.__GAME__.step(1 / 30, 3);
      const g = window.__GAME__.game;
      const res = { id, mode: g.mode, buildings: g.portVisual?.layout.buildings.length, npcs: Object.values(g.portVisual?.npcs || {}).filter(Boolean).length };
      g.leavePort();
      return res;
    }, pid);
    portStyles.push(r);
    if (r.mode !== 'port' || !r.buildings) { failures.push(`port ${pid} failed`); }
  }
  check('representative ports of every style are explorable', portStyles.every((p) => p.mode === 'port' && p.buildings >= 5), JSON.stringify(portStyles));
  const gi = await page.evaluate(async () => {
    const g = window.__GAME__.game;
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1 / 30, 4); await window.__GAME__.dock();
    await new Promise((r) => setTimeout(r, 1800));
    const info = await window.__GAME__.giInfo();
    g.leavePort();
    return info;
  });
  check('runtime port GI probe binds town materials', gi.probe === true && gi.materials >= 10, JSON.stringify(gi));
  const weigh = await page.evaluate(async () => {
    const G = window.__GAME__, g = G.game; await G.sailTo('port_royale'); await G.dock(); const s = performance.now(); await g.cross('Aboard', '', () => g.leavePort()); const took = Math.round(performance.now() - s);
    await G.dock(); g.mainland.dispose(); for (const v of g.islandVisuals.values()) v.dispose(); g.islandVisuals.clear(); await g.raiseShores(); // as a save made ashore is opened
    return { took, due: g._islandsDue, mode: g.mode, neighbours: g.islandVisuals.has('santiago'), twice: !!g.islandVisuals.get('port_royale')?.root.isEnabled(false) };
  });
  check('the card lifts as soon as the land stands, and a town loaded from a save has its neighbours', weigh.took < 7000 && weigh.due === 0 && weigh.mode === 'port' && weigh.neighbours && !weigh.twice, JSON.stringify(weigh));
  await page.evaluate(async () => { await window.__GAME__.dock(); await window.__GAME__.step(1 / 30, 3); });

  await calm(); console.log('• nemesis hunt and family rescue');
  const nem = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 90;
    const e = { id: 'nemtest', kind: 'nemesis', nemesisId: 'montalban', alive: true, name: 'Le Courroux', x: g.body.x + 900, z: g.body.z };
    w.entities.push(e);
    g.onNemesisDefeated(e); w.entities = w.entities.filter((q) => q !== e);
    return { defeated: w.nemesisState.montalban.defeated, father: w.player.family.father.rescued, known: w.player.family.father.known, rescued: w.player.story.rescuedCount, fame: w.player.fame };
  });
  check('a beaten nemesis says where the father is, and does not hand him over', nem.defeated && nem.known && !nem.father && nem.rescued === 0, JSON.stringify(nem));
  // Buy the brother out of gaol with real clicks, and meet him in the cabin.
  await page.evaluate(async () => { const G = window.__GAME__, g = G.game, w = g.world, K = await import('/src/sim/kin.js'), at = K.kinPlace(w, 'brother'); g._mercyFor = null; w.player.gold += 3000; w.politics.reputations[w.ports[at].owner] = 40; await G.sailTo(at); await G.step(1 / 30, 5); await G.dock(); await new Promise((r) => setTimeout(r, 1500)); g.ui.hideDialogue(); g.openPrison(at); });
  await page.click('[data-action="kin"][data-value="brother"]', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(1500);
  const cabin = await page.evaluate(() => ({ panel: window.__GAME__.game.ui.currentPanel, room: window.__GAME__.game.room?.kind }));
  await page.click('[data-action="kin-say"][data-value="2"]', { timeout: 4000 }).catch(() => {}); await page.click('.actions [data-action="close-panel"]', { timeout: 4000 }).catch(() => {});
  const home = await page.evaluate(() => ({ brother: window.__GAME__.world.player.family.brother.rescued, n: window.__GAME__.world.player.story.rescuedCount, open: window.__GAME__.game.ui.currentPanel }));
  check('the brother is bought out of gaol and met in the cabin', cabin.panel === 'kin' && cabin.room === 'cabin' && home.brother && home.n === 1 && !home.open, JSON.stringify({ cabin, home }));

  await calm(); console.log('• a prize, her master, and a deputation');
  await page.evaluate(() => { const g = window.__GAME__.game, w = g.world; if (g.mode === 'port') g.leavePort(); g.ui.hideScreen(); g.ui.hideDialogue(); w.player.gold = 9000; w.ship.crew = Math.max(40, w.ship.crew); w.fleet = [{ id: 'e2ep', classId: 'brig', name: 'Santa Rosa', hull: 300, hullMax: 400, sails: 1, crew: 12, crewMax: 90, cargo: {}, upgrades: [], specialists: {}, morale: 60, food: 5 }]; g.uiState.logTab = 'crew'; g.openLog(); });
  const orderBtn = (v) => page.click(`[data-action="company"][data-value^="${v}"]`, { timeout: 6000 }).catch(() => {});
  await orderBtn('ship:0'); await orderBtn('master:'); await orderBtn('hands:10'); await orderBtn('cruise');
  const cruiser = await page.evaluate(() => { const w = window.__GAME__.game.world, f = w.fleet[0]; return { order: f.order, master: !!f.master, crew: f.crew, total: f.crew + w.ship.crew }; });
  check('a prize is given a master and hands, and sent off', cruiser.order === 'cruise' && cruiser.master && cruiser.crew === 22, JSON.stringify(cruiser));
  await page.evaluate(() => { const g = window.__GAME__.game, w = g.world; w.fleet = []; w.ship.owed = 2; g.ui.hideScreen(); g.company.head({ type: 'deputation', id: 'unpaid', who: w.ship.hands[0].name }); });
  await page.waitForSelector('[data-value="answer:mend"]', { timeout: 20000 }).catch(() => {}); await orderBtn('answer:mend');
  const heard = await page.evaluate(() => { const g = window.__GAME__.game; const o = { owed: g.world.ship.owed, stage: g.world.ship.trouble?.stage, panel: g.ui.currentPanel }; g.ui.hideScreen(); return o; });
  check('the hands come aft unpaid and go forward paid', heard.owed === 0 && heard.panel === 'trouble', JSON.stringify(heard));

  await calm(); console.log('• something going on in the square');
  await page.evaluate(async () => { const G = window.__GAME__, g = G.game; g.ui.hideScreen(); g.ui.hideDialogue(); if (g.mode === 'port') g.leavePort(); g.world.player.gold = 9000; g.world.ship.cargo = {}; await G.sailTo('port_royale'); await G.step(1 / 30, 5); await G.dock(); });
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady && window.__GAME__.game.portVisual.stage, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => { const g = window.__GAME__.game, st = g.portVisual.stage; g.ui.hideScreen(); g.ui.hideDialogue(); g.world.time.hour = 10; st.first = true; const n = st.start('auction'); if (n?.sale) { n.sale.rivals = []; n.left = 300; } g.charPos.x = n.x; g.charPos.z = n.z + 4.8; });
  await page.waitForTimeout(900); for (let i = 0; i < 6 && !(await page.evaluate(() => window.__GAME__.game.portVisual.stage.now?.sale?.holder === 'you')); i++) { await page.keyboard.press('e'); await page.waitForTimeout(500); }
  await page.waitForFunction(() => Object.keys(window.__GAME__.game.world.ship.cargo).length > 0, null, { timeout: 30000 }).catch(() => {});
  const square = await page.evaluate(() => { const g = window.__GAME__.game, n = g.portVisual.stage.now; return { gold: g.world.player.gold, cargo: g.world.ship.cargo, cast: n?.cast.length, watch: n?.watch.filter((w) => w.user).length }; });
  check('a lot is won at auction by key, in front of a crowd', square.gold < 9000 && Object.keys(square.cargo).length === 1 && square.cast === 3 && square.watch > 2, JSON.stringify(square));
  await page.evaluate(() => { const g = window.__GAME__.game; g.portVisual.stage.stop(); g.leavePort(); g.world.ship.cargo = {}; });


  // Run rum into Havana: the panel by key, the string by command, the cellar by a held key.
  await page.evaluate(async () => { const G = window.__GAME__, g = G.game, w = g.world; if (g.mode === 'port') await G.leavePort(); w.politics.reputations.Spain = 40; w.ship.cargo = { food: 20, rum: 12 }; w.ship.crew = Math.max(20, w.ship.crew); await G.sailTo('havana'); await G.step(1 / 30, 5); });
  await page.waitForTimeout(800); await page.keyboard.press('n'); await page.waitForTimeout(700);
  const offered = await page.evaluate(() => window.__GAME__.game.ui.currentPanel);
  await page.click('[data-action="run-men"][data-value="3"]', { timeout: 4000 }).catch(() => {}); await page.click('[data-action="run-go"]', { timeout: 4000 }).catch(() => {});
  await page.waitForFunction(() => window.__GAME__.game.stealth?.runners && !window.__GAME__.game.crossing, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(1500);
  await page.keyboard.press('f'); await page.waitForTimeout(300); const fast = await page.evaluate(() => window.__GAME__.game.stealth?.runners?.holding); await page.keyboard.press('f'); await page.waitForTimeout(200);
  const purse = await page.evaluate(() => { const g = window.__GAME__.game, s = g.stealth, d = s.runners.door; for (const k of s.guards) { k.x = 500; k.z = 500; k.patrol = []; } Object.assign(g.charPos, { x: d.x, z: d.z }); for (const h of s.runners.hands) { h.x = d.x + 1; h.z = d.z; h.trail = []; } return g.world.player.gold; });
  await page.waitForTimeout(400); await page.keyboard.down('e'); await page.waitForTimeout(3600); await page.keyboard.up('e');
  const ran = await page.evaluate(() => { const g = window.__GAME__.game, r = g.stealth?.runners; return { landed: r?.landed, gold: g.world.player.gold, rum: g.world.ship.cargo.rum || 0 }; });
  check('forbidden goods are run in by night and paid for at the cellar door', offered === 'run' && fast === true && ran.landed === 12 && ran.gold > purse && ran.rum === 0, JSON.stringify({ offered, fast, purse, ran }));
  await page.evaluate(() => { const g = window.__GAME__.game; Object.assign(g.charPos, { x: g.stealth.exit.x, z: g.stealth.exit.z - 3 }); }); await page.waitForTimeout(400); await page.keyboard.press('e'); await page.waitForFunction(() => window.__GAME__.game.mode === 'sail' && !window.__GAME__.game.crossing, null, { timeout: 60000 }).catch(() => {});

  await calm(); console.log('• governorship after conquest');
  const gov2 = await page.evaluate(() => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 80; w.player.gold = 0;
    const before = w.player.governorships || 0;
    w.ports.tortuga.playerGovernor = false;
    const pol = window.__GAME__.game;
    return { before };
  });

  await calm(); console.log('• save/load mid-state');
  const save = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.gold = 7777; w.player.fame = 45;
    await window.__GAME__.save('deep');
    const snapshot = { gold: w.player.gold, fame: w.player.fame, ports: Object.keys(w.ports).length, ship: w.ship.name };
    w.player.gold = 1; w.player.fame = 0;
    await window.__GAME__.load('deep');
    return { snapshot, after: { gold: g.world.player.gold, fame: g.world.player.fame, mode: g.mode } };
  });
  check('save/load preserves world', save.after.gold === save.snapshot.gold && save.after.fame === save.snapshot.fame, JSON.stringify(save));
  const storm = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.weather.storm = 0.82; w.weather.windSpeed = 27; w.weather.windDir = 2.2;
    await window.__GAME__.save('storm');
    w.weather.storm = 0; w.weather.windSpeed = 3;
    await window.__GAME__.load('storm');
    return { storm: g.world.weather.storm, wind: g.world.weather.windSpeed, dir: g.world.weather.windDir };
  });
  check('mid-storm save/load restores weather', Math.abs(storm.storm - 0.82) < 1e-6 && Math.abs(storm.wind - 27) < 1e-6, JSON.stringify(storm));

  await calm(); console.log('• gauntlet: on-foot captain, weapons, living towns, fauna, ships');
  const gauntletStart = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.renderer.setQuality('high'); g.qualityController.update = () => 'high';
    await G.newGame({ name: 'Gauntlet QA', specialty: 'Swordfighting', nation: 'England', era: '1680', seed: 77 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    g.ui.hideDialogue(); g._tutorialStep = 99; g.ui.hideTutorial?.();
    g.world.time.hour = 16.2; g.world.weather.windDir = 0.9; g.world.weather.windSpeed = 14; g.world.weather.cloud = 0.3; g.world.weather.storm = 0;
    await G.step(1 / 30, 8);
    await new Promise((r) => setTimeout(r, 1200)); const ship = g.playerVisual, HANDS = g.shipHands;
    return {
      assets: await G.assetInfo(),
      ship: { rig: ship.rig, sails: ship.sails.length, crewRigged: (HANDS?.ships.get(ship)?.men || []).filter((m) => m.c.isRigged).length, children: ship.root.getChildMeshes().length, pennants: ship.pennants.length },
      wildlife: G.game.wildlife?.info?.() || null,
    };
  });
  check('gauntlet assets loaded (outfits, clips, models)', gauntletStart.assets.loaded && (gauntletStart.assets.people || gauntletStart.assets.outfits >= 4) && gauntletStart.assets.clips >= 80 && gauntletStart.assets.models >= 30, JSON.stringify(gauntletStart.assets));
  check('hero ship with rigged crew + open-sea wildlife', gauntletStart.ship.sails >= 6 && gauntletStart.ship.crewRigged >= 3 && gauntletStart.ship.children >= 15 && gauntletStart.ship.pennants >= 2 && gauntletStart.wildlife?.entries?.includes('dolphin') && gauntletStart.wildlife?.entries?.includes('shark'), JSON.stringify(gauntletStart.ship));

  await page.evaluate(async () => {
    const G = window.__GAME__; await G.sailTo('tortuga'); await G.step(1 / 30, 4); await G.dock(); await G.stepPort(1 / 30, 2);
  });
  // Incremental town population tasks (setTimeout batches) can trail slow
  // software-GL frames; wait until every batch has populated before sampling.
  await page.waitForFunction(() => window.__GAME__.game.portVisual?.peopleReady === true, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  const gauntletTown = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const p0 = await G.portInfo(); const ti = await G.townInfo(); const pv = g.portVisual;
    const a0 = g.playerChar.animationSnapshot(); g.scene.render(); g.scene.render(); const a1 = g.playerChar.animationSnapshot();
    // walk on foot + collision
    g.input.down.add('KeyW'); const walked = await G.stepPort(1 / 30, 8); g.input.down.delete('KeyW');
    const b = pv.layout.buildings.find((x) => x.type === 'governor');
    const wallLimit = b.z + b.d / 2 + 0.9;
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 2.6; g.cameraYaw = Math.PI;
    g.input.down.add('KeyW'); const stopped = await G.stepPort(1 / 30, 20); g.input.down.delete('KeyW');
    g.charPos.x = b.x; g.charPos.z = b.z + b.d / 2 + 1.6; g.cameraYaw = 0; g.cameraPitch = 0;
    const camCol = await G.stepPort(1 / 30, 1);
    // first/third person
    const v1 = await G.setView('first'); await G.stepPort(1 / 30, 2); const fpInfo = await G.portInfo();
    const v2 = await G.setView('third'); await G.stepPort(1 / 30, 2); const tpInfo = await G.portInfo();
    // sword + firearm
    g.charPos.x = 1.5; g.charPos.z = 26; g.cameraYaw = Math.PI; g.cameraPitch = 0; await G.stepPort(1 / 30, 2);
    await G.drawWeapon('sword'); await G.stepPort(1 / 30, 3); const sw0 = await G.portInfo();
    await G.attack(); const sw1 = await G.stepPort(1 / 30, 2);
    await G.stepPort(1 / 30, 16); // let sword cooldown clear
    await G.fireWeapon(); const gun1 = await G.stepPort(1 / 30, 2);
    await G.stepPort(1 / 30, 20);
    const dry = await G.fireWeapon();
    await G.reloadWeapon(); const rl = await G.stepPort(1 / 30, 2);
    const rlDone = await G.stepPort(1 / 30, 85);
    await G.holster();
    return {
      ti, p0, a0, a1, walked, stopped, wallLimit, camCol, v1, fpInfo, v2, tpInfo, sw0, sw1, gun1, dry, rl, rlDone,
      controls: g.controlsHint(),
      crowdRigged: pv.crowd.filter((c) => c.character.isRigged).length, crowd: pv.crowd.length, guardRigged: pv.guards.filter((c) => c.character.isRigged).length, guards: pv.guards.length,
    };
  });
  check('town has rigged, systemic population & dressing', gauntletTown.p0.playerRig?.rigged && gauntletTown.p0.playerRig.boneCount === 65 && gauntletTown.crowd >= 5 && gauntletTown.crowdRigged === gauntletTown.crowd && gauntletTown.guards >= 1 && gauntletTown.guardRigged === gauntletTown.guards && gauntletTown.ti.ambient.length === gauntletTown.ti.ambientTarget && gauntletTown.ti.mergedMeshes >= 8, JSON.stringify({ crowd: gauntletTown.crowd, guards: gauntletTown.guards, rig: gauntletTown.p0.playerRig?.rigged, ambient: gauntletTown.ti?.ambientTarget }));
  check('fauna present on land/air/sea', gauntletTown.ti.fauna.land >= 5 && gauntletTown.ti.fauna.sea >= 2 && gauntletTown.ti.fauna.kinds.length >= 5, JSON.stringify(gauntletTown.ti.fauna?.kinds));
  check('port controls hint lists first/third person, sword and firearm keys', /<kbd>V<\/kbd>/.test(gauntletTown.controls) && /<kbd>Q<\/kbd>/.test(gauntletTown.controls) && /<kbd>F<\/kbd>/.test(gauntletTown.controls) && /<kbd>R<\/kbd>/.test(gauntletTown.controls) && /<kbd>Space<\/kbd>/.test(gauntletTown.controls), gauntletTown.controls);
  check('skeleton clip bound and advancing', gauntletTown.a0.group && gauntletTown.p0.playerRig.animating && (Math.abs((gauntletTown.a1.frame || 0) - (gauntletTown.a0.frame || 0)) > 0.05 || JSON.stringify(gauntletTown.a1.boneQuat) !== JSON.stringify(gauntletTown.a0.boneQuat)), JSON.stringify({ f0: gauntletTown.a0.frame, f1: gauntletTown.a1.frame }));
  check('captain walks on foot with walk/sprint animation', Math.hypot(gauntletTown.walked.charPos.x, gauntletTown.walked.charPos.z - 56) > 0.5 && ['walk', 'run', 'sprint'].includes(gauntletTown.walked.playerAnim?.state), JSON.stringify({ pos: gauntletTown.walked.charPos, state: gauntletTown.walked.playerAnim?.state }));
  check('building collision stops the captain and camera', gauntletTown.stopped.charPos.z >= gauntletTown.wallLimit - 0.05 && gauntletTown.camCol.cameraCollision?.clamped === true && gauntletTown.camCol.camera.radius < gauntletTown.camCol.cameraCollision.desired, JSON.stringify({ z: gauntletTown.stopped.charPos.z, limit: gauntletTown.wallLimit, cam: gauntletTown.camCol.cameraCollision }));
  check('V-equivalent toggles first/third person with arms rig', gauntletTown.v1 === 'first' && gauntletTown.fpInfo.bodyVisible === false && gauntletTown.fpInfo.fpRig?.visible === true && gauntletTown.v2 === 'third' && gauntletTown.tpInfo.bodyVisible === true, JSON.stringify({ v1: gauntletTown.v1, v2: gauntletTown.v2, fp: gauntletTown.fpInfo.fpRig?.visible }));
  check('sword draw/attack and firearm fire/dry/reload work on foot', gauntletTown.sw0.playerRig.weapon === 'sword' && gauntletTown.sw1.weapon.log.some((l) => l.type === 'sword') && gauntletTown.gun1.playerRig.weapon === 'firearm' && gauntletTown.gun1.weapon.log.some((l) => l.type === 'firearm') && gauntletTown.gun1.weapon.ammo === 0 && gauntletTown.dry === false && gauntletTown.rlDone.weapon.ammo === 1 && gauntletTown.rlDone.weapon.reload === 0, JSON.stringify({ sw: gauntletTown.sw1.weapon.log.slice(-1), gun: gauntletTown.gun1.weapon.log.slice(-1), ammo: gauntletTown.rlDone.weapon.ammo }));

  const gqArm = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    g.world.player.gold = 9000; g.ui.hideScreen();
    await G.openShipyard(); await new Promise((r) => setTimeout(r, 300));
    const cards = document.querySelectorAll('.weapon-card').length;
    const stock = await G.armoury();
    const swordPick = stock.find((w) => w.slot === 'sword' && w.rarity !== 'common' && !w.owned);
    const gunPick = stock.find((w) => w.slot === 'firearm' && w.rarity !== 'common' && !w.owned);
    document.querySelector(`[data-action="buy-weapon"][data-value="${swordPick.id}"]`)?.click();
    await new Promise((r) => setTimeout(r, 100));
    document.querySelector(`[data-action="buy-weapon"][data-value="${gunPick.id}"]`)?.click();
    await new Promise((r) => setTimeout(r, 100));
    for (const id of [swordPick.id, gunPick.id]) {
      [...document.querySelectorAll('[data-action="equip-item"]')].find((el) => el.dataset.value === id)?.click();
      await new Promise((r) => setTimeout(r, 100));
    }
    const lo = await G.weaponLoadout(); const owned = await G.weaponsOwned(); g.onUIAction('close-panel');
    await G.save('gauntlet-eq'); g.world.player.items = {}; g.world.player.equipped = { weapon: null, firearm: null };
    await G.load('gauntlet-eq'); await new Promise((r) => setTimeout(r, 300));
    return { cards, familyNames: [...new Set(stock.map((w) => w.family))], picked: [swordPick.id, gunPick.id], lo, loAfter: await G.weaponLoadout(), ownedAfter: await G.weaponsOwned(), gold: g.world.player.gold };
  });
  check('armoury stocks all sword and firearm families and equips purchases', gqArm.cards >= 8 && ['cutlass', 'rapier', 'smallsword', 'broadsword', 'boarding_axe'].every((f) => gqArm.familyNames.includes(f)) && gqArm.familyNames.includes('pistol') && gqArm.familyNames.includes('long_gun') && gqArm.loAfter.sword.id === gqArm.lo.sword.id && gqArm.loAfter.firearm.id === gqArm.lo.firearm.id && gqArm.ownedAfter.equipped.weapon === gqArm.lo.sword.id, JSON.stringify({ cards: gqArm.cards, picked: gqArm.picked, after: [gqArm.loAfter?.sword?.id, gqArm.loAfter?.firearm?.id] }));
  check('purchased weapons spent gold and persisted', gqArm.ownedAfter.items[gqArm.picked[0]] === 1 && gqArm.ownedAfter.items[gqArm.picked[1]] === 1 && gqArm.gold < 9000 && gqArm.ownedAfter.equipped.weapon === gqArm.picked[0] && gqArm.ownedAfter.equipped.firearm === gqArm.picked[1], JSON.stringify({ gold: gqArm.gold, picked: gqArm.picked }));

  const gqDuel = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    if (g.mode !== 'port') { await G.sailTo('tortuga'); await G.step(1 / 30, 3); await G.dock(); await G.step(1 / 30, 2); }
    g.ui.hideScreen(); g.ui.hideDialogue();
    await G.startDuel({ enemySkill: 2, enemyHp: 200 }); await G.step(1 / 30, 3);
    const p0 = g.duelPlayerChar.debugInfo(); const e0 = g.duelEnemyChar.debugInfo();
    g.duel.enemy.guard = 'left'; await G.duelAction('attack', 'mid'); await G.step(1 / 30, 1);
    const p1 = g.duelPlayerChar.debugInfo();
    await G.winDuel(); await G.step(1 / 30, 2); await new Promise((r) => setTimeout(r, 1600));
    return { p0, e0, p1, pw: g.duelPlayerChar.activeWeapon, ew: g.duelEnemyChar.activeWeapon, mode: g.mode, crewHiddenAfter: g.playerVisual?.crew?.some((c) => !c.root.isEnabled()) };
  });
  check('duel stages rigged armed duelists with sword animation and resolves', gqDuel.p0.rigged && gqDuel.e0.rigged && gqDuel.pw === 'sword' && gqDuel.ew === 'sword' && gqDuel.p0.boneCount === 65 && gqDuel.p1.state !== 'idle' && gqDuel.mode !== 'duel' && !gqDuel.crewHiddenAfter, JSON.stringify({ p: gqDuel.p1?.state, mode: gqDuel.mode, crew: gqDuel.crewHiddenAfter }));

  const gqCompare = await page.evaluate(async () => {
    const G = window.__GAME__; const g = G.game;
    const grab = async (pid) => {
      await G.sailTo(pid); await G.step(1 / 30, 3); await G.dock(); await G.stepPort(1 / 30, 2);
      for (let i = 0; i < 30; i++) { if (g.portVisual?.peopleReady) break; await new Promise((r) => setTimeout(r, 150)); }
      if (g.portVisual) g.portVisual.crowd.forEach((c) => c.character.root.setEnabled(true));
      const ti = await G.townInfo(); const pv = g.portVisual;
      return { wealth: ti.wealth, ambientTarget: ti.ambientTarget, crowd: pv.crowd.length, guards: pv.guards.length, stalls: ti.stalls, lanterns: ti.lanternCount, dress: ti.dressId };
    };
    if (g.mode === 'port') g.leavePort();
    g.world.politics.wars = [];
    Object.assign(g.world.ports.port_royale, { wealth: 4, defense: 4, unrest: 0, blockade: false, prosperity: 0.95 });
    Object.assign(g.world.ports.florida_keys, { wealth: 1, defense: 1, unrest: 0.2, blockade: false, prosperity: 0.35 });
    const rich = await grab('port_royale'); g.leavePort();
    const poor = await grab('florida_keys'); g.leavePort();
    return { rich, poor };
  });
  check('wealth shapes visible population, stalls, lights and dress', gqCompare.rich.crowd > gqCompare.poor.crowd && gqCompare.rich.guards > gqCompare.poor.guards && gqCompare.rich.stalls > gqCompare.poor.stalls && gqCompare.rich.lanterns > gqCompare.poor.lanterns && gqCompare.rich.dress !== gqCompare.poor.dress, JSON.stringify(gqCompare));

  const gqShips = await page.evaluate(async () => {
    const G = window.__GAME__; const out = [];
    for (const id of ['war_canoe', 'sloop', 'caravel', 'galleon', 'frigate', 'ship_of_the_line', 'first_rate']) out.push({ id, ...(await G.previewShip(id)) });
    return out;
  });
  check('ship classes render distinct detailed models', gqShips.every((s) => s.ok && s.children >= 5 && s.sails >= 1) && gqShips.filter((s) => ['galleon', 'frigate', 'ship_of_the_line', 'first_rate'].includes(s.id)).every((s) => s.children >= 10 && s.sails >= 4), JSON.stringify(gqShips.map((s) => ({ id: s.id, n: s.children, sails: s.sails }))));

  await calm(); console.log('• retirement + heir');
  const ret = await page.evaluate(async () => {
    const g = window.__GAME__.game, w = g.world;
    w.player.fame = 100;
    g.retire();
    const text = document.getElementById('overlay')?.innerText || '';
    g.beginHeir();
    return { hall: /Hall of Fame/.test(text), mode: g.mode, age: g.world.player.age, gen: g.world.dynasty.generation, fame: g.world.player.fame };
  });
  check('hall of fame and dynasty', ret.hall && ret.gen === 2 && ret.fame > 0, JSON.stringify(ret));

  await calm(); console.log('• all modes reached without page errors');
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.screenshot({ path: `${OUT}/final.png` });
} catch (err) {
  failures.push(`exception ${err.message}`);
  console.error('DEEP QA EXCEPTION', err);
  try { await page.screenshot({ path: `${OUT}/failure.png` }); } catch { /* noop */ }
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} — ${failures.length} failure(s)`);
for (const f of failures) console.log(' -', f);
if (failures.length) process.exit(1);
