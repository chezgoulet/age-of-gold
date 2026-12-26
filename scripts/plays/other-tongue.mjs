// A tour of every screen in another language, listing the English that is left.  LOCALE=es|fr, on the dev server.
export default async ({ p, shot, wait }) => {
  const l = process.env.LOCALE || 'es', run = (f, a) => p.evaluate(f, a), esc = async () => { await run(() => { g.closePanel(); g.ui.hideDialogue(); }); await wait(250); };
  await run(async (l) => { const m = await import('/src/core/i18n.js'); window.tongue = m; await m.setLocale(l); const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; }, l); await wait(1200); await shot('title');
  await run(async () => { await window.__GAME__.newGame({ era: '1680', nation: 'England' }); }); await wait(2500); await shot('opening'); await run(() => { g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.world.player.gold = 9000; g.world.player.fame = 60; }); await wait(1500); await shot('sea');
  const see = async (name, f) => { try { await run(f); await wait(500); await shot(name); } catch (e) { console.log('FAILED', name, e.message.split('\n')[0]); } await esc(); };
  for (const s of ['openPause', 'openMap', 'openCodex', 'openSettings', 'openControls', 'openSaveMenu', 'openLoadMenu', 'openFleet', 'openRoutes']) await see(s, `g.${s}()`);
  const tabs = ['journal', 'family', 'quests', 'crowns', 'trails', 'crew', 'skills', 'hold', 'relations', 'tales', 'legacy', 'lessons']; for (const t of tabs) await see(`log-${t}`, `g.openLog(); g.onUIAction('log-tab', '${t}')`);
  for (const port of ['port_royale', 'havana', 'tortuga', 'curacao']) {
    await run(async (id) => { await window.__GAME__.sailTo(id); await window.__GAME__.dock(); }, port); await wait(6000); await run(() => g.ui.hideDialogue()); await wait(800); await shot(`${port}-quay`);
    for (const s of ['openTavern', 'openMarket', 'openShipyard', 'openGovernor', 'openChurch', 'openPrison']) await see(`${port}-${s}`, `g.${s}(g.world.flags.atPort)`);
    await run(() => { for (let i = 0; i < 60; i++) g.world.advance(60); }); await wait(500);
  }
  const left = await run(() => ({ missed: tongue.missed().filter((t) => /(?:^|\s)[a-z]{2,}/.test(t)), half: tongue.half() })); console.log('LEFT', left.missed.length, left.half.length); for (const t of left.missed) console.log('MISSED', t.slice(0, 220)); for (const t of left.half) console.log('HALF', t.slice(0, 160));
};
