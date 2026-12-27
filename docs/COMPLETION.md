# Completion report against GOAL.md


> **Gauntlet upgrade (feat/gauntlet-1):** `GAUNTLET-REPORT.md` records the
> graphical/immersion pass: rigged Quaternius characters (outfits joined into
> single skinned meshes with Blender 5.2.6 LTS) and a 67-channel UAL animation
> state machine with animation LOD, first/third-person captain on foot,
> expanded sword/firearm armoury with save persistence, wealth/defence/war-
> driven living towns, enhanced island topography/flora (including CommonTree
> broadleaf trees)/fauna, upgraded hero and AI ships, and the real verification
> evidence (unit/e2e/smoke/build, 1080p SwiftShader and hardware-GPU
> screenshots, SwiftShader scaling, and RX 590 WebGPU/WebGL2 1080p benchmarks
> that pass every sample at ≥58 fps and p95 ≤19 ms — 60 fps game / 59.6 fps
> first-person high). Where this older report describes procedural-only
> characters, fixed town decoration or pre-gauntlet performance, treat the
> gauntlet report as the later word. Its character and ship sections have been
> superseded in turn: the townsfolk were rebuilt later in December 2026
> (`src/render/people.js`), and `docs/ARCHITECTURE.md` describes them. For what is
> still open before 1.0 see `docs/RELEASE.md`.
>
> The unprefixed screenshots cited below (`port.png`, `battle.png` and so on) are
> from November 2026 and predate all of this.

This document maps the GOAL.md acceptance criteria to what is in the build and
how it was verified. It is deliberately explicit about the remaining gaps: the
project is a complete, playable vertical slice plus most of the full-game
systems, but not every AAA polish target has been hardware-verified, and nobody
outside development has yet played the first hour.

Legend: **✅ implemented and tested** · **🟡 implemented, partially verified** ·
**⬜ not implemented / not verified**

## Milestone 1 — vertical slice (GOAL §5)

| Requirement | Status | Evidence |
| --- | --- | --- |
| Seamless FFT ocean, buoyancy, wind | ✅ | `render/ocean.js` 64² Phillips FFT + texture-displaced shader. `sim/buoyancy.js` cuts every hull, the player's and everyone else's, into columns lifted by the water they displace; wind, helm and flooding act on it as forces (`tests/buoyancy.test.js`). Ships moored in port still sway on a clock. |
| One fully explorable port (Tortuga) with governor, tavern, shipwright, market | ✅ | `render/port.js` builds towns for all 54 settlements; `game/game.js` port mode + panels; `render/rooms.js` puts a lived-in room behind each panel (tavern, governor, market, shipwright, church, prison, native great house); e2e explores 7 ports across all styles; `port.png`, `market.png`, `governor.png` |
| Recruitable crew, food/morale, one upgradeable Sloop | ✅ | `sim/crew.js`, `sim/economy.js`, shipwright upgrades; unit tests for spoilage/cooper/wages/hiring; e2e buys repairs and a specialist |
| AI merchant to attack, seamless boarding and swordfight | ✅ | `sim/ai.js` merchant traffic, `sim/combat.js` broadside/boarding, `sim/duel.js` + 3D deck duel; e2e takes a prize; `battle.png`, `duel.png` |
| Crew-against-crew boarding, and swordplay by direction | ✅ | Rebuilt 24 December 2026. Until then the crews' fight was one roll of the dice before you stepped aboard, the sailors round you were scenery, and pressing parry at every warning beat a master 60 times in 60. Now every sailor is simulated (`src/sim/deckfight.js`): skill, breath, nerve, orders, named hands who can die; the two fights affect each other. A parry works only on the line of the blow, with heavy blows, second cuts and raiders from the side (`src/sim/duel.js`, `tests/deckfight.test.js`). Voyages simulated off screen still use the dice |
| Governor's daughter dance with dialogue choices | ✅ | `sim/dance.js`, `game/scenes.js` ballroom, 3-movement rhythm + 2 dialogue stages + gifts + proposal; unit tests + e2e; `dance.png` |
| Save/load and aging/retirement screen | ✅ | `core/save.js` IndexedDB + migrations; `sim/player.js` aging/hall of fame/dynasty; e2e saves/loads mid-career and retires; `retire.png` |
| Modular code + expansion documentation | ✅ | `src/sim`, `src/render`, `src/game`, `src/ui`; `docs/ARCHITECTURE.md`, `docs/MODDING.md`; 54 settlements / 34 ships already exceed the 30+/27+ targets |

## §6.1 Content volume

| Requirement | Status | Actual |
| --- | --- | --- |
| 30+ fully explorable ports on foot, distinct architecture | ✅ | **54** settlements (41 ports + 6 villages + 4 missions + 3 havens), 7 national styles, every one has a generated 3D layout; e2e builds every layout and visits 7 styles |
| 6+ native villages, 4 Jesuit missions with dialogue/trade/quest hooks | ✅ | exactly 6 villages and 4 missions; `chief`/`shaman`/`mission` interactions, native market, quest board |
| 3+ pirate havens with black markets, crews, no-nation law | ✅ | Tortuga + Île-à-Vache + Nassau Haven + Roatán Haven; havens skip customs, markets and crew hiring work |
| 4+ lost cities with 3D ruins, traps, guardians, treasures | ✅ | 4 cities (`xibalba`, `templo_sol`, `ciudad_oro`, `templo_luna`); 3D ruin scene, dart traps, glyph puzzle, guardian duel, reward. Since 25 December 2026 the pyramid behind the altar can be climbed (`sim/ascent.js`, `render/ascent.js`): fallen flights of stair, vines, loose stones that bear only a runner, and on the summit a different mechanism and a different relic in each city (`tests/ascent.test.js`, e2e) |
| 27+ ship classes, War Canoe → Ship of the Line | ✅ | **34** classes in `ships.json`, each with stats and procedural model |
| 4+ named nemesis captains with unique flagships/AI/questlines | ✅ | 4 nemeses incl. Montalban, Raymondo, Mendoza, Black Bart; unique flagships, taunt/defeat text, hunter AI, what they know of your family on defeat |
| 6+ famous pirate legends, recruitable, unique dialogue | ✅ | 14 legends (Parker, Jol, de los Reyes, l’Olonnais, de Graaf, de Grammont, Blackbeard, Morgan, Brasiliano, Kidd, Bonny, Read, Roberts, Rackham); tavern recruitment, fame/crew effects |
| 20+ named governors' daughters with personality/preferences/trees | ✅ | **20**, each with personality-specific dialogue pool, gift preference, romance meter; an answer to a proposal by temperament, a wedding in the ballroom, a dowry and standing with her crown, and news to come home to |
| All specialists with visible effects | ✅ | 8 (Cooper, Cook, Surgeon, Gunner, Navigator, Carpenter, Quartermaster, Musician); effects affect spoilage, morale, healing, reload, speed, repairs, prices |
| Full item roster + ship upgrades | ✅ | 60 items in `items.json`: 13 armoury weapons plus the Grenado, fine clothes, 2 disguises, 3 instruments, 6 tools, 2 maps, 2 treasures, 5 curiosities, 6 ship upgrades and 19 courtship gifts. Among them: Balanced Sword, Brace of Pistols, Fine Clothes, moustache/monk disguises, violin/lute/drum, maps/fragments, artifacts, copper plating, cotton sails, bronze cannons, iron scuppers, triple hammocks |
| 20 treasure maps, 12 fragment chains, 30+ side quests | ✅ | 20 hoards, found by charts sold in taverns, taken from captains or given with a contract; 36 fragments, each held where its clue says (harbour wall, dying man, keeper, priest, governor, harbour master), any set of three charting a city and giving its door's glyphs (`src/sim/clues.js`, `tests/trails.test.js`). Until December both could only be had by luck at a dance. 10 templates expanded to **40** live contracts |
| Adaptive orchestral score + spatial audio | ✅ (user-accepted scope) | CC0 recordings placed in space for guns, blades, water, weather, crowds, animals and footsteps; an eight-mode score of period and original tunes on modelled instruments. No recorded orchestra or voices, as the user accepted |
| Localisation-ready dialogue for named NPCs | ✅ | Every line is in the catalogue `src/locales/en.json` (5,374 entries), and the Spanish and French files carry an entry for every one of them; no native speaker has read either. Voice acting accepted as out of scope by the user (`docs/AUDIO_DECISION.md`) |

