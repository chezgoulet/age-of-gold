// The whole first voyage on a phone, by fingers alone, several at once.  PHONE=800x360 node scripts/play.mjs <outdir> scripts/first-voyage-touch.mjs
import fs from 'node:fs'; import { fingers } from './plays/lib/glass.js';
export default async ({ p, shot, wait }) => {
  const F = await fingers(p); let mode = 'sail';
  const axis = async (i, v) => { if (i === 2) { if (v) await F.look(v * 60, 0); return; } F.want[i] = v; await F.stick(F.want[0], F.want[1]); };
  const press = async (k, ms = 90) => { if (k === 'Escape' || (k === 'KeyM' && mode === 'chart')) { await F.close(); return; } const a = { KeyR: 'raiseSails', KeyM: 'map', KeyX: 'attackTown', KeyE: 'interact', Space: 'fire', KeyC: 'crouch', KeyH: 'parry' }[k]; if (!await F.press(a, ms)) console.log('no button', mode, k); };
  const btn = async () => { await F.close(); };
  const pick = async (test, name) => { const ok = await F.tapPage(test); if (!ok) { console.log('FINGER CANNOT REACH', name); await shot('stuck_' + name.replace(/\W/g, '')); } return ok; };
  const S = () => p.evaluate(() => { const g = window.__GAME__.game || window.__GAME_INSTANCE__, L = g.lessons, q = L?.goal?.(), v = g.world?.flags.voyage; const me = g.mode === 'port' ? { x: g.portOrigin.x + g.charPos.x, z: g.portOrigin.z + g.charPos.z } : g.body; const e = g.world?.entities.find((x) => x.id === g.combatTarget);
    return { mode: g.mode, step: v?.step, done: v?.done, won: v?.won, now: L?.now?.id, title: L?.now?.title, panel: g.ui.currentPanel, crossing: !!g.crossing, dlg: !g.ui.dialogueEl.classList.contains('hidden'), h: g.mode === 'port' ? g.cameraYaw : g.body?.heading, d: q && Math.hypot(q.x - me.x, q.z - me.z), b: q && Math.atan2(q.x - me.x, q.z - me.z), sail: g.body?.sailState, spd: g.body?.speed, dock: g.dockCandidate?.id, dest: v?.[v.step === 'passage' ? 'dest' : 'home'], gold: g.world?.player.gold, crew: g.world?.ship.crew, prompt: document.querySelector('#hud-prompt,#prompt')?.innerText, wind: g.world?.weather.windDir, eh: e && e.hull / e.hullMax, ec: e && e.crew / e.crewMax, ed: e && Math.hypot(e.x - g.body.x, e.z - g.body.z), eb: e && Math.atan2(e.x - g.body.x, e.z - g.body.z), load: g.guns && [g.guns.load[1], g.guns.load[-1]], hull: g.world?.ship.hull, hp: g.duel && [g.duel.player?.hp, g.duel.enemy?.hp], tm: window.__t0 ? 0 : 0 }; });
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const t0 = Date.now(); let last = ''; const note = (s) => { const k = `${s.step}/${s.now}/${s.mode}`; if (k !== last) { last = k; console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, k, 'gold', s.gold, 'crew', s.crew, 'd', s.d | 0); return true; } };
  const steer = async (s, to) => { const e = wrap(to - s.h); if (Math.abs(e) > 0.09) { await axis(0, e > 0 ? 1 : -1); await wait(Math.min(900, Math.abs(e) * 700)); await axis(0, 0); } else await wait(300); };
  const walk = async (s, stop) => { if (s.d < stop) return; const e = wrap(s.b - s.h); await axis(1, -1); await axis(2, Math.abs(e) > 0.06 ? Math.max(-1, Math.min(1, e * 1.6 + Math.sign(e) * 0.16)) : 0); await wait(140); await axis(2, 0); };
  const stopWalk = async () => { await axis(1, 0); await axis(2, 0); };
  await wait(1500); await pick((e) => e.a === 'new-game', 'new'); await wait(500); await shot('create'); await pick((e) => e.a === 'start-career', 'start');
  await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /family back/.test(b.innerText) && b.getClientRects().length), null, { timeout: 90000 }); await wait(1800); await shot('1vow'); await pick((e) => /family back/.test(e.t), 'vow'); await wait(1200); await shot('2offer'); await pick((e) => /Stand by me/.test(e.t), 'offer'); await wait(1500); await shot('3sails');
  const snapped = new Set(); let laid = 0; const limit = Date.now() + Number(process.env.PLAY || 200) * 1000;
  while (Date.now() < limit) {
    const s = await S(); mode = s.panel === 'map' ? 'chart' : s.mode; if (note(s) && !s.crossing) { await wait(500); if (!snapped.has(s.step + s.mode)) { snapped.add(s.step + s.mode); await p.screenshot({ path: `${process.argv[2]}/${String(snapped.size).padStart(2, '0')}_${s.step}_${s.mode}.jpg`, type: 'jpeg', quality: 86 }); } }
    if (s.done) { await wait(6000); await shot('end'); break; } if (s.crossing) { await wait(400); continue; }
    if (s.step === 'sails') { await press('KeyR'); await wait(500); await press('KeyR'); await wait(500); }
    else if (s.mode === 'sail' && s.now === 'chart') { await press('KeyM'); await wait(1500); if (!snapped.has('ch')) { snapped.add('ch'); await shot('chart'); } await press('KeyM'); await wait(700); }
    else if (s.mode === 'sail' && s.step === 'rogue') { if (/magpie/i.test(s.prompt || '')) { await press('KeyX'); await wait(700); } else if (s.b != null) await steer(s, s.b); else await steer(s, 0.2); }
    else if (s.mode === 'sail' && s.b != null) { if (s.dock && s.dock === s.dest) { await press('KeyE'); await wait(1500); } else await steer(s, s.b); }
    else if (s.mode === 'port' && s.panel) {
      await wait(900); if (!snapped.has('p' + s.step + s.panel)) { snapped.add('p' + s.step + s.panel); await shot('p_' + s.step + '_' + s.panel); }
      if (!await pick((e) => e.teach, 'lit ' + s.panel)) { await btn(1); await wait(500); }
    } else if (s.mode === 'port' && s.dlg) { await pick((e) => e.a === 'dialogue-choice', 'choice'); await wait(400); }
    else if (s.mode === 'port' && s.d != null) { const want = s.now === 'aboard' ? /return to your ship/i : /market|sell/.test(s.now) ? /market/i : /enter /i; if (want.test(s.prompt || '') && s.d < 11) { await stopWalk(); await press('KeyE'); await wait(1200); } else await walk(s, 2); }
    else if (s.mode === 'battle') { const beam = s.eb + (wrap(s.eb - s.h) > 0 ? -1 : 1) * Math.PI / 2; if (s.step === 'board' || s.eh < 0.6 || s.ec < 0.45) { if (s.ed < 42) await press('KeyE'); await steer(s, s.eb); } else if (s.ed > 170) await steer(s, s.eb); else { if (Math.abs(wrap(beam - s.h)) > 0.3) await steer(s, beam); else await press('Space', 1300); } if (++laid % 12 === 0) console.log('fight d', s.ed | 0, 'hull', s.eh?.toFixed(2), 'crew', s.ec?.toFixed(2), 'mine', s.hull | 0); }
    else if (s.mode === 'duel') { if (!snapped.has('thumbs')) { snapped.add('thumbs'); await p.evaluate(fs.readFileSync('scripts/plays/lib/fence-glass.js', 'utf8')); } await wait(400); if (++laid % 40 === 0) console.log('duel', s.now, JSON.stringify(s.hp)); }
    else await wait(300);
  }
  await stopWalk(); console.log('END', JSON.stringify(await S()));
};
