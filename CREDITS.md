# Credits and third-party assets

Age of Gold's code, design, UI, score and original geometry and textures are MIT
licensed (see `LICENSE`). Third-party material is CC0 1.0:

- **World assets** from Poly Haven and MakeHuman / MPFB2, in
  `public/assets/world/` (below).
- **Quaternius** animations, models and the older outfits, in
  `public/assets/quaternius/`, with their licence texts in
  `public/assets/quaternius/licenses/` (below).
- **Sound recordings**, in `public/audio/`, credited one by one in
  [`public/audio/CREDITS.md`](public/audio/CREDITS.md).

## World assets (`public/assets/world/`)

Everything here is rebuilt by a script in `tools/`; each script's header gives
the command.

- **Poly Haven, CC0 1.0** ([polyhaven.com](https://polyhaven.com)) — ground,
  wall, roof and timber materials (`build-world-textures.py`), rock scans
  (`build-world-rocks.py`), street props (`build-world-props.py`), ship models
  re-rigged with our own sails and yards (`build-world-ships.py`), and the
  scanned plants that the foliage atlas is rendered from
  (`build-world-foliage.py`; palms and bananas are modelled in that script).
- **MakeHuman / MPFB2, CC0 output and CC0 asset packs**
  ([makehumancommunity.org](http://www.makehumancommunity.org)) — body shapes,
  skins, hair and a few garments of the 25 townsfolk (`build-world-people.py`),
  and the expression units behind their faces (`build-world-faces.py`). Most
  period clothing is cut in our own script.
- **Own work** — the animals (`build-world-fauna.py`, `fauna_cast.py`) and their
  calls (`build-calls.py`), all
  weapons, buildings, the lost cities, the ballroom and every effect.
- People move with Quaternius' Universal Animation Library (below).

## Quaternius — CC0 1.0 Universal (public domain dedication)

Source: [quaternius.com](https://quaternius.com) · [poly.pizza/@Quaternius](https://poly.pizza/u/Quaternius) ·
[itch.io](https://quaternius.itch.io). Every copied file was checked against
its pack `License*.txt` / the library manifest (`CC0-1.0`). No licence-restricted Quaternius kits and no `poly-pizza-ccby` models are
included.

### Characters — Modular Character Outfits: Fantasy (Standard, CC0 1.0)

Source: `Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Modular Parts/`
from the staged CC0 pack.

- **Native-part role recipes** (`public/assets/quaternius/characters/recipes/*.gltf` +
  `.bin`): 14 skinned recipes (8 male, 6 female), each assembled by
  `tools/build-character-recipes.py` (Blender 5.2.6 LTS) from the 26 native
  Quaternius modular meshes — Peasant/Ranger `Body`, `Arms`, `Arms_Bracer`,
  `Legs`, `Feet`, `Feet_Boots`, `Feet_Kneepads`, `Body_Belts`, `Head_Hood` and
  `Acc_Pauldron(s)` — plus the matching Universal Base Characters head/hands,
  eyes and eyebrows. Recipes cross-mix Peasant and Ranger parts, keep the
  65-joint Quaternius skin and contain no procedural garment geometry and no
  embedded image data.
- **Styled native atlas variants** (`public/assets/quaternius/characters/tex/`):
  `tools/build-character-textures.py` reads the native 4096 px
  `T_Peasant_{BaseColor,Normal,ORM}` and `T_Ranger_{BaseColor,Normal,ORM}`
  atlases from the same pack, segments cloth / leather / metal regions and
  emits 512 px per-role `BaseColor` variants (29 roles plus 24 nation-uniform
  and settlement dress-tier override colours) with subtle damask, stripe,
  weave or patch patterns and wear/grime treatment. Native Normal/ORM maps,
  skin, eye and hair maps from Universal Base Characters are shipped unchanged
  apart from standard JPEG resizing; the neutral native hair mask is tinted
  with the Universal Base Characters natural brown colour.
- **Legacy joined reference meshes** (`public/assets/quaternius/characters/outfits/`):
  `{Male_Peasant,Female_Peasant,Male_Ranger,Female_Ranger}.glb` remain as the
  earlier Blender-joined single-mesh references (65-joint skin, native CC0
  textures embedded, Universal Base Characters head/hand geometry fitted),
  kept for compatibility with the existing immersion asset test rather than
  used for runtime role outfits.
- Licence: `public/assets/quaternius/licenses/ModularCharacterOutfits_License_Standard.txt`
  and `public/assets/quaternius/licenses/UniversalBaseCharacters_License_Standard.txt`.

### Characters — Universal Base Characters (Standard, CC0 1.0)

Source files: `Universal Base Characters[Standard]/Base Characters/Godot - UE/`
(`Superhero_Male_FullBody.gltf`, `Superhero_Female_FullBody.gltf`) and
`Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/`
(`Hair_SimpleParted`, `Hair_Buzzed`, `Hair_Beard`, `Hair_Long`, `Hair_Buns`,
`Hair_BuzzedFemale`, plus eyes/eyebrows) from the Quaternius Universal Base
Characters pack in the staged CC0 library.

- Head/neck, eyes, eyebrows and male forearms/hands are merged into the 14
  native role recipes; female native arm meshes already include gloved hands.
  In these spare recipes the player hero uses the simple native Peasant outfit only (off-white shirt,
  brown breeches/boots, small belt gear, simple parted hair) per the owner's
  direction; the optional staged CC0-AI donors
  (Grab3D pirate captain, Mint tricorn) are not copied into or loaded by the
  project.
- The six hairstyle/beard meshes are shipped as rigid Head-attached GLBs in
  `public/assets/quaternius/characters/accessories/hair_{male,female}_*.glb`
  (no second skeleton). `accessories/fp_arm.glb` is a rigid first-person
  forearm/bracer/glove view-model cut from the native Male Ranger Arms +
  Arms_Bracer meshes and styled with the captain palette; it is still loaded,
  but the first-person view now uses the captain's own arms
  (`src/render/fpArms.js`). Skin, eye, hair and
  eyebrow textures are the native Universal Base Characters maps.
- No native tricorn, bicorne, bandana, cap or other period hat mesh exists in
  these packs, so those procedural hats were removed and period headwear is
  omitted from these outfits (the townsfolk of `people.js` have their own);
  roles use the native Ranger hood (priest, scoundrel, refugee) and
  native hairstyles/beards instead.

### Garments — Age of Gold garment foundry (original, derived from the CC0 Universal Base Characters mannequin)

- **Foundry outfits** (`public/assets/quaternius/characters/foundry/`):
  `m_foundry_hero.glb` (male hero: white linen shirt, brown twill breeches,
  leather belt band, tall brown boots), `f_foundry_hero.glb` (female hero,
  same parametric garments) and `m_foundry_waistcoat.glb` (second proof:
  sleeveless V-neck waistcoat with flared hip hem layered over the hero
  outfit). All three are skinned GLBs with the 65-joint Quaternius/UAL bone
  names, no embedded images, and geometry built by
  `tools/build-foundry-garments.py` (headless Blender 5.2.6 LTS) from
  **duplicated regions of the Quaternius Universal Base Characters body**
  (CC0 1.0): torso/arms for the shirt, hips/legs for the breeches, calves/feet
  for the boots, a waist band for the belt and torso for the waistcoat, each
  smoothed/offset along body normals, finished with extruded hems, cuffs,
  collar/neck opening, boot cuffs and waist/hem treatments, solidified, and
  skinned by nearest-face barycentric weight transfer from the base body.
  Recipe parameters (slices, landmarks, offsets, solidify, features, filters,
  materials, outfit compositions) live in `src/data/garment_recipes.json`.
  No box/cylinder/sphere clothing shells and no CC0-AI donors are used.
- **Foundry PBR textures** (`public/assets/quaternius/characters/tex/T_Foundry_*`):
  15 maps (BaseColor, Normal, ORM for `Shirt`, `Breeches`, `Belt`, `Boots`,
  `Waistcoat`) generated procedurally by `tools/build-foundry-textures.py`
  from palette/weave definitions in `src/data/garment_recipes.json`, named in
  the same `T_*_{BaseColor,Normal,ORM}` convention as the native Quaternius
  atlases. They are original Age of Gold assets (MIT), not third-party artwork.
- **Validation / capture:** `tools/validate-foundry.py` checks the skinned-GLB
  contract and samples 20 UAL clips across 119 frames per outfit for
  deformation integrity (`docs/qa/foundry-validation.json`);
  `scripts/foundry-shots.mjs` renders the 1080p
  `docs/screenshots/gauntlet-foundry-*.png` evidence and writes
  `docs/qa/foundry-shots.json`.

### Animation — Universal Animation Library 1 & 2 (CC0 1.0)

`public/assets/quaternius/characters/anims/ual1.glb`, `ual2.glb`

- 85 in-place skeletal clips retargeted by bone name onto the 65-bone outfit
  rig at runtime: locomotion (idle, walk, jog, sprint, crouch), talk, sword
  draw/attack/combo/block/hit/death, pistol aim/idle/fire/reload, roll, punch/kick,
  dance, cheer, pick-up, farm/chop/fix/carry/lantern/push work loops, folding arms
  and rail leaning.
- Licence: `licenses/UniversalAnimationLibrary_License.txt`,
  `licenses/UniversalAnimationLibrary2_License.txt`.

### Poly Pizza individual models by Quaternius (CC0 1.0)

Each file is an individual `CC0-1.0` model from the staged Poly Pizza mirror
(`manifest.csv` licence column checked). Filenames keep the Poly Pizza slug.

- **Flora** (`public/assets/quaternius/nature/`): four palm variants
  (`Palm-Tree-A6cKJYFsIb`, `Palm-Tree-DsrrAYmucG`, `Palm-Tree-nr1B5DbICA`,
  `Palm-Tree-P0tgwyXBgr`), `Fern-jqcanvH7D6`, `Bush-92EytlU1El`,
  `Flower-Bushes-1X06RgvSr6`, `Grass-AkGoA1SaHA`, `Grass-Small-9TA7f3dgU8`,
  `Rock-Large-54jZKTAt5p`, `Rock-Large-d2VWOdthtR`, `Rock-Moss-Oar39tFugM`,
  `Tree-Stump-with-Moss-nFvEbUX6LE`, `Tree-Blob-j0byyoIGOv`, `Bamboo-xBPj13w3JQ`.
- **Broadleaf trees** (`public/assets/quaternius/nature/trees/`):
  `CommonTree_1`, `CommonTree_2`, `CommonTree_3` from Quaternius' **Stylized
  Nature MegaKit (Standard, CC0 1.0)** in its provided glTF form, with the
  3.8-4.2 MB bark PNGs resized to 1024/512 px JPEG and the alpha-masked leaf map
  kept PNG. Licence:
  `public/assets/quaternius/licenses/StylizedNatureMegaKit_License_Standard.txt`.
- **Fauna** (`public/assets/quaternius/animals/`): `Crab-Enemy-Gs3yfsV5lB`,
  `Dolphin-3LzFgI3GLO`, `Shark-AyHTK3zUSG`, `Manta-ray-yzD8b7ZHZm`,
  `Whale-JGFwp6xWgk`, `Dog-2kUk0QqpCg`, `Cat-2f54vbV0In`, `Horse-D3hAeqeDBE`,
  `Chicken-ineV9pU5VL`, `Pig-TNvG3QUFlp`, `Sheep-C39AUXUUes`,
  `Bird-gYYC0gYMnw`, `Pigeon-9NGlBTpDEr`, `Cow-26zM1outCr`.
- **Props** (`public/assets/quaternius/props/`): `Barrel-Eko3cjAMW9`,
  `Crate-3OEFd1AWfa`, `Cannon-J15vlPVvKK`, `Anchor-ejWQny9Gcz`,
  `Market-Stalls-4ZAhRv2tLG`, `Hut-I0IzdnH2iN`, `Well-QlqncKYxXb`,
  `Cart-l7bDe7ak6j`, `Boat-5UEl54KsuC`, `Chest-with-Gold-haqf9qoiOG`,
  `Banner-Wall-dQjx8fBjIl`.

### How the assets are used

- `src/render/people.js` draws everybody you normally meet: the 25 MakeHuman
  people of `public/assets/world/people/`, moved by the two UAL libraries. Towns
  and ships' companies are a baked-animation `Crowd`; the captain, duellists and
  set-piece figures have live skeletons.
- `src/render/assets.js` loads the two UAL libraries, the six rigid hair
  accessories, the older first-person arm view-model and the placed
  flora/fauna/props once into Babylon asset containers. The 14 native-part
  recipe glTFs and the 3 foundry GLBs are spares: `loadSpareOutfits()` fetches
  them at boot only if the people could not be loaded. A shared texture pool
  (`characters/tex/`) then assigns per-role cloth BaseColor variants, the
  generated `T_Foundry_*` maps for `MI_Foundry_*` materials, plus shared
  Normal/ORM/skin/hair/eye maps at instantiation, so no image data is
  duplicated per recipe.
- `src/render/character.js` prefers a person from `people.js` for every role.
  A native recipe or foundry outfit is worn only when the people are missing or
  an outfit is forced (`opts.outfit`), as `scripts/foundry-shots.mjs` does for
  its proof shots. On that spare path the captain maps to
  `m_foundry_hero`/`f_foundry_hero` and other roles to their native recipes,
  with `ROLE_CFG`/`PALETTES` from `src/data/character_styles.json`. No
  procedural coats, robes, gowns, corsets, aprons, wigs or hats are built. A
  minimal unclothed fallback body remains for characters requested at low
  quality or when no rigged asset can be had.
- `src/render/fpArms.js` (`createFirstPersonArms`) cuts the first-person arms
  from the captain's own body.
- `src/render/port.js` merges static town/vegetation/prop geometry by material
  for performance; dynamic characters, fauna and banners opt out.
- `src/render/herd.js` drives the animal bodies built by
  `tools/build-world-fauna.py` through shared gait clips and matrix textures;
  `src/render/fauna.js` places them on land, shore, in harbours and at sea.
- `src/render/shipsPhoto.js` builds ships on the re-rigged Poly Haven hulls, with
  our own spars, sails and rigging; `src/render/shipcrew.js` mans them from the
  `people.js` crowd. The procedural hulls of `src/render/ship.js` are used when
  those hulls cannot be loaded.
- `src/render/weapons.js` is original procedural geometry (no third-party weapon
  models).

## Dependencies

- [Babylon.js](https://www.babylonjs.com/) `@babylonjs/core` and
  `@babylonjs/loaders` (Apache-2.0) — rendering and glTF loading.
- [glslang](https://github.com/KhronosGroup/glslang) (BSD-3-Clause and others) and
  [Tint](https://dawn.googlesource.com/tint) (BSD-3-Clause), as built and
  distributed with Babylon.js — they translate shaders for WebGPU in the browser.
- Vite, Vitest and Playwright Core (MIT / Apache-2.0) — build and QA tooling.

## Design lineage

Inspired by *Sid Meier's Pirates!* (MicroProse 1987; Firaxis 2004). The
Assassin's Creed IV: Black Flag benchmark is a look-and-feel target only; no
Ubisoft assets, names, story, music or UI are used. All additions are original
or CC0.

## Motion capture

* **How people walk and stand** — [The 100STYLE Dataset](https://zenodo.org/records/8127870), Ian Mason
  (Mason, Starke and Komura, *Real-Time Style Modelling of Human Locomotion via Feature-Wise Transformations
  and Local Motion Phases*, 2022). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed for the game by
  `tools/build-motion.py`: carried over to our skeleton, cut to a few strides or seconds and closed into loops,
  stoops and bowed heads eased, stances opened and given a slow shift of weight. In `public/assets/motion/`.