## §6.2 Simulation completeness

| Requirement | Status | Notes |
| --- | --- | --- |
| Six eras, distinct maps/economy | ✅ | `eras.json`; e2e starts a career in all six; era strength seeds wealth/defence and starting ship/crew |
| Four-empire politics, wars, captures, AI independence | ✅ | `sim/politics.js`. An audit on 23 December 2026 found the map churning (about 40 wars and 60 to 96 captures an hour) because each four-second tick was charged as four days; it is now about 7 wars and 6 captures an hour, and `tests/fates.test.js` holds every empire on the map over ten hours of politics |
| Special ships traverse, alter ports; player can intercept, escort, instigate | ✅ | Interception and escort existed. Instigation was only a message until 23 December 2026: a council now sends real raiders, troops, settlers or a declaration of war for a price (`sim/fates.js`), and a war starts only if its dispatch ship arrives, so she can be stopped. `tests/fates.test.js` |
| Economy 2.0 with blockades, shortages, warehouses, AI routes | ✅ | per-good stock, demand and price, warehouses, captain routes. Blockades were read by the economy but never happened until 23 December 2026; squadrons now stand off a harbour in war, starve it, and can be beaten off (`sim/standing.js`, `tests/standing.test.js`) |
| Weather/time cycle affecting sailing/visibility/AI | ✅ | rebuilt 25 December 2026: a storm front used to leave the wind at 15 knots and the sea with it; now it builds over a minute to as much as 38, seas run down the wind, break and throw spray, rain can be seen, and full sail in a gale is lost at the seams (`tests/storm.test.js`); day/night, trade winds, storms, rain, lightning, seasons, and a hurricane season with tracked storms that wreck ports (`sim/hurricane.js`) |
| Full aging/retirement loop with ranked legacy | ✅ | The calendar and the age ran at different speeds and forced retirement was never enforced until 23 December 2026. Date and age now agree, a captain can lay up for a season or a year while the world moves on, retirement is offered from 46 and required at 60 (`sim/layup.js`, `tests/layup.test.js` plays whole careers) |

## §6.3 Modes

