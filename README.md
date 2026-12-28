# Age of Gold — A Pirate's Tale

A browser-native, open-world pirate simulation and spiritual successor to *Sid Meier's Pirates!* (2004), built with **Babylon.js** (WebGPU with WebGL2 fallback). The world, towns, weapons, UI and music are built at runtime from data files, around prebuilt CC0 and original meshes, textures and sound recordings: MakeHuman townsfolk, Poly Haven hulls and materials, and Quaternius animations and props (see [CREDITS.md](CREDITS.md)).

**[Play the preview in your browser: play.ageofgold.org](https://play.ageofgold.org/)**

![A brigantine under English colours, sails furled, standing in towards a small red-roofed town on a sandy bay below forested hills](docs/screenshots/rc3-coast.jpg)

![The same ship seen from astern on open water, with another vessel under full sail on the horizon and a wooded island to the right](docs/screenshots/rc3-sea.jpg)

## Status

This is a preview: the latest tag is `v1.0.0-rc.4`, and 1.0 has not been released.
The title screen and `package.json` already read 1.0.0, the version being prepared.
What still stands between the two, including a first hour played by a stranger, a
real phone, gamepad and Windows machine, and 60 fps in every town, is listed in
[docs/RELEASE.md](docs/RELEASE.md).

<https://play.ageofgold.org/> is rebuilt from `main` on every push, so it can be
ahead of the tag. The workflow (`.github/workflows/pages.yml`) runs the unit tests
and the production build only; the browser suites below are run by hand.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
```

Production:

```bash
npm run build
npm run preview
```

On the desktop (Linux and Windows), in a window of its own and without the network:

```bash
npm run desktop          # the built game in its shell
npm run package:linux    # .deb and AppImage, into release/
npm run package:win      # Windows installer and portable zip
npm run package:flatpak  # and package:snap, after package:linux
```

What each needs, how to check one, and what is known about them is in
[packaging/README.md](packaging/README.md). No package has been released yet.

Tests:

```bash
npm test             # unit tests (simulation, content, saves, replay, playstyles, weapons, towns, assets)
npm run smoke        # headless Chromium: boot + every mode + save/load
node scripts/e2e.mjs # deep playthrough: 68 checks across every system
node scripts/pad-check.mjs                    # a made-up gamepad through every place
node scripts/touch-shots.mjs shots 800x360    # every screen on a phone: clipped, small or covered buttons
scripts/desktop-check.sh x11 <program>        # a desktop build: starts, sails, saves, offline
```

The smoke/e2e scripts need a running dev server. Set `GAME_URL` if it is not
`http://localhost:5173/`, and `CHROME_PATH` if Playwright's Chromium lives
elsewhere. Screenshots are written to `/tmp/opencode/ga-shots`.

## What is in the box

**Rendering.** A real WebGPU compute ocean — WGSL evolves the Phillips spectrum and performs the 2D inverse FFT on the GPU, with CPU FFT fallback when WebGPU is absent (or when a software adapter's readback is too slow). All surfaces use Babylon PBRMaterial with an image-based lighting cube; tone-mapped ACES, shadows, glow, storm/rain/lightning and procedural clouds.

**World.** Lush procedural islands with rolling hills, beaches, harbour quays, palms, broadleaf trees, ferns, rocks, fauna on land/sea/air and dynamic open-sea escorts. 54 named Caribbean settlements (41 ports, 6 native villages, 4 Jesuit
missions, 3 pirate havens) across the Spanish Main, Yucatán, Florida, the Gulf and
Bermuda. All are explorable on foot in seamless 3D with nation-specific
architecture, NPCs, interactive buildings and night lighting. Day/night, trade
winds, storms, rain, lightning and a 64² FFT ocean with buoyancy, foam, caustics
and shoreline surf.

**Ships.** 34 sailable classes from War Canoe to First Rate, each with masts,
sails, guns, crew, cargo, speed and handling. Rigid-body sailing with point of
sail, wind strength, inertia, rudder response, heel, pitch and genuine buoyancy
sampling the same FFT height field as the visuals.

**Combat.** Manual sail management, round/chain/grape shot, reload times,
broadside arcs, projectile tracers, fleet support, prizes, sinking, boarding
transitions and a For Honor-style directional duel (five stances, feints,
parries, stamina, pistols, kicks, crates, taunts) fought on the deck in 3D.

**On foot.** A third-person orbit camera (with collision) and a first-person view toggle, a rigged captain in period dress, first-person arms cut from the captain's own body, drawable swords and firearms, collision against buildings/water, and weapon shops in every shipwright's armoury. Population, dress, stalls, lights, banners, patrols and barricades in every town are driven by `sim/towns.js` from live wealth, defence, owner, war, unrest and haven state.

**Armoury.** 13 period weapons across cutlass, rapier, smallsword, broadsword, boarding axe and swept-hilt sword families plus flintlock, matchlock, duelling and brace pistols, blunderbuss, musket and carbine; bought at port armourers or discovered in boarding/treasure/lost-city rewards, equipped in sword/firearm slots, persisted in saves and applied to duels and derived stats.

**Ports.** Governor's house with dynamically generated missions and a
governor's daughter, tavern with crew/specialists/legends/gossip, market with
buy/sell supply and demand, warehouse investment, shipwright (repair, upgrades,
ships, prizes), church, prison and a real dock.

**Living simulation.** Four empires declare war and make peace, capture ports
and shift wealth/defence. Immigrant ships, troop transports, pirate raiders,
new governors and war dispatches physically cross the map and can be
intercepted. Utility AI captains trade, patrol, raid, hunt and flee. Economy
2.0 reacts to blockades, wars and player trades; AI captains run player-owned
trade routes.

**Modes.** Naval combat, boarding and deck duels, land battles (real-time squad
commands, siege guns, morale), stealth (vision cones, line of sight, sound,
disguises, takedowns, prison rescues), dancing and courtship (rhythm + dialogue
+ gifts + proposals), treasure maps and digging, lost cities (navigation, traps,
glyph puzzles, guardians), family rescue, trading/smuggling, crew and fleet
management.

**Progression.** Fame 0–126 wired to every deed, five 10-node skill trees,
specialist crew with mechanical effects, 20 governors' daughters with
personalities and preferences, 4 nemesis captains, 14 legendary pirates,
retirement hall of fame, and a dynasty system that passes fame, gold and skills
to an heir.

**Performance.** Benchmarked on an AMD Radeon RX 590 at 1920×1080 on 20 December 2026, every measured sea, town and first-person sample passed fps ≥ 58 and p95 ≤ 19 ms on both WebGPU and WebGL2 (one machine, after warmup; see [GAUNTLET-REPORT.md](GAUNTLET-REPORT.md)). It is not 60 everywhere: a later sweep of all 54 settlements found Puerto Cabello falling to 54–57 fps at dusk ([docs/RELEASE.md](docs/RELEASE.md)). Content caps (crowd, guards, fauna, flora) scale across low/medium/high. Headless SwiftShader is a software rasterizer, used for correctness only: 0.46–1.43 painted fps by preset, with a 0.67 ms simulation step.

**Technical.** WebGPU compute + WebGL2 fallback, PBR/IBL materials with runtime port GI probes, full battle replay theatre with save persistence, mid-duel/boarding/storm saves, IndexedDB saves with localStorage fallback and versioned
migrations, deterministic seeded RNG, externalised English/Spanish/French
strings, remappable keyboard and gamepad controls, touch controls, colourblind palettes, subtitles,
reduced motion, difficulty settings, quality scaling, photo mode, codex and
tutorial overlays.

## Controls

| Action | Keys |
| --- | --- |
| Sail / walk | `W` `A` `S` `D` or arrows |
| More / less sail (at sea) | `R` / `F` |
| On foot: first-person / third-person | `V` |
| On foot: draw/holster sword | `Q` |
| On foot: strike (Space) / shoot firearm (F) / reload (R) | `Space` · `F` · `R` |
| Interact / dock / board / armoury | `E` |
| Fire broadside | `Space` |
| Shot type | `1` round · `2` chain · `3` grape |
| Chart / log / pause | `M` / `L` / `Esc` |
| Radial menu | `G` |
| Duel | `I` `J` `K` `U` `O` strike · `H` parry · `N` feint · `B` kick · `V` dodge · `P` pistol |
| Dance | arrow keys / `WASD` in time |
| Stealth | `Ctrl` crouch, `E` takedown/free prisoner |
| Land battle | `1`–`4` squad, click to send it, `F` follow, `Q` charge, `C` hold, `E` bombard, `Space` strike |
| Photo mode | `F2` |
| Battle theatre | Pause menu / radial → Battle Theatre |

**Gamepad.** Everything can be done with one: sailing, fighting, dancing, landings,
stealth, digging and every page. The left stick moves and the right looks round; in
menus the cross chooses, `A` presses, `B` goes back, the bumpers turn the leaves of a
book and the right stick scrolls. The signs on screen follow the pad in use (Xbox or
PlayStation). Pulling it out pauses the game.

**Touch.** On a phone or a tablet, turned sideways: a stick wherever the left thumb comes
down, drag on the open view to look round, and buttons on the right that change with the
place. Tap a prompt to do what it says, and a company or the ground to command a landing.
The game pauses when you leave the page.

Every key and every gamepad button can be changed under Settings → View all controls,
which also lists what does what in each place.

## Project layout

```
src/
  core/      rng, events, ECS, input, settings, saves, audio, i18n
  sim/       world, economy, politics, AI, crew, combat, duel, dance,
             stealth, land battle, treasure, quests, player
  render/    Babylon engine, FFT ocean, sky/weather, ships, ports, characters
  game/      orchestration, modes, set-piece scenes
  ui/        HUD, panels, dialogue, map, logbook, dance/duel HUDs
  data/      ports, ships, items/goods, skills, eras, nemeses, daughters,
             treasure, quests, codex (all JSON)
tests/       vitest suites
scripts/     headless smoke and deep playthrough QA, packaging
electron/    the desktop shell
packaging/   Linux and Windows packages: manifests, icons, shop pages
docs/        architecture, modding, audio, QA, release and completion reports,
             screenshots
```

## Documentation

* [`docs/RELEASE.md`](docs/RELEASE.md) — the road to 1.0: what is done, and what is still open.
* [`docs/PLAYTEST.md`](docs/PLAYTEST.md) — how to run a first-hour session with somebody new.
* [`packaging/README.md`](packaging/README.md) — building and checking the desktop packages.
* [`docs/NOTES-1.0.md`](docs/NOTES-1.0.md) — draft release notes: what you can do, what it needs, known limits.
* [`GOAL.md`](GOAL.md) — the original brief. It states aims, not current status.
* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — engine, simulation, ocean, save format.
* [`docs/MODDING.md`](docs/MODDING.md) — data schemas, runtime registry, events, save migrations.
* [`docs/COMPLETION.md`](docs/COMPLETION.md) — requirement-by-requirement status against GOAL.md, with evidence and known gaps.
* [`docs/QA.md`](docs/QA.md) — how the game is tested and what the test output means.
* [`docs/qa/LONG_RUNS.md`](docs/qa/LONG_RUNS.md) — the November 2026 ten-hour soak and twenty-hour campaign.
* [`docs/AUDIO.md`](docs/AUDIO.md) — recordings, score, soundscape and how to change them.
* [`docs/AUDIO_DECISION.md`](docs/AUDIO_DECISION.md) — why there is no recorded orchestra or voice acting.
* [`GAUNTLET-REPORT.md`](GAUNTLET-REPORT.md) — historical report of the December 2026 graphical/immersion pass: changes, verification commands, 1080p screenshots and gaps.
* [`docs/LOOK-PASS.md`](docs/LOOK-PASS.md) — historical report of the earlier lighting and materials pass, with before/after pairs.
* [`CREDITS.md`](CREDITS.md) — third-party asset sources and licences; sound recordings are in [`public/audio/CREDITS.md`](public/audio/CREDITS.md).

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Chez Goulet LLC (chezgoulet.org).

## Credits

Design, code and procedural content by the Age of Gold team. Inspired by
*Sid Meier's Pirates!* (MicroProse, 1987; Firaxis, 2004). Built with
[Babylon.js](https://www.babylonjs.com/). The townsfolk are built on
MakeHuman / MPFB2 bodies; ship hulls, rocks, street props and ground, wall and
timber materials come from Poly Haven; animations and further props and plants are
by Quaternius; all of these are CC0. How people walk and stand was captured from life:
[The 100STYLE Dataset](https://zenodo.org/records/8127870) by Ian Mason, CC BY 4.0, adapted. The sound effects are cut from CC0 recordings
([public/audio/CREDITS.md](public/audio/CREDITS.md)). See [CREDITS.md](CREDITS.md)
for the complete source and licence list. The animals, weapons, buildings, effects
and the score's arrangements are our own work.

*The Marquis de Montalban remains entirely fictional, and entirely guilty.*
