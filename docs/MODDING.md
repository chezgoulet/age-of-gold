# Modding Age of Gold

All content is data. The game reads JSON files under `src/data/` through
`src/sim/content.js`; nothing is hard-coded in the renderer. A mod can either
ship replacement JSON or register entries at runtime.

## Runtime registry

```js
import { registerContent, registry } from './src/sim/content.js';

registerContent('ships', [{
  id: 'my_cutter', name: 'My Cutter', class: 'Cutter', tier: 1,
  price: 1200, length: 18, beam: 4.6, draft: 1.4, masts: 1, rig: 'Sloop',
  maxGuns: 5, maxCrew: 35, cargo: 45, speed: 11.8, turn: 2.1,
  hull: 180, armor: 3, eraMin: 1600,
  nations: ['England'], desc: 'A very fast, very illegal little ship.'
}]);
```

Kinds: `ports`, `ships`, `goods`, `items`, `skillNodes`. Ports added at runtime
also need an `index.html` reload to get a generate-layout pass; ships/items/goods
are immediately available in markets, shipyards, duels and HUDs.

## Data files

### `src/data/ports.json`

```json
{
  "id": "tortuga", "name": "Tortuga", "nation": "France", "type": "port",
  "lat": 19.93, "lon": -72.77, "wealth": 3, "defense": 2, "size": 3,
  "style": "french", "specialty": "rum",
  "tagline": "The Brethren’s own island: no laws, no questions, no mercy.",
  "governor": "Comte de Blénac", "daughterId": "marie",
  "tavern": "The Jolly Tar", "marketBias": "rum",
  "garrison": 120, "fortLevel": 2, "warehouseCost": 2400,
  "isHaven": true, "isPort": true, "eraClosed": [],
  "coords": { "x": 9.53, "z": 4.224 },
  "island": { "rx": 315, "rz": 260, "height": 20 }
}
```

`type` is `port`, `village`, `mission` or `haven`; `style` picks the town
architecture (`english`, `french`, `spanish`, `dutch`, `native`, `mission`,
`haven`). Wealth/defence are 1–4 and drive prices, garrisons and raid difficulty.
`coords` is required, and is used to judge which ports are near one another (gossip,
for instance). It does not place the town. `sim/geography.js` does that: ports in
`ports.json` are settled on the true coast from `lon`/`lat`, with a few moved by its
`CHARTED` table, and a port registered at runtime lies exactly where its `lon`/`lat`
project.

### `src/data/ships.json`

Every ship needs `length, beam, draft, masts, rig, maxGuns, maxCrew, cargo,
speed, turn, hull, armor, eraMin, nations, price`. `eraMin` hides a class before
its historical date. `rig` selects sail geometry and speed behaviour.

### `src/data/items.json`

`goods` are tradable commodities: `base`, `weight`, `spoils`. `items` include
weapons, disguises, instruments, tools, maps, treasure and ship upgrades. An
`effect` object is merged into `derivedStats` (speed, reload, damage, charm,
dance, heal, morale, haggle, spoil, crewCap, etc.).

### `src/data/skills.json`

Five trees (`Swordfighting`, `Navigation`, `Wit & Charm`, `Gunnery`, `Medicine`),
each with 10 nodes. A node has `id, name, desc, cost, requires[]` and an
`effect` object using the same keys as items. `learnSkill` enforces points and
prerequisites.

### `src/data/eras.json`

Six eras (`1600,1615,1630,1645,1660,1680`) with starting year, nation strength,
active wars, starting gold/fame/ship/crew/food and a political blurb. Port
wealth/defence are seeded from era strength.

### `src/data/nemeses.json`

`nemeses` are story rivals with flagship, port, behaviour, strength, gold, fame,
family link, taunts and defeat text. `legends` are recruitable historical
pirates. `family` defines the four rescue targets.

### `src/data/daughters.json`

20 named daughters with port, personality, preferences and colours. Personality
selects the dialogue pool; `likes` selects gift affinity. Add an entry and wire
`daughterId` on a port.

