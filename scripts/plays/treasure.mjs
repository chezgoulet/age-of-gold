// Buried treasure: buy the chart in a tavern, find it in the log, steer to the beach, take bearings, dig. Set by script: the purse, and the passage to within half a mile.
import { hands, sim, done } from './lib/hands.mjs';
export default async (kit) => {
  const { shot, wait } = kit; await wait(1200); const h = await hands(kit), { run, press, log } = h;
  await h.begin({}, async () => { g.world.player.gold = 5000; await window.__GAME__.sailTo('port_royale'); }); await wait(1500); await press('KeyE'); await h.settle(); await h.news(); log(JSON.stringify(await h.look()));
  await h.enter('tavern', 'tavern'); await shot('tavern'); log(await h.words()); if (!await h.click('[data-action="buy-chart"]')) return; await shot('bought'); await press('Escape', 800);
  await press('KeyL', 1000); log((await h.buttons()).filter((b) => /log-tab/.test(b)).join(' | ')); await h.click('[data-action="log-tab"][data-value="trails"]'); await shot('log'); log(await h.words()); await press('Escape', 800); await press('KeyM', 1200); await shot('chart'); await press('Escape', 800);
  await h.place('dock'); log((await h.look()).prompt); await press('KeyE'); await h.settle(); log(JSON.stringify(await h.look()));
  const t = await run(async () => { const id = g.world.quests.maps.at(-1).treasureId; return { id }; }), { treasureWorldPos } = await sim('treasure'), { TREASURES } = await sim('content'), at = treasureWorldPos(TREASURES.find((x) => x.id === t.id)); log('hoard', t.id, at.x | 0, at.z | 0);
  const { landDistance } = await sim('geography'); let from = null; for (let r = 420; !from && r < 900; r += 60) for (let a = 0; a < 6.28; a += 0.3) { const x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r; let ok = true; for (let k = 0; k <= 10; k++) if (landDistance(x + (at.x - x) * k / 10 * 0.85, z + (at.z - z) * k / 10 * 0.85) > -15) ok = false; if (ok) { from = { x, z }; break; } } log('from', JSON.stringify(from)); from ||= { x: at.x, z: at.z - 400 };
  await run(([f, a]) => { g.body.x = f.x; g.body.z = f.z; g.body.heading = Math.atan2(a.x - f.x, a.z - f.z); g.world.playerPos = { ...f }; g.world.weather.windDir = g.body.heading; g.world.entities = g.world.entities.filter((e) => Math.hypot(e.x - f.x, e.z - f.z) > 2500); }, [from, at]); await wait(2500); await shot('offshore'); const s = await h.steer(at.x, at.z, 62); log(JSON.stringify(s)); await wait(400); await shot('off'); log('prompt', (await h.look()).prompt);
  await press('KeyE'); await h.settle(); await h.news(); await shot('ashore'); if ((await h.look()).mode !== 'treasure') { log('NOT ASHORE', JSON.stringify(await h.look())); return; }
  // First a guess on the landing beach, for what a miss says; then to where both bearings are true.
  await press('KeyE', 2200); await h.news(); await shot('miss'); const end = Date.now() + 90e3; let tries = 0, last = 0;
  while (Date.now() < end) {
    const q = await run(() => { if (g.mode !== 'treasure' || !g.hunt || g.hunt.found) return null; const p = g.huntPos, m = g.hunt.plan.spot; let e = Math.atan2(m.x - p.x, m.z - p.z) - g.cameraYaw; return { d: Math.hypot(m.x - p.x, m.z - p.z), e: Math.atan2(Math.sin(e), Math.cos(e)), sees: document.getElementById('hunt-sight')?.innerText || document.querySelector('.hunt-chart')?.innerText?.replace(/\s+/g, ' ') || '' }; }); if (!q) break;
    if (q.d < 1.6) { await h.keys([]); log('there', q.sees); await press('KeyE', 2300); await h.news(); if (++tries > 3) break; continue; } if (Date.now() - last > 6000) { last = Date.now(); log(q.d.toFixed(1), q.sees.slice(0, 200)); } await h.turn(q.e * 0.8); await h.keys(Math.abs(q.e) < 1 ? ['KeyW'] : []); await wait(100);
  }
  await h.keys([]); await shot('dig'); await wait(4000); await shot('dig2'); await h.until(() => g.mode === 'sail', 40000); await h.settle(); await h.news(); await shot('after'); log('END', JSON.stringify(await run(() => ({ mode: g.mode, gold: g.world.player.gold, n: g.world.player.stats.treasuresFound, items: g.world.player.items })))); await done();
};
