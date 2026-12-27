// Frames a second at 1920x1080, high: at sea, on the quay by day and at dusk, and turning round. Run with ALONE=1.  PORTS=a,b ERA=1630
export default async ({ p, shot, wait }) => {
  await p.setViewportSize({ width: 1920, height: 1080 }); const run = (f, a) => p.evaluate(f, a);
  await run(async (ERA) => { const G = window.__GAME__; window.g = G.game || window.__GAME_INSTANCE__; await G.newGame({ nation: 'England', era: ERA, seed: 77 }); g.ui.hideDialogue(); g._introChoices = false; g._choose = null; g.lessons.begin(false); g.qualityController.update = () => 'high'; g.renderer.setQuality('high');
    window.count = async (turn) => { const T = [], sc = g.renderer.scene; let l = performance.now(); const t0 = l, o = sc.onAfterRenderObservable.add(() => { const n = performance.now(); T.push(n - l); l = n; if (turn) g.cameraYaw = (g.cameraYaw || 0) + 0.02; }); await new Promise((r) => setTimeout(r, 6000)); o.remove(); const s = [...T].sort((a, b) => a - b); return `${(T.length * 1000 / (performance.now() - t0)).toFixed(1)} fps, slowest twentieth ${s[(s.length * 0.95) | 0].toFixed(1)} ms, ${g.renderer.backend} ${g.renderer.quality}`; }; }, process.env.ERA || '1680');
  await run(() => window.__GAME__.sailTo('port_royale')); await wait(5000); console.log('sea', await run(() => count()));
  for (const port of (process.env.PORTS || 'port_royale,st_kitts,havana,caracas').split(',')) {
    await run(async (id) => { await window.__GAME__.sailTo(id); g.world.time.hour = 10; g.world.weather.storm = 0; g.world.weather.rain = 0; g.enterPort(id); for (let i = 0; i < 100 && !g.portVisual?.peopleReady; i++) await new Promise((r) => setTimeout(r, 200)); g.ui.hideDialogue(); }, port); await wait(5000);
    console.log(port, 'day', await run(() => count())); console.log(port, 'turning', await run(() => count(true))); await run(() => { g.world.time.hour = 19.5; }); await wait(4000); console.log(port, 'dusk', await run(() => count())); await shot(port);
  }
};
