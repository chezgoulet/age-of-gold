// One unbroken voyage: hear in a tavern where a villain lies, sail there at the helm, fight him, carry him to a governor and be paid. Nothing is moved by script; only the first ship, her crew and the purse are set. WHO=raymondo
import { hands, sim, done } from './lib/hands.mjs';
export default async (kit) => {
  const { p, shot, wait } = kit; await wait(1200); const h = await hands(kit), { run, press, keys, log } = h, who = process.env.WHO || 'raymondo', wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), geo = await sim('geography');
  await h.begin({ era: process.env.ERA || '1680' }, async () => { const w = g.world; w.giveStartingShip('frigate'); w.ship.crew = w.ship.crewMax; w.player.gold = 3000; w.player.items.sword_masterwork ||= 1; g.ensurePlayerVisual(); });
  const see = () => run((who) => { const b = g.body, e = g.world.entities.find((x) => x.alive && x.nemesisId === who) || null, near = g.world.entities.find((x) => x.id === g.combatTarget && x.alive) || (g.mode === 'battle' ? g.world.entities.filter((x) => x.alive && x.engaged).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0] : null), f = g.mode === 'battle' ? near || e : e;
    return { mode: g.mode, panel: g.ui.currentPanel, crossing: !!g.crossing, dlg: !g.ui.dialogueEl.classList.contains('hidden'), x: b.x, z: b.z, h: b.heading, v: b.speed, sail: b.sailState, crowd: !!g.crowded, pace: +(g.pace || 1).toFixed(1), sails: +(g.world.ship.sails ?? 1).toFixed(2), wind: g.world.weather.windDir, dock: g.dockCandidate?.id || null, st: g.world.nemesisState[who].defeated, fate: g.world.nemesisState[who].fate, day: Math.floor(g.world.time.totalDays), food: Math.round(g.world.ship.food), crew: g.world.ship.crew, hull: +(g.world.ship.hull / g.world.ship.hullMax).toFixed(2), foe: f?.name, d: f && Math.hypot(f.x - b.x, f.z - b.z), b: f && Math.atan2(f.x - b.x, f.z - b.z), ecn: f?.crew, eh: f && f.hull / f.hullMax, ec: f && f.crew / f.crewMax,
      lead: f && ((k) => Math.atan2(f.x + Math.sin(f.heading) * k - b.x, f.z + Math.cos(f.heading) * k - b.z))((f.way ?? f.speed ?? 4) * Math.min(6, Math.hypot(f.x - b.x, f.z - b.z) / 14)), prompt: document.querySelector('#hud-prompt.show,#prompt.show')?.innerText.replace(/\s+/g, ' ') || '', gold: Math.round(g.world.player.gold) }; }, who);
  const clear = async (s) => { if (s.panel) { const w = await h.words(); log('PANEL', s.panel, w.slice(0, 500)); await shot(`panel_${s.panel}_${s.day}`); if (/mercy/.test(s.panel)) return await h.click(`[data-value="${who}:captive"]`, 1200); await press('Escape', 600); if ((await h.look()).panel === s.panel) await h.click('.actions button, .choices button'); } else await h.talk(); return true; };
  let tack = 0, n = 0, dud = 0, crowdAt = 0, shotNow = 'Digit1';
  /** At the helm by the chart: round the land, and to and fro against the wind. */
  const helm = async (s, tx, tz, id) => {
    const m = geo.avoidIslands(s.x, s.z, tx, tz, id), to = Math.atan2(m.x - s.x, m.z - s.z), off = wrap(to - s.wind); let want = to;
    if (Math.abs(off) < 0.8) { if (!tack || Math.abs(off) > 0.7 && Math.sign(off) !== tack) tack = Math.sign(off) || 1; want = s.wind + tack * 0.85; if (!geo.clearCourse(s.x, s.z, s.x + Math.sin(want) * 260, s.z + Math.cos(want) * 260, 30)) tack = -tack; } else tack = 0;
    if (s.sail < 2 || !s.crowd && s.v > 1.5 && Date.now() - crowdAt > 9000) { crowdAt = Date.now(); await press('KeyR'); } const e = wrap(want - s.h); await keys(Math.abs(e) < 0.08 ? [] : [e > 0 ? 'KeyD' : 'KeyA']); await wait(150);
  };
  const fight = async (s) => {
    if (s.d == null) { await wait(400); return; } const beam = s.b + (wrap(s.b - s.h) > 0 ? -1 : 1) * Math.PI / 2, go = async (to) => { const e = wrap(to - s.h); await keys(Math.abs(e) < 0.12 ? [] : [e > 0 ? 'KeyD' : 'KeyA']); await wait(200); }, fire = async (ms) => { await keys([]); await p.keyboard.down('Space'); await wait(ms); await p.keyboard.up('Space'); };
    const many = s.ecn > s.crew * 1.1 && s.eh > 0.12, load = many && s.d < 130 && s.eh < 0.35 ? 'Digit3' : 'Digit1'; if (load !== shotNow) { shotNow = load; await press(load, 80); }
    if (!many && (s.eh < 0.6 || s.ec < 0.45)) { if (s.d < 42) { await keys([]); await press('KeyE', 700); } else { if (Math.abs(Math.abs(wrap(s.b - s.h)) - Math.PI / 2) < 0.35 && n % 4 === 0) await fire(900); await go(s.lead); } } else if (s.d > 190) await go(s.b); else if (Math.abs(wrap(beam - s.h)) > 0.35) await go(beam); else await fire(1300);
  };
  const port = async (id) => { const end = Date.now() + 900e3, q = await run((id) => { return { name: g.world.ports[id].name }; }, id), at = geo.roadstead({ id, size: await run((d) => g.world.ports[d].size, id) }); q.x = at.x; q.z = at.z; let last = ''; log('course for', q.name); const t0 = Date.now(), d0 = (await see()).day;
    while (Date.now() < end) { const s = await see(), k = [s.mode, s.panel, s.prompt.slice(0, 50)].join('/'); await h.news(); if (k !== last || ++n % 120 === 0) { last = k; log(`day ${s.day} ${k} way ${s.v?.toFixed(1)}x${s.pace} sails ${s.sails} left ${geo.byWater(s.x, s.z, id) | 0} food ${s.food} crew ${s.crew} hull ${s.hull}`); }
      if (s.crossing) { await wait(400); continue; } if (s.mode === 'port') { log(`in ${q.name}: ${((Date.now() - t0) / 1000) | 0}s, ${s.day - d0} days`); return true; } if (s.panel || s.dlg) { await keys([]); if (s.panel === 'customs') await h.click('[data-value="declare"]'); else await clear(s); continue; }
      if (s.mode === 'battle') { await fight(s); continue; } if (s.mode !== 'sail') { await wait(400); if (++dud > 900) return false; continue; } if (s.dock === id && /^E|go ashore|dock|enter/i.test(s.prompt)) { await keys([]); await press('KeyE'); await h.settle(); continue; } await helm(s, q.x, q.z, id); }
    await keys([]); log('GAVE UP the passage'); return false; };
  /** The friendly harbour that is soonest reached: by water, and dearer dead to windward. */
  const haven = async (types = ['port', 'haven']) => { const [b, ids, wind] = await run((t) => [{ x: g.body.x, z: g.body.z }, Object.values(g.world.ports).filter((q) => t.includes(q.type) && !g.world.unwelcome(q)).map((q) => q.id), g.world.weather.windDir], types);
    return ids.map((id) => { const q = geo.portPosition({ id }), up = Math.abs(wrap(Math.atan2(q.x - b.x, q.z - b.z) - wind)) < 0.9; return [id, geo.byWater(b.x, b.z, id) * (up ? 2 : 1)]; }).sort((a, c) => a[1] - c[1])[0][0]; };
  /** Hurt: into the nearest harbour, a yard for the ship and a tavern for hands, as anybody would. */
  const refit = async () => { log('HURT, putting in'); if (!await port(await haven())) return false; await h.enter('shipwright', 'shipyard'); await h.click('[data-action="repair-ship"]'); await press('Escape', 600); await h.enter('tavern', 'tavern');
    for (let i = 0; i < 8; i++) if (!await run(() => { const b = document.querySelector('[data-action="hire-crew"][data-value="20"]'); return b && !b.disabled && g.world.ship.crew < g.world.ship.crewMax; }) || !await h.click('[data-action="hire-crew"][data-value="20"]')) break;
    await press('Escape', 600); const s = await see(); log('REFITTED', s.hull, s.sails, s.crew, s.gold); await h.place('dock'); await press('KeyE'); await h.settle(); return true; };
  let refits = 0; const hurt = (s) => refits < 4 && (s.hull < 0.45 || s.crew < 70);
  // 1. The nearest friendly harbour, and its tavern.
  const s0 = await see(), first = await haven(['port']); log('begin', JSON.stringify(s0)); if (!await port(first)) return done();
  await h.enter('tavern', 'tavern'); const talk = await run(() => g.ui.overlay.innerText.replace(/\s+/g, ' ')); await shot('1tavern'); const den = await run((n) => g.world.nemesisState[n].lastSeen, who), name = await run((d) => g.world.ports[d].name, den); log('RUMOUR', (talk.match(/[^.“”]*was seen near[^.]*\./) || ['NONE ON THE PAGE'])[0], '| truth', name); await press('Escape', 600);
  await h.place('dock'); await press('KeyE'); await h.settle(); await h.news(); await shot('2sails');
  // 2. To where he lies, and 3. the fight.
  const lair = geo.roadstead({ id: den, size: await run((d) => g.world.ports[d].size, den) }), t1 = Date.now(), end = Date.now() + 2400e3; let last = '', found = 0; log('course for', name);
  while (Date.now() < end) {
    const s = await see(), k = [s.mode, s.panel, s.foe, s.st, s.fate, s.prompt.slice(0, 50)].join('/'); await h.news(); if (k !== last || ++n % 120 === 0) { last = k; log(`day ${s.day} ${k} way ${s.v?.toFixed(1)}x${s.pace} left ${geo.byWater(s.x, s.z, den) | 0} foe at ${s.d | 0} hull ${s.eh?.toFixed(2)} crew ${s.ec?.toFixed(2)}; mine ${s.hull} ${s.crew} food ${s.food}`); }
    if (s.crossing) { await wait(300); continue; } if (s.panel || s.dlg) { await keys([]); await clear(s); if (await run((w) => g.world.nemesisState[w].fate, who)) break; continue; } if (s.mode === 'duel') { await keys([]); await wait(400); continue; }
    if (s.mode === 'battle') { await fight(s); continue; } if (s.mode !== 'sail') { await wait(400); continue; }
    if (!s.st && hurt(s)) { refits++; if (!await refit()) break; continue; }
    if (s.d != null) { if (!found++) { log(`FOUND after ${((Date.now() - t1) / 1000) | 0}s; mark:`, await run(() => document.getElementById('waymark')?.innerText.replace(/\n/g, ' '))); await shot('3found'); } if (/attack her/i.test(s.prompt) && s.d < 240) { await keys([]); await press('KeyX', 900); await shot('4hail'); continue; } if (s.d < 700) { if (s.sail < 2) await press('KeyR'); const e = wrap(s.b - s.h); await keys(Math.abs(e) < 0.08 ? [] : [e > 0 ? 'KeyD' : 'KeyA']); await wait(150); continue; } }
    if (s.st) { await keys([]); await wait(800); continue; } await helm(s, lair.x, lair.z, den);
  }
  await keys([]); const s3 = await see(); log('AFTER THE FIGHT', JSON.stringify(s3)); await shot('5after'); if (s3.fate !== 'captive') { log('END not taken'); return done(); }
  // 4. To the nearest governor who will deal.
  const sell = await haven(['port']); log('to sell at', sell); if (!await port(sell)) return done();
  await h.enter('governor', 'governor'); await shot('6desk'); const gold = await run(() => g.world.player.gold); log('OFFERS', (await h.buttons()).filter((b) => /^fate/.test(b)).join(' | ')); await h.click('[data-action="fate"][data-value$="ransomed"], [data-action="fate"][data-value$="brokered"]'); await wait(800); await shot('7paid');
  log('END', await run(([n, w]) => JSON.stringify({ paid: g.world.player.gold - n, fate: g.world.nemesisState[w].fate, day: g.world.time.totalDays | 0, crew: g.world.ship.crew, morale: g.world.ship.morale }), [gold, who])); await done();
};
