// A beaten pirate runs, is held in range, strikes, and is taken alongside: by helm, guns and E.
export default async ({ p, shot, wait, hold }) => {
  await wait(1200); const run = (f, a) => p.evaluate(f, a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  await run(async () => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ era: '1680', nation: 'England' }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); await G.sailTo('port_royale'); g.world.entities = []; const id = await G.spawnEnemy('pirate'), e = g.world.entities.find((x) => x.id === id); e.x = g.body.x + 60; e.z = g.body.z + 100; e.hull = e.hullMax * 0.2; g.enterBattle(e); }); await wait(2500);
  const t0 = Date.now(); let last = ''; while (Date.now() - t0 < 240e3) {
    const s = await run(() => { const e = g.world.entities.find((x) => x.id === g.combatTarget); return { mode: g.mode, panel: g.ui.currentPanel, fleet: g.world.fleet.length, y: !!e?.yielded, runs: !!e?.fleeing, pressed: e?.pressed | 0, d: e && Math.hypot(e.x - g.body.x, e.z - g.body.z) | 0, b: e && Math.atan2(e.x - g.body.x, e.z - g.body.z), h: g.body.heading, word: document.getElementById('battle-reload')?.innerText, toast: [...document.querySelectorAll('.toast')].map((q) => q.innerText).join(' | ') }; });
    const k = [s.mode, s.panel, s.y, s.runs, s.fleet, s.word, s.toast].join(' / '); if (k !== last) { last = k; console.log(((Date.now() - t0) / 1000) | 0, k, 'd', s.d, 'pressed', s.pressed); if (s.y && !globalThis.seen) { globalThis.seen = 1; await shot('strikes'); } }
    if (s.fleet) { await shot('taken'); console.log('TAKEN'); break; } if (s.mode !== 'battle') { console.log('LEFT', s.mode); break; }
    const e = wrap(s.b - s.h); if (Math.abs(e) > 0.09) await hold(e > 0 ? 'KeyD' : 'KeyA', Math.min(800, Math.abs(e) * 700)); else await wait(250); if (s.y && s.d < 40) await p.keyboard.press('KeyE');
  }
  await wait(5000); await shot('after'); console.log('END', await run(() => JSON.stringify({ mode: g.mode, panel: g.ui.currentPanel, inBattle: g.world.flags.inBattle, crew: g.world.ship.crew })));
};
