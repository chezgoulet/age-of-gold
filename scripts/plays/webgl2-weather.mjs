// The older renderer in fair weather, rain and a full storm, at sea and in town, by day and by night: pictures, and frames counted.
export default async ({ p, shot, wait, hold }) => {
  await wait(1500); const run = (f, a) => p.evaluate(f, a);
  await run(async () => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ era: '1680', nation: 'England' }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); await G.sailTo('port_royale'); g.world.time.hour = 13; }); await wait(3000);
  console.log('engine', await run(() => g.scene.getEngine().name + ' ' + g.scene.getEngine().getClassName?.()));
  const sky = (o) => run((o) => { clearInterval(window.__sky); window.__sky = setInterval(() => { Object.assign(g.world.weather, o); if (g.mode === 'sail') for (const e of g.world.entities) if (e.nation === 'Pirate' || e.kind === 'nemesis') e.alive = false; }, 50); }, o), fps = () => run(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t > 5000 ? r(+(n / 5).toFixed(1)) : requestAnimationFrame(f); }; f(); }));
  for (const at of ['sea', 'town']) {
    if (at === 'town') { await run(() => window.__GAME__.dock()); await wait(6000); await run(() => { g.ui.hideDialogue(); }); }
    for (const [when, hour] of [['day', 13], ['night', 23]]) for (const [n, o] of [['fair', { rain: 0, storm: 0 }], ['rain', { rain: 0.6, storm: 0.5 }], ['storm', { rain: 1, storm: 1 }]]) {
      await sky(o); await run((h) => { g.world.time.hour = h; }, hour); await wait(n === 'storm' && at === 'sea' ? 30000 : 9000); const f = await fps(); await run((h) => { g.world.time.hour = h; }, hour); await wait(1500);
      console.log(at, when, n, 'fps', f, JSON.stringify(await run(() => ({ mode: g.mode, quality: g.renderer.quality, hour: +g.world.time.hour.toFixed(1), rain: g.world.weather.rain, storm: g.world.weather.storm, hull: g.world.ship.hull | 0 })))); await shot(`${at}_${when}_${n}`);
    }
  }
};