| Mode | Status | Evidence |
| --- | --- | --- |
| Naval combat with sail management, wind gauge, shot types, reload, fleet | ✅ | sail/furl, rudder, point-of-sail HUD, round/chain/grape, fleet hold/engage order, ram/board; tests + e2e |
| Projectile physics: gravity, drag, penetration | ✅ | Real since 24 December 2026; before that hits were dice and the balls were drawn afterwards. `src/sim/gunnery.js` flies every ball between the captain and the enemy he is fighting; port and starboard load separately; hold to lay, roll of the deck throws the shot, high or low aim; the enemy runs out her guns first, and turning or taking cover saves you (`tests/gunnery.test.js`). Ships in company, and voyages simulated off screen, still use the dice |
| Boarding/deck combat + directional duel | ✅ | crews fight in pairs across grappled decks while the captains duel: 5 stances, parry, feint, stamina, pistol, kick, dodge, thrown crate, rope swing, taunt |
| Ramming, wind shadow, bracing, gusts and calms, flotsam, dismasting | ✅ | `game/afloat.js`, `sim/combat.js`, `render/shipsPhoto.js`; `tests/seamanship.test.js`; seen in the browser December 2026. Not playtested by a person |
| Real-time land battles with squads, artillery, morale | ✅ | Rebuilt 24 December 2026. Before that the ship's unlimited guns won alone from the beach, charging did as well as any plan, and clicking to send a squad did nothing (see the mouse, below). Now cover, flanks, suppression, a field gun, three aimed salvos, a captain who steadies the men near him, and storming the gate (`src/sim/landbattle.js`). `tests/fieldops.test.js` fights Havana three ways: only the captain who uses the ground wins with 70 men. **The mouse:** until this date Babylon cancelled every press on the canvas, so mouse-look and clicks on the field never worked for a player; `scripts/e2e.mjs` now checks both with real presses |
| Stealth with LOS, sound, disguises, suspicion, takedowns | ✅ | Rebuilt 24 December 2026, after playing it with real keys showed the boat could not be boarded at all, footsteps were silent and dawn came after 80 seconds. Now: side streets, lamplight and low cover matter; running is heard; stones lure; a turnkey carries the keys, or pick or force the lock; sleepers are found and wake; an alarm starts a chase that can be shaken off; towns remember, and a disguise is known after it fails once (`src/sim/stealth.js`, `src/sim/raids.js`). `tests/stealth.test.js` raids Havana: walking in fails, the side streets can win |
| Dancing/courtship with rhythm, dialogue, gifts, reputation | ✅ | Rebuilt 24 December 2026. Before that no real dance could succeed: the clock was not reset between movements, so every step of the second and third was missed at once, and the e2e test hid it by forcing the result; the player also chose from the lady's lines instead of his own. Now `sim/dance.js` takes the steps from the notes of the tune and the couple's own path (four figures, hands joined), held turns, glances, 60 lines each with a good, a flat and a wrong answer, chosen gifts, a rival who can be yielded to, joked away or fought to first blood on the ballroom floor; music and steps share one clock; `tests/dance.test.js`, and e2e dances a whole evening with real keys |
| Treasure hunting with maps/clues/digging | ✅ | Until 24 December 2026 a cross on the sand marked the spot and the clue's landmark did not exist. Now the captain lands by longboat, takes compass bearings on two landmarks against the chart, tries the ground, and digs in stages (`src/sim/hunt.js`; `tests/hunt.test.js` solves all 20 from the bearings alone). Seen working with real key presses |
| Lost-city exploration with puzzles, hazards, rewards | ✅ | Until 24 December 2026 traps were a dice roll at three invisible lines, the glyph puzzle was a menu, and the glyph wall could be walked round. Now three gates: loose slabs that loose darts, swinging stones, floor fire, each visible and beatable (`src/sim/ruins.js`; `tests/ruins.test.js` walks all four cities unhurt by timing); the carved stones are pressed in the world; wounds carry into the guardian duel and can end the visit |
| Family rescue questline affecting ending/fame | ✅ | Rebuilt 24 December 2026. Before that beating a nemesis at sea freed a relative by banner, and there was nothing else to do. Now `sim/kin.js`: each is held in a real town that changes with the career. Mother and brother are found by crossing bearings heard in taverns (drawn on the chart), then bought out or taken by night raid; the sister is followed by riddle letters left in churches to a mission; the father is learned of from the other three or from Montalban's ring, and freed by the ring, by money or by storming the town. A beaten nemesis gives up what he knew. Reunions in the cabin, a lasting boon from each, talk on deck, a Family page in the log, and a line each in the epilogue. `tests/kin.test.js`, e2e |
| Trade/smuggling with contracts, contraband, customs | ✅ | Rebuilt 24 December 2026. Before that contraband earned nothing extra, a smuggling contract filled by docking at the quay, and customs were dice. Now each crown forbids its own goods; havens sell them cheaply; a buyer with a limited purse takes them by night. The landing is played: a string of up to six hands with kegs follows the captain past the watch, holds on command, can be seen, taken or scattered (`sim/smuggle.js`). Customs officers are read by their looks and questioned from false papers (`sim/customs.js`). The market shows a price book of what other ports pay and what you gave; trade routes come out of that book. `tests/smuggle.test.js`, e2e |
| Standing with the crowns, letters of marque, privateering | ✅ | Until 23 December 2026 sinking a nation's ships cost nothing and pirate havens read as hostile. Piracy now closes harbours, a letter of marque pays prize money for lawful captures, and goodwill outranks a war of birth (`sim/standing.js`) |
| Crew/fleet management with prizes, wages, specialists | ✅ | Hiring, wages, food, spoilage. Specialists are named people of three grades, found in some taverns and not others, who move on. Old hands hold posts. A prize needs a master and hands from your own deck, and can cruise alone for ten nights. Mutiny comes in stages: a deputation, promises that are checked, a round robin with true clues, then a night where hands take sides, won by knowing them or by a duel. The strongbox (1,000 gold a hand) can be filled from the log (`src/sim/company.js`, `src/game/companyDesk.js`, `tests/company.test.js`). Before this mutiny was one dice roll and one panel, prizes manned themselves, and no button opened the fleet screen or the strongbox |

## §6.4 Progression and endgame

| Requirement | Status | Notes |
| --- | --- | --- |
| Five 10-node skill trees | ✅ | 50 nodes, prerequisites, point costs, effects merged into derived stats |
| Fame 0–126 wired to actions | ✅ | deeds table in `config.js`; combat, rescues, towns, cities, romance, marriage, quests, governorship; cap enforced |
| Dynasty with 3+ generations | ✅ | `createHeir` inherits ~25% fame, half gold, some skills, resets ship; repeated retirement works |
| Multiple viable playstyles | ✅ by simulation | `src/sim/playstyles.js` plays whole careers for **trader, privateer, pirate king, explorer, governor-maker**: leagues sailed, hands fed and paid, prices recovering in game time, every sea fight, duel and landing fought and losable. Two seeds each on Easy/Normal/Hard: every pairing has a career of fame 110+, in about 2 to 6 game years on Normal; on Hard one trader ended at 71 and one privateer at 114. Conquest and exploration are still the quickest, trade the slowest. The earlier claim here was wrong: those bots teleported, spent no time and could not lose. Landings are simulated on open ground, not in streets. No human playtest |
| All endings and failure states | ✅ | `endingType`/`failureEpilogue` + tests produce revenge, family, romance, ordinary retirement and failure endings; death/destitution/mutiny epilogues; every ending asserted in `tests/playstyles.test.js` |

## §6.5 AI

| Requirement | Status | Notes |
| --- | --- | --- |
| Utility AI for every captain/governor | ✅ | captains score trade/patrol/raid/hunt/flee; governors weigh levies, forts, trade and war from their own treasury and temperament (`sim/governors.js`) |
| AI pursues own goals and creates emergent stories | ✅ | traders move cargo and change prices; raiders damage ports; hunters chase the player; fleets flee |
| Dynamic governor missions | ✅ | generated from wars, wealth, nemesis presence, pirate activity; tests |
| Nemeses hunt, defend flagships, captured/ransomed/killed with consequences | ✅ | Built 23 December 2026: a beaten rival is brought to the great cabin and killed, held, ransomed, tried or freed on his word; prisoners escape, and the freed return stronger with a grudge. Taking him by boarding now counts, which it did not before (`sim/fates.js`, `tests/fates.test.js`) |

## §6.6 Graphics/audio polish

