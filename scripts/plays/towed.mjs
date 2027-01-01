// Wrecked beside a deserted town: towed on to one with a shipwright and a tavern, and told the truth about it.
export default async ({ p, shot, wait }) => {
  const run = (f, a) => p.evaluate(f, a);
  await run(async () => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ era: '1680', nation: 'Spain' }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); await G.sailTo('nombre_de_dios'); g.world.player.gold = 1300; }); await wait(2000);
  console.log('off', await run(() => g.world.nearestPort(g.body.x, g.body.z).port.name)); await run(() => { g.world.fleet = []; g.world.ship.hull = 0; g.onPlayerShipLost('battle'); });
  let toast = ''; for (let i = 0; i < 80 && !/shipwright at/i.test(toast); i++) { await wait(500); if (await run(() => g._choose || !g.ui.dialogueEl.classList.contains('hidden'))) await p.locator('[data-action="dialogue-choice"]').first().click({ timeout: 800 }).catch(() => {}); toast = await run(() => document.body.innerText.match(/A third of your purse[^\n]*/)?.[0] || ''); }
  console.log('TOAST', toast); await wait(2500); await shot('towed');
  const s = await run(() => ({ port: g.world.flags.atPort, mode: g.mode, points: Object.keys(g.portVisual?.layout?.points || {}).join() })); console.log(JSON.stringify(s)); console.log(s.port !== 'nombre_de_dios' && /shipwright/.test(s.points) && /tavern/.test(s.points) && toast ? 'PASS' : 'FAIL');
};
