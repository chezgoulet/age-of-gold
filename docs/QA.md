# QA and verification

## Commands

```bash
npm test                 # Vitest: 1,005 tests, simulation/content/saves/replay/playstyles
npm run build            # production bundle (Vite/Rolldown)
npm run dev              # dev server
GAME_URL=http://localhost:5173/ node scripts/smoke.mjs
GAME_URL=http://localhost:5173/ node scripts/e2e.mjs
```

`scripts/smoke.mjs` boots Chromium (SwiftShader WebGL2), starts a career, sails,
docks, opens market/tavern/shipwright/governor, trades, saves/loads, enters a
duel, dance, naval battle, boarding duel, stealth, land battle, treasure and
retirement, then checks for page errors.

`scripts/e2e.mjs` goes further: it completes every mode (digging the treasure,
solving the glyph door and beating the guardian, freeing the prisoner, winning
the land battle and capturing the port, taking a prize, defeating a nemesis and
rescuing family), checks all six eras, explores one port of each architectural
style, learns a skill, hires crew/specialists, accepts a governor mission, saves
and loads, retires and creates an heir. It asserts loot, fame, ownership and
state transitions rather than just "mode entered".

## Last recorded results

```
$ npx vitest run
Test Files  5 passed (5)
     Tests  56 passed (56)

$ node scripts/smoke.mjs
PASS — 0 failure(s); 1 console error(s)
  (the one console error is the expected WebGPU → WebGL2 fallback message)

$ node scripts/e2e.mjs
PASS — 0 failure(s)
```

Screenshots from the last run are in `docs/screenshots/` (sail, port, market,
governor, duel, dance, battle, stealth, land, treasure, retirement, final).

## What is covered

* Content minimums (ports, villages, missions, havens, ships, daughters,
  nemeses, legends, cities, treasures, fragment chains, quest templates, skill
  nodes, items, goods, codex, eras).
* World tick: clock, weather, AI spawning, port markets, politics, captures,
  special ships, serialization round-trip.
* Economy: prices, buy/sell, capacity, warehouses, trade routes.
* Crew: food, spoilage (cooper), wages, morale, hiring, specialists.
* Combat: shot types, hull/sail/crew damage, boarding, prizes, repairs.
* Duelling: hits, blocks, parries, feints, pistols, dodge, kick, crate, win/loss.
* Dance: timing grades, dialogue affection, gifts, success, romance state.
* Stealth: detection, takedown, prison rescue, escape.
* Land battle: orders, morale, bombardment, victory, port capture.
* Treasure: digging, claiming, three-fragment city reveal, city puzzle/guardian.
* Quests: 40 live contracts, accept/complete rewards, dynamic governor missions.
* Progression: skills, derived stats, fame/points, aging, retirement, hall of
  fame, heir/dynasty, four-family-rescue epilogue.
* Saves: v1→v4 migrations, IndexedDB/localStorage fallback, export/import.
* Browser: boot, all modes, UI panels, no page errors, screenshots.
* WebGPU compute: WGSL compilation, dispatch, readback, GPU FFT vs CPU parity.
* Cross-browser: Chromium WebGL2, Chromium WebGPU, Firefox, WebKit.
* Performance/soak: real AMD RX 590 1080p high preset runs locked 60 fps with
  p99 16.9 ms; a 432-game-hour compressed soak showed stable heap.
* Port/boarding transitions: sync 33.4 ms and 0.9 ms respectively (no >50 ms
  hitches).
* WebGPU volumetric god-rays: active with 60 fps (`docs/qa/volumetric.json`).
* 10-hour soak: passed in November, 0 errors, heap +29.5 MB (`docs/qa/LONG_RUNS.md`);
  not repeated on later builds.
* Playstyles: whole simulated careers, two seeds per style and difficulty; see the
  playstyles row in `COMPLETION.md` for results and limits.
* Endings: revenge, family, romance, retirement and failure epilogues.
* Long-run harnesses: `soak-10h.mjs` and `campaign-20h.mjs` are runnable for
  literal 10/20-hour QA; short validation reports are in `docs/qa/`.

## Not yet verified here

* 60 FPS on mid-range hardware: the CI environment has no GPU and uses
  SwiftShader (software), reporting 16–25 FPS. Quality scaling exists but the
  hardware target is unmeasured.
* 20-hour scripted campaign: attempted in November, did not finish.
* Real WebGPU adapter (the test machine has none; the engine falls back to
  WebGL2 as designed).
* Real Safari, and WebGPU in Firefox or WebKit. Playwright's Firefox 153 and WebKit
  26.5 boot, sail and dock without errors on WebGL2; WebKit here draws at about 1 fps.
* Integrated graphics.
* Audio output is exercised (no exceptions) but not listened to in CI.

`docs/COMPLETION.md` lists the feature-by-feature status with these gaps called
out explicitly.

## The release build

* `scripts/release-check.mjs` serves `dist` from a sub-path with the outside world
  blocked: missing files, download size, console, licences, no graphics, no storage,
  damaged and old saves.
* `scripts/plays/soak.mjs` (through `scripts/play.mjs`) plays every kind of scene in
  turn and counts what is alive. `MIN` sets the minutes, `PLAN` the scenes. A town stays
  in memory until the next load or far passage, so compare like points only.
* `scripts/plays/webgl2-weather.mjs` photographs fair, rain and storm by day and night;
  run it with and without `NOGPU=1`.

* `scripts/e2e.mjs` needs the dev server, not a build: it imports source modules. On
  software drawing its timed checks (the parry, the ball, the crew, the conversation
  camera) can fail for slowness alone; `REAL_GPU=1` with `CHROME_PATH` runs it on a card.

## Firefox and WebKit

```
PLAYWRIGHT_BROWSERS_PATH=/tmp/ga-pw npx playwright-core install firefox webkit
PLAYWRIGHT_BROWSERS_PATH=/tmp/ga-pw node scripts/browsers.mjs
```