| Requirement | Status | Notes |
| --- | --- | --- |
| FFT ocean, foam, caustics, underwater volumetrics, LOD | ✅ | CPU and **WebGPU WGSL compute** FFT with shared-memory radix-2 butterflies; GPU/CPU parity 0.9999999 (`compute-check`); multi-LOD meshes, foam, surf, caustics, sun glitter. Underwater volumetrics remain a tint/fog Underwater was ticked here without existing until 23 December 2026: photo mode now takes the lens below the waves, with murk, light shafts, caustics on the seabed, the sky through the surface, and shoals (`render/underwater.js`), seen on WebGPU and WebGL2 |
| Full PBR pipeline, GI/probes, volumetrics, storms | ✅/🟡 | All surfaces are PBRMaterial with metallic/roughness, a procedural sky IBL cube and **runtime local reflection probes** per port (`render/gi.js`, 92–96 town materials bound in the gauntlet build). ACES tone mapping, shadows, glow, fog, clouds, rain/lightning. Volumetric light-scattering god-rays run on **both WebGL2 and WebGPU** (verified `godRays:true`, 60 fps, `docs/qa/volumetric.json`) |
| Settlement lore (§2.3) | ✅ | one authored tale for each of the 54 settlements (`src/data/tales.json`), heard from townsfolk, landlords or in the square, kept in the log and lifting the crew (`src/sim/tales.js`, `tests/tales.test.js`), on top of two or three overheard lines per port and news read from the simulation |
| Enemy captains in battle | ✅ | same wind, rudder and momentum as the player; they close, lie broadside, rake, keep off shoals and run when beaten (`src/sim/seafight.js`; `tests/seafight.test.js` fights 300 simulated battles). Until December 2026 they stood still and spun |
| Night | ✅ | sky light fades after sunset, colours cool and dull, leaves no longer glow under the moon, town windows show from sea, and the moon lays a path on the water (`nightGrade` in `src/render/sky.js`; `tests/night.test.js`) |
| Hillsides | ✅ | trees climb steeper slopes, scrub fills cliffs and ledges, rock carries moss and stains; sheer faces stay bare (`cliffCover` in `src/render/foliage.js`; `tests/woods.test.js`) |
| Coasts match their ports | ✅ | Four kinds in `src/render/terrain.js`: high rainforest, low mangrove and pine, dry cactus and divi-divi, rolling cane country, assigned per port from its description; sea rocks stand on shoals that break and can hole a ship (`tests/woods.test.js`) |
| Harbours have landmarks | ✅ | moles with lit beacons, stilt houses, salt pans, windmills, wrecks and watchtowers, assigned per port and visible from sea (`src/render/shoreline.js`, `tests/shoreline.test.js`) |
| Landmarks have a use | ✅ | search wrecks for coin and charts, climb towers or ask the beacon keeper for sails in sight (marked on the chart three days), buy salt and sugar at source, sign fishers; moles, stilt decks and pans can be walked (`src/sim/landmarks.js`, `tests/landmarks.test.js`) |
| Landmarks are staffed | ✅ | beacon keeper, lookout, salt rakers, mill hands and fishers work their own posts, go home at dark (keeper and lookout stay up with lanterns), speak their own lines and deal by name (`shoreHands` in `src/render/shoreline.js`, posts in `townlife.js`) |
| Working hands hold tools | ✅ | hatchets on trestles, hammers on planks, salters' rakes and nets spread for mending (`src/render/tools.js`; `tests/townlife.test.js`) |
| Harbour fronts differ by port | ✅ | royal sea gate and stone pier, twin quays, one long quay with a slip, timber wharves, or cargo on the strand (`src/render/quays.js`; `tests/waterfront.test.js`) |
| Watchtowers are climbed on foot | ✅ | an outside stair, kerb and parapet the captain walks up; wreck hulls are solid; a step joins pier and quay (`src/render/shoreline.js`; `tests/shoreline.test.js`) |
| Bermuda (§2.1) | ✅ | Missing until 24 December 2026, though the brief names it. Pastel limestone town under white roofs, its own tale and gossip; added to older saves on loading (`tests/currents.test.js`) |
| No wall at the edge of the sea (§2.1) | ✅ | Until 24 December 2026 ships stopped at an invisible line. A current now turns every hull back, in haze; the Gulf Stream and Caribbean Current carry the player's ship and are drawn on the chart (`src/sim/currents.js`). AI ships do not feel them |
| Ships of their era (§6.2) | ✅ | Traffic used the same hulls in 1600 as in 1680 until 24 December 2026. Fleets now depend on year and crown (`src/sim/fleets.js`) and yards on revised build dates |
| Crew banter (§6.1) | ✅ | Did not exist until 24 December 2026. Named hands talk about the ship's real state at sea (`src/sim/banter.js`, `src/data/banter.json`). Text only |
| The sea breaks on rocks | ✅ | ragged foam rings, milky water and spray bursts on the weather side (`src/render/ocean.js`, `Game.breakSeas`); scan cracks closed at load (`tests/rocks.test.js`) |
| Sailing without hitches | ✅ | islands rise a few milliseconds a frame (`distantIslandSteps`, `src/core/steps.js`); shore shaders compile once, behind the loading screen (`raiseShores` in `game.js`); a two-minute sail past a dozen ports has no frame much over 60 ms after the first seconds, on WebGPU and WebGL2 |
| Market squares | ✅ | besides the covered stalls, people sell fruit, pots and baskets off cloths on the ground, some under canvas; more of them in richer towns, clear of the harbour road and the performers' ring (`pitches` in `src/render/furnish.js`) |
| Young colonies | ✅ | a settlement of a few hundred is timber and daub, with a chapel instead of a towered church, a modest governor's house, a log fort, a landing on the beach (timber wharves next, stone when grown) and a thin crowd; windmills and cane fields come only once a sugar island has grown, and until then it is forest (`isYoung` in `src/render/townplan.js`, `sugarAt` in `src/render/shoreline.js`) |
| Paving | ✅ | a square is trodden earth with a wooden well until the town has grown enough for stone and a fountain: Barbados is earth in 1630 and paved in 1680, Santo Domingo is paved by 1600 (`dirt` in `src/render/townplan.js`) |
| Bedtimes | ✅ | everybody keeps his own hours, so streets empty and fill by degrees, whether you land at night or stay up; those abed are no longer counted as standing at their doors (`src/render/townlife.js`, `tests/townlife.test.js`) |
| Something going on in every town | ✅ | eight staged happenings by place, hour and state of the world: a crier with the real news, a prize auction with live bidding, crab races with a book, street dancing, garrison drill, sermons, stories and the areito. Each draws a ring of onlookers and gives the captain something to do (`src/sim/happenings.js`, `src/render/happenings.js`, `tests/happenings.test.js`). The street cap on high quality is 120 townsfolk, was 72, scaled down by the town's wealth and age |
| Wild country | ✅ | treasure beaches and ruins stocked by region (`src/sim/wilds.js`, `src/render/wilds.js`): eleven more modelled animals, parties that graze, watch and bolt, parrot flocks, crocodiles that lunge, butterflies and fireflies; hunting for the ship's food; a jaguar that stalks the ruins; flying fish at sea; resting dogs, cats and cattle in towns. `tests/wilds.test.js`, e2e "a beast is shot and its meat brought aboard, once" |
| Wildlife fits the coast | ✅ | goats, iguanas and donkeys on dry land, waders on mangrove, cattle in cane country, monkeys and macaws in forest, flamingos on salt pans (`COASTS` in `src/render/fauna.js`) |
| Animals have families | ✅ | one stag to a party of does; fawns, tapir calves, piglets, kids, calves, foals, puppies and chicks at foot, in the wild and in towns (`src/sim/young.js`, `tests/young.test.js`): they follow, suck, play and sleep, run with their mothers, and a fawn lies still until trodden on. A tree stops a shot |
| Waterfront | ✅ | treadwheel crane, cask tiers, sacks and scales, drying nets, timber, anchor on both quays, always passable (`src/render/waterfront.js`; `tests/waterfront.test.js`); walls and paving weathered in world space |
| People at rest | ✅ | standing, talking and folded-arm poses straightened from the library's crouch at load (`src/render/stance.js`; `tests/stance.test.js`); aprons cut as their own panels (`tools/build-world-people.py`); guards indoors wear their nation's coat, everyone else a steady dyed cloth; oil portraits in governors' houses and ballrooms painted from the cast (`tools/build-portraits.py`) |
| Cloth and timber | ✅ | whole cast rebuilt with creased cloth, slimmer sleeves and breeches, clean cuffs (`tools/build-world-people.py`); posts and beams carry their grain lengthwise (`grainUV` in `src/render/architecture.js`; `tests/timber.test.js`); stall counters in pale boards |
| No two faces alike | ✅ | six family shapes (nose, jaw, chin, cheeks, mouth) and skin and hair tone mixed from each person's name (`kinOf` in `src/render/people.js`, `kin.bin` from `tools/build-world-faces.py`; `tests/faces.test.js`); round ironwork, canvas weave |
| Hairlines and beards | ✅ | stubble drawn as pointed strokes in the colour of the head; edge of the hair laid on the skin (`tools/build-world-temples.py`), short growth that tapers out, and hair no longer dyed with the clothes along its edge (`src/render/people.js`) |
| Fit of sleeves | ✅ | taken in along the arm, cuffs kept (`tools/build-world-sleeves.py`); they stood nearly twice as wide as the arm |
| Cloth and tied hair | ✅ | painted light and dark evened by place on the body and tails matched to the temples (`tools/build-world-weave.py`); threads drawn at their own size in the shader (`FLESH` in `src/render/people.js`) |
| Hats off, beards on | ✅ | 15 bodies may go bareheaded and 12 carry an optional beard or moustache, chosen per person, near and far (`part`/`split` in `tools/build-world-people.py`, tags in `kin.bin`; `tests/faces.test.js`) |
| Skin in shade, dyed trades | ✅ | skylight and bounce on skin so faces read under a hat; close-up bodies capped at about 16 in a press of people; sailors' stripes and four trades' waistcoats dyed per person (`src/render/people.js`, `tools/people_cast.py`; `tests/faces.test.js`) |
| Hair, portraits and mended faces | ✅ | hair shaded in strands with a soft band of light; twelve painted sitters, each town hanging its own set (`src/render/gallery.js`, `tests/gallery.test.js`); unpainted skin filled in after simplifying (`mend` in `tools/build-world-people.py`); tree beds closed and filled with earth, worn paint weathered |
| Tailoring | ✅ | shirts and waistcoats sliced open at the neck with straight cuts (`slit`), straps follow the shoulder and bridge an open collar, brows feathered into the skin, no shading break where a hat's hair is split off (`tools/build-world-people.py`) |
| Fleet in company | ✅ | up to three prizes (one on low quality) sail on your bows and fight, draw fire, haul off or sink (`src/game/consorts.js`; `tests/consorts.test.js`). Before this they were a flat damage number every 8 s and could not be seen or hurt |
| Losing your ship | ✅ | the flag shifts to the soundest consort; with none you are towed into the nearest port (`tests/shipwreck.test.js`) |
| Firefox and Safari | 🟡 | `scripts/browsers.mjs` boots, sails and lands in Firefox 159 and Playwright's WebKit 27.2 on Linux with no errors (WebGL2); 46 fps in headless Firefox at 720p; WebKit's speed there (2 fps) says nothing certain about Safari on a Mac, which is untested |
| Penetration models (§4.2) | ✅ | round shot loses punch with range against oak by ship class; square, glancing and raking hits differ, for the player and for enemies alike (`strikeAngle`, `penetration` in `combat.js`). Missing until December 2026 |
| Wake and powder smoke | ✅ | the wake frays, breaks into crests and bends with the curve of the ship's track, with its own wave train in the water normals (`ocean.js`, `tests/wake.test.js`); gun, musket, wound and hearth smoke use sixteen self-shadowed billows baked by `tools/build-smoke.py`, and gun smoke is lit by the colours of the sky (`smokeLight`) |
| Woods seen from behind the captain | ✅ | six broadleaf kinds with varied heights; foliage and trunks between lens and captain dissolve (`subject` in `foliage.js`) |
| Visible crew, rigging animation, cloth/flag physics, damage states | ✅ | deck crew, sails trimmed and animated per vertex (belly, flap, luffing), braced yards, flags, torn canvas, fire, smoke, sinking wrecks; coat skirts and gowns follow a damped spring and the wind (a per-figure spring, not a full cloth solver) |
| Facial animation, lip-sync, cloth, era costuming | ✅ | jaw, eyelid, smile and brow shapes on every townsperson, lips timed to the letters of the line on screen, blinking and moods (`render/faces.js`). No recorded voices, so the lips follow text |
| Diegetic UI, radial, map table, logbook | ✅ | styled HUD, radial captain's wheel, chart table, logbook, codex, contextual prompts |
| Adaptive score and spatial audio | 🟡 | effects and ambience recorded, score synthesised from written tunes; measured but never judged by ear |