### `src/data/treasure.json`

`treasures` (20), `fragments` (12 chains × 3), and `cities` (4). Treasure has
lon/lat, clue text, gold and item. A fragment chain sharing a `city` reveals that
city when all three are found. Cities have culture, danger and a reward.

### `src/data/quests.json`

Templates use placeholders (`{target}`, `{origin}`, `{dest}`, `{good}`, `{qty}`)
and are expanded into 40 live contracts at world creation. Types: escort,
intercept, rescue, smuggle, bounty, hunt, explore, treasure, conquest,
delivery. Rewards are `gold:[min,max]`, `fame`, optional `item`.

### `src/data/tales.json`
One entry per port id: `"port_id": ["Title", "The story, told by somebody who lives there."]`.
A port without an entry simply never offers one.

### `src/data/codex.json`

`category`, `title`, `text`. Categories become codex tabs.

## Adding a port

1. Append to `ports.json` (or call `registerContent('ports', [...])`).
2. Add the port's `lat`/`lon`, which place it on the map, and a `coords` object,
   which validation requires.
3. Optional: add a daughter with `port: "your_port"` and set `daughterId`.
4. Optional: give it a style/type. `village`, `mission` and `haven` get distinct
   building sets and interaction labels.
5. Run `npm test` — `validateContent()` will fail if required fields are missing.

The town layout generator is deterministic from the port id, so the same port
always builds the same streets, guard patrols and interaction points.

## Localisation

The code is written in English. `tools/extract-strings.mjs` gathers everything a
player can read into `src/locales/en.json`, as arrays under `ui`, `game`, `sim`,
`scene` and `data` (5,374 entries). `es.json` and `fr.json` are flat maps from the
English text to the translation, with `{0}`, `{1}` for what is filled in during play.
`core/phrasebook.js` swaps the words as they reach the page.

To add a language, write `src/locales/xx.json` in the same form and name it in
`LOCALES` in `src/core/i18n.js`:

```js
xx: { name: 'My Language', load: () => import('../locales/xx.json') },
```

`await setLocale('xx')` fetches and applies it. Anything missing is shown in English:
`missed()` lists lines shown untranslated so far, and `half()` lists English left
inside a translated line. The settings screen lists locales from `LOCALES`.

## Save migrations

`SAVE_VERSION` in `sim/config.js` is 6, and the chain in `core/save.js` runs from
v1 to v6. For the next format, raise it to 7 and add a step at the end, keyed by the
version it upgrades from:

```js
6: (d) => { d.newSystem = d.newSystem || {}; v = 7; return d; },
```

Saves are plain JSON; `SaveManager.export()` and `import()` give testers a
file-based backup path.

## Events

`world.events` is an `EventBus`. Useful events: `day`, `newYear`, `aged`,
`storm`, `lightning`, `worldEvent`, `specialShip`, `crew`,
`specialist`, `mutiny`, `morale`, `trade`, `invest`, `shipSunk`, `nemesisHunt`,
`nemesisNear`, `questAccepted`, `questComplete`, `questFailed`, `fragmentFound`,
`cityDiscovered`, `cityCleared`, `treasureFound`, `romance`, `married`,
`reputation`, `routeProfit`, `log`.

```js
world.events.on('questComplete', ({ quest }) => console.log(quest.title));
```

## UI hooks and QA API

`window.__GAME__` exposes the running game for mods and tests:

```js
await __GAME__.newGame({ era:'1680', specialty:'Navigation', nation:'England' });
__GAME__.state();               // compact world snapshot
await __GAME__.step(1/60, 60);  // deterministic manual ticks
await __GAME__.save('slot'); await __GAME__.load('slot');
__GAME__.click('open-market');  // drive any UI action
```

This is also how the headless QA scripts complete every mode without a human.

## Art and audio

Sounds are ordinary Ogg files in `public/audio/` and can be replaced by name;
tunes are text in `core/score.js` (see `docs/AUDIO.md`). To change a
mesh or material, edit the builders directly.
