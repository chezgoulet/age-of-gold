// A night raid from the ship to the ship again: past the watch, the turnkey's keys, the cell, the boat. Real keys; the bot only decides where to step.
import { hands } from './lib/hands.mjs';
export default async (kit) => {
  const { p, shot, wait } = kit; await wait(1200); const h = await hands(kit), { run, keys, press, log } = h, town = process.env.TOWN || 'havana', style = process.env.STYLE || 'careful';
  await h.begin({}, async (town) => { g.world.player.gold = 2000; await window.__GAME__.sailTo(town); g.world.addReputation(g.world.ports[town].owner, -80); }, town); await wait(1500); log('prompt', (await h.look()).prompt); await shot('sea');
  await press('KeyE'); await h.settle(); await h.news(); if ((await h.look()).mode !== 'stealth') { log('not a raid', JSON.stringify(await h.look())); return; }
  let last = '', stage = '', n = 0; const end = Date.now() + 420e3;
  while (Date.now() < end) {
    const s = await run((style) => {
      const st = g.stealth; if (g.mode !== 'stealth' || !st) return { mode: g.mode }; const B = window.__bot ||= { stage: 'turnkey', wait: 0, path: [], at: 0 }, me = { x: g.charPos.x, z: g.charPos.z }, nav = st.nav, tk = st.guards.find((k) => k.turnkey), now = performance.now(), dt = Math.min(0.5, (now - (B.t || now)) / 1000); B.t = now;
      if (B.stage === 'turnkey' && (st.keys || !tk || style === 'force')) B.stage = 'prison'; if (B.stage === 'prison' && st.prisonerFreed) B.stage = 'exit'; const calm = !st.alarm, prompt = document.querySelector('#hud-prompt.show,#prompt.show')?.innerText || '';
      const to = st.alarm && !st.prisonerFreed ? st.exit : B.stage === 'turnkey' ? { x: tk.x - Math.sin(tk.heading) * 1.4, z: tk.z - Math.cos(tk.heading) * 1.4 } : st[B.stage];
      if (now - B.at > 400) { B.at = now; B.path = (calm ? plan(nav, st, me, to) : nav.path(me, to)) || [to]; } while (B.path.length > 1 && Math.hypot(B.path[0].x - me.x, B.path[0].z - me.z) < 0.8) B.path.shift();
      const nx = B.path[0] || to, L = Math.hypot(nx.x - me.x, nx.z - me.z) || 1, hd = [(nx.x - me.x) / L, (nx.z - me.z) / L], eyes = (x, z) => st.guards.some((k) => !k.knockedOut && st.perceive(k, { x, z, crouch: true, moving: 1 }) > 0), near = Math.min(...st.guards.filter((k) => !k.knockedOut).map((k) => Math.hypot(k.x - me.x, k.z - me.z)));
      let go = true; if (calm && eyes(me.x + hd[0] * 1.8, me.z + hd[1] * 1.8) && !eyes(me.x, me.z)) { B.wait += dt; if (B.wait < 9) go = false; else if (B.wait > 14) B.wait = 0; } else B.wait = Math.max(0, B.wait - dt * 0.3);
      const foe = st.reach(me), job = !foe && st.task(me) && B.stage === 'prison'; let e = Math.atan2(hd[0], hd[1]) - g.cameraYaw; e = Math.atan2(Math.sin(e), Math.cos(e));
      return { mode: g.mode, stage: B.stage, e, go, job, low: calm && near < 17, take: !!foe && /sleep/i.test(prompt), boat: B.stage === 'exit' && /boat/i.test(prompt) || (st.alarm && !st.prisonerFreed && /boat/i.test(prompt)), prompt, sus: +st.suspicion.toFixed(2), alarm: st.alarm, near: +near.toFixed(1), d: Math.hypot(to.x - me.x, to.z - me.z) | 0, card: document.querySelector('.qm-head span')?.innerText || '', hud: document.querySelector('.stealth-hud')?.innerText.replace(/\s+/g, ' ') || '', t: st.time | 0 };
    }, style);
    if (s.mode !== 'stealth') { log('OUT', JSON.stringify(s)); break; }
    const k = [s.stage, s.card, s.prompt, s.alarm].join('/'); if (k !== last) { last = k; log(JSON.stringify(s)); if (s.stage !== stage || /cell|lock|sleep/i.test(s.prompt)) { stage = s.stage; if (n < 26) await shot(`r${String(++n).padStart(2, '0')}`); } } await h.news();
    if (s.take) { await keys(s.low ? ['KeyC'] : []); await press('KeyE', 900); continue; } if (s.boat) { await keys([]); await press('KeyE', 500); await h.settle(); continue; }
    if (s.job) { await keys(['KeyE']); await wait(250); continue; }
    await h.turn(s.e * 0.8); await keys([...(s.low ? ['KeyC'] : s.alarm ? ['ShiftLeft'] : []), ...(s.go && Math.abs(s.e) < 1.3 ? ['KeyW'] : [])]); await wait(80);
  }
  await keys([]); await wait(2500); await h.news(); await shot('end'); log('END', JSON.stringify(await run(() => ({ mode: g.mode, crossing: !!g.crossing, duel: g.duelTitle, fame: g.world.player.fame, runs: g.world.player.stats.stealthRuns, panel: g.ui.currentPanel, gold: g.world.player.gold }))));
};