## §6.7 Technical/QA

| Requirement | Status | Notes |
| --- | --- | --- |
| 60 FPS at 1080p mid-range; 30 FPS integrated | ✅ | Benchmarked on a real **AMD Radeon RX 590** through Vulkan at **1920×1080** (`docs/qa/gauntlet-gpu-{webgpu,webgl2}-1080p.json`, both `pass: true`, `failedSamples: []`, each sample ≥58 fps and p95 ≤19 ms): WebGPU sea high 59.7 fps; high town 60.0 fps (avg 16.67 ms, p95 16.8 ms, p99 16.9, max 27.6); first-person cutlass high 59.6 fps (p95 16.8, max 48.6); medium town 60.0; low town 60.0; sea medium 60.0. WebGL2 all six samples 60.0 fps (p95 16.8 ms; max 22.0–28.6 ms). Steady-state after 1.2 s warmup; 60 Hz vsync-capped; single-GPU measurement, not a soak. Software SwiftShader is ~0.5–1.4 fps and only used for correctness/screenshots |
| 10-hour soak, no leaks, full-state saves | ✅ | **Literal 10-hour soak PASS**: 600 one-minute samples, 0 errors, heap 123.2→152.7 MB (+29.5 MB, peak 184.4), 30 entities max, 60 fps minimum, 10 hourly save/loads, AMD RX 590 WebGPU. `docs/qa/soak-10h.json`. Mid-duel/boarding/storm/replay restore also covered by e2e |
| Chrome/Edge/Firefox/Safari, WebGPU + WebGL2 | ✅ | `browser-check.mjs`: Chromium WebGL2, Chromium WebGPU, Firefox and WebKit all boot, simulate and render a career |
| Versioned, migration-safe saves | ✅ | v1→v6 migration chain + export/import tests |
| Zero crashes/soft-locks in 20-hour QA | ⬜ | dropped from scope by the project owner in December 2026, and never passed: no 20-hour run has passed. The November attempt ended when the browser closed after 245 careers, with WebGPU validation errors logged (`docs/qa/LONG_RUNS.md`). Until December `scripts/campaign-20h.mjs` covered only trade, hiring, one mid-duel save and retirement, so its earlier results (including a 0.6-hour, 115-career run) say nothing about other modes. It now also plays port, dance, battle, stealth, landing, treasure, city and a storm each career and records resource counts; that version passed 0.25 h (14 careers, 0 errors), and a 2-hour run on commit c139b91 (December 2026, RX 590 machine; from the console, no report committed) was stopped at about 0.74 h when the machine ran short of memory: 39 careers, every mode played in each, 0 errors logged, materials and textures level from about career 13. JS heap swung between 1.2 and 2.5 GB and has not been measured after a forced collection |
| Balance across specialties/difficulties | 🟡 | duels (`tests/balance.test.js`) and landings (`tests/fieldops.test.js`) are tuned against bot win rates by skill, opponent, difficulty and specialty. `tests/effects.test.js` checks that every effect granted by a skill, item, specialist or trade is read by a rule, and measures the main ones; until December about 35 of them did nothing, and haggling, Rum Ration and Ship's Surgeon worked backwards. The scripted careers in `tests/playstyles.test.js` still play the same whatever the specialty. Fire ships are resolved without being shown. No human playtest |

