# QA and verification

## Commands

```bash
npm test                 # Vitest: 118 test files; the run prints the current count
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

Recorded on commit `acf8dc6`, 27 December 2026 (`RELEASE.md`):

| Check | Result |
| --- | --- |
| `npm test` | passed, 1,002 tests as recorded then; tests have been added since, so run it for the current count |
| `npm run build` | passed |
| `scripts/e2e.mjs` | passed, 68 checks |
| `scripts/smoke.mjs` | passed, 25 checks |
| `scripts/gauntlet-check.mjs` | passed, 31 checks |
| `scripts/release-check.mjs` | passed |

These are run by hand. The hosted workflow (`.github/workflows/pages.yml`) runs
`npm test` and `npm run build` only, then publishes the preview at
<https://play.ageofgold.org/>.

`smoke.mjs` and `e2e.mjs` write their screenshots to `/tmp/opencode/ga-shots`
unless `SHOT_DIR` is set. `gauntlet-shots.mjs` and `character-shots.mjs` write to
`docs/screenshots/`. The pictures there are of different ages: `rc3-*.jpg` show
release candidate 3; the unprefixed ones (`sail.png`, `port.png`, `market.png` and
so on) are from November 2026, and the `look-pass-*` and `gauntlet-*` sets from 19
and 20 December. All but the `rc3` set predate the rebuild of the townsfolk.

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
* Saves: v1→v6 migrations, IndexedDB/localStorage fallback, export/import.
* Browser: boot, all modes, UI panels, no page errors, screenshots.
* WebGPU compute: WGSL compilation, dispatch, readback, GPU FFT vs CPU parity.
* Cross-browser: Chromium WebGL2, Chromium WebGPU, Firefox, WebKit.
* Performance: on a real AMD RX 590 at 1080p the fixed benchmark scenes pass
  fps ≥ 58 and p95 ≤ 19 ms on WebGPU and WebGL2
  (`docs/qa/gauntlet-gpu-*-1080p.json`, 20 December 2026). That is not every
  town: Puerto Cabello falls to 54–57 fps at dusk (`RELEASE.md`).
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

* 60 fps at 1080p high in every town on the RX 590: one of the 54 settlements
  still falls short (`RELEASE.md`).
* 20-hour scripted campaign: attempted in November, did not finish.
* Real Safari, and WebGPU in Firefox or WebKit. Playwright's Firefox and
  WebKit boot, sail and dock without errors on WebGL2; WebKit on Linux draws only a
  frame or two a second, which says nothing certain about Safari on a Mac.
  `scripts/browsers.mjs` prints the versions it ran; no report is committed.
* Integrated graphics.
* A real phone or tablet. Touch has been played on an emulated phone (Chromium,
  800x360) with emulated fingers: the thumbs' reach, heat, frame rate and Safari on iOS
  are unknown.
* A real gamepad. Every pad check feeds the game a made-up one: a real pad's
  own numbering, dead zones, rumble and disconnects are unknown.
* A real Windows machine, a Snap or Flatpak store, and a desktop other than GNOME.
* Audio output is exercised (no exceptions) but not listened to in CI.

`docs/COMPLETION.md` lists the feature-by-feature status with these gaps called
out explicitly.

## The release build

* `scripts/shader-check.mjs` opens every mode and room at each graphics level on a real
  GPU and fails if WebGPU refuses a shader. Nothing else notices: the frame rate stays
  healthy and the engine draws with an older shader.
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

## Touch and gamepad

* `node scripts/touch-shots.mjs <dir> 800x360` (and `360x800`) opens every screen and
  place on an emulated phone, photographs it, and fails on a button that is cut off, too
  small or covered.
* `scripts/first-voyage-touch.mjs` and `scripts/first-voyage-pad.mjs` play the first
  voyage by touch alone and by gamepad alone, through `scripts/play.mjs` (`PHONE=800x360`
  makes it a phone). Two fingers at once are sent as pointer events, because the browser's
  tools cannot lift one of two; everything else is a real tap.
* `node scripts/pad-check.mjs` changes a button, opens and leaves every page and place,
  and pulls the pad out.

## Desktop packages

`scripts/desktop-check.sh x11|wayland <program>` checks a build away from the desk of
whoever is at the machine; [packaging/README.md](../packaging/README.md) says how. The
workflow `.github/workflows/packages.yml` runs it on the installed .deb and on the
unpacked Windows build.

## Firefox and WebKit

```
PLAYWRIGHT_BROWSERS_PATH=/tmp/ga-pw npx playwright-core install firefox webkit
PLAYWRIGHT_BROWSERS_PATH=/tmp/ga-pw node scripts/browsers.mjs
```
