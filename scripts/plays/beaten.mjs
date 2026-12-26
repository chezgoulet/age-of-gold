// Thrown off a pirate's deck: she makes off, and does not come back at once.
export default async ({ p, shot, wait }) => {
  const run = (f, a) => p.evaluate(f, a);
  await run(async () => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ era: '1680', nation: 'England' }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); await G.sailTo('port_royale'); g.world.entities = []; g.world.player.gold = 2000; const id = await G.spawnEnemy('pirate'), e = g.world.entities.find((x) => x.id === id); window.foe = e; e.x = g.body.x + 20; e.z = g.body.z + 40; g.enterBattle(e); }); await wait(2500);
  await run(() => { g.boardContext = { enemy: foe, fight: null, crew0: g.world.ship.crew }; g.finishBoarding({ outcome: 'lose' }); }); await wait(600); await shot('beaten');
  let fights = 0; for (let t = 0; t < 90; t += 3) { await wait(3000); const s = await run(() => ({ mode: g.mode, d: Math.hypot(foe.x - g.body.x, foe.z - g.body.z) | 0, ai: foe.ai?.mode, target: g.combatTarget === foe.id && g.mode === 'battle' })); if (s.target) fights++; if (t % 15 === 0) console.log(t, JSON.stringify(s)); }
  console.log(fights ? `CAME BACK ${fights}` : 'LEFT US ALONE'); await shot('after');
};