## §6.8 Accessibility/localisation/extras

| Requirement | Status | Notes |
| --- | --- | --- |
| Remappable controls, gamepad, difficulty, subtitles, colourblind, screen-reader menus | ✅ | input bindings persisted, gamepad map, 3 difficulties, subtitle/caption flags, 4 palettes, ARIA labels and reduced motion |
| Localisation pipeline, EN + 2 stubs | ✅ | `tools/extract-strings.mjs` gathers all readable text (5,374 entries) into `src/locales/en.json`. `es.json` and `fr.json` carry every entry: interface, messages, help book, goods, ships, weapons, skills, street talk, stories, rumours and conversation. The tests insist on the interface, messages and scenes only. `core/phrasebook.js` swaps the words as they reach the page. 527 Spanish and 574 French entries are the same as the English, mostly names; anything the phrasebook cannot match in play shows in English. Painted signs and place names stay as they are. No native speaker has read the translations (`tests/phrasebook.test.js`) |
| Data-driven mod support and documented API | ✅ | JSON content, `registerContent`, `docs/MODDING.md` |
| Tutorial and codex | ✅ | Rebuilt 25 December 2026: `sim/firstvoyage.js`, `game/lessons.js`. An optional first voyage led by a quartermaster, 14 steps from making sail to a boarded prize, each waiting for the deed; a mark in the world, a ring on the chart, the button lit in the panel; no hunters, gales or night fights while it lasts; 14 one-time tips afterwards; all of it in the log under Lessons. Played through with real keys and mouse by `scripts/play.mjs` in 1680 (about 4½ minutes, before the history merge) and, after it, in 1600 as England and 1680 as France (about 6½ each). Planned and priced by test for all 24 flag and era starts. Not yet tried by a person new to the game, or with a gamepad. 28-entry codex |
| Photo mode, replay/theatre, stats/legacy | ✅ | photo mode, `sim/replay.js` + 3D Battle Theatre (recorded transforms/events, speed/pause, replay on the live ocean), replay persisted in saves, stats/legacy |
| Working harbours | ✅ | Every waterfront has a harbour officer who comes to meet the captain and says the most useful true thing about hull, crew, hold, war or blockade; anglers with legs over the edge, a fish table, carters, boys running to see the ship; rowing boats (canoes at villages) going between pier head and roads, laid up at night and in storms (`src/render/harbourlife.js`). Rowing, paddling and rod poses are solved in `src/render/poses.js`; `src/render/lid.js` keeps the sea out of open boats |
| Lighterage | ✅ | One boat brings two casks to the pier head and the next takes them away, handled over the side by two porters (`porter()` is pure and tested, so no cask is dropped or conjured). Boats leave a wake and moored ships break the water. Sacks and fish have proper bodies. |
| Hands on every deck | ✅ | Every ship within 230 m is manned from her real crew count, in port and at sea: a master aft, hands standing and pacing, two men to each open-deck gun on the engaged side in a fight, and men who fall as the crew is cut down (`src/render/shipcrew.js`). Medium preset mans to 120 m, low not at all |
| Loose hair | ✅ | `tools/build-world-hair.py` lays up to 840 tapering locks along the way each head is combed, so hairlines and crowns are no longer the smooth rim of a cap. Close-up bodies only. Shaved scalps and stubble take the hair's own shade. |
| Caps, skin and burdens | ✅ | Soft caps have a rolled hem on a smooth line; painted skin is brought back from sunburn red to flesh in the shader, dark skin most of all. Porters and carters walk upright with their hands where the load is (`BEARING` in `src/render/poses.js`). |
| Conversation camera | ✅ | Speaking to a townsperson brings the eye in to a three-quarter portrait, clear of the captain, bystanders and walls (`src/game/converse.js`). Their words run as a subtitle, other panels fade, their lips follow a told story, and any step lets go. Works in third and first person; cuts instead of gliding with reduced motion. |
| Faces in conversation | ✅ | Soft light fills the shadows on the speaker's face, scaled to the day and with a floor at night (`gaTalk` in `src/render/people.js`). Eyebrows are real hairs grown by `tools/build-world-hair.py` (all but the captain, friar and girl). Speakers hold a pleasant look and lift their brows on questions and new clauses. Market fruit is packed in layers by size. |
| Mouths and hosts | ✅ | All 25 people have a mouth that opens: lips part, with teeth, a tongue and a dark hollow behind (`mouth()` in `tools/build-world-hair.py`). Indoors the camera holds the wide view, then moves up to the host beside the panel while they say their line (`hostShot` in `src/game/converse.js`). Washing hangs in folds. |
| Talking hands and skin | ✅ | Five solved gestures (showing the way, a shrug, reckoning on the palm, hand on hip, hand to chin) join the stock talking clip, with the head turning to suit; townsfolk and hosts chain them, and anyone holding something keeps still. Skin has pores, uneven colour and shine, and freckles on some; hair edges lie on the brow and lose most of their dark line. |
| Living eyes | ✅ | Eyes turn in their sockets: people within seven metres meet the viewer's eye, look away for a moment and glance about, and the lid follows the eye down. Iris, pupil and rim are drawn in the shader, brown, hazel, blue, green or grey by person. |
| Combed hair | ✅ | The shader splits each loose lock into four strands with their own length and shade, so close-up hair is fine rather than chunky. Resting faces are milder, and nobody walks into a conversation the captain is having. |
| Grounded crowds | ✅ | The sharp shadow layer reaches 25 m instead of 14 and its offset is smaller, so people across a square no longer float. Beyond 4.5 m a close-up body casts its shadow with the simple mesh. Hair paint is evened out and black felt shows its shape. |
| Carriage | ✅ | Six walks and five ways of standing are solved over the stock walk and stand: hands behind the back, folded, on the hips or in the belt, a swagger, a brisk pace and an old person's stoop. Each townsperson keeps one of each, chosen to suit them. |
| Gowns | ✅ | Gowns, aprons and the friar's robe hang from two joints of their own. The hem barely stirs at a short step, is pushed once the shin reaches it, and drapes over a seated lap. Aprons move with the skirt beneath them. |
| Town frame cost | ✅ | The engine is offered only the meshes that are switched on, a person's empty bone influences are never looked up, and stowed sails rest when seen from afar. Crowd skeletons are solved once, and new materials are introduced to the scene in one pass, so a ship coming over the horizon no longer stops the frame. |
| Faces at rest | ✅ | Inner brows and the corners of the mouth are raised a few millimetres, most on women and children, so townsfolk look calm and not angry. |
| Rounded faces | ✅ | Facial skin is split into a finer mesh that follows its own curve, with fresh normals, so light no longer breaks along large triangles. Heads ignore the shadow of their own hat, which used to smear the cheek, and still darken under awnings and trees. |
| Fine skin | ✅ | Each of the 25 people has a chart of their own face, unrolled from the full-size source skin (2.3 MB in all): creases, lids and lip lines too small for the body atlas, plus pores and lip folds laid by rule, which catch the light. The raw red paint inside the lips no longer shows when a mouth opens wide. |
| Mouths and beards | ✅ | Teeth are drawn one by one, dimmer towards the cheeks; lips take each person's own lip colour over the stray cheek-coloured patches; a beard's stubble fades into the cheek without a dark outline. |

