// Esc in a ruin and on a treasure beach pauses; the way back to the ship is a button.
export default async ({ p, shot, wait }) => {
  const run = (f, a) => p.evaluate(f, a), at = () => run(() => `${g.mode}/${g.ui.currentPanel}/${!!g.crossing}`);
  await run(async () => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ era: '1680', nation: 'England' }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); await G.sailTo('port_royale'); g.world.entities = []; }); await wait(1500);
  for (const [what, start] of [['city', () => { const id = Object.keys(g.world.cityState)[0]; g.world.cityState[id].discovered = true; g.startCity(id); }], ['treasure', () => { const id = Object.keys(g.world.treasureState)[0]; g.startTreasure(id); }]]) {
    await run(start); for (let i = 0; i < 60 && !(await at()).startsWith(`${what}/null/false`) && !(await at()).startsWith(`${what}/undefined/false`); i++) await wait(500);
    console.log(what, 'in', await at()); await wait(1500); await p.keyboard.press('Escape'); await wait(700); console.log(what, 'esc', await at()); await shot(`${what}-paused`);
    await p.keyboard.press('Escape'); await wait(700); console.log(what, 'esc again', await at()); await p.keyboard.press('Escape'); await wait(700); await p.locator('[data-action="back-aboard"]').click(); await wait(9000); console.log(what, 'aboard', await at()); await run(() => g.ui.hideDialogue()); await wait(800);
  }
};