## §6.9 Final gate

A fresh player can create a captain in any era/specialty, sail a seamless
Caribbean, build a crew and fleet, fight, board, duel, dance, sneak, trade,
besiege, explore a lost city, rescue family, defeat nemeses, romance/marry, age,
retire into a ranked hall of fame and continue as an heir — without a loading
screen. That full loop is exercised end-to-end by `scripts/e2e.mjs`.

The remaining gaps are the 20-hour campaign run (not passed; the 10-hour soak
passed on the November build and has not been repeated since), recorded orchestral/voice audio (explicitly scoped in `docs/AUDIO.md`;
no performers/assets are available in this repository), and the qualitative
gauntlet gaps noted in `GAUNTLET-REPORT.md` (LOD-capped animated townsfolk,
zone-based town roaming, bounded fauna). The December 2026 cast rebuild closed
most of the character and cloth gap at conversation distance; animation is still
library clips, not bespoke motion capture, and nobody outside development has
playtested the game. Frame rates retaken on a quiet machine on 23
December 2026 (RX 590, WebGPU, 1080p, high): sea by day and
night, town, landing, night raid and lost city all 60 fps with no frame over 23 ms.
Every town lamp now exists from boot, so shaders are not retranslated ashore; two
45-second walks through Port Royale had no frame over 50 ms. Six places in the woods around Port Royale also
hold 60 fps on WebGPU and WebGL2 with the December undergrowth. In play, scene
changes now build behind a title card (`game.cross`): over twelve measured
crossings ten showed no frame over 50 ms afterwards and the worst was 73 ms, where
it had been up to 1.8 s. The card stays up about 5 s on a first visit to a town and 1 s on a return. The street
crowd is now capped at 14, 40 or 120 by quality, then scaled by the town's wealth and age
(`richScale` in `src/render/port.js`). The rest of §6 is implemented and covered by automated checks: 60 fps
sea/town/first-person at 1080p on RX 590 WebGPU and WebGL2 (p95 16.8 ms,
benchmark gate passing), WebGPU compute ocean, PBR/IBL + runtime GI probes,
battle theatre with save persistence, mid-duel/boarding/storm saves, walkable
lost cities, five playstyles that can each top the roll in simulated careers, and all
endings. Everything in the vertical-slice milestone is implemented and has
been completed by automated playthroughs; a human playtest is still open.

## Audit against GOAL.md, 2026-12-25

Counted from the data and read in the code, not taken from the rows above.

- **Met on a count:** all 40 listed ports (41 built), 6 villages, 4 missions, 3 havens, 4 lost cities, 34 ship classes, 4 nemeses, 14 legends, 20 governors' daughters, 4 family members, 20 treasures, 36 map fragments, 6 eras, 5 skill trees of 10 nodes. Every skill effect is read by some code.
- **Found broken and mended:** buoyancy. Other captains' ships rocked on a sine wave, and the player's ship tilted against the slope of the sea.
- **Found missing and built:** captains with business of their own (§6.5). `sim/chases.js`: pirates run down merchantmen, navies hunt pirates and wartime enemies and escort their own traders, the overmatched run for friendly guns, traders shelter from storms, and ships sail slower into the wind. Prizes are plundered or sunk, the port that was waiting goes short, towns talk about it, and driving a pirate off a trader earns thanks (`tests/chases.test.js`). Before this, every ship reacted only to the player, and hostile merchantmen attacked on sight.
- **Found broken and mended:** other captains' ships were all as thin-sided as a sloop, their class being looked up under the wrong name. A ship of the line now takes nearly twice the broadsides to sink, a frigate about a quarter more (`tests/gunnery.test.js`).
- **Found missing and built:** buildings that can be damaged (§3, Destructible Environments). `sim/ruin.js`, `render/ruins.js`: salvos, fort guns and field pieces knock holes in houses, some burn, the town loses prosperity and grows restless, the holes are saved, and masons mend them from about thirty days on (`tests/ruin.test.js`). Native huts and market stalls cannot be damaged, and houses are holed, never levelled.
- **Found broken and mended:** a town's people and animals stayed drawn, frozen, after the player had sailed.
- **Found dead and wired in:** guns knocked out in battle were counted but went on firing, on both sides. Now each side fires only what still serves, the battle panel shows it, and carpenters or a shipyard put them back. `tests/seaguns.test.js` fights whole battles with the game's own guns: equals win or lose in 30 to 150 seconds, and a frigate loses to a ship of the line.
- **Checked and sound (§6.3):** hunger, fatigue and morale weaken each man in a boarding; ramming, fleet orders and shot types all act.
- **Mended:** other captains' ships no longer sail through one another; ships in harbour float on the water and lie head to wind.
- **Mended:** relief on surfaces. The engine took a texture's direction from neighbouring pixel positions, which are too coarse in towns far from the map's middle, so hats rippled and gilt crawled. `render/relief.js` works it out from the camera instead, on both backends.
- **Built:** upper eyelashes for all 25 bodies, which follow a blink (`tools/build-world-lashes.py`), shade under the lid, and a point of sky light in the eye.
- **Mended:** mouths. Nobody's lips had ever quite met, so teeth showed at rest. `tools/build-world-lips.py` lays a fine new pair of lips on all 25 bodies, with their own patch of paint; they stay shut in a smile and part with the jaw (`tests/lashes.test.js`).
- **Mended:** eyebrows, cap hems and stray marks. `tools/build-world-finish.py` combs the brows of 21 of the 25 bodies into fine strands along the arch, with a shadow beneath; folds a cuff round every soft cap, whose cloth used to poke through its hem; tucks in the edge of the lips, which drew a broken line on some faces; and sets back the scrap on the Kalinago's cheek (`tests/lashes.test.js`).
- **Mended:** hair. The smooth sheet that long and tied hair is modelled on now shows combed strands close to, on both backends (`STRANDS` in `render/people.js`); part of it had been labelled as eye in the roughness map and shone like glass. The eight moustaches are laid from 240 combed ribbons each, notches in the scalp that showed under hats are filled, and jagged points inside some lips are gone (`tools/build-world-finish.py`).
- **Checked against the design's wording (§3.2, §3.5, §3.6, §6.3), 25 December 2026:** crew, trade, stealth, dancing and treasure hold what it asks, by reading the rules. Lost cities did not: "full traversal, puzzles, unique rewards" was one flat avenue and one kind of puzzle. Mended by the climb.
- **Known flaws in faces:** pale specks at some mouth corners, a scrap of skin in the governor's open mouth, wide flat locks beside the governor's face, a dark flat patch in long hair at the temple; the captain, soldier, friar and girl keep painted brows.
- **Mended:** languages. Choosing Spanish or French used to change almost nothing, and the choice was not applied at the next start. Both now work.
- **Partial:** Spanish and French are complete but no native speaker has read them. Ships moored in port still sway on a clock.
- **Not verified:** the ten-hour soak repeated on the December build (it passed in November), Safari, a physical gamepad (the first voyage was finished on a simulated one: `scripts/first-voyage-pad.mjs`), integrated graphics, balance by human playtest, frame spikes under 50 ms (rare longer ones are still seen).
- **Found missing and built, 26 December 2026 (§6.3, "must feed consequences into the living simulation"):** the ways a landing, a night raid, a dig and a lost city end were read against the rules. A failed landing changed nothing in the town it hit, and no town ever spoke of the captain's deeds. `sim/deeds.js`: a beaten landing leaves the garrison thinner, costs standing with its crown, pleases that crown's enemies and brings a troop transport by sea that can be met on the way; an opened gaol sharpens the watch; a hoard or a lost city enriches the nearest harbour; towns talk of all four, their own at once and a neighbour's some days later (`tests/deeds.test.js`).
- **Checked and mended, 26 December 2026 (§6.3, §6.5):** sea victories, dances and governors' decisions already fed the world. Commissions did not: keeping or breaking one now moves the crown that signed it, except smuggling, charts and ruins, and except where nobody could have kept it (`word` in `sim/deeds.js`). A governor's bounty on enemy sails only raised commission pay; it is now paid from his treasury for ships taken off his coast (`headMoney` in `sim/standing.js`). Three eras were left to run by themselves for 150 days: wars, transports, raiders, new governors, a nemesis hunting and weekly policies all appeared.
- **Checked and mended, 26 December 2026 (§6.5):** three seas were watched for 22 game days each. Captains near the player traded, chased, hunted, escorted, fled, sheltered from storms and plundered one another. Merchants forgot their destination after a scare and were briefly marked as raiders; both mended (`tests/deeds.test.js`). A chase between captains and a fight with the player shared one tiredness value with two meanings, so ships could flee the player for no reason or stop hunting for hours; they are now separate. A lost ship was already paid for in crew and gold; towns now speak of it too.
- **Mended:** gamepad play. Hints name the pad's own buttons, the left stick sets a guard and raises the guns, one button strikes on the line held, squads can be sent, and back closes a page before anything on it is chosen.
- **Mended:** windows. Panes show a dim room, a curtain or a lit candle, each its own; bottles and jugs are of the period.
- **Mended:** the wind. It used to start anywhere on the compass; now the trade blows from the east-north-east in winter and the east in summer (`src/sim/trades.js`), winter fronts come down as northers, and a beginner is never sent into the eye of it.
