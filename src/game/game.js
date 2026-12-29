// Game orchestrator: owns the Babylon scene, the simulated world, the player's
// ship body and every gameplay mode (sailing, naval battle, boarding, deck duel,
// port exploration, market/tavern/shipwright/governor, courtship dance, stealth,
// land battle, treasure digging, lost cities, retirement and dynasty).
import { repulsed, gaolbreak, remember, escaped, brokeOff } from '../sim/deeds.js';
import { ride } from '../sim/buoyancy.js';
import { rescued } from '../sim/chases.js';
import { prisonerIn, describePrisoner, deliverPrisoner, papersIn, readPapers, villainNews } from '../sim/raids.js';
import {
  Vector3, Matrix, Plane, Color3, MeshBuilder, StandardMaterial, Ray,
  ParticleSystem, DynamicTexture, Color4, TransformNode, PointLight,
} from '@babylonjs/core';
import { Mat } from '../render/materials.js';
import { createRenderer, QualityController } from '../render/scene.js';
import { FFTOcean } from '../render/ocean.js';
import { SkySystem } from '../render/sky.js';
import { buildShipMesh, ShipBody, pointOfSail } from '../render/ship.js';
import { currentAt, OUTER } from '../sim/currents.js';
import { overheard } from '../sim/banter.js';
import { Hunt, compassPoint, degrees } from '../sim/hunt.js';
import { GAME, inSights, shotChance, Jaguar } from '../sim/wilds.js';
import { RuinTraps, ROOMS } from '../sim/ruins.js';
import { RELICS, onFace } from '../sim/ascent.js';
import { advance, finish } from '../core/steps.js';
import { Ruins } from '../render/ruins.js';
import { armHoles } from '../render/architecture.js';
import { buildPortVisuals, distantIslandSteps, generateTownLayout, islandHeightAt, walkHeightAt, shipLamps, hangLamps } from '../render/port.js';
import { createOceanWildlife } from '../render/fauna.js';
import { createCharacter, prewarmCharacters } from '../render/character.js';
import { loadTerrainTextures, groundAt, rawHeight } from '../render/terrain.js';
import { landfall } from '../sim/ranges.js';
import { Mainland } from '../render/mainland.js';
import { behindHills } from '../render/horizon.js';
import { loadRocks } from '../render/rocks.js';
import { loadProps } from '../render/dressing.js';
import { loadPeople, limberUp, peopleReady, personFor, hashSeed, kinOf, wardrobeDye, dyeColor } from '../render/people.js';
import { ShipHands } from '../render/shipcrew.js';
import { loadAnimals } from '../render/herd.js';
import { tradeLabel, townName } from '../sim/gossip.js';
import { theNation } from '../sim/nations.js';
import { moorShips } from './harbour.js';
import { Converse, hostShot } from './converse.js';
import { loadShips, shipsReady, prewarmHulls, DUEL_VIEW, DUEL_LOOK } from '../render/shipsPhoto.js';
import { setFoliageWind, subject } from '../render/foliage.js';
import { forestDensity } from '../render/terrain.js';
import { loadQuaterniusAssets, loadSpareOutfits, assetStats, getAssetLib, getClipMeta } from '../render/assets.js';
import { weaponLoadout, effectiveLoadout, buyWeapon, equipWeapon, weaponStockFor, rollWeaponDiscovery, slotForItem, allWeapons } from '../sim/weapons.js';
import { reformed, townProfile, townMoodLine, sortOfTown } from '../sim/towns.js';
import { createTownGI, createGodRays } from '../render/gi.js';
import { NightWatch, Companies } from '../render/fieldops.js';
import { setBreeze } from '../render/faces.js';
import { comeRound } from '../render/townlife.js';
import { Footwork } from '../render/footwork.js';
import { Stunts } from '../render/stunts.js';
import { NavalEffects } from '../render/naval.js';
import { createFirstPersonArms } from '../render/fpArms.js';
import { sailShown } from '../sim/topmen.js';
import { hurricaneStrain, galeStrain } from '../sim/hurricane.js';
import { Afloat } from './afloat.js';
import { Soundscape } from './soundscape.js';
import { seasonHand } from '../sim/hands.js';
import { customsStop, customsChoice } from '../sim/customs.js';
import { Runners, runOffers, buyerAt, perHand, cellarDoor, landGoods, dropGoods, askPrices, knownRoutes } from '../sim/smuggle.js';
import { buildSimpleShip } from './scenes.js';
import { buildBallroom, buildRuinScene, buildDigSite } from '../render/setpieces.js';
import { shipTaken, requestLetter, pardon } from '../sim/standing.js';
import { layUp } from '../sim/layup.js';
import { Underwater } from '../render/underwater.js';
import { buildRoom, readyRooms, roomFor } from '../render/rooms.js';
import { captureNemesis, decideFate, captives, petition, intercepted, shiftFlag, shipwreck, towPort } from '../sim/fates.js';
import { Input, DEFAULT_BINDINGS } from '../core/input.js';
import { AudioEngine } from '../core/audio.js';
import { Settings } from '../core/settings.js';
import { SaveManager, migrate, newCareer, autoSlot, newSlot } from '../core/save.js';
import { RNG, clamp, fmt } from '../core/rng.js';
import { World } from '../sim/world.js';
import { avoidIslands, portPosition, islandReach, toOpenWater, landDistance, isIsle } from '../sim/geography.js';
import { PLAYER, WORLD, TIME, SHIP, CREW, FAME, dateParts, fameTitle, DIFFICULTY, ECONOMY } from '../sim/config.js';
import { GOOD_BY_ID,
  SHIP_BY_ID, PORTS, PORT_BY_ID, DAUGHTER_BY_ID, NEMESES, NEMESIS_BY_ID,
  ITEM_BY_ID, GOODS, CITIES, TREASURES,
} from '../sim/content.js';
import { addFame, derivedStats, learnSkill, retirementSummary, createHeir, pushLog } from '../sim/player.js';
import { trade, priceFor, victual, borrow, repay, deposit, withdraw, investWarehouse, warehouseDeposit, warehouseWithdraw, cargoFree, buyItem, availabilityForShipyard, createTradeRoute, bestSellPorts } from '../sim/economy.js';
import { hireCrew, crewReport, buyRound, adjustMorale, crewCasualties, tire, sharePlunder, crewVigour } from '../sim/crew.js';
import { gunsLeft, strikeAngle } from '../sim/combat.js';
import { Consorts } from './consorts.js';
import { CompanyDesk } from './companyDesk.js';
import { askCrier, takePart, storyFor, GIFT, TIP } from '../sim/happenings.js';
import { inCompany, forHire } from '../sim/company.js';
import { SeaGuns } from './seaguns.js';
import { DeckFight, mettleOf, restingPlace } from '../sim/deckfight.js';
import { battery } from '../sim/gunnery.js';
import { lightWindows } from '../render/architecture.js';
import { CONTEXTS, label } from '../core/keymap.js';
import { KeyCaps, listenForKey, nameOf } from '../ui/keys.js';
import { PadNav } from '../ui/padnav.js';
import { TouchHud, fillScreen } from '../ui/touch.js';
import { standBy, watchAway } from './away.js';
import { Lessons } from './lessons.js';
import { gather, hindrance } from '../sim/allsail.js';
import { skirt, standsClear } from '../sim/skirt.js';
import { firstHarbour, firstStanding, spares } from '../sim/firstvoyage.js';
import { Waymark } from '../ui/waymark.js';
import { face, answer } from './ruin.js';
import { fortGuns } from './fortress.js';
import { Watchmen } from './watchmen.js';
import { startPractice } from './practice.js';
import { confer } from '../sim/honours.js';
import { carryEnvoy, overWhat } from '../sim/affairs.js';
import { keeps, sceneOf, momentOf, ashore, warnOf, resume } from './resume.js';
import { signOn, legendBeaten } from '../sim/legends.js';
import { applyMod } from '../sim/mods.js';
import { pickMod, dropMod, takeMod } from '../ui/mods.js';
import { setReader } from '../ui/reader.js';
import { hail, hailed, atHome } from './hail.js';
import * as jailbreak from './jailbreak.js';
import { givesUp, clockOf, sated, sailFoe, captainSkill, bears, reloadTime, drawnClear, ESCAPE_RANGE, HEELS, REST } from '../sim/seafight.js';
import { taleOf, hasHeard, tellsTales, hearTale } from '../sim/tales.js';
import { homePort, homeOfDaughter, placeKey, settlementAt, storied, factorAt, unwelcome } from '../sim/settlements.js';
import { tavernWord, plateWord, planters, warn } from '../sim/history.js';
import { resolveBroadside, deedWorth, hullTick, rigFactor, salvageShip, addPrizeToFleet, sellPrize, switchFlagship, repairShip, fitUpgrade, buyShip, repairCost, SHOT_TYPES } from '../sim/combat.js';
import { DuelState, captainSkillFor, duelSkill } from '../sim/duel.js';
import { DanceState, GIFTS, LEAD_IN, applyDanceResult, marry, marryThreshold, answerOf, comeHome, isWife } from '../sim/dance.js';
import { StealthState } from '../sim/stealth.js';
import { STEADY, LandBattle } from '../sim/landbattle.js';
import { DigState, unfoundTreasures, nearestTreasure, treasureWorldPos, cityWorldPos, claimTreasure, LostCityRun, knownMaps, cityChainStatus } from '../sim/treasure.js';
import { useLandmark, landmarkOffer, SPOTS } from '../sim/landmarks.js';
import { deckAt, atDock } from '../render/quays.js';
import { shoreDeck, shoreSpot, stairBlocks, onTower } from '../render/shoreline.js';
import { KIN, kinAct, bringHome, nemesisYields, fatherBehind } from '../sim/kin.js';
import { clueNow, fragmentsAt, termsFor, recoverFragment, rumourLead, promisedFragment, noteLead, doorOf, doorNotes, buyChart, chartAmongPapers, giveChart, hoardDirections, cityDirections } from '../sim/clues.js';
import { frontOf } from '../render/townplan.js';
import { governorMissions, acceptQuest, completeQuest, questMarkers, notifyQuest, localErrand } from '../sim/quests.js';
import { capturePort, factionsAtWar } from '../sim/politics.js';
import { spawnEncounter, nearbyShips, spawnNemesisAt, seeksFight, triumph } from '../sim/ai.js';
import { BattleReplay } from '../sim/replay.js';
import { UI } from '../ui/ui.js';
import { setLocale } from '../core/i18n.js';

const NATION_COLORS = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#6c6c6c', Native: '#5f8a4c' };

/** Which way a cut on each line swings. */
const CUT = { high: 'swordAttackC', mid: 'swordThrust', low: 'swordAttackD', left: 'swordAttackB', right: 'swordCutRight' };
const TAUNTS = ['You fence like a clerk!', 'Is that a sword or a soup spoon?', 'My grandmother parries better, and she is dead!', 'Strike, sir, or strike your colours!', 'I have had harder fights with a hammock!', 'Shall I wait while you find the sharp end?'];

// How each story rival is cast.
const NEMESIS_LOOK = { montalban: 'governor', raymondo: 'merchant', mendoza: 'guard', black_bart: 'pirate' };

/** The least elevation (radians) at which a line back from the captain clears the ground behind. */
export function hillRise(heightAt, target, yaw, reach, clear = 0.7) {
  let up = -Math.PI / 2;
  for (let i = 2; i <= 9; i++) { const d = reach * i / 9; up = Math.max(up, Math.atan2(heightAt(target.x - Math.sin(yaw) * d, target.z - Math.cos(yaw) * d) + clear - target.y, d)); }
  return up;
}

/** One word for what a squad is doing, read off the field. */
function squadState(q, battle) {
  if (q.morale < (q.side === 'enemy' ? STEADY : 34)) return 'wavering';
  if (q.side === 'enemy' && (q.still || 0) >= 0.4 && q.order.type !== 'charge') return q.cover > 0.25 ? 'steady, in cover' : 'steady'; // charge these and they will be waiting
  if (q.gun) return (q.still || 0) < 2 ? 'hauling the gun' : q.ready || q.gunTimer <= 0 ? 'gun laid' : 'loading';
  if (q.order.type === 'charge') return 'charging';
  return q.cover > 0.25 ? 'in cover' : q.led ? 'with you' : (q.still || 0) < 0.4 ? 'marching' : 'in the open';
}

const GIRTH = 0.45; // half the room a man needs between two walls
/** What to do next on a night raid, and where it lies. */
function stealthGoal(st) {
  if (st.alarm && st.runners) return { text: 'Lose them, or make the boat', at: st.exit };
  if (st.runners) { const r = st.runners; return r.carried && !(r.stock && !r.near({ x: r.boat.x, z: r.boat.z }, 1e9).length) ? { text: `The cellar door, ${r.carried}t of ${r.stock + r.carried}t on their shoulders`, at: r.door } : r.stock && r.out.length ? { text: `Back to the boat for the other ${r.stock}t`, at: st.exit } : { text: 'Back to the boat', at: st.exit }; }
  if (st.alarm) return { text: 'Break their line of sight, or make the boat', at: st.exit };
  if (!st.prisonerFreed && !st.empty) return { text: st.camp ? 'Reach the prisoner' : st.keys ? 'Open the cell' : 'Reach the gaol', at: st.prison };
  if (!st.papers && st.desk && !st.prisonerFreed) return { text: 'The governor\u2019s papers', at: st.desk };
  return { text: 'Back to the boat', at: st.exit };
}

// Mothers at bay, by kind: what the captain is told when she faces him, and when she has had enough.
const WARNED = {
  pig: 'The sow has put herself between you and her litter. Back away.', cow: 'The cow lowers her head. There is a calf behind her. Go round.', tapir: 'The tapir has young with her, and is showing you her teeth. Back away.',
  donkey: 'The jenny lays her ears flat. That is her foal you are walking towards.', dog: 'The mother stands over her puppies with her lip curled. Leave them be.', crocodile: 'Small eyes at the waterline, and then the large ones. She has hatchlings. Back away.',
};
const GORED = {
  pig: 'The sow opens your thigh and goes back to her litter. You will not be running for a while.', cow: 'The cow puts you in the dust and stands over the place. You will not be running for a while.', tapir: 'The tapir goes over you like a cask down a ramp. You will not be running for a while.',
  donkey: 'She turns round and lets you have both heels. You will not be running for a while.', dog: 'The bitch takes a piece out of your calf and keeps it. You will not be running for a while.',
};

/** John Smith, John Smith II, John Smith III: the family keeps its name. */
const heirName = (name) => { const N = ['', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'], m = String(name).match(/^(.*?) (II|III|IV|V|VI|VII|VIII|IX)$/); return (m ? `${m[1]} ${N[N.indexOf(m[2]) + 1]}` : `${name} II`).slice(0, 24); };

export class Game {
  constructor(canvas, { autoStart = true } = {}) {
    this.canvas = canvas;
    this.autoStart = autoStart;
    this.settings = new Settings(); for (const m of this.settings.data.mods || []) try { applyMod(m); } catch (err) { console.warn('[mods]', m?.name, err); }
    if (this.settings.data.locale !== 'en') setLocale(this.settings.data.locale);
    this.saves = new SaveManager();
    this.audio = new AudioEngine();
    this.soundscape = new Soundscape(this);
    this.mode = 'boot';
    this.world = null;
    this.uiState = { marketTab: 'buy', logTab: 'journal', codexTab: 'Sailing' };
    this.createDraft = { name: 'Rafael Valdez', specialty: 'Swordfighting', nation: 'England', era: '1680' };
    this.layouts = new Map();
    this.portVisuals = new Map();
    this.aiVisuals = new Map(); this.consorts = new Consorts(this); this.company = new CompanyDesk(this);
    this.islandVisuals = new Map();
    this.paused = false;
    this.uiPaused = false;
    this._tutorialStep = 0; this.lessons = new Lessons(this); // 99 silences them, for scripts
    this._autosaveClock = 0;
    this._fps = 60;
    this.allowEscapeClose = true;
    this._panelReturn = null;
    this.frame = 0;
    // On-foot adventure state: third/first-person view, first-person arms rig,
    // drawn weapon and delayed reload/muzzle effects.
    this.portView = 'third';
    this.fpRig = null;
    this.cameraYaw = Math.PI; this.cameraPitch = 0.12; // a raid from the sea may be the first time ashore
    this.charHeading = Math.PI;
    this.cameraCollision = null;
    this.portCombat = { drawn: 'none', ammo: 1, reload: 0, reloadMax: 1, cooldown: 0, combo: 0, log: [], lastShot: null };
    this._muzzleFx = [];
  }

  async init() {
    this.renderer = await createRenderer(this.canvas, { quality: this.settings.data.quality }); this.canvas = this.renderer.engine.getRenderingCanvas?.() || this.canvas;
    this.scene = this.renderer.scene;
    this.camera = this.renderer.camera;
    hangLamps(this.scene, this.renderer.quality);
    this.ocean = new FFTOcean(this.scene, { quality: this.renderer.quality });
    this.sky = new SkySystem(this.scene, { renderer: this.renderer });
    this.naval = new NavalEffects(this.scene); this.fires = [];
    if (this.renderer.hdr) this.godRays = createGodRays(this.scene, this.camera, this.renderer.engine);
    this.depths = new Underwater(this.scene, { ocean: this.ocean, sky: this.sky, rays: this.godRays });
    // Quaternius CC0 library: rigged outfits, Universal Animation clips and the
    // selected flora/fauna/prop models. Boot waits for it so the first frame
    // of the title/game never pops between primitive and rigged characters.
    const progress = (pct, label) => {
      const fill = document.getElementById('loading-fill');
      if (fill) fill.style.width = `${Math.round(pct * 100)}%`;
      const txt = document.getElementById('loading-text');
      if (txt && label) txt.textContent = label;
    };
    try {
      this.assets = await loadQuaterniusAssets(this.scene, { onProgress: (pct, label) => progress(pct * 0.2, label) }); // a fifth of the cargo; the rest is below
    } catch (err) {
      console.warn('[assets] Quaternius library failed, using procedural fallback:', err?.message || err);
      this.assets = null;
    }
    // Photoscanned ground and rocks; the world still works without them.
    let stowed = 0.2; progress(stowed, 'Raising the Caribbean…'); const stow = (share, job) => job.finally(() => { stowed += share; progress(stowed); }); // shares by weight of files
    const scans = await Promise.allSettled([
      stow(0.06, loadTerrainTextures(this.scene, { size: this.renderer.quality === 'low' ? 512 : 1024 })),
      stow(0.01, loadRocks(this.scene)),
      stow(0.19, loadShips(this.scene)),
      stow(0.02, loadProps(this.scene)),
      stow(0.41, loadPeople(this.scene)),
      stow(0.11, loadAnimals(this.scene)),
    ]);
    if (!peopleReady()) await loadSpareOutfits(this.scene);
    for (const r of scans) if (r.status === 'rejected') console.warn('[world] scanned asset unavailable:', r.reason?.message || r.reason);
    try {
      this.fpRig = createFirstPersonArms(this.scene, this.camera);
      this.fpRig.setEnabled(false);
    } catch (err) { console.warn('[fp] first-person rig unavailable', err?.message || err); this.fpRig = null; }
    // Open-sea escort fauna (dolphins, mantas, shark, gulls, whale).
    try { this.wildlife = createOceanWildlife(this.scene, this.ocean, { quality: this.renderer.quality }); } catch (err) { console.warn('[fauna] sea escort unavailable', err?.message || err); this.wildlife = null; }
    this.input = new Input(this.canvas);
    this.input.sensitivity = this.settings.data.sensitivity;
    this.input.load({ bindings: this.settings.data.bindings, sensitivity: this.settings.data.sensitivity, pads: this.settings.data.pads });
    this.ui = new UI(this); this.keyCaps = new KeyCaps(this.input); this.watchmen = new Watchmen(this); this.padNav = new PadNav(this.ui); this.touch = new TouchHud(this); watchAway(this);
    this.settings.applyAccessibility();
    this.audio.setVolumes({
      music: this.settings.data.musicVolume,
      sfx: this.settings.data.sfxVolume,
      ambient: this.settings.data.ambientVolume,
    });
    this.qualityController = new QualityController(this.renderer);
    this.converse = new Converse(this);
    this._bindWorldEvents();
    this.ui.showLoading(false);
    if (this.autoStart) {
      this.toTitle();
      this.startLoop();
    }
    this.exposeDebugAPI();
    return this;
  }

  startLoop() {
    this._running = true;
    this._frameCount = 0;
    this._frameTimes = new Float32Array(600);
    this._frameTimeIndex = 0;
    let last = performance.now();
    this.renderer.engine.runRenderLoop(() => {
      this._frameCount++;
      const now = performance.now();
      const rawDt = (now - last) / 1000;
      const dt = Math.min(0.1, rawDt);
      last = now;
      if (this._frameTimes) { this._frameTimes[this._frameTimeIndex] = rawDt * 1000; this._frameTimeIndex = (this._frameTimeIndex + 1) % this._frameTimes.length; }
      this._fps = this._fps * 0.95 + (1 / Math.max(0.0001, dt)) * 0.05;
      try {
        this.update(dt);
      } catch (err) {
        console.error('[game update]', err);
        if (!this._errorShown) {
          this._errorShown = true;
          this.ui.toast(`A sea monster ate the simulation: ${err.message}`, 'bad', 9000);
        }
      }
      // One frame that cannot be drawn must not be the last: Babylon stops the loop for good if this throws.
      try { this.renderer.render(); } catch (err) { this._lostFrames = (this._lostFrames || 0) + 1; if (this._lostFrames <= 5) console.error('[game draw]', err?.stack || err); }
    });
    this.scene.onBeforeRenderObservable.add(() => {
      if (this.settings.data.showFps) document.title = `Age of Gold — ${Math.round(this._fps)} fps`;
    });
  }

  _bindWorldEvents() {
    // World events are re-bound whenever a world is created/loaded.
  }

  bindWorld(world) {
    this.world = world; this.bindBathymetry();
    this.world = world;
    world.events = world.events || new (class { on() {} emit() {} })();
    const bus = world.events;
    bus.on('sailHandled', ({ entity: e, news }) => { // canvas gone in a gale, near enough to see
      const v = this.aiVisuals.get(e.id); if (news !== 'split' || !v || Math.hypot(e.x - this.body.x, e.z - this.body.z) > 500) return;
      for (const y of v.aloft?.yards || []) this.naval.tear(Vector3.TransformCoordinates(new Vector3(0, (y.y - 2) * v.aloft.scale.y, v.aloft.rig.sails[y.sail].u * v.aloft.scale.z), v.root.getWorldMatrix())); this.audio.sfx('creak', { pos: v.root.position });
    });
    bus.on('worldEvent', ({ text, kind }) => ['sail', 'port'].includes(this.mode) && !this.lessons.teaching && this.ui?.toast(text, kind === 'war' ? 'bad' : 'info', 6000));
    // Ships of state are news in the waters they cross, or when the captain paid for them.
    bus.on('specialShip', ({ id, message }) => queueMicrotask(() => { const e = this.world?.entities.find((x) => x.id === id), p = this.world?.playerPos, to = e && this.world.ports[e.goalPort]; if (!e || e.sponsored || this.lessons.teaching) return; const q = to && portPosition(to); if (p && (Math.hypot(p.x - e.x, p.z - e.z) < 900 || (q && Math.hypot(p.x - q.x, p.z - q.z) < 700))) this.ui?.toast(message, 'info', 7000); }));
    bus.on('questFailed', ({ quest }) => this.ui?.toast(`Commission lost: ${quest.title}. ${quest.failReason || ''}`.trim(), 'bad', 6000));
    bus.on('questFailed', ({ quest }) => { const of = quest.standing < 0 && this.world?.ports[quest.origin]; if (of) this.ui?.toast(`${of.name} was counting on you. You stand lower there.`, 'bad', 6000); });
    bus.on('convoy', ({ text, bad }) => this.ui?.toast(text, bad ? 'bad' : 'info', 6500));
    bus.on('calm', () => this.ui?.toast('The wind dies. The sails hang like washing.', 'info', 6000));
    bus.on('seaVolley', ({ from, to, res, type }) => { const a = this.aiVisuals.get(from), b = this.aiVisuals.get(to); if (a && b && this.mode !== 'port') this.showBroadside(a, b, res, { type, ally: true }); });
    bus.on('seaAffair', (n) => this.seaAffair(n));
    bus.on('nemesisNear', ({ nemesis, entity }) => this.ui?.toast(entity?.lair ? `${nemesis.name} is lying off ${this.world.ports[entity.lair].name}, and has no quarrel with you today. To start one, close with ${entity.name} and press <kbd>X</kbd>` : nemesis.behavior === 'hunter' ? `Strange sail! ${nemesis.name} has found you.` : nemesis.behavior === 'raider' ? `Strange sail! ${nemesis.name} is keeping you in sight, and no closer.` : `Strange sail! ${nemesis.name} holds the water ahead.`, 'bad', 7000));
    bus.on('nemesisPounces', ({ nemesis }) => this.ui?.toast(`${nemesis.name} has seen enough, and is coming down on you.`, 'bad', 7000));
    bus.on('aged', ({ age }) => { if (age === 36) this.ui?.toast('You are 36. Your sword arm is not what it was.', 'info', 7000); if (age >= PLAYER.retirementAge && !this.world.player.retired) this._ageCall = age >= PLAYER.maxAge ? 'forced' : (age - PLAYER.retirementAge) % 4 === 0 ? 'offer' : this._ageCall; });
    bus.on('nemesisEscaped', ({ nemesis }) => this.ui?.toast(`${nemesis.name} has slipped his irons and gone over the side.`, 'bad', 8000));
    bus.on('hurricane', ({ phase, name, portId }) => {
      if (phase === 'forms') this.ui?.toast(`A hurricane is making in the east. They call it ${name}. Watch the chart.`, 'bad', 9000);
      else if (phase === 'strikes') this.ui?.toast(`${name} has struck ${this.world.ports[portId].name}.`, 'bad', 6000);
      else this.ui?.toast(`${name} has blown itself out.`, 'info', 5000);
    });
    // Only neighbours hear what a governor has done; the rest arrives as gossip.
    bus.on('policy', ({ portId, text }) => { if (this.lessons.teaching) return; const p = this.world?.playerPos, at = portPosition(this.world.ports[portId]); if (p && Math.hypot(p.x - at.x, p.z - at.z) < 1100) this.ui?.toast(text, 'info', 5000); });
    bus.on('storm', () => { this.ui?.toast('Storm front approaching. Reef your sails.', 'bad'); this.audio.sfx('thunder'); });
    bus.on('lightning', () => { if (this.world?.weather.storm > 0.4) this.audio.sfx('thunder'); });
    bus.on('mutiny', () => this.onMutiny()); bus.on('trouble', (ev) => this.company.head(ev)); bus.on('homecoming', (r) => this.company.homecoming(r));
    bus.on('shipSunk', ({ ship }) => this.onShipSunk(ship));
    bus.on('juryRigged', () => this.ui?.toast('Spare canvas bent and the worst holes plugged. She will get us to a yard.', 'good', 6000));
    bus.on('stores', ({ days }) => this.ui?.toast(days > 0 ? `The cook reports stores for ${days} days. Victual at the next port.` : 'The bread room is empty. The crew are on short commons.', 'bad', 7000));
    bus.on('treasureFound', () => { this.audio.sfx('treasure'); });
    bus.on('questComplete', ({ quest }) => { if (quest.envoy) this.envoyAshore(quest); });
    bus.on('questComplete', ({ quest }) => quest.envoy || this.ui?.toast(`Commission complete: ${quest.title} (+${quest.reward.gold}g)`, 'gold', 7000));
    bus.on('fragmentFound', ({ fragment, complete }) => this.ui?.toast(`Map fragment recovered: ${fragment.name}${complete ? ' — a city is charted!' : ''}`, 'gold', 7000));
    bus.on('cityDiscovered', ({ cityId }) => this.ui?.toast(`A lost city is charted: ${CITIES.find((c) => c.id === cityId)?.name}.`, 'gold', 8000));
    bus.on('nemesisHunt', ({ nemesis }) => this.ui?.toast(`${nemesis.name} is hunting you.`, 'bad', 7000));
    bus.on('romance', () => this.audio.sfx('ding'));
    bus.on('log', () => {});
    bus.on('routeLoss', ({ route, loss }) => this.ui?.toast(`${route.captain} was plundered off ${this.world.ports[route.to]?.name}. It cost you ${fmt(loss)} gold.`, 'bad', 7000));
    bus.on('routeProfit', ({ profit }) => this.ui?.toast(`A trade route paid ${fmt(profit)} gold.`, 'gold'));
  }

  // ---------- Setup / title ----------
  async toTitle() {
    this.mode = 'title';
    this._panelReturn = null;
    this.ui.setHudVisible(false);
    this.ui.clearModeHud();
    this.ui.hideDialogue();
    this.audio.start().then(() => this.audio.setMode('title', 0.3));
    const list = await this.saves.list().catch(() => []);
    this.camera.target = new Vector3(0, 20, 0);
    this.camera.alpha = -Math.PI / 2; this.camera.beta = 1.15; this.camera.radius = 120;
    this._hasSaves = list.length > 0;
    if (this.mode !== 'title') return;
    this.ui.titleScreen({ hasSave: this._hasSaves });
  }

  async startNewGame(opts = {}) {
    const d = { ...this.createDraft, ...opts };
    this.ui.showLoading(true, 'Raising the Caribbean…');
    await new Promise((r) => setTimeout(r, 50));
    const world = new World({ seed: opts.seed ?? ((Date.now() ^ 0x9e3779b9) >>> 0), eraId: d.era, player: { name: d.name, specialty: d.specialty, nation: d.nation }, difficulty: this.settings.data.difficulty });
    world.giveStartingShip(world.era.ship || 'sloop');
    firstStanding(world, d.nation);
    // Start off the capital of your nation, or wherever its captains are let in.
    const home = firstHarbour(world, d.nation);
    world.homePort = home.id; world.flags.career = newCareer();
    this.bindWorld(world);
    this._panelReturn = null; this._tutorialStep = 0; this.lessons.seen = {};
    this._prepareScene();
    this.prewarmDuel(); this.prewarmShips();
    prewarmCharacters(this.scene);
    this.placeShipAt(home.id); this.layOff(home.id);
    this.mode = 'sail';
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    this.ui.banner(`The ${world.time.year} season. Your family is gone. Take the sea.`);
    pushLog(world, `You took command of the ${world.ship.name} at ${home.name}. The Montalban debt is unpaid.`, 'story');
    this.audio.start().then(() => this.audio.setMode('sail', 0.4));
    await this.raiseShores(); await this.rehearseFight();
    this._showIntroDialogue();
    this.ui.showLoading(false);
    return world;
  }

  _showIntroDialogue() {
    const world = this.world;
    this.ui.dialogue({
      speaker: 'Your own conscience',
      text: `They took your father, your mother, your sister, your brother. The Marquis de Montalban wears your family's silver on his fingers. You have one ship, the ${world.ship.name}, ${world.player.gold} gold, and a very long memory.`,
      choices: [
        { text: 'I will have my family back.' },
        { text: 'I will have my revenge first.' },
        { text: 'I will be rich enough that no one can touch us again.' },
      ],
    });
    this._introChoices = true;
    limberUp(this.scene, () => this._introChoices && this.dialogueOpen); // while they read
  }

  _prepareScene() {
    this.ui.clearModeHud(); // a raid or a landing left by loading a game must not leave its plates over the next
    this.afloat?.clear();
    this.disposePortGI();
    for (const pv of this.portVisuals.values()) { pv.gi?.dispose(); pv.dispose(); }
    this.portVisuals.clear();
    // Dispose old scene content except ocean/sky.
    this.shipHands?.clear(); this.consorts.clear(); for (const key of [...this.aiVisuals.keys()]) { this.aiVisuals.get(key).dispose?.(); this.aiVisuals.delete(key); }
    this.mainland?.dispose(); this.mainland = null; this.stopRaising(); for (const key of [...this.islandVisuals.keys()]) { this.islandVisuals.get(key).dispose(); this.islandVisuals.delete(key); }
    if (this.portVisual) { this.portVisual.dispose(); this.portVisual = null; }
    if (this.playerVisual) { this.playerVisual.dispose(); this.playerVisual = null; }
    if (this.playerChar) { this.playerChar.dispose(); this.playerChar = null; }
    this.fpRig?.setEnabled(false);
    this._clearMuzzleFx();
    this.portView = 'third';
    this.portCombat = { drawn: 'none', ammo: 1, reload: 0, reloadMax: 1, cooldown: 0, combo: 0, log: [], lastShot: null };
    this.clearSetPiece();
  }

  placeShipAt(portId, offshore = 1) {
    const port = this.world.ports[portId];
    const layout = this.layoutFor(portId);
    const pos = portPosition(port);
    // Lying off the harbour mouth, bows to the open sea.
    const dist = isIsle(portId) ? layout.islandRadius * 0.8 + 70 * offshore : 195;
    this.body = new ShipBody({ x: pos.x + 26, z: pos.z + dist, heading: 0.35, classId: this.world.ship.classId, ocean: this.ocean });
    this.world.playerPos = { x: this.body.x, z: this.body.z };
    this.world.playerHeading = this.body.heading;
    this.world.flags.atPort = null;
    this.ensurePlayerVisual();
    this.currentPortId = portId;
  }

  setDistantIslandVisible(portId, visible) {
    const far = this.islandVisuals.get(portId);
    if (far) far.root.setEnabled(visible);
  }

  getPortVisual(port, { full = false } = {}) {
    const profile = townProfile(port, this.world), place = placeKey(port);
    const sig = `${profile.owner}|${profile.wealth}|${profile.defense}|${profile.atWar ? 'w' : 'p'}|${profile.blockade ? 'b' : 'o'}|${Math.round(profile.unrest * 5)}|${profile.isHaven ? 'h' : ''}`;
    let pv = this.portVisuals.get(port.id);
    const RANK = { low: 0, medium: 1, high: 2 }, thin = pv && RANK[pv.builtAt] < RANK[this.renderer.quality]; // peopled in a slow spell, and there is room for more now
    if (pv && (pv.profileSignature !== sig || pv.place !== place || thin)) {
      // The simulation changed the town (conquest, wealth, war, blockade):
      // rebuild its people, lighting, stalls and dressing so the change shows.
      if (this.portVisual === pv) { this.portVisual = null; this.disposePortGI(); }
      if (this.portGI === pv.gi) this.portGI = null;
      pv.gi?.dispose();
      pv.dispose();
      this.portVisuals.delete(port.id);
      pv = null;
    }
    if (pv) return pv;
    pv = buildPortVisuals(this.scene, port, { quality: this.renderer.quality, deferPeople: !full, profile, camera: this.camera }); pv.builtAt = this.renderer.quality; pv.place = place;
    pv.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    pv.root.computeWorldMatrix(true);
    for (const m of pv.root.getChildMeshes()) if (!m.metadata?.afloat && (m.gaArch || m.name.startsWith('island_'))) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
    pv.flora?.freeze();
    // Built visible only when the captain actually goes ashore; prebuilt ports
    // stay hidden so overlapping islands never double-render.
    pv.root.setEnabled(false);
    this.portVisuals.set(port.id, pv);
    // Keep at most two towns in memory.
    if (this.portVisuals.size > 2) {
      // Evict the oldest cached town, but never the one currently being explored.
      for (const oldest of [...this.portVisuals.keys()]) {
        if (this.portVisuals.size <= 2) break;
        if (oldest === port.id || this.portVisuals.get(oldest) === this.portVisual) continue;
        const old = this.portVisuals.get(oldest);
        if (this.portGI === old.gi) this.portGI = null;
        old.gi?.dispose();
        old.dispose();
        this.portVisuals.delete(oldest);
      }
    }
    return pv;
  }

  disposePortGI() {
    for (const pv of this.portVisuals.values()) if (pv.gi === this.portGI) pv.gi = null; // a spent probe is no use to the next visit
    this.portGI?.dispose();
    this.portGI = null;
  }

  // Foliage LOD, wind and the shadow-caster set, all keyed to the camera.
  updateWorldDressing(dt) {
    const w = this.world.weather, cam = this.camera.globalPosition;
    setFoliageWind(w.windDir + Math.PI, w.windSpeed + (w.storm || 0) * 22, dt);
    const range = { low: 0.5, medium: 0.75, high: 1 }[this.renderer.quality] ?? 1, me = this.playerChar?.root?.position;
    subject.on = me && ['port', 'stealth', 'land', 'city'].includes(this.mode) && this.portView !== 'first' && !this.freeCamera && !this.room ? 1 : 0; if (subject.on) { subject.x = me.x; subject.y = me.y + 1.1; subject.z = me.z; }
    const pv = this.cityScene || this.digScene || this.danceScene || (this.portVisual?.root?.isEnabled() ? this.portVisual : null);
    for (const f of pv?.flags || []) f.updateFlag(performance.now() / 1000, w.windDir + Math.PI, Math.min(1, w.windSpeed / 18));
    const changed = pv?.flora?.update(cam.x, cam.z, range);
    // Eyes open up under the trees: a few seconds in the shade and the woods are no longer black.
    const terra = pv?.layout?.terra, o = pv?.root?.position, shade = terra && !this.room ? forestDensity(terra, cam.x - o.x, cam.z - o.z) : 0;
    this._shade = (this._shade || 0) + (shade - (this._shade || 0)) * (1 - Math.exp(-dt * 1.3)); this.scene.imageProcessingConfiguration._exposure = 1.22 * (1 + 0.7 * this._shade); // the setter would re-check every material, every frame
    if ((this._farClock = (this._farClock ?? 0) - dt) <= 0) {
      this._farClock = 0.5;
      for (const v of this.islandVisuals.values()) v.setDistance?.(Math.hypot(v.root.position.x - cam.x, v.root.position.z - cam.z));
    }
    this._casterClock = (this._casterClock ?? 1) + dt;
    if (!changed && this._casterClock < 0.7) return;
    this._casterClock = 0;
    const list = [], solid = (m) => m.getTotalVertices() > 0 && m.isVisible && !m.gaFlora && !m.name.startsWith('island_');
    if (pv) {
      for (const m of pv.root.getChildMeshes()) {
        if (m.gaBoulders && m.isEnabled()) { const o = m.getWorldMatrix().m; if (m.gaBoulders.some((r) => Math.hypot(r.x + o[12] - cam.x, r.z + o[14] - cam.z) < 40)) list.push(m); }
        if (!solid(m) || !m.isEnabled()) continue;
        const b = m.getBoundingInfo().boundingSphere;
        if (Math.hypot(b.centerWorld.x - cam.x, b.centerWorld.z - cam.z) - b.radiusWorld < 62) list.push(m);
      }
      if (pv.throng) list.push(...pv.throng.casters());
      if (pv.fauna) list.push(...pv.fauna.casters());
      list.push(...(pv.flora?.shadowCasters(cam.x, cam.z, 62 * range) || []));
      if (this.playerChar?.root.isEnabled()) list.push(...this.playerChar.root.getChildMeshes().filter(solid));
    }
    list.push(...((this.digScene || this.cityScene)?.wilds?.casters() || []));
    if (this.playerVisual?.root?.isEnabled()) list.push(...this.playerVisual.root.getChildMeshes().filter(solid), ...(this.shipHands?.casters() || []));
    this.renderer.setCasters('world', list);
  }

  setAllDistantIslandsVisible(visible) {
    // Ashore, only the island underfoot is swapped out: neighbours stay on the horizon.
    const here = this.world?.flags?.atPort || this.portVisual?.layout?.portId;
    for (const [id, vis] of this.islandVisuals) vis.root.setEnabled(visible || id !== here);
  }

  /** Ashore: islands behind the hills, or too far to make out their rocks, are not worth drawing. */
  lookOut(dt) {
    if ((this._lookOut = (this._lookOut ?? 0) - dt) > 0) return; this._lookOut = 0.4;
    const here = this.world.flags.atPort, L = this.portVisual?.layout, o = this.portOrigin, at = this.camera?.globalPosition; if (!L || !at) return; const eye = { x: at.x - o.x, y: at.y, z: at.z - o.z };
    for (const [id, v] of this.islandVisuals) {
      if (id === here) continue; const p = v.root.position, d = Math.hypot(p.x - at.x, p.z - at.z); v.setDistance?.(d);
      if (v.top == null) { v.top = 0; for (const m of v.root.getChildMeshes()) v.top = Math.max(v.top, m.getBoundingInfo().boundingBox.maximumWorld.y); }
      const show = !behindHills(L.heightAt, eye, { x: p.x - o.x, z: p.z - o.z, r: v.layout.terra.islandRadius * 1.2, top: v.top }); if (v.root.isEnabled(false) !== show) v.root.setEnabled(show);
    }
    for (const t of this.mainland?.tiles.values() || []) {
      const p = t.root.position; if (t.top == null) { t.top = 0; for (const m of t.root.getChildMeshes()) t.top = Math.max(t.top, m.getBoundingInfo().boundingBox.maximumWorld.y); }
      const show = !behindHills(L.heightAt, eye, { x: p.x - o.x, z: p.z - o.z, r: 370, top: t.top }); if (t.root.isEnabled(false) !== show) t.root.setEnabled(show);
    }
  }

  layoutFor(portId) {
    const port = this.world?.ports[portId] || PORT_BY_ID.get(portId), key = placeKey(port); let l = this.layouts.get(portId);
    if (l?.placeKey !== key) { l = generateTownLayout(port); l.placeKey = key; this.layouts.set(portId, l); }
    return l;
  }

  ensurePlayerVisual() {
    if (this.playerVisual) this.playerVisual.dispose();
    this.playerVisual = buildShipMesh(this.scene, this.world.ship.classId, { nation: this.world.player.nation, nameKey: 'player', quality: this.renderer.quality, name: this.world.ship.name });
    this.ocean.setShipSize(this.playerVisual.cls.length, this.playerVisual.cls.beam);
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
  }

  /** Merge every hull, and dress one ship in each nation's canvas and colours, so a stranger on the horizon costs no frame. */
  prewarmShips() {
    if (!shipsReady() || this._shipsWarm) return;
    this._shipsWarm = true; prewarmHulls(this.scene, SHIP_BY_ID.keys());
    const show = ['England', 'France', 'Spain', 'Netherlands', 'Pirate', 'Native'].map((nation, i) => buildSimpleShip(this.scene, nation === 'Native' ? 'war_canoe' : 'sloop', { nation, key: `warm${i}`, quality: this.renderer.quality }));
    for (const v of show) { v.root.position.y = -400; for (const m of v.root.getChildMeshes()) m.material?.forceCompilationAsync?.(m, { useInstances: !!m.hasThinInstances })?.catch(() => {}); }
    setTimeout(() => { for (const v of show) v.dispose?.(); }, 4000);
  }

  /** After dark the flagship carries real fire: one lamp over the stern, one amidships. */
  lightShip() {
    if (this.mode === 'treasure' && this.digScene && this.lampLit()) { const p = this.playerChar.root.position, at = new Vector3(p.x + 0.5, p.y + 1.1, p.z); shipLamps(this.scene, [Object.assign(at, { power: 5 + Math.sin(performance.now() * 0.013) * 0.25 }), Object.assign(at.clone(), { power: 0 })]); return; }
    const at = this.playerVisual?.root, spots = at?.gaLamps;
    if (!spots || !['sail', 'battle', 'duel'].includes(this.mode) || !at.isEnabled()) { shipLamps(this.scene, null); return; }
    const lit = this.lampLit() ? 1 : 0, M = at.computeWorldMatrix(true), flick = 1 + Math.sin(performance.now() * 0.011) * 0.04 + Math.sin(performance.now() * 0.0273) * 0.03;
    shipLamps(this.scene, spots.map(([x, y, z, power]) => Object.assign(Vector3.TransformCoordinates(new Vector3(x, y, z), M), { power: power * lit * flick })));
  }

  setShipCrewAnimation(active) {
    for (const c of this.playerVisual?.crew || []) {
      try { c.setAnimationActive?.(active); } catch { /* ignore */ }
    }
  }

  /** Change scenes behind a title card: the build, its shaders and its lights all land out of sight, with time all but stopped. */
  async cross(title, sub, fn) {
    if (this.crossing) return;
    this.crossing = 'leaving';
    this.ui.holdNotices(true); this.ui.travelCard(title, sub);
    await this.ui.fadeOut(260);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // let the card reach the screen before the build blocks it
    try { fn(); this.crossing = 'dark'; await this.settled(); if (this.mode === 'port') await this.airRooms(); } catch (err) { console.error('crossing failed', err); }
    this.crossing = false; this.ui.holdNotices(false); this.ui.travelCard(null);
    this.ui.fadeIn(600);
  }

  /** The first time ashore, every kind of room is opened once behind the card: their shaders take a second or more to build, and are kept. */
  async airRooms() {
    const port = this.world?.ports[this.world.flags.atPort], frames = async (n) => { while (n-- > 0) await new Promise((r) => { const t = setTimeout(r, 400); requestAnimationFrame(() => { clearTimeout(t); r(); }); }); }; this._aired ||= new Set();
    for (const panel of ['tavern', 'governor', 'market', 'shipyard']) {
      const kind = port && roomFor(panel, port); if (!kind || this._aired.has(kind) || this.ui.currentPanel) continue;
      this._aired.add(kind); this._airing = panel;
      await frames(4); const until = performance.now() + 900; while (performance.now() < until && (this.room?.root.getChildMeshes().concat(this.room.casters()).some((m) => m.isEnabled() && !m.isReady(true)) || this.room?.folk.some((f) => f.c.group && !f.c.group.close))) await frames(1);
      await frames(3); // and once more, now that everybody can be seen close to
    }
    if (this._airing) { this._airing = null; await frames(2); await this.settled({ least: 100, limit: 6000 }); } // and the street again, now that it has its own reflections back
  }

  /** One fight is set out before the eye while the loading screen still covers it, so that nothing is seen for the first time at the moment of boarding. */
  async rehearseFight() {
    if (this._rehearsed || this.mode === 'duel' || !peopleReady()) return; this._rehearsed = true; // a fight already on needs no rehearsal
    const cast = [];
    try {
      this.duelPlayerChar ||= createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' });
      this.duelEnemyChar ||= createCharacter(this.scene, { kind: 'pirate', female: false, name: 'duelEnemy_pirate' });
      const pair = ((this._boarders ||= [])[0] ||= []); for (const k of [0, 1]) pair[k] ||= this.makeBoarder(0, k, 'pirate');
      cast.push(this.duelPlayerChar, this.duelEnemyChar, ...pair);
      for (const ch of cast.slice(0, 2)) { ch.equipWeapon?.('sword', 'cutlass'); ch.equipWeapon?.('firearm', 'flintlock_pistol'); ch.drawWeapon?.('sword'); }
      const cam = this.camera, eye = cam.globalPosition, fwd = cam.getForwardRay(1).direction, side = Vector3.Cross(Vector3.Up(), fwd).normalize(), at = (d, x) => eye.add(fwd.scale(d)).add(side.scale(x)).add(new Vector3(0, -1, 0));
      cast.forEach((ch, i) => { ch.root.parent = null; ch.root.setEnabled(true); const p = at(4, i - 1.5); ch.setPosition(p.x, p.y, p.z); });
      const props = new Stunts(this.scene, { marks: [at(4, -1), at(4, 1)], player: this.duelPlayerChar, foe: this.duelEnemyChar });
      const seen = [...cast.flatMap((ch) => ch.root.getChildMeshes()), ...props.crate.getChildMeshes(), props.rope], were = seen.map((m) => m.alwaysSelectAsActiveMesh);
      for (const m of seen) m.alwaysSelectAsActiveMesh = true;
      this.renderer.setCasters('rehearsal', seen); this.renderer.wake?.();
      await this.settled({ calm: 6, least: 250, limit: 3000 });
      this.renderer.setCasters('rehearsal', []); seen.forEach((m, i) => { m.alwaysSelectAsActiveMesh = were[i]; }); props.dispose();
    } catch (err) { console.warn('rehearsal failed', err); }
    for (const ch of cast) ch.root.setEnabled(false);
  }

  /** Run this once nothing else has the player's attention. */
  get dialogueOpen() { const d = this.ui?.dialogueEl; return !!d && !d.classList.contains('hidden'); }
  whenQuiet(fn, tries = 240) { if (!this.crossing && this.mode === 'sail' && !this.ui.currentPanel && !this.uiPaused && !this.dialogueOpen) fn(); else if (tries > 0) setTimeout(() => this.whenQuiet(fn, tries - 1), 500); }

  /** The end of a war deserves better than a line in the corner of the screen. */
  envoyAshore(q, tries = 60) {
    if (this.crossing || this.uiPaused || this.dialogueOpen || this.ui.currentPanel) { if (tries) setTimeout(() => this.envoyAshore(q, tries - 1), 500); else this.ui.toast(q.told, 'gold', 9000); return; }
    this.ui.banner('Peace', 3200); this.audio.sfx('bell'); this.ui.dialogue({ speaker: 'The envoy', text: q.told, choices: [{ text: `See him up the steps. (${fmt(q.reward.gold)} gold)` }] });
  }

  /** Resolves once frames run smooth and nothing is left to compile, or after `limit` ms whatever happens. */
  settled({ calm = 24, least = 700, limit = 9000 } = {}) {
    const engine = this.scene.getEngine(), start = performance.now();
    return new Promise((resolve) => {
      let last = start, run = 0;
      const look = () => {
        const now = performance.now(), ready = !(this.mode === 'sail' && this._islandsDue) && !(this.mode === 'port' && this.mainland?.due) && (engine.areAllEffectsReady?.() ?? true);
        run = ready && now - last < 40 ? run + 1 : 0; last = now;
        if ((run >= calm && now - start > least) || now - start > limit) resolve(); else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  }

  // ---------- Main update ----------
  update(dt) {
    this.frame++;
    this.input.update(); if (this.photoMode && this.input.padBack) { this.togglePhotoMode(); this.input.pressedSet.clear(); }
    // Behind the card everything runs as it will be seen, camera and all, with time all but stopped.
    if (this.crossing) { this.input.pressedSet.clear(); dt = Math.min(dt, 0.001); }
    const uiOpen = !this.ui.overlay.classList.contains('hidden');
    const dialogueOpen = this.dialogueOpen;
    this.uiPaused = uiOpen || dialogueOpen; const place = CONTEXTS[this.mode] ? this.mode : 'sail'; if (this.input.context !== place) { this.input.context = place; this.keyCaps?.refresh(); }
    if (this.keyCaps?.follow() && this.ui.currentPanel === 'controls') this.ui.controlsScreen(); this.padNav?.update(dt); this.touch?.update(dt); if (this.world) this.lessons.update(dt);
    if (this.input.padLost) { this.input.padLost = false; this.ui.toast('The gamepad has gone. Plug it in again, or carry on by hand.', 'bad', 6000); standBy(this); } else if (this._standBy && !this.crossing) standBy(this);
    // The mouse steers the eye on foot and nowhere else, and is handed back the moment there is something to click.
    this.input.wantLock = !this.uiPaused && !this.crossing && !this.room && ['port', 'stealth', 'city', 'treasure', 'duel'].includes(this.mode); // not in a land battle: there the pointer gives the orders
    if (this.input.pointerLocked && !this.input.wantLock) this.input.releaseLock();
    if (this.mode === 'title' || this.mode === 'boot') {
      this.sky?.update(dt, this.world || makeDummyWorld(), this.camera, { x: 0, z: 0 });
      if (this.ocean) this.ocean.update(dt, { wind: { dir: 0.8, speed: 12 } });
      this.input.endFrame();
      return;
    }
    if (!this.world) { this.input.endFrame(); return; }
    const paused = this.paused || uiOpen || dialogueOpen || this.held || this.crossing === 'leaving' || !!this._airing; // while a room is aired the street must leave the camera alone
    if (this.body) {
      this.world.playerPos = { x: this.body.x, z: this.body.z };
      this.world.playerHeading = this.body.heading;
    }
    // Advance simulation when appropriate.
    if (!paused) {
      const simModes = new Set(['sail', 'battle', 'port', 'stealth', 'land']);
      if (simModes.has(this.mode) && !this._loading) this.world.advance(this.stealth ? dt * 0.08 : this.mode === 'land' ? dt * 0.2 : this.mode === 'sail' && !this.uiPaused ? dt * (this.pace || 1) : dt, { paused: false }); // a raid is one night and a landing one morning
    }
    // Weather, sky, ocean every frame.
    this.ocean.update(dt, { wind: { dir: this.world.weather.windDir + Math.PI, speed: this.world.weather.windSpeed } });
    this.sky.indoors = !!(this.room || this.danceScene);
    if (this.mode !== 'sail' && this.mode !== 'battle' && this.world.weather.fog) this.world.weather.fog = 0;
    const skyState = this.sky.update(dt, this.world, this.camera, this.world.playerPos);
    // Indoors, daylight stays outside and the candles do the work.
    if (this.danceScene && (this.mode === 'dance' || this.duelContext?.context === 'rival' && this.duel)) { this.sky.sunLight.intensity = 0; this.sky.hemi.intensity = 0.55; this.scene.environmentIntensity = (this.sky.dayEnv ?? 0.42) * 0.55; this.sky._eyes = null; }
    setBreeze(this.world.weather.windDir, this.danceScene ? 0 : this.world.weather.windSpeed, performance.now() / 1000);
    if (this.mode === 'sail' || this.mode === 'battle') { const lit = this.lampLit(); if (lit !== this._farLit) { this._farLit = lit; lightWindows(this.scene, lit); } } else this._farLit = null;
    this.scene.__gaDay = this.danceScene ? 0 : clamp(skyState.sunDir.y * 2.6 + 0.12, 0, 1) * (1 - 0.55 * this.world.weather.storm); // how much day gets in at a window
    this.updateWorldDressing(dt);
    this.ocean.applySun({ ...skyState, direction: skyState.sunDir, storm: this.world.weather.storm, lamp: ['sail', 'battle', 'duel'].includes(this.mode) && this.lampLit() ? 1 : 0 });
    this.audio.setWeatherAmbient({ wind: this.world.weather.windSpeed, storm: this.world.weather.storm });
    this.godRays?.update(skyState.sunDir, { night: skyState.night, storm: this.world.weather.storm, camera: this.camera, sunColor: skyState.sunColor });
    this.depths.update(dt, this.camera, skyState, this.world.weather.storm); this.audio.setSubmerged?.(this.depths.on);
    this.audio.setListener({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }, this.camera.getForwardRay?.().direction);
    this.soundscape.update(dt);

    switch (this.mode) {
      case 'sail': this.updateSail(dt, paused); break;
      case 'battle': this.updateBattle(dt, paused); break;
      case 'port': this.updatePort(dt, paused); break;
      case 'duel': this.updateDuel(dt, paused); break;
      case 'dance': this.updateDance(dt, paused); break;
      case 'stealth': this.updateStealth(dt, paused); break;
      case 'land': this.updateLand(dt, paused); break;
      case 'treasure': this.updateTreasure(dt, paused); break;
      case 'city': this.updateCity(dt, paused); break;
      case 'theatre': this.updateTheatre(dt, paused); break;
      case 'retire': break;
      default: break;
    }
    this.converse.apply(dt, !paused, dialogueOpen);
    if (this.mode !== this._shownMode) { this._shownMode = this.mode; this.renderer.wake?.(); if (this.mode !== 'port') this.ui.speech([], null, this.scene, this.camera); }
    if (!paused && !this.danceScene) this.updateAI(dt, paused);
    this.updateProjectiles(dt);
    this.updateEnvironmentVisuals(dt);
    this.lightShip();
    this.updateRoom(dt);
    if (this.wildlife) {
      const atSea = ['sail', 'battle'].includes(this.mode) && !!this.body;
      this.wildlife.update(dt, atSea ? { x: this.body.x, z: this.body.z, heading: this.body.heading, speed: this.body.speed || 0, visible: true } : { visible: false });
    }
    this.ui.updateHUD(this.world, {
      mode: this.mode,
      extras: {
        playerPos: this.world.playerPos,
        heading: this.mode === 'port' || this.mode === 'stealth' ? this.cameraYaw ?? 0 : this.body?.heading ?? 0,
        pointOfSail: this.body ? this.sailPoint() : null,
        questMarkers: questMarkers(this.world),
        controls: ['duel', 'land'].includes(this.mode) ? '' : this.controlsHint(), // those HUDs carry their own keys
        tutorial: this._tutorialHtml(),
        onFoot: this.mode === 'port' && this.world.player ? {
          view: this.portView, drawn: this.portCombat?.drawn || 'none', ammo: this.portCombat?.ammo ?? 0, reload: this.portCombat?.reload || 0,
          swordName: effectiveLoadout(this.world.player, this.world.modifiers).sword.name,
          firearmName: effectiveLoadout(this.world.player, this.world.modifiers).firearm.name,
          portLabel: this.world.ports[this.world.flags.atPort]?.name || 'Ashore',
          townLine: this.portVisual?.profile?.isVillage ? settlementAt(this.world, this.world.flags.atPort)?.label || 'village' : this.portVisual?.profile ? `${sortOfTown(this.portVisual.profile)} · ${this.portVisual.profile.dress}${this.portVisual.profile.atWar ? ' · war footing' : ''}` : '',
        } : null,
      },
    });
    if (this.mode === 'battle' && this.combatTarget) {
      this.musterBoarders(this.world.entities.find((x) => x.id === this.combatTarget));
      const e = this.world.entities.find((x) => x.id === this.combatTarget);
      if (e) this.ui.updateBattleUI(this.world, e, Math.hypot(e.x - this.body.x, e.z - this.body.z), this.guns, strikeAngle(Math.atan2(e.x - this.body.x, e.z - this.body.z), e.heading));
    }
    this._autosaveClock += dt;
    if (this._autosaveClock > 90 && !uiOpen && keeps(momentOf(this))) { this._autosaveClock = 0; this.autosave(); }
    this.input.endFrame();
    if (!this.crossing) this.qualityController.update(dt); // a town going up is no reason to drop the settings
  }

  resetFrameStats() {
    if (this._frameTimes) this._frameTimes.fill(0);
    this._frameTimeIndex = 0;
  }

  frameStats() {
    const a = Array.from(this._frameTimes || []).filter((v) => v > 0).sort((x, y) => x - y);
    if (!a.length) return null;
    const pct = (p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
    return {
      samples: a.length,
      avgMs: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2),
      p50Ms: +pct(50).toFixed(2), p95Ms: +pct(95).toFixed(2), p99Ms: +pct(99).toFixed(2),
      maxMs: +a[a.length - 1].toFixed(2), fps: +(1000 / (a.reduce((x, y) => x + y, 0) / a.length)).toFixed(1),
    };
  }

  /** Step through the door: while a town panel is open, its room is on the screen behind it. */
  updateRoom(dt) {
    if (this.world?.flags.forcedRetirement && !this.world.player.retired) this._ageCall = 'forced'; // also after a reload
    if (this._ageCall && ['sail', 'port'].includes(this.mode) && !this.ui.currentPanel && !this.uiPaused) { const forced = this._ageCall === 'forced'; this._ageCall = null; this.ui.agePanel(this.world, forced); }
    if (this._mercyFor && performance.now() > this._mercyAt && this.mode === 'sail' && !this.ui.currentPanel) { const id = this._mercyFor; this._mercyFor = null; this.openMercy(id); }
    const panel = this._airing || this.ui.currentPanel, aft = panel === 'mercy' || (panel === 'kin' || panel === 'customs') || panel === 'trouble' || panel === 'rising' || panel === 'age' || (panel === 'log' && this.mode === 'sail'), port = aft ? { id: `cabin_${panel === 'trouble' || panel === 'rising' ? `${panel}${this._guest?.female ? 1 : 0}` : panel === 'customs' ? `officer${this._customs?.stop.look.length}` : panel === 'kin' ? this._home?.id : this.world.flags.mercy || 'own'}`, owner: 'Pirate' } : this.mode === 'port' ? this.world?.ports[this.world.flags.atPort] : null;
    const kind = !panel && this.room && this.dialogueOpen ? this.room.kind : aft ? 'cabin' : port ? roomFor(panel, port) : null; // nobody is put out of doors in the middle of a sentence
    if (kind && kind !== this.room?.kind && !this._airing && this._roomDue !== kind) { this._roomDue = kind; return; } // the panel had this frame to itself; the room has the next
    this._roomDue = null;
    if (kind !== (this.room?.kind || null)) {
      this.leaveRoom();
      if (kind) {
        const out = new Set(this.scene.meshes); for (const m of out) if (/^(oceanSheet|skyDome)/.test(m.name) || m.metadata?.indoors) out.delete(m); // what a window may show, and the company
        this._street ||= this.scene.getActiveMeshCandidates; this.scene.getActiveMeshCandidates = () => { const data = this.scene.meshes.filter((m) => !out.has(m) && !(m.metadata?.held && m.metadata.held !== this.room?.root)); return { data, length: data.length }; }; // nothing of the town is drawn behind the wall
        this.portGI?.hold(true); // the same shaders in every town's rooms, and no street reflected in the tankards
        const hour = this.world.time.hour, day = clamp((hour - 5.5) / 2, 0, 1) * clamp((19 - hour) / 2, 0, 1); this.room = buildRoom(this.scene, kind, port, { daylight: kind === 'home' || panel === 'rising' ? 0 : day, wife: kind === 'home' ? Object.keys(this.world.relations).find((id) => isWife(this.world, id)) : null, hull: this.world.ship ? this.world.ship.hull / Math.max(1, this.world.ship.hullMax) : 1, guest: ['mercy', 'kin', 'customs', 'trouble', 'rising'].includes(panel) ? this._guest : null });
        this.renderer.setCasters('room', this.room.casters());
        this._roomT = 0; this._roomHead = null; this._roomLimit = this.camera.lowerRadiusLimit; this.camera.lowerRadiusLimit = 0.5; this.ui.enterRoom(panel === 'trouble' ? 'They are all listening at the skylight, you know.' : panel === 'rising' ? 'Put the light down where we can see it.' : panel === 'customs' ? 'Mind the third step, sir. Everybody does, once.' : panel === 'kin' ? 'We will be on deck, Captain. Nobody will knock.' : this.room.line); if (kind !== 'cabin' && !this._airing) this.audio.sfx('door'); this.ui.speech([], null, this.scene, this.camera); this.renderer.wake?.();
      }
    }
    if (!this.room) { if (this.mode === 'port' && this.frame % 5 === 0 && !this._airing && this.world.ports[this.world.flags.atPort]) readyRooms(this.scene, this.world.ports[this.world.flags.atPort]); return; }
    this.room.update(dt); this.ui.roomPanel();
    if (this.freeCamera) return;
    const t = (this._roomT = (this._roomT || 0) + dt), { eye, look } = this.room, cam = this.camera, e = eye.add(new Vector3(Math.sin(t * 0.21) * 0.05, Math.sin(t * 0.33) * 0.015, Math.sin(t * 0.17) * 0.04)), d = e.subtract(look);
    // Hold on the room for a moment, then go up to whoever keeps it, set in the half the panel leaves free.
    const host = this.room.kind !== 'cabin' && this.room.folk.find((f) => f.host); let at = look;
    if (host) {
      this._roomFov ||= cam.fov; const k = this.settings?.data?.reduceMotion ? 1 : clamp((t - 1.1) / 2.4, 0, 1), s = k * k * (3 - 2 * k);
      if (t > 0.6 && !host.greeted) { host.greeted = true; host.c.face?.say(this.room.line); }
      const w = hostShot(host.c, eye, cam.fov, this.scene.getEngine().getAspectRatio(cam)); this._roomHead = this._roomHead && t > dt * 2 ? Vector3.Lerp(this._roomHead, w.head, Math.min(1, dt * 4)) : w.head; const off = this._roomHead.subtract(w.head);
      e.copyFrom(Vector3.Lerp(e, w.eye.add(off), s)); at = Vector3.Lerp(look, w.at.add(off), s); cam.fov = this._roomFov + (0.72 - this._roomFov) * s; e.subtractToRef(at, d);
    }
    cam.target = at.clone(); cam.radius = d.length(); cam.alpha = Math.atan2(d.z, d.x); cam.beta = Math.acos(d.y / d.length());
  }

  leaveRoom() {
    if (!this.room) return;
    if (this._roomFov) this.camera.fov = this._roomFov; this._roomFov = 0;
    this.renderer.setCasters('room', []); this.room.dispose(); this.room = null; this.portGI?.hold(false); if (this._street) { this.scene.getActiveMeshCandidates = this._street; this._street = null; } this.camera.lowerRadiusLimit = this._roomLimit; this.ui.leaveRoom(); this.renderer.wake?.();
  }

  setUIPaused(v) {
    this.uiPaused = !!v;
    if (this.input) this.input.enabled = !v;
  }

  clearSetPiece() {
    this.danceScene?.dispose(); this.danceScene = null;
    this.digScene?.dispose(); this.digScene = null;
    this.cityScene?.dispose(); this.cityScene = null;
    this.watch?.dispose(); this.watch = null; this.companies?.dispose(); this.companies = null;
    this.cleanupDuel?.();
  }


  /** Lamps are lit at sundown, well before the watch calls it night. */
  lampLit() { const h = this.world.time.hour; return h < 6.4 || h >= 17.2 || this.world.weather.storm > 0.6; }

  // ---------- Sailing ----------
  /** The point of sail, with a word from the mate when the yards want bracing or the wind is stolen. */
  sailPoint() {
    const b = this.body, p = pointOfSail(b.heading, this.world.weather.windDir), e = b.trimError || 0;
    const note = b.lee > 0.35 ? 'in her lee' : Math.abs(e) > 0.3 && b.sailState ? `brace ${this.keyCaps.say(e > 0 ? 'Z' : 'Q', 'sail').replace(/^Brace /, '')}` : this.world.weather.calm > 0 ? 'becalmed' : this.pace > 1.6 ? 'every stitch set' : this.sea?.edge > 0.05 ? 'against the current' : this.sea?.name || '';
    return note ? { ...p, name: `${p.name} \u00b7 ${note}` } : p;
  }
  inTheWay() { const b = this.body, w = this.world; return hindrance({ body: b, land: landDistance(b.x, b.z), storm: Math.max(w.weather.storm || 0, w.weather.force || 0), fog: w.weather.fog, foe: !!this.nearbyEnemy && !(w.ai.encounterCooldown > 0), ships: [...w.entities.filter((e) => e.alive), ...this.consorts.ships.filter((p) => Number.isFinite(p.x) && !p.master)] }); }
  /** Every sail set already: now the ones that only come out for a long passage. */
  crowdSail() {
    if (this.crowded) return; const no = this.inTheWay();
    if (no === 'foe' || no === 'gale') { this.ui.toast(no === 'foe' ? 'Not with that sail in sight.' : 'Not in this weather. She would lose her masts.', 'info', 3500); return; }
    this.crowded = true; (this.world.flags ||= {}).crowded = true; this.ui.toast(no ? 'Every stitch, as soon as she has sea room.' : 'Every stitch she has! The miles will go by now.', 'good', 3500);
  }
  runOn(dt) {
    const b = this.body, no = this.crowded ? this.inTheWay() : null; if (this.crowded && (b.sailState < 2 || no === 'foe' || no === 'gale')) this.crowded = false;
    this.pace = gather(this.pace || 1, this.crowded && !no, dt); if (this.pace > 1.01) { b.x += Math.sin(b.heading) * b.speed * dt * (this.pace - 1); b.z += Math.cos(b.heading) * b.speed * dt * (this.pace - 1); }
  }
  /** The sea carries the ship along with it, and past the charted sea it carries her home, in fog. */
  drift(dt) {
    const b = this.body, was = this.sea, c = this.sea = currentAt(b.x, b.z), told = (this.world.flags ||= {}).currents ||= {};
    b.x = clamp(b.x + c.x * dt, WORLD.xMin - OUTER, WORLD.xMax + OUTER); b.z = clamp(b.z + c.z * dt, WORLD.zMin - OUTER, WORLD.zMax + OUTER);
    this.world.weather.fog = clamp(c.edge * 3, 0, 1);
    if (c.edge > 0.05 && !(was?.edge > 0.05)) this.ui.toast('Fog ahead, and the sea sets hard against you. There is nothing beyond but ocean.', 'info', 7000);
    if (c.name && !told[c.name]) { told[c.name] = true; this.ui.toast(`The ${c.name} has hold of her. Run with it and it lends you speed; fight it and it takes some.`, 'info', 8000); }
  }

  /** Now and then two of the hands are overheard. */
  listenToHands(dt) {
    const q = this._talk ||= { wait: 35, lines: [] };
    if ((q.wait -= dt) > 0) return;
    if (!q.lines.length) { q.lines = overheard(this.world, { edge: this.sea?.edge, stream: !!this.sea?.name, deg: pointOfSail(this.body.heading, this.world.weather.windDir).deg }) || []; if (!q.lines.length) { q.wait = 60; return; } }
    const l = q.lines.shift(), ms = 2200 + l.text.length * 45; this.ui.overhear(l.name, l.text, ms); q.wait = q.lines.length ? ms / 1000 + 0.2 : 70 + Math.random() * 80;
  }

  updateSail(dt, paused) {
    const w = this.world;
    if (paused) return;
    const input = this.input;
    if (input.consume('pause')) { this.openPause(); return; }
    if (input.consume('map')) { this.openMap(); return; }
    if (input.consume('log')) { this.openLog(); return; }
    if (input.consume('radial')) { this.openRadial(); return; }
    if (input.consume('timeSkip')) { this.skipHours(1); }
    if (input.consume('photo')) this.togglePhotoMode();
    if (input.consume('raiseSails')) { if ((this.body.sailState ?? 2) > 1) this.crowdSail(); else this.body.sailState = (this.body.sailState ?? 2) + 1; this.audio.sfx('sail'); }
    if (input.consume('lowerSails')) { if (this.crowded) this.crowded = false; else this.body.sailState = Math.max(0, (this.body.sailState ?? 2) - 1); this.audio.sfx('sail'); }
    let rudder = 0;
    if (input.isDown('left')) rudder -= 1;
    if (input.isDown('right')) rudder += 1;
    // Gamepad steering.
    if (Math.abs(input.axis.x) > 0.05) rudder += input.axis.x;
    this.body.rudder = clamp(rudder, -1, 1);
    if (this.body) this.body.hullPct = w.ship.hull / Math.max(1, w.ship.hullMax);

    const result = this.body.update(dt, { wind: { dir: w.weather.windDir, speed: w.weather.windSpeed * (1 + (w.weather.gust || 0)) }, ocean: this.ocean, modifiers: w.modifiers });
    (this.afloat ||= new Afloat(this)).update(dt);
    this.runOn(dt); w.underWay = { x: this.body.x, z: this.body.z, heading: this.body.heading, speed: this.body.speed * (this.pace || 1), length: this.body.cls?.length || 24 };
    this.drift(dt);
    this.collideWithIslands();
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
    this.playerVisual.root.rotation.set(this.body.pitch, this.body.heading, this.body.heel, 'YXZ');
    this.playerVisual.update(dt, { sailState: this.body.sailState, time: performance.now() / 1000, windDir: w.weather.windDir, windSpeed: w.weather.windSpeed, heel: this.body.heel });
    this.cameraFollowShip(dt);
    this.ocean.follow({ x: this.body.x, z: this.body.z, heading: this.body.heading });
    if ((this._raiseIn = (this._raiseIn ?? 4) - dt) < 0) { this._raiseIn = 3; const at = !this.crossing && landfall(this.world); if (at) { this.ui?.toast(`Land! ${at.name}, standing up out of the haze.`, 'good', 7000); pushLog(this.world, `Raised ${at.name} from the sea.`, 'sail'); } }
    this.ensureIslandVisuals();
    this.collideWithIslands();

    this.listenToHands(dt);
    // A hurricane breaks ships that carry canvas in it.
    if (w.weather.force > 0.45) {
      const strain = hurricaneStrain(w.weather.force, (this.body.sailState || 0) / 2);
      w.ship.sails = Math.max(0.1, (w.ship.sails ?? 1) - strain.sails * 0.01 * dt * (1 - Math.min(0.8, w.modifiers.stormResist || 0))); this.damagePlayer(strain.hull * dt * (1 - Math.min(0.8, w.modifiers.stormResist || 0)), 'hurricane');
      if ((this._galeClock = (this._galeClock || 0) - dt) <= 0) { this._galeClock = 25; this.ui.toast(this.body.sailState > 1 ? 'She is being torn apart! Strike the sails!' : 'Hold her head to the sea and pray.', 'bad', 5000); this.audio.sfx('thunder'); }
    }

    else { // an ordinary gale only takes the sails of a captain who will not shorten them
      const loss = galeStrain(w.weather.windSpeed, (this.body.sailState ?? 2) / 2) * (1 - Math.min(0.8, w.modifiers.stormResist || 0)); this._galeClock = (this._galeClock || 0) - dt;
      if (loss > 0) { w.ship.sails = Math.max(0.25, (w.ship.sails ?? 1) - loss * dt); if (this._galeClock <= 0) { this._galeClock = 22; this.ui.toast('She is carrying too much canvas for this wind, and it is going at the seams. <kbd>F</kbd> shorten sail.', 'bad', 5000); this.audio.sfx('creak', { volume: 1 }); } }
    }

    // Docking / dig / city prompts.
    this.dockCandidate = this.portInReach(this.body.x, this.body.z);
    this.digCandidate = null;
    this.cityCandidate = null;
    if (!this.dockCandidate) {
      const known = knownMaps(w);
      for (const m of known) {
        if (m.treasure && !w.treasureState[m.treasureId]?.found) {
          const p = treasureWorldPos(m.treasure);
          if (Math.hypot(p.x - this.body.x, p.z - this.body.z) < 70) this.digCandidate = m.treasure;
        }
      }
      for (const c of CITIES) {
        if (!w.cityState[c.id]?.discovered || (w.cityState[c.id].cleared && w.cityState[c.id].relic)) continue;
        const p = cityWorldPos(c);
        if (Math.hypot(p.x - this.body.x, p.z - this.body.z) < 110) this.cityCandidate = c;
      }
    }
    if (this.dockCandidate) {
      const p = this.dockCandidate;
      const hostile = unwelcome(w, p);
      const his = atHome(this); if (this.mode !== 'sail') return;
      this.ui.prompt(his ? `${his} · <kbd>E</kbd> ${p.name}` : hostile ? `<b>${p.name}</b> — hostile. <kbd>E</kbd> to sneak in at night · <kbd>X</kbd> attack the town${runOffers(w, p.id).some((o) => o.tons > 0) ? ' · <kbd>N</kbd> run goods in' : ''}` : `<b>${p.name}</b> · ${p.type === 'village' ? settlementAt(w, p.id).label : `${p.owner} · wealth ${p.wealth}`} · <kbd>E</kbd> go ashore · <kbd>X</kbd> attack${runOffers(w, p.id).some((o) => o.tons > 0) ? ' · <kbd>N</kbd> run goods in by night' : ''}`);
      const run = !w.flags.noRun && runOffers(w, p.id).some((o) => o.tons > 0);
      if (run && this.input.consume('feint')) { this.openRun(p.id); return; }
      if (this.input.consume('interact')) hostile ? this.cross(p.name, 'You row in without a light.', () => this.startStealth(p.id)) : this.cross(p.name, p.tagline, () => this.enterPort(p.id));
      if (this.input.consume('attackTown')) { // turning on a friendly town takes a second thought
        if (hostile || performance.now() - (this._sureOf?.[p.id] || -1e9) < 6000) { if (!hostile && w.flags.letterOfMarque === p.owner) w.flags.letterOfMarque = null; this.cross(p.name, 'The boats pull for the beach.', () => this.startLandBattle(p.id)); }
        else { this._sureOf = { [p.id]: performance.now() }; this.ui.toast(`${p.name} is not your enemy. Press again to make her one.`, 'bad', 5000); }
      }
    } else if (this.digCandidate) {
      this.ui.prompt(`<b>Buried treasure</b> — ${this.digCandidate.name}. <kbd>E</kbd> go ashore and dig`);
      if (this.input.consume('interact')) { const t = this.digCandidate; this.cross(t.name, 'You bring the chart and four shovels.', () => this.startTreasure(t.id)); }
    } else if (this.cityCandidate) {
      this.ui.prompt(`<b>${this.cityCandidate.name}</b> — the ruins wait. <kbd>E</kbd> enter`);
      if (this.input.consume('interact')) { const c = this.cityCandidate; this.cross(c.name, 'Nobody has walked here in a hundred years.', () => this.startCity(c.id)); }
    } else { this.ui.prompt(hail(this)); if (this.mode !== 'sail') return; }

    // Combat.
    const enemies = nearbyShips(w, 900);
    this.nearbyEnemy = enemies.find((e) => !e.waiting && seeksFight(e) && !sated(e, clockOf(w)) && this.isEnemyEntity(e) && !this.leftAstern(e) && !spares(w, e)) || null; fortGuns(this, dt); if (this.mode !== 'sail') return;
    if (this.nearbyEnemy) {
      const d = Math.hypot(this.nearbyEnemy.x - this.body.x, this.nearbyEnemy.z - this.body.z);
      if (d < 780 && this.mode === 'sail' && !(w.ai.encounterCooldown > 0) && !this.lessons.teaching) { // a beginner chooses the first fight
        this.enterBattle(this.nearbyEnemy);
      }
    }
    this.handleCommonKeys();
  }

  controlsHint() {
    if (this.mode === 'sail') return '<kbd>R</kbd>/<kbd>F</kbd> raise/lower sails · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>Q</kbd>/<kbd>Z</kbd> brace yards · <kbd>E</kbd> interact · <kbd>M</kbd> chart · <kbd>L</kbd> log · <kbd>G</kbd> wheel · <kbd>Esc</kbd> pause';
    if (this.mode === 'port') return '<kbd>WASD</kbd> walk · <kbd>Shift</kbd> run · <kbd>V</kbd> 1st/3rd person · <kbd>Q</kbd> sword · <kbd>F</kbd> shoot · <kbd>Space</kbd> strike/shoot · <kbd>R</kbd> reload · <kbd>E</kbd> interact · <kbd>M</kbd> chart · <kbd>Esc</kbd> pause';
    if (this.mode === 'battle') return 'hold <kbd>Space</kbd> lay guns, let go to fire · <kbd>W</kbd>/<kbd>S</kbd> high/low · <kbd>C</kbd> take cover · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>R</kbd>/<kbd>F</kbd> sails · <kbd>E</kbd> board · <kbd>G</kbd> fleet';
    if (this.mode === 'duel') return '<kbd>I</kbd><kbd>J</kbd><kbd>K</kbd><kbd>U</kbd><kbd>O</kbd> strike · <kbd>H</kbd> parry · <kbd>N</kbd> feint · <kbd>P</kbd> pistol · <kbd>B</kbd> kick · <kbd>V</kbd> dodge · <kbd>G</kbd> crate · <kbd>Y</kbd> swing · <kbd>T</kbd> taunt · <kbd>WASD</kbd> guard · <kbd>Esc</kbd> pause';
    if (this.mode === 'dance') return '<kbd>WASD</kbd> or arrows: the steps · hold for a turn · <kbd>Space</kbd> meet her eye';
    if (this.mode === 'stealth') return '<kbd>WASD</kbd> walk · <kbd>Shift</kbd> run (loud) · <kbd>C</kbd> crouch · <kbd>E</kbd> take down, work a lock, board · <kbd>G</kbd> throw a stone' + (this.stealth?.runners ? ' · <kbd>F</kbd> hands stand fast, or come on' : '');
    if (this.mode === 'land') return '<kbd>1-4</kbd> squad · <kbd>click</kbd> send · <kbd>Q</kbd> charge · <kbd>C</kbd> hold · <kbd>F</kbd> follow · <kbd>E</kbd> bombard · <kbd>Space</kbd> strike';
    if (this.mode === 'treasure') return this.hunt && !this.hunt.found ? '<kbd>WASD</kbd> walk · <kbd>Shift</kbd> run · <kbd>C</kbd> creep · <kbd>E</kbd> try the ground · <kbd>F</kbd> fire · <kbd>Esc</kbd> pause or leave' : '<kbd>Space</kbd> dig · <kbd>Esc</kbd> pause or leave';
    if (this.mode === 'city') return '<kbd>WASD</kbd> explore · <kbd>Shift</kbd> run · <kbd>C</kbd> creep · <kbd>E</kbd> press a glyph · <kbd>F</kbd> fire · <kbd>Esc</kbd> pause or leave';
    return '';
  }

  handleCommonKeys() {
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.input.consume('map')) { this.openMap(); return; }
    if (this.input.consume('log')) { this.openLog(); return; }
  }

  cameraFollowShip(dt) {
    if (this.freeCamera) return;
    const cam = this.camera;
    const ship = this.playerVisual;
    const cls = ship.cls || SHIP_BY_ID.get('sloop');
    const tx = this.body.x, ty = this.body.y + cls.length * 0.36, tz = this.body.z;
    const target = new Vector3(tx, ty, tz);
    if (!cam.target) cam.target = target.clone();
    // While the guns are laid the lens leans out over them, so her own canvas is not in the way.
    const lean = this._lean = (this._lean || 0) + ((this.mode === 'battle' && this.guns?.aim ? 1 : 0) - (this._lean || 0)) * (1 - Math.exp(-dt * 4));
    if (lean > 0.01) { const yaw = this.body.heading + (this.sailOrbit?.yaw || 0), out = cls.length * 0.62 * lean; target.x += Math.sin(yaw) * out; target.z += Math.cos(yaw) * out; target.y += cls.length * 0.16 * lean; }
    cam.target.copyFrom(target);
    // Free look around the ship; it drifts back astern once the hand is off it.
    // Photo mode holds the angle, and lets the lens go under the keel but not into the sand.
    const deep = this.photoMode ? Math.acos(clamp((this.depths.lowest(cam.position.x, cam.position.z) - ty) / Math.max(18, cam.radius), -0.9, 0.05)) : 1.52;
    cam.upperBetaLimit = Math.max(1.52, deep);
    const orbit = (this.sailOrbit ||= { yaw: 0, pitch: 0, idle: 9 }), look = this.input.lookDelta?.(dt) || {};
    const lx = look.dx || 0, ly = look.dy || 0;
    if (Math.abs(lx) + Math.abs(ly) > 1e-4) { orbit.yaw += lx; orbit.pitch = clamp(orbit.pitch - ly, -0.95, Math.max(0.32, deep - 1.33)); orbit.idle = 0; } else orbit.idle += dt;
    if (this.mode === 'battle' && this.guns?.aim) { // look out over the guns while they are laid
      const e = this.world.entities.find((x) => x.id === this.combatTarget); if (e) { const d = Math.atan2(Math.sin(battery(this.body, e).rel - orbit.yaw), Math.cos(battery(this.body, e).rel - orbit.yaw)); orbit.yaw += d * (1 - Math.exp(-dt * 5)); orbit.pitch += (-0.17 - orbit.pitch) * (1 - Math.exp(-dt * 4)); orbit.idle = 2.6; }
    }
    if (orbit.idle > 5 && !this.photoMode) { const k = Math.exp(-dt * 0.9); orbit.yaw = Math.atan2(Math.sin(orbit.yaw), Math.cos(orbit.yaw)) * k; orbit.pitch *= k; }
    cam.alpha = -(this.body.heading + orbit.yaw) - Math.PI / 2;
    cam.beta = clamp(1.33 + orbit.pitch, 0.35, Math.max(1.52, deep));
    const desired = (cls.length * 1.55 + 13) * (this.depths.on ? 0.72 : 1) * (this.mode === 'sail' ? 1 + 0.16 * ((this.pace || 1) - 1) : 1);
    cam.radius = cam.radius + (desired - cam.radius) * Math.min(1, dt * 2);
    cam.radius = clamp(cam.radius, 18, 220);
    const q = this.naval.shake ** 2 * 0.7; if (q > 0.001) cam.target.addInPlaceFromFloats((Math.random() - 0.5) * q, (Math.random() - 0.5) * q, (Math.random() - 0.5) * q);
  }

  /** Behind a ballroom's walls the sea and the town are neither drawn, lit nor added to. */
  shutOut(on) {
    for (const v of [...this.islandVisuals.values(), ...this.aiVisuals.values(), this.portVisual]) v?.root.setEnabled(!on);
    this.mainland?.show(!on); this.playerVisual?.root.setEnabled(!on); if (!on) this.setAllDistantIslandsVisible(false);
  }

  /** Where a town is not standing yet, or is out of sight, the country has ground of its own to show. */
  closeCountry() { this.mainland?.make((id) => (this.portVisual && this.mode !== 'sail' && this.world.flags.atPort === id) || !!this.islandVisuals.get(id)?.root.isEnabled(false)); }
  ensureIslandVisuals() {
    if (this.danceScene) return;
    const pos = this.world.playerPos; if (!pos) return;
    (this.mainland ||= new Mainland(this.scene, this.renderer.quality)).update(pos.x, pos.z, { hurry: !!this.crossing }); this.closeCountry();
    const active = new Set(), due = [];
    for (const port of Object.values(this.world.ports)) {
      const pp = portPosition(port);
      const d = Math.hypot(pp.x - pos.x, pp.z - pos.z);
      if (d < 3000) {
        active.add(port.id);
        const seen = this.islandVisuals.get(port.id); if (seen && seen.place !== placeKey(port) && d > 700) { seen.dispose(); this.islandVisuals.delete(port.id); } // the town has changed: raise it again
        if (!this.islandVisuals.has(port.id)) {
          due.push({ port, pp, d });
        }
      }
    }
    // Raise them nearest first, a few milliseconds a frame: one island in one go is a dropped frame
    // or five in the middle of a chase. Behind a title card, or right under the bows, get on with it.
    due.sort((a, b) => a.d - b.d);
    if (this._raising && !active.has(this._raising.id)) this.stopRaising();
    if (due[0]?.d < 1300 && this._raising && this._raising.id !== due[0].port.id) this.stopRaising();
    if (due.length && !this._raising) {
      const { port, pp } = due[0], steps = distantIslandSteps(this.scene, port), root = steps.next().value;
      root.position.set(pp.x, 0, pp.z); this._raising = { id: port.id, steps, root, place: placeKey(port) };
    }
    if (this._raising) {
      const { id, steps, root, place } = this._raising, near = due.find((q) => q.port.id === id)?.d < 1300, s = this.crossing || near ? { done: true, value: finish(steps) } : advance(steps, 2.5);
      if (s.done) {
        root.computeWorldMatrix(true); for (const m of root.getChildMeshes()) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
        s.value.place = place; this.islandVisuals.set(id, s.value); this._raising = null;
      }
    }
    this._islandsDue = due.length - (due.length && !this._raising ? 1 : 0) + this.mainland.due;
    for (const [id, vis] of this.islandVisuals) {
      vis.breachFort?.(this.world.ports[id]?.breach || 0); // knocked about since she was last in sight, or mended
      if (!active.has(id)) { vis.dispose(); this.islandVisuals.delete(id); }
    }
  }

  /** Raise the shores in sight and compile what they are made of, while something still covers the screen. The world waits until it is done. */
  async raiseShores() {
    if (!this.world.playerPos) this.world.playerPos = { x: this.body.x, z: this.body.z }; // a save fresh off the shelf
    const frame = () => new Promise((r) => requestAnimationFrame(r)), was = this.crossing; this.crossing = this.crossing || 'dark'; this._loading = true;
    try {
      if (this.mode === 'sail' || this.mode === 'port') for (let i = 0; i < 120; i++) { this.ensureIslandVisuals(); if (!this._islandsDue) break; await frame(); }
      if (this.mode === 'port') this.islandVisuals.get(this.world.flags.atPort)?.root.setEnabled(false); // a save made ashore: the neighbours stand, and the town itself is already here
      await frame(); const seen = new Set(), jobs = []; // new materials learn their light count as a frame begins
      for (const v of [...this.islandVisuals.values(), ...(this.mainland?.tiles.values() || [])]) for (const m of v.root.getChildMeshes()) {
        const key = m.material?.name.replace(/^terrain_.*/, 'terrain'); if (!key || seen.has(key)) continue; seen.add(key);
        jobs.push(m.material.forceCompilationAsync(m, { useInstances: !!m.hasThinInstances }).catch(() => {})); await frame();
      }
      await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]);
      await this.settled({ limit: 5000 });
    } finally { this.crossing = was; this._loading = false; }
  }

  /** Give up on a half-raised island. */
  stopRaising() { this._raising?.root.dispose(false, false); this._raising = null; }

  // The sea samples real terrain depth for colour, surf and calm water.
  bindBathymetry() {
    const terra = (id) => this.layoutFor(id).terra;
    // The treasure beaches and ruins lie off the chart, where the chart's own soundings are of deep water.
    const isle = this.digScene ? { at: this.digScene.base, terra: this.digScene.layout.terra } : this.cityScene ? { at: this.cityScene.origin, terra: this.cityScene.layout.terra } : null, reach = isle && isle.terra.islandRadius * 1.5;
    if (isle) { this.ocean.setBathymetry((x, z) => (Math.hypot(x - isle.at.x, z - isle.at.z) > reach ? null : -rawHeight(isle.terra, x - isle.at.x, z - isle.at.z))); return; }
    this.ocean.setBathymetry((x, z) => (landDistance(x, z) < -420 ? null : -groundAt(x, z, terra)), (x, z, reach) => this.rocksNear(x, z, reach));
  }

  /** Rocks standing in the sea within reach, in world places. */
  rocksNear(x, z, reach) {
    const out = [];
    for (const port of Object.values(this.world.ports)) {
      const p = portPosition(port); if (Math.hypot(p.x - x, p.z - z) > reach + 700) continue;
      for (const q of this.layoutFor(port.id).terra.stacks) if (Math.hypot(p.x + q.x - x, p.z + q.z - z) < reach) out.push({ x: p.x + q.x, z: p.z + q.z, r: q.r * (q.r > 3.5 ? 1.15 : 0.8), big: q.r > 3.5 });
    }
    return out;
  }

  /** Seas bursting on the weather side of the rocks near the camera. */
  breakSeas(dt) {
    const c = this.camera?.globalPosition; if (!c || !this.world) return;
    if (!this._breakers || Math.hypot(c.x - this._breakers.x, c.z - this._breakers.z) > 90) this._breakers = { x: c.x, z: c.z, rocks: this.rocksNear(c.x, c.z, 420).filter((q) => q.big) };
    const v = this.naval.wind, l = Math.hypot(v.x, v.z) || 1, blow = this.world.weather.windSpeed;
    if (blow > 17) for (const q of this.ocean.breakers(c.x, c.z, 150)) if (Math.random() < 0.75 && this.ocean.seabed(q.x, q.z) > 14 && Math.hypot(q.x - c.x, q.z - c.z) > 26) this.naval.spindrift(q.x, this.ocean.sampleHeight(q.x, q.z), q.z, Math.min(1.5, (blow - 12) / 16));
    for (const q of this._breakers.rocks) {
      q.wait = (q.wait ?? Math.random() * 4) - dt; if (q.wait > 0) continue; q.wait = 2.2 + Math.random() * 4.5 * (12 / Math.max(8, blow));
      const a = Math.atan2(-v.z / l, -v.x / l) + (Math.random() - 0.5) * 1.8, k = (0.6 + blow * 0.035) * (0.55 + Math.random() * 0.6) * Math.min(1.5, q.r / 9.5), x = q.x + Math.cos(a) * q.r * 1.3, z = q.z + Math.sin(a) * q.r * 1.3;
      this.naval.breaker(x, z, a, k); this.audio.sfx('breaker', { pos: { x, y: 1, z }, volume: Math.min(1.2, k) });
    }
  }

  // The port whose harbour mouth is closest, if a boat could be sent in: within
  // a short run of the pier head and dock, never leagues offshore.
  /** Metres from the dock at which the go-ashore prompt appears. */
  static get PORT_ENTRY_RANGE() { return 110; }
  portInReach(x, z) {
    let best = null, gap = Infinity, range = Game.PORT_ENTRY_RANGE;
    for (const port of Object.values(this.world.ports)) {
      const pos = portPosition(port);
      if (Math.hypot(pos.x - x, pos.z - z) > range + 100) continue; // no town layout for distant ports
      const dock = this.layoutFor(port.id).points?.dock || { x: 0, z: 62 };
      const cx = pos.x + dock.x, cz = pos.z + dock.z, d = Math.hypot(cx - x, cz - z);
      if (d > range || d >= gap) continue;
      gap = d; best = port;
    }
    return best;
  }

  /** Is there less water here than a hull of this draught needs? */
  shoals(x, z, draught) { return landDistance(x, z) > -420 && -groundAt(x, z, (id) => this.layoutFor(id).terra) < draught; }

  collideWithIslands() {
    if (!this.world?.playerPos || landDistance(this.body.x, this.body.z) < -300) return;
    // Ground on the real seabed: a ship's draught scales with her length.
    const terra = (id) => this.layoutFor(id).terra, depth = (x, z) => -groundAt(x, z, terra), b = this.body, draught = 1 + b.cls.length * 0.035;
    const reach = b.cls.length * 0.32, sx = Math.sin(b.heading) * reach, sz = Math.cos(b.heading) * reach; let push = null;
    for (const k of [1, 0, -1]) {
      const x = b.x + sx * k, z = b.z + sz * k; if (depth(x, z) >= draught) continue;
      let gx = depth(x + 6, z) - depth(x - 6, z), gz = depth(x, z + 6) - depth(x, z - 6), gl = Math.hypot(gx, gz);
      if (gl < 0.02) { gx = landDistance(x - 40, z) - landDistance(x + 40, z); gz = landDistance(x, z - 40) - landDistance(x, z + 40); gl = Math.hypot(gx, gz) || 1; } // flat ground: whichever way the sea lies
      push = { x: gx / gl, z: gz / gl }; break;
    }
    if (!push) return;
    b.x += push.x * 1.6; b.z += push.z * 1.6;
    if (b.speed > 5 && !(performance.now() < this._groundedTill)) { // one blow for each time she goes on, not one for every wave that lifts her
      this._groundedTill = performance.now() + 8000; this.damagePlayer(Math.min(12, b.speed * 0.5), 'reef');
      this.audio.sfx('hit');
      this.ui.toast('She strikes the shoal!', 'bad', 3000);
    }
    b.speed = Math.min(b.speed, 1);
  }

  damagePlayer(amount, reason) {
    if (!this.world?.ship) return;
    if (reason === 'fort') this.world._shotAt = this.world._simClock; // nobody goes over the side to patch her under a fort's guns
    this.world.ship.hull = Math.max(0, this.world.ship.hull - amount);
    if (this.world.ship.hull <= 0) this.onPlayerShipLost(reason);
  }

  // ---------- Naval battle ----------
  enterBattle(entity) {
    if (this.mode === 'battle') return;
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.mode = 'battle';
    this.ui.prompt(null);
    this.combatTarget = entity.id;
    (this.guns ||= new SeaGuns(this)).reset(); entity.runOut = 0;
    this.world.flags.inBattle = true;
    this.ui.banner(`Engaging ${entity.name}`, 2200); hailed(this, entity);
    this.audio.setMode('combat', 0.7);
    this.ui.battleUI(this, this.world, entity);
    this.ui.setControls(this.controlsHint());
    if (entity.ai) entity.ai.wasOn = entity.ai.mode === 'chase' ? entity.ai.foe : null;
    entity.engaged = true; entity.inFight = true; entity.fleeing = false; entity.plan = null; entity.way = entity.speed || 0;
    this._battleLog = []; this._battleLost = 0; this.fleetOrder = 'engage'; this._clear = { t: 0 };
    this.replay = new BattleReplay({
      playerName: this.world.ship.name, enemyName: entity.name,
      playerClass: this.world.ship.classId, enemyClass: entity.shipClass || entity.classId,
    });
    this.replay.event('engage', `Engaged ${entity.name}`);
  }

  updateBattle(dt, paused) {
    const w = this.world;
    const enemy = w.entities.find((e) => e.id === this.combatTarget && e.alive);
    if (!enemy) { this.exitBattle(true); return; }
    if (!paused) { hullTick(enemy, dt); hullTick(w.ship, dt); tire(w.ship, dt * 0.22); }
    const dist = Math.hypot(enemy.x - this.body.x, enemy.z - this.body.z);
    if (!paused) {
      if (this.input.consume('pause')) { this.openPause(); return; }
      if (this.input.consume('map')) { this.openMap(); return; }
      if (this.input.consume('shotRound')) this.setShot('round');
      if (this.input.consume('shotChain')) this.setShot('chain');
      if (this.input.consume('shotGrape')) this.setShot('grape');

      if (this.input.consume('raiseSails')) this.body.sailState = Math.min(2, (this.body.sailState ?? 2) + 1);
      if (this.input.consume('lowerSails')) this.body.sailState = Math.max(0, (this.body.sailState ?? 2) - 1);
      let rudder = 0;
      if (this.input.isDown('left')) rudder -= 1;
      if (this.input.isDown('right')) rudder += 1;
      this.body.rudder = rudder;
      if (Math.abs(this.input.axis.x) > 0.05) this.body.rudder = clamp(rudder + this.input.axis.x, -1, 1);
      this.guns.update(enemy, dt);
      if (this.input.consume('radial')) {
        const orders = w.modifiers.fireship && inCompany(w).length ? ['engage', 'hold', 'fireship'] : ['engage', 'hold'];
        this.fleetOrder = orders[(orders.indexOf(this.fleetOrder || 'engage') + 1) % orders.length]; this._fleetClock = 0;
        this.ui.toast({ hold: 'Fleet: keep station on me and hold fire.', engage: 'Fleet: engage the enemy.', fireship: `${inCompany(w)[0]?.name} is being rigged as a fire ship. Give another order to recall her.` }[this.fleetOrder], this.fleetOrder === 'fireship' ? 'bad' : 'info', this.fleetOrder === 'fireship' ? 5000 : 1800);
      }
      if (this.input.consume('interact')) {
        if (enemy.repelled > clockOf(w)) this.ui.toast('Your people have just been thrown off that deck. Give them a minute, or give her the guns.', 'bad');
        else if (enemy.yielded && dist < (SHIP.boardRange + 20) * (1 + (w.modifiers.board || 0))) { this.boardContext = { enemy, fight: null, crew0: w.ship.crew }; w.flags.inBattle = false; this.finishBoarding({ outcome: 'win' }); return; }
        else if (dist < (SHIP.boardRange + 20) * (1 + (w.modifiers.board || 0)) && (enemy.hull / enemy.hullMax < 0.65 || enemy.crew < enemy.crewMax * 0.5 || (this.afloat?.locked && enemy.hull / enemy.hullMax < 0.9))) this.startBoarding(enemy);
        else this.ui.toast(enemy.hull / enemy.hullMax < 0.65 || enemy.crew < enemy.crewMax * 0.5 ? 'She is beaten, but too far off to board. Lay us alongside.' : 'She is still too strong to board. Shatter her first.', 'bad');
      }
      if (this.body.sailState === 0 && this.input.isDown('braceLeft')) this.body.rudder = 0;
    }
    // Player ship physics continue.
    this.body.hullPct = w.ship.hull / Math.max(1, w.ship.hullMax);
    this.body.update(dt, { wind: { dir: w.weather.windDir, speed: w.weather.windSpeed * (1 + (w.weather.gust || 0)) }, ocean: this.ocean, modifiers: w.modifiers });
    (this.afloat ||= new Afloat(this)).update(dt);
    this.drift(dt);
    this.collideWithIslands();
    this.playerVisual.root.position.set(this.body.x, this.body.y, this.body.z);
    this.playerVisual.root.rotation.set(this.body.pitch, this.body.heading, this.body.heel, 'YXZ');
    this.playerVisual.update(dt, { sailState: this.body.sailState, time: performance.now() / 1000, windDir: w.weather.windDir, windSpeed: w.weather.windSpeed, heel: this.body.heel });
    this.cameraFollowShip(dt);
    this.ocean.follow({ x: this.body.x, z: this.body.z, heading: this.body.heading });
    this.ensureIslandVisuals();

    // Enemy AI: steer for a broadside and fire.
    this.updateEnemyCombat(enemy, dt, dist);
    this.updateFleetSupport(enemy, dt);
    this.replay?.sample(dt, {
      player: { ...this.body, name: w.ship.name, hull: w.ship.hull, hullMax: w.ship.hullMax, sails: w.ship.sails, crew: w.ship.crew },
      enemy, fleet: this.consorts.ships,
    });
    if (enemy.fleeing && dist > ESCAPE_RANGE && this.mode === 'battle') { this.ui.toast(`${enemy.name} shows you her heels and is gone.`, 'bad', 5000); const told = escaped(this.world, enemy); if (told) this.ui.toast(`She will carry the tale to ${told.name}. Expect a sharper watch there.`, 'info', 7000); this.exitBattle(false); }
    else if (!paused && this.mode === 'battle') this.breakOff(enemy, dist, dt);
  }

  /** Outrun her, and the fight is over. */
  breakOff(enemy, dist, dt) {
    const c = (this._clear ||= { t: 0 }), gone = drawnClear(c, dist, dt);
    const near = c.t > 0.5 && !gone; if (near !== !!c.told) { c.told = near; this.ui.prompt(near ? `<b>Drawing clear of ${enemy.name}</b> · hold your course` : null); }
    if (!gone) return;
    enemy.shookOff = clockOf(this.world) + HEELS.peace; if (enemy.ai) { enemy.ai.mode = 'patrol'; enemy.ai.timer = 30; }
    this.ui.toast(`You have shown ${enemy.name} your heels.`, 'good', 5000); const by = brokeOff(this.world, enemy)?.by;
    if (by) this.ui.toast(by > 0 ? 'The hands are glad to be alive, and say so.' : 'The hands do not like running from a smaller ship. Morale falls.', by > 0 ? 'good' : 'bad', 6000); this.replay?.event('flee', 'You break off and run'); this.exitBattle(false);
    this.world.ai.encounterCooldown = Math.max(this.world.ai.encounterCooldown || 0, 30);
  }

  setShot(type) {
    this.shotType = type;
    document.querySelectorAll('#shot-selector button').forEach((b) => b.classList.toggle('active', b.dataset.shot === type));
  }

  get reloadTimer() { const e = this.combatTarget && this.world?.entities.find((x) => x.id === this.combatTarget); return this.guns ? this.guns.load[e ? battery(this.body, e).side : 1] : 0; }
  set reloadTimer(v) { if (this.guns) this.guns.load[1] = this.guns.load[-1] = v; }
  fireBroadside(enemy, how) { return this.guns.fire(enemy, how); }

  /** The last ball of your broadside has landed or been lost: say what it did. */
  broadsideTold(enemy, res, type, shots) {
    const rng = this.world.rng;
    if (res.hits && (res.angle === 'stern' || res.angle === 'bow')) this.ui.toast(res.angle === 'stern' ? 'Raked her through the stern! The shot runs the whole length of her.' : 'Raked her from ahead!', 'gold', 3000);
    else if (res.hits && res.through < 0.8) this.ui.toast('Shot is bouncing off her oak. Close the range, or find her stern.', 'info', 2600);
    else if (res.hits && res.angle === 'glancing' && type === 'round') this.ui.toast('Glancing hits. She is lying at a slant to our guns.', 'info', 2200);
    if (res.mast) this.ui.toast(`${enemy.name} loses a mast!`, 'gold', 2600);
    if (res.destroyedGuns) this.ui.toast(`${res.destroyedGuns > 1 ? `${res.destroyedGuns} of her guns are` : 'One of her guns is'} knocked off the carriage.`, 'good', 2400);
    if (res.low >= Math.max(2, shots * 0.4)) this.ui.toast('Holed at the waterline. She is making water!', 'good', 2400);
    if (res.hits >= Math.max(2, shots * 0.7) && rng.next() < 0.45) { this.afloat?.spill(enemy, 1); this.ui.toast('That one knocked something loose. There are things in the water.', 'good', 2600); }
    this.ui.toast(res.hits ? `${res.hits} of ${shots} home: ${res.damage} damage${res.crew ? `, ${res.crew} crew down` : ''}` : 'Every ball in the sea. Hold the guns until the deck comes level.', res.hits ? 'good' : 'bad', 2200);
    if (res.alight) this.ui.toast(`${enemy.name} is alight!`, 'gold', 2600);
    this.replay?.event('broadside', `${type} broadside: ${res.hits} hits, ${res.damage} damage`);
    if (res.sunk || enemy.hull <= 0) this.onEnemyDefeated(enemy, false); // and only then is a commission on her head earned
  }
  /** Her broadside has arrived. */
  struckBy(enemy, res, type, shots) {
    const ship = this.world.ship;
    ship.hull = Math.max(0, ship.hull - res.hull); ship.sails = Math.max(0, (ship.sails ?? 1) - res.sails); this._battleLost = (this._battleLost || 0) + res.crewLost;
    if (res.mast) { ship.mastDown = true; ship.jury = 0; this.ui.toast('A mast goes by the board! She will hardly steer.', 'bad', 4500); }
    if (res.destroyedGuns) { ship.gunsLost = (ship.gunsLost || 0) + res.destroyedGuns; this.ui.toast(`${res.destroyedGuns > 1 ? `${res.destroyedGuns} guns` : 'A gun'} dismounted! ${gunsLeft(ship)} still serve.`, 'bad', 2800); }
    // Shot between wind and water: she makes water until the pumps gain on it.
    ship.flooding = Math.min(1, (ship.flooding || 0) + res.hull / Math.max(1, ship.hullMax) * 0.6 * (1 - Math.min(0.8, this.world.modifiers.flooding || 0)));
    const what = type === 'round' ? '' : ` ${type} shot`;
    this.ui.toast(!res.hits ? `${enemy.name} fires${what}: every ball goes wide!` : res.angle === 'stern' ? `${enemy.name} rakes you through the stern! ${res.damage} damage. Turn your side to her!` : `${enemy.name} fires${what}: ${res.hits} of ${shots} strike, ${res.damage} damage${res.braced ? '. Your people were down behind the bulwarks' : ''}.`, res.hits ? 'bad' : 'good', res.angle === 'stern' ? 3600 : 2200);
    this.replay?.event('enemyFire', `${enemy.name} fires: ${res.damage} damage`);
    if (ship.hull <= 0) this.onPlayerShipLost('battle');
  }

  updateEnemyCombat(enemy, dt, dist) {
    const cls = SHIP_BY_ID.get(enemy.shipClass), w = this.world, skill = captainSkill(enemy, w.difficultyData), ran = enemy.fleeing;
    const mark = this.consorts.target(enemy), mc = mark && SHIP_BY_ID.get(mark.classId);
    const aim = mark && !enemy.fleeing ? mark : this.body; if (!((enemy.look = (enemy.look ?? 0) - dt) > 0)) { enemy.look = 1; let barred = false; for (let q = 0.1; q < 1 && !barred; q += 0.1) barred = this.shoals(enemy.x + (aim.x - enemy.x) * q, enemy.z + (aim.z - enemy.z) * q, 1.5); const v = !barred ? aim : avoidIslands(enemy.x, enemy.z, aim.x, aim.z); enemy.via = v.x === aim.x && v.z === aim.z ? null : { x: v.x, z: v.z }; }
    sailFoe(enemy, mark && !enemy.fleeing ? { x: mark.x, z: mark.z, heading: mark.heading, speed: mark.way || 0, length: mc?.length, guns: mc?.maxGuns } : { x: this.body.x, z: this.body.z, heading: this.body.heading, speed: this.body.speed, length: this.body.cls.length, guns: this.body.cls.maxGuns }, dt, {
      wind: { dir: w.weather.windDir, speed: w.weather.windSpeed }, skill, rng: w.rng, via: enemy.via, shoal: (x, z) => this.shoals(x, z, 1.5 + (cls?.length || 24) * 0.035),
    });
    if (enemy.fleeing && !ran) { this.ui.toast(`${enemy.name} is making a run for it! Chain shot will slow her.`, 'gold', 5000); this.replay?.event('flee', `${enemy.name} breaks off and runs`); }
    if (givesUp(enemy, dist, dt, SHIP.cannonRange)) { this.ui.banner('She strikes!', 3000); this.ui.toast(`${enemy.name} has hauled down her colours. Lay us alongside, and she is yours without a fight.`, 'gold', 8000); this.audio.sfx('bell'); }
    if (enemy.yielded) { enemy.runOut = 0; if (enemy.crew <= 0) this.onEnemyDefeated(enemy, false); return; }
    enemy.fireTimer = Math.max(0, (enemy.fireTimer ?? 4) - dt);
    if (mark && enemy.fireTimer <= 0 && bears(enemy, mark)) {
      const range = Math.hypot(mark.x - enemy.x, mark.z - enemy.z);
      if (range < SHIP.cannonRange * 0.9) {
        enemy.fireTimer = reloadTime(enemy, skill, w.rng);
        const res = resolveBroadside(w, { ...enemy, crewMax: cls?.maxCrew }, mark, 'round', { range, shots: Math.max(1, Math.floor(gunsLeft(enemy) / 2)), bearing: Math.atan2(mark.x - enemy.x, mark.z - enemy.z), rng: w.rng });
        this.consorts.struck(mark, enemy, res);
      }
    }
    if (this.guns.runOut(enemy, dist < SHIP.cannonRange * 0.9 && enemy.fireTimer <= 0 && bears(enemy, this.body), dt)) {
      enemy.fireTimer = Math.max(1, reloadTime(enemy, skill, w.rng) - 1.5);
      this.guns.enemyFire(enemy, { skill, accuracy: w.difficultyData?.enemyAccuracy ?? 1, guns: Math.max(1, Math.floor(gunsLeft(enemy) / 2)) });
    }
    // Enemy damage states.
    if (enemy.crew <= 0) this.onEnemyDefeated(enemy, false);
  }

  /** Ships in company fight for themselves (consorts.js); this carries out the one order they can't survive. */
  updateFleetSupport(enemy, dt) {
    if (!inCompany(this.world).length || this.fleetOrder !== 'fireship') { this._fleetClock = 0; return; }
    this._fleetClock = (this._fleetClock || 0) + dt; if (this._fleetClock < 8) return;
    this._fleetClock = 0; this.fleetOrder = 'engage'; { const p = inCompany(this.world)[0]; this.world.fleet = this.world.fleet.filter((q) => q !== p); if (p.master) this.world.ship.hands.push(p.master); this.world.ship.crew = Math.min(this.world.ship.crewMax, this.world.ship.crew + p.crew); this.afloat.launch(p, enemy); } // her people pull for you before the match is lit

  }

  /** Show a broadside the way the simulation resolved it. */
  showBroadside(fromVis, toVis, res, { type = 'round', chase = false, atPlayer = false, ally = false } = {}) {
    if (!fromVis || !toVis) return;
    let heard = 0;
    this.naval.broadside(fromVis, toVis, {
      shots: res.hits + (res.misses || 0), hits: res.hits, type, chase, angle: res.angle,
      onShot: (at, i) => { if (i % 3 === 0) this.audio.sfx('cannon', { pos: at }); if (!atPlayer && !ally) this.naval.shake = Math.min(1, this.naval.shake + 0.22); },
      onHit: (at) => { if (heard++ < 3) this.audio.sfx('hit', { pos: at }); if (atPlayer) this.naval.shake = Math.min(1.3, this.naval.shake + 0.5); },
    });
    if (res.misses) this.audio.sfx('splash', { pos: toVis.root.position });
  }

  updateProjectiles(dt) {
    const w = this.world; if (!w || !this.naval) return;
    const sea = ['sail', 'battle', 'duel'].includes(this.mode) && this.body && !this.duelStage;
    if (sea && !this.duel) {
      this.naval.wounds(this.playerVisual, w.ship.hull / Math.max(1, w.ship.hullMax), dt); this.playerVisual?.setSailDamage?.(w.ship.sails ?? 1); this.playerVisual?.setDismasted?.(w.ship.mastDown);
      for (const e of w.entities) { const v = this.aiVisuals.get(e.id); if (!v || !e.hullMax) continue; this.naval.wounds(v, e.burning > 0 ? Math.min(0.22, e.hull / e.hullMax) : e.hull / e.hullMax, dt); v.setSailDamage?.(e.sails ?? 1); v.setDismasted?.(e.mastDown); }
    }
    if (this.mode === 'battle') this.guns?.fly(dt); this.breakSeas(dt); this.showRuins(); this.tendFires(dt); this.naval.update(dt, { windDir: w.weather.windDir, windSpeed: w.weather.windSpeed, sky: this.sky?.state?.sunColor ? this.sky.state : null });
  }

  onEnemyDefeated(enemy, boarded) {
    if (!enemy.alive) return;
    this.replay?.event('sunk', `${enemy.name} sinks`);
    enemy.alive = false;
    enemy.sunk = true;
    this.afloat?.spill(enemy, 3);
    const loot = salvageShip(this.world, enemy, { playerWon: true }); this.praise();
    this.ui.toast(`${enemy.name} strikes her colours. ${loot.gold} gold recovered.`, 'gold', 5000);
    this.audio.sfx('treasure');
    notifyQuest(this.world, 'shipDefeated', { entityId: enemy.id });
    if (this.aiVisuals.has(enemy.id)) {
      const vis = this.aiVisuals.get(enemy.id);
      vis.sinking = true; this.shipHands?.cheer(this.playerVisual); this.audio.sfx('founder', { pos: vis.root.position });
    }
    if (enemy.kind === 'nemesis') this.onNemesisDefeated(enemy);
    this.stopped(enemy);
    this.world.entities = this.world.entities.filter((e) => e.id !== enemy.id);
    this.exitBattle(true);
  }

  /** A ship of state that never arrives changes what happens next. */
  stopped(enemy) { const talk = legendBeaten(this.world, enemy); if (talk) setTimeout(() => this.ui.toast(talk, 'gold', 8000), 2500); shipTaken(this.world, enemy).forEach((t, i) => setTimeout(() => this.ui.toast(t, /pays|broken/.test(t) ? 'gold' : 'bad', 7000), 1600 * (i + 1))); const t = intercepted(this.world, enemy); if (t) this.ui.toast(t, 'info', 7000); const saved = rescued(this.world, enemy); if (saved) setTimeout(() => this.ui.toast(saved, 'gold', 8000), 3200); }

  /** Other people's fights, as the masthead reports them. */
  seaAffair({ what, x, z, text }) {
    if (this.mode !== 'sail' || !this.body) return; const dx = x - this.body.x, dz = z - this.body.z, d = Math.hypot(dx, dz); if (d > 1300) return;
    if (this._affair?.text === text && performance.now() - this._affair.at < 60000) return; this._affair = { text, at: performance.now() }; // two cruisers on one pirate are one piece of news
    const way = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) % 8) + 8) % 8];
    this.ui.toast(what === 'opens' ? `Guns to the ${way}! ${text}` : text, what === 'sinks' ? 'bad' : 'info', 6500); if (what !== 'opens') this.world.log(text, 'navy');
  }

  onNemesisDefeated(enemy) {
    const n = NEMESIS_BY_ID.get(enemy.nemesisId);
    if (!n) return;
    if (!captureNemesis(this.world, enemy.nemesisId)) return;
    const again = !this.world.nemesisState[enemy.nemesisId].first;
    this.world.awardFame(again ? 3 : 8, `Defeated ${n.name}`);
    notifyQuest(this.world, 'nemesisDefeated', { nemesisId: enemy.nemesisId });
    const word = nemesisYields(this.world, n.id);
    if (word) {
      this.ui.banner(`${n.name} is beaten`);
      this.ui.toast(n.defeat, 'gold', 7000); this.ui.toast(word.text, 'gold', 12000);
    } else {
      this.ui.toast(n.defeat, 'gold', 7000);
    }
    this.world.log(`${n.name} is defeated.`, 'story');
    this.sceneSavesNemesis = true;
    this._mercyFor = n.id; this._mercyAt = performance.now() + 2600;
  }

  /** Ask after them, buy them out, or read what was left behind the candlestick. */
  kinDo(id) {
    const w = this.world, at = w.flags.atPort, r = kinAct(w, at, id); if (!r.ok) { this.ui.toast(r.reason, 'bad'); return; }
    if (r.home) { this.reunion(r.home); return; }
    this.audio.sfx(r.miss ? 'click' : 'discover'); this.ui.hideScreen(); this.room?.folk?.find((f) => f.host)?.c.face?.say(r.text);
    this.ui.dialogue({ speaker: { ask: 'The Tavern', letter: this.world.ports[this.world.flags.atPort] && reformed(this.world.ports[this.world.flags.atPort]) ? 'The Parson' : 'The Priest', sister: 'The Friar' }[id] || 'A Stranger', text: r.text, choices: [{ text: r.miss ? 'Somewhere else, then.' : 'Put it in the log.' }] }); this.autosave?.();
  }
  /** One of the family is aboard: see them in the cabin before anything else. */
  reunion(home) {
    if (!home) return; this._home = home; const look = KIN[home.id].look; this._guest = { ...look, kin: home.id }; this.leaveRoom();
    this.audio.sfx('discover'); this.ui.reunionPanel(this.world, home.id); this.autosave?.();
  }

  /** He is brought aft in irons, and the captain decides. */
  openMercy(id) {
    const n = NEMESIS_BY_ID.get(id); if (!n || this.world.nemesisState[id]?.fate !== 'captive') return;
    this.world.flags.mercy = id; this._guest = { kind: NEMESIS_LOOK[id] || 'pirate', line: { montalban: 'You have your father\'s eyes. He begged, too, at the end. Get on with it.', raymondo: 'Name a figure, Captain. Everybody names a figure.', mendoza: 'I would hang you. I expect no less.', black_bart: 'Well fought, old friend. Do we drink first, or after?' }[id] };
    this.ui.mercyPanel(this.world, n);
  }

  onShipSunk(ship) {
    if (ship && this.aiVisuals.has(ship.id)) {
      const vis = this.aiVisuals.get(ship.id);
      vis.sinking = true; if (ship.id === this.combatTarget) this.shipHands?.cheer(this.playerVisual); this.audio.sfx('founder', { pos: vis.root.position });
    }
    if (ship?.name && ship.id === this.combatTarget) this.world?.log(`${ship.name} goes down.`, 'navy');
  }

  /** Beaten, wrecked or burnt out. With a consort at hand the flag shifts to her; alone, you wake ashore. */
  onPlayerShipLost(reason) {
    if (this._shipLost || this.crossing) return;
    this._shipLost = true; const w = this.world, foe = w.entities.find((e) => e.id === this.combatTarget);
    if (this.mode === 'battle') this.exitBattle(false);
    if (foe) { foe.engaged = false; triumph(w, foe); }
    w.ai.encounterCooldown = REST.sunk; w.flags.shipLost = w.time.totalDays; // one lost ship must not become three: time to reach a harbour
    w.flags.inBattle = false;
    const next = shiftFlag(w);
    if (next) {
      const at = next.ship; this.ui.banner(`You shift your flag to ${at.name}`, 4200);
      this.ui.toast(`${next.lost.name} goes down under you. ${next.saved} of her people are pulled aboard ${at.name}.`, 'bad', 9000);
      const there = Number.isFinite(at.x) && Math.hypot(at.x - this.body.x, at.z - this.body.z) < 800;
      this.body = new ShipBody({ x: there ? at.x : this.body.x, z: there ? at.z : this.body.z, heading: there ? at.heading || 0 : this.body.heading, classId: at.classId, ocean: this.ocean });
      this.ensurePlayerVisual(); this._shipLost = false; this.audio.setMode('tense', 0.3); return;
    }
    face(this, 'wreck', () => this.towedIn(reason, reason === 'battle' && foe?.name));
  }
  towedIn(reason, by = '') {
    const w = this.world, port = towPort(w, this.body.x, this.body.z);
    shipwreck(w, port); if (port) remember(w, 'wreck', port.id, by || '');
    // Whoever did it has gone home to tell people, and is not waiting outside the harbour.
    if (port) { const at = portPosition(port); for (const e of w.entities) if (e.alive && !e.special && e.kind !== 'nemesis' && this.isEnemyEntity(e) && (Math.hypot(e.x - at.x, e.z - at.z) < 1600 || Math.hypot(e.x - this.body.x, e.z - this.body.z) < 1600)) { e.alive = false; this.aiVisuals.get(e.id)?.dispose?.(); this.aiVisuals.delete(e.id); } w.entities = w.entities.filter((e) => e.alive); this.combatTarget = null; }
    if (!port) { this._shipLost = false; return; }
    this.cross(port.name, reason === 'battle' ? 'They fish you out with a boathook. What is left of your ship is towed in behind.' : 'The sea gives you back, and most of your ship.', () => {
      this.placeShipAt(port.id); this.enterPort(port.id); this._shipLost = false;
      this.ui.toast(`A third of your purse went to the men who towed you in. The shipwright at ${port.name} can make her whole, and the tavern has hands.`, 'bad', 9000);
    });
  }

  praise() { const h = seasonHand(this.world.ship, this.world.rng); if (h) this.world.log(`${h.name}, ${h.trade.toLowerCase()}, did well today and is the better for it.`, 'crew'); }

  /** The Black Draught: some of the day's fallen open their eyes again. */
  reviveFallen() {
    const lost = this._battleLost || 0, back = Math.min(Math.round(lost * (this.world.modifiers.revive || 0)), Math.max(0, (this.world.ship.crewMax || 0) - this.world.ship.crew)); this._battleLost = 0;
    if (back > 0) { this.world.ship.crew += back; this.ui.toast(`The Black Draught brings back ${back} of the fallen.`, 'good', 4500); }
  }

  exitBattle(victory) {
    this.reviveFallen(); this.guns?.reset();
    const foe = this.world.entities.find((e) => e.id === this.combatTarget); if (foe) { foe.inFight = false; foe.fleeing = false; if (foe.kind !== 'nemesis') foe.engaged = false; }
    this.world.ai.encounterCooldown = Math.max(this.world.ai.encounterCooldown || 0, victory ? REST.won : REST.clear); // a voyage is not one long fight
    if (this.replay?.ok) { this.lastReplay = this.replay; this.replay = null; }
    this.world.flags.inBattle = false;
    this.mode = 'sail';
    this.combatTarget = null;
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.audio.setMode('sail', 0.4);
  }

  startBoarding(enemy) {
    const _bt0 = performance.now();
    this.ui.hideScreen();
    this.ui.hideDialogue();
    if (!enemy || !enemy.alive || this.world.entities.every((e) => e.id !== enemy.id)) { this.lastBoardingError = { hasEnemy: !!enemy, alive: enemy?.alive, inWorld: enemy ? this.world.entities.some((e) => e.id === enemy.id) : false, mode: this.mode }; this.ui.toast('There is no ship to board.', 'bad'); return; }
    const w = this.world;
    const loadout = effectiveLoadout(w.player, w.modifiers);
    const duel = new DuelState({
      player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina },
      enemy: { skill: captainSkillFor(enemy), name: `Captain of the ${enemy.name}`, hp: 150 + enemy.crewMax * 0.35 },
      rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy,
      loadout, modifiers: w.modifiers,
      crateAvailable: true,
    });
    const their = mettleOf(enemy), hands = w.ship.hands || [];
    const fight = new DeckFight({ rng: w.rng, front: clamp(Math.round((SHIP_BY_ID.get(enemy.shipClass || enemy.classId)?.beam || 6) * 1.3), 6, 14),
      mine: { crew: Math.max(1, w.ship.crew - 1), hands, skill: 1 + (w.modifiers.crewFight || 0), nerve: 34 + (w.ship.morale ?? 50) * 0.42, vigour: crewVigour(w.ship) }, theirs: { crew: enemy.crew, ...their } });
    this.ui.toast('Grappling hooks bite, and your people go over the rail with you!', 'info', 4000);
    this.audio.sfx('board');
    this.replay?.event('board', `Boarding the ${enemy.name}`);
    this.boardContext = { enemy, fight, crew0: w.ship.crew };
    this.startDuelMode({
      duel,
      context: 'boarding',
      title: `Deck of the ${enemy.name}`,
      onEnd: (result) => this.finishBoarding(result),
      deckOf: enemy,
    });
    this.boardingMs = +(performance.now() - _bt0).toFixed(1);
  }

  finishBoarding(result) {
    const ctx = this.boardContext;
    if (!ctx) { this.mode = 'sail'; return; }
    const { enemy } = ctx; this.reviveFallen(); this.countTheDead(ctx, result.outcome === 'win');
    if (result.outcome === 'win') {
      this.ui.banner(`${enemy.name} is taken!`);
      this.audio.sfx('treasure');
      this.world.awardFame(3 * deedWorth(this.world, enemy), `Boarded ${enemy.name}`, 'boarded');
      const loot = salvageShip(this.world, enemy, { playerWon: true }); this.praise();
      const prize = addPrizeToFleet(this.world, { ...enemy, hull: Math.max(1, enemy.hull) });
      this.cameraFollowShip(9); // back over her stern at once: a menu may stop the clock before the lens has drawn off
      this.lastBoarding = { ok: prize.ok, reason: prize.reason, fleet: this.world.fleet.length };
      if (prize.ok) this.whenQuiet(() => this.company.openPrize(prize.prize, true), 4000);
      this.ui.toast(prize.ok ? `Prize taken: ${loot.gold} gold, and ${prize.prize?.name || enemy.name} wants a crew of yours.` : `Prize taken, but she cannot be kept: ${prize.reason}`, 'gold', 8000);
      const papers = chartAmongPapers(this.world, enemy); if (papers) this.ui.toast(`Among the captain's papers: a chart to ${papers.name}, ${hoardDirections(papers).text}.`, 'gold', 8000);
      const found = rollWeaponDiscovery(this.world, { source: 'boarding', chance: 0.72 });
      if (found) {
        this.world.player.weaponsFound = (this.world.player.weaponsFound || 0) + 1;
        this.lastBoarding.weapon = found.id;
        this.ui.toast(`Spoils of the deck: ${found.name} (${found.rarity}). Equip it from your logbook.`, 'gold', 8000);
      }
      notifyQuest(this.world, 'shipDefeated', { entityId: enemy.id });
      if (enemy.kind === 'nemesis') this.onNemesisDefeated(enemy); // taken on his own deck
      this.stopped(enemy);
      this.world.entities = this.world.entities.filter((e) => e.id !== enemy.id);
      if (this.aiVisuals.has(enemy.id)) { this.aiVisuals.get(enemy.id).dispose?.(); this.aiVisuals.delete(enemy.id); }
      this.combatTarget = null;
      this.mode = 'sail';
      this.ui.clearModeHud();
      this.audio.setMode('sail', 0.4);
    } else {
      this.ui.banner('You are driven back!');
      this.world.ship.crew = Math.max(1, Math.floor(this.world.ship.crew * 0.88)); // some never got back over the rail
      this.world.ship.morale = Math.max(0, this.world.ship.morale - 12);
      this.world.player.gold = Math.floor(this.world.player.gold * 0.9);
      this.ui.toast('You are carried back to your own deck, bleeding and beaten. The prize escapes.', 'bad', 7000);
      enemy.engaged = false; enemy.inFight = false;
      enemy.repelled = clockOf(this.world) + 90; enemy.shookOff = clockOf(this.world) + HEELS.peace; triumph(this.world, enemy); // she cuts the lines and runs, and nobody follows her over the rail again at once
      this.mode = 'sail';
      this.ui.clearModeHud();
      this.audio.setMode('tense', 0.3); face(this, 'duel', () => {});
    }
    this.boardContext = null; this.world.flags.inBattle = false;
    this.world.ai.encounterCooldown = Math.max(this.world.ai.encounterCooldown || 0, result.outcome !== 'win' ? REST.beaten : REST.won); // time to count the prize, and to look a beaten man in the face
  }

  /** The butcher's bill, by name where there is a name. */
  countTheDead(ctx, won) {
    const f = ctx.fight; if (!f) return; const s = this.world.ship, mine = f.losses(0); ctx.enemy.crew = Math.max(won ? 1 : 0, f.standing(1));
    const gone = Math.min(mine.down, Math.max(0, s.crew - 1)); s.crew -= gone; s.wounded = (s.wounded || 0) + mine.wounded * 0.85; this._battleLost = (this._battleLost || 0) + gone;
    const dead = mine.named.filter((n) => n.dead).map((n) => n.name), names = (s.hands || []).filter((h) => dead.includes(h.name));
    if (names.length) { s.hands = s.hands.filter((h) => !names.includes(h)); (s.fallen ||= []).push(...names); }
    if (gone) this.ui.toast(`${mine.dead} dead and ${mine.wounded} hurt${names.length ? `. You lost ${names.map((h) => h.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}.`, 'bad', 7000);
  }
  /** The fight going on round the captain, and what it does to him. */
  updateDeckFight(dt) {
    const c = this.boardContext, f = c?.fight, d = this.duel; if (!f || !d?.active || this.duelContext?.context !== 'boarding') return;
    if (this.input.consume('shotRound') && f.setOrder('press')) this.ui.toast('\u201CPress them! Drive them aft!\u201D', 'gold', 1800);
    if (this.input.consume('shotChain') && f.setOrder(f.order === 'hold' ? 'steady' : 'hold')) this.ui.toast(f.order === 'hold' ? '\u201CClose up! Stand together!\u201D' : '\u201CSteady, all!\u201D', 'gold', 1800);
    if (this.input.consume('shotGrape')) { const it = this.world.player.items; if (it.grenado > 0 && f.broken == null) { if (--it.grenado <= 0) delete it.grenado; const n = f.grenado(); this.grenadoAt(); this.ui.toast(`A grenado bursts among them. ${n} down.`, 'gold', 2400); } else if (!(it.grenado > 0)) this.ui.toast('You have no grenadoes.', 'bad', 1200); }
    for (const e of f.update(dt)) {
      this.meleeEvent(e);
      if (e.type === 'down' && e.side === 0 && e.name) this.ui.toast(`${e.name} is ${e.dead ? 'killed' : 'down'}!`, 'bad', 2600);
      if (e.type === 'raider') { if (d.sendRaider()) this.raiderComes(d.raider.stance); }
      if (e.type === 'aid') { d.enemy.stagger = Math.max(d.enemy.stagger, 0.9); d.enemy.hp = Math.max(1, d.enemy.hp - 6); this.duelEnemyChar?.playAction?.('hit'); this.ui.toast(`${e.name || 'One of yours'} gets in a blow at him. Now!`, 'good', 1600); }
      if (e.type === 'broken') {
        if (e.side === 1) { this.ui.banner('Their crew throw down their arms'); d.enemy.skill = Math.max(1, d.enemy.skill - 3); c.strikes = 7; } else { this.ui.toast('Your people are driven back to the rail! Finish it, or it is finished.', 'bad', 5000); c.overrun = 26; }
        this.audio.sfx('board');
      }
    }
    if (c.strikes != null && (c.strikes -= dt) <= 0 && !d.enemy.attackQueued) { c.strikes = null; this.ui.toast('He looks round at an empty deck, and gives you his sword.', 'gold', 5000); d.struck = true; d.finish('win'); }
    if (c.overrun != null && (c.overrun -= dt) <= 0) { c.overrun = null; d.finish('loss'); }
  }
  /** What a stroke of the captains' does to the crews who see it. */
  heartens(ev) {
    const f = this.boardContext?.fight; if (!f || this.duelContext?.context !== 'boarding') return; const k = { enemyHit: 0.7, parried: 0.9, riposte: 0.6, pistol: ev.fired ? 3 : 0, crate: ev.connected ? 2 : 0, swing: ev.connected ? 4 : 0, taunt: 1.5 }[ev.type];
    if (k) f.captain(0, k); if (ev.type === 'hit' || ev.type === 'smashed') f.captain(1, 1.8); if (ev.type === 'raiderHit') f.captain(1, 1); if (ev.type === 'raiderMet' && ev.how === 'beaten') f.raiderDown();
  }

  /** She was outrun a little while ago, and is still too far off to try again. */
  leftAstern(e) { return e.kind !== 'nemesis' && e.shookOff > clockOf(this.world) && Math.hypot(e.x - this.body.x, e.z - this.body.z) > 380; }

  isEnemyEntity(e) {
    const w = this.world;
    if (!e.alive) return false;
    if (e.kind === 'nemesis' || e.kind === 'pirate') return true;
    if (e.nation === 'Pirate' || e.wronged) return true;
    return w.shunned(e.nation);
  }

  raiseShip(e) {
    const vis = buildSimpleShip(this.scene, e.shipClass, { nation: e.nation, key: e.id, quality: this.renderer.quality, name: e.name }); vis.entity = e;
    this.aiVisuals.set(e.id, vis); return vis;
  }

  updateAI(dt, paused) {
    if (!this.world) return;
    const entities = this.world.entities.filter((e) => e.alive);
    const now = performance.now() / 1000; let built = false;
    if (this.mode === 'sail' || this.mode === 'battle') this.consorts.update(dt);
    if (!this.roads) this.ocean.setTraffic([...entities, ...this.consorts.ships.filter((p) => Number.isFinite(p.x)).map((p) => ({ x: p.x, z: p.z, heading: p.heading, speed: p.way, shipClass: p.classId })), ...(this.afloat?.fire ? [{ ...this.afloat.fire, shipClass: this.afloat.fire.classId }] : [])].map((e) => ({ e, d: Math.hypot(e.x - (this.body?.x ?? 0), e.z - (this.body?.z ?? 0)) })).filter((q) => q.d < 700).sort((a, b) => a.d - b.d).slice(0, 7)
      .map(({ e }) => { const c = SHIP_BY_ID.get(e.shipClass) || {}; return { x: e.x, z: e.z, heading: e.heading || 0, length: c.length || 24, beam: c.beam || 6, speed: e.speed ?? 5 }; }));
    for (const e of entities) {
      const dist = Math.hypot(e.x - (this.body?.x ?? 0), e.z - (this.body?.z ?? 0));
      if (dist > 2200) continue;
      let vis = this.aiVisuals.get(e.id);
      if (!vis) {
        if (built && dist > 500) continue; // one hull a frame; the far ones can wait their turn
        built = true;
        vis = this.raiseShip(e);
      }
      const cls = SHIP_BY_ID.get(e.shipClass) || { draft: 1 };
      ride(vis, cls, e, dt, this.ocean, this.world.weather, 0.85 * (e.canvas ?? 1));
      vis.update?.(dt, { time: now + e.id, sailState: sailShown(e), windDir: this.world.weather.windDir, windSpeed: this.world.weather.windSpeed });
    }
    for (const [id, vis] of this.aiVisuals) {
      if (vis.sinking) { // beaten ships leave the sim at once; the wreck takes its time
        const t = vis.sinkT = (vis.sinkT || 0) + dt, r = vis.root, k = Math.min(1, t / 14);
        r.position.y -= dt * (0.25 + k * 1.5); r.rotation.z += dt * 0.035 * (id % 2 ? 1 : -1); r.rotation.x -= dt * 0.022;
        vis.update?.(dt, { time: now, sailState: 1, windDir: this.world.weather.windDir, windSpeed: this.world.weather.windSpeed });
        this.naval.wounds(vis, Math.min(0.12, 0.02 + k), dt); this.naval.founder(vis, dt);
        if (t > 20) { vis.dispose?.(); this.aiVisuals.delete(id); }
      } else if (!entities.find((e) => e.id === id)) {
        vis.dispose?.();
        this.aiVisuals.delete(id);
      }
    }
  }

  /** Hands on the deck of every ship near enough to see. Boardings and duels people their own decks. */
  manShips(dt) {
    const w = this.world, hands = (this.shipHands ||= new ShipHands(this.scene)); if (!w || !this.scene.activeCamera) return;
    if (!['sail', 'battle', 'port'].includes(this.mode) || this.room || this.renderer.quality === 'low') { if (hands.ships.size) hands.clear(); hands.wake(dt, this.scene.activeCamera); return; }
    const mine = w.ship, list = [], pv = this.playerVisual, foe = this.mode === 'battle' ? w.entities.find((e) => e.id === this.combatTarget && e.alive) : null;
    const side = (vis, at) => { const p = vis.root.position, h = vis.root.rotation.y; return (at.x - p.x) * Math.cos(h) - (at.z - p.z) * Math.sin(h) > 0 ? 1 : -1; };
    const under = this.mode !== 'port'; // at anchor nobody is wanted aloft
    if (pv?.root.isEnabled()) list.push({ key: 'own', sail: under ? this.body.sailState ?? 2 : null, vis: pv, own: true, crew: mine.crew, max: mine.crewMax, nation: w.player.nation, fight: foe ? side(pv, foe) : 0 });
    if (this.mode === 'port') for (const [i, m] of (this.roads?.moored || []).entries()) { if (!m.own) list.push({ key: `road${i}`, vis: m.vis, crew: 6, max: 10, nation: w.ports[this.currentPortId]?.owner, fight: 0 }); }
    else {
      for (const vis of this.aiVisuals.values()) { const e = vis.entity; if (e) list.push({ key: e.id, sail: sailShown(e), vis, crew: e.crew ?? 10, max: e.crewMax || e.crew || 20, nation: e.nation, navy: e.kind === 'navy' || e.kind === 'escort', fight: foe === e && pv ? side(vis, pv.root.position) : 0 }); }
      for (const [e, vis] of this.consorts.vis) list.push({ key: `c${e.name}`, sail: this.consorts.sail(e, foe), vis, crew: e.crew ?? 10, max: e.crewMax || 20, nation: w.player.nation, fight: foe && this.consorts.line.includes(e) ? side(vis, foe) : 0 });
    }
    hands.update(dt, list, this.scene.activeCamera, { range: this.renderer.quality === 'medium' ? 120 : 230 });
  }

  updateEnvironmentVisuals(dt) {
    this.manShips(dt);
    this.renderer.restShadows?.(this.mode === 'port' && !this.room);
    // Port visuals update when ashore.
    if (this.portVisual) {
      const night = this.lampLit();
      this.feedTownLife();
      if (!this.portVisual.isDisposed) this.portVisual.update(dt, performance.now() / 1000, night);
      if (this.portGI && !this.portGI.disposed && this._giNight !== night) {
        this._giNight = night;
        this.portGI.refresh(night);
      }
    }
  }

  // ---------- Port mode ----------
  enterPort(portId) {
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    w.flags.atPort = portId;
    w.player.lastPort = portId;
    port.visited = true;
    port.lastVisitDay = w.time.totalDays;
    this.mode = 'port';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.setHudVisible(true);
    this.ui.banner(`${port.name} · ${port.type === 'village' ? settlementAt(w, port.id).label : port.owner}`);
    this.audio.setMode('port', 0.45);
    const _t0 = performance.now();
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    // Crew animation pauses while ashore so distant rigs don't tick 65 bones.
    this.setShipCrewAnimation(false);
    const cached = this.portVisuals.has(port.id);
    const townProf = townProfile(port, w);
    for (const [pid, pv] of this.portVisuals) if (pid !== port.id) pv.root.setEnabled(false);
    this.portVisual = this.getPortVisual(port, { full: true });
    this.portVisual.root.setEnabled(true);
    const _t1 = performance.now();
    this.portVisual.populatePeople?.(); this.portVisual.breachFort?.((port || {}).breach || 0);
    this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    this.portVisual.setNight(this.lampLit());
    this.portGI?.hold(true); this.portGI = null; // kept with its town for the next visit
    const _giVisual = this.portVisual;
    const _giNight = w.isNight();
    for (const pv of this.portVisuals.values()) if (pv !== this.portVisual) pv.gi?.hold(true);
    if (this.portVisual.gi) { this.portGI = this.portVisual.gi; this.portGI.hold(!!this.room); }
    else setTimeout(() => { if (this.portVisual === _giVisual && !_giVisual.isDisposed) { this.portGI = createTownGI(this.scene, _giVisual, { night: _giNight }); if (!_giVisual.isDisposed) this.portVisual.gi = this.portGI; if (this.room) this.portGI?.hold(true); } }, 300);
    const _t2 = performance.now();
    this.enterTimings = { buildMs: +(_t1 - _t0).toFixed(1), giMs: +(_t2 - _t1).toFixed(1) };
    this.setAllDistantIslandsVisible(false);
    this.portOrigin = portPosition(port);
    this.roads?.dispose();
    this.roads = moorShips({ scene: this.scene, port, layout: this.portVisual.layout, origin: this.portOrigin, flagship: this.playerVisual, ocean: this.ocean, quality: this.renderer.quality, detail: { low: 1, medium: 2 }[this.renderer.quality] ?? 3 });
    if (this.portVisual.boats) this.portVisual.boats.sea = (x, z) => this.ocean.sampleHeight(x, z);
    this.landingPoint = this.portVisual.layout.points.dock;
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.charPos = { x: this.landingPoint.x, z: this.landingPoint.z - 6 };
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.1;
    // Third-person is the default on going ashore; loads can request first person.
    this.portView = this._keepPortView || 'third';
    this._keepPortView = null;
    this.charHeading = Math.PI;
    const lo0 = effectiveLoadout(w.player, w.modifiers);
    this.portCombat = { drawn: 'none', ammo: lo0.firearm.shots, reload: 0, reloadMax: lo0.firearm.reload, cooldown: 0, combo: 0, log: [], lastShot: null };
    this.refreshPlayerGear();
    this.playerChar.holsterWeapon?.();
    this.playerChar.setPosition(this.portOrigin.x + this.charPos.x, walkHeightAt(this.portVisual.layout, this.charPos.x, this.charPos.z), this.portOrigin.z + this.charPos.z);
    this.playerChar.setRotation(this.charHeading);
    this.applyPortView();
    this.ui.toast(`Ashore at ${port.name}. ${port.tagline}`, 'info', 5000);
    if (!this.lessons.teaching) this.ui.toast(townMoodLine(townProf, port), 'info', 6500);
    if (!this.portSeen) { this.portSeen = true; }
    if (!this.lessons.teaching) this.ui.toast(`${port.governor}: ${unwelcome(w, port) ? 'You are not welcome here, captain. Say your business and be gone.' : port.type === 'village' && port.folk !== 'natives' ? 'Sit down, Captain, if you can find something to sit on. What news? What year is it?' : port.type !== 'port' ? `Welcome to ${port.name}. Sit, eat, and then say what you came for.` : `Welcome to ${port.name}. Mind the law, the prices and the governor's daughter.`}`, 'info', 6000);
    this.ui.hideDialogue();
    const stop = customsStop(w, port); if (stop) this.openCustoms(port, stop); this.watchmen.enter();
    this.enterTimings = { ...(this.enterTimings || {}), syncMs: +(performance.now() - _t0).toFixed(1) };
    setTimeout(() => this.autosave(), 6000);
  }

  /** What the captain has his eye on ashore: whoever he is speaking to or passing, and otherwise wherever you are looking. */
  captainMinds(x, y, z) {
    const o = this.portOrigin || { x: 0, z: 0 }, near = this.converse?.soul || this.portVisual?.life?.addressable(this.charPos, 3.2), out = (this._minds ||= new Vector3());
    const ahead = near && Math.cos(Math.atan2(near.x - this.charPos.x, near.z - this.charPos.z) - this.charHeading) > 0; if (near && (ahead || near === this.converse?.soul)) return out.set(o.x + near.x, y + 1.55, o.z + near.z);
    const off = this.cameraYaw - this.charHeading, a = off - Math.round(off / (Math.PI * 2)) * Math.PI * 2; return Math.abs(a) > 1.7 ? null : out.set(x + Math.sin(this.cameraYaw) * 9, y + 1.6 - Math.max(-0.3, Math.min(0.3, this.cameraPitch)) * 5, z + Math.cos(this.cameraYaw) * 9);
  }

  leavePort() {
    this.watchmen.stop();
    this.roads?.dispose(); this.roads = null; this.ocean.setShipPose(null);
    const port = this.world.ports[this.world.flags.atPort];
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.ui.clearModeHud();
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true); this.mainland?.show(true); // what the hills hid comes back
    this.playerChar?.root.setEnabled(false);
    this.playerChar?.holsterWeapon?.();
    this.fpRig?.setEnabled(false);
    this._clearMuzzleFx();
    this.cameraCollision = null;
    this.camera.fov = 0.92; this.camera.minZ = 0.4;
    this.camera.lowerBetaLimit = 0.15; this.camera.upperBetaLimit = 1.52;
    this.mode = 'sail';
    const layout = this.layoutFor(port.id);
    const pp = portPosition(port);
    this.body.x = pp.x + 24;
    this.body.z = pp.z + (isIsle(port.id) ? layout.islandRadius * 0.72 : 190);
    this.body.heading = 0.2;
    this.body.speed = 4;
    if (this.playerVisual) { this.playerVisual.root.setEnabled(true); }
    this.ensurePlayerVisual();
    this.setShipCrewAnimation(true);
    this.world.flags.atPort = null;
    this.audio.setMode('sail', 0.4);
    this.ui.banner('Back aboard');
    this.autosave();
  }

  /** The view from the top of a tower, turning slowly along the horizon. */
  viewFromTop(dt) {
    const v = this._vista, cam = this.camera; if (this.freeCamera) return;
    v.t += dt; const a = v.yaw + Math.sin(v.t * 0.12) * 0.9, lift = 13 - 9 * Math.exp(-v.t * 1.6), eye = [this.portOrigin.x + v.x + Math.sin(a) * 4, v.y + lift, this.portOrigin.z + v.z + Math.cos(a) * 4];
    cam.lowerRadiusLimit = 1; cam.target = new Vector3(eye[0] + Math.sin(a) * 6, eye[1] - 0.6, eye[2] + Math.cos(a) * 6); cam.radius = 6; cam.alpha = Math.atan2(-Math.cos(a), -Math.sin(a)); cam.beta = 1.47;
  }

  updatePort(dt, paused) {
    if (paused) { if (this._vista) this.viewFromTop(dt); return; }
    this._vista = this._deal = null;
    const w = this.world;
    const port = w.ports[w.flags.atPort];
    if (!port) { this.mode = 'sail'; return; }
    if (!this.danceScene) this.lookOut(dt);
    if (!this.danceScene && !this._loading) (this.mainland ||= new Mainland(this.scene, this.renderer.quality)).update(this.portOrigin.x, this.portOrigin.z, { budget: 1, sight: 1500, hurry: !!this.crossing }); // the country behind the town goes on being raised
    if (!this.danceScene && !this._loading) this.closeCountry();
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.input.consume('map')) { this.openMap(); return; }
    if (this.input.consume('log')) { this.openLog(); return; }
    if (this.input.consume('photo')) this.togglePhotoMode();
    // On-foot controls: view toggle, sword draw, firearm/reload, strike/shoot.
    if (this.input.consume('toggleView')) this.togglePortView();
    if (this.input.consume('drawWeapon')) {
      if (this.portCombat.drawn === 'sword') this.holsterPortWeapon();
      else this.drawPortWeapon('sword');
    }
    if (this.input.consume('reloadWeapon')) this.reloadPortFirearm();
    if (this.input.consume('fireWeapon')) this.firePortFirearm();
    if (this.input.consume('fire')) this.primaryPortAction();
    this._limp = Math.max(0, (this._limp || 0) - dt); this.updateCharacterWalk(dt, { bounds: true, speed: this._limp ? 3 : 5.2 });
    for (const e of this.portVisual?.fauna?.drain() || []) this.beastTemper(e, { x: this.portOrigin.x + e.x, y: 3, z: this.portOrigin.z + e.z }, this.charPos, (q) => this.resolveWalkCollision(q));
    this.updatePortCombat(dt);
    this.roads?.update(dt, performance.now() / 1000, w.weather); this.roads?.attend(this.portVisual?.boats);
    this.settleSquare(); this.updateInteractions(port);
    this.audio.setMode('port', 0.4 + Math.max(0, 1 - Math.hypot(this.charPos.x, this.charPos.z) / 100) * 0.2);
  }

  // ---- On-foot captain: third/first person, collision, gear and arms ----
  ensureFirstPersonRig() {
    if (!this.fpRig) {
      const lo = this.world?.player ? effectiveLoadout(this.world.player, this.world.modifiers) : null;
      this.fpRig = createFirstPersonArms(this.scene, this.camera);
      this.fpRig.setEnabled(false);
    }
    return this.fpRig;
  }

  refreshPlayerGear() {
    if (!this.world?.player || !this.playerChar) return;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    this.playerChar.equipWeapon?.('sword', lo.sword.id);
    this.playerChar.equipWeapon?.('firearm', lo.firearm.id);
    if (this.portCombat?.drawn === 'sword') this.playerChar.drawWeapon?.('sword');
    else if (this.portCombat?.drawn === 'firearm') this.playerChar.drawWeapon?.('firearm');
    if (this.portView === 'first') this.syncFirstPersonRig();
  }

  syncFirstPersonRig() {
    const rig = this.ensureFirstPersonRig();
    if (!rig || !this.world?.player) return rig;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    const id = this.portCombat?.drawn === 'firearm' ? lo.firearm.id : lo.sword.id;
    if (!this.portCombat || this.portCombat.drawn === 'none') { if (rig.drawn) rig.holster(); } else if (rig.itemId !== id || !rig.drawn) rig.setWeapon(id);
    rig.setEnabled(this.portView === 'first' && this.mode === 'port');
    return rig;
  }

  applyPortView() {
    const first = this.portView === 'first';
    if (this.playerChar) this.playerChar.root.setEnabled(!first && this.mode === 'port');
    if (first) this.syncFirstPersonRig(); else this.fpRig?.setEnabled(false);
    const cam = this.camera;
    if (first) {
      cam.lowerBetaLimit = 0.05; cam.upperBetaLimit = Math.PI - 0.05;
      cam.fov = 1.05; cam.radius = 10; cam.minZ = 0.06;
    } else {
      cam.lowerBetaLimit = 0.15; cam.upperBetaLimit = 1.52;
      cam.fov = 0.92; cam.minZ = 0.4;
    }
  }

  togglePortView(force = null) {
    if (force == null && !['port', 'stealth'].includes(this.mode)) return this.portView;
    this.portView = force || (this.portView === 'first' ? 'third' : 'first');
    this.portCombat?.log.push({ type: 'view', view: this.portView, t: +(performance.now() / 1000).toFixed(3) });
    this.applyPortView();
    this.ui?.toast(this.portView === 'first' ? this.input.usingPad || this.input.usingTouch ? 'First-person view.' : 'First-person view — click the scene to look around.' : 'Third-person view.', 'info', 1600);
    return this.portView;
  }

  drawPortWeapon(slot) {
    if (!this.world?.player) return null;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    if (slot !== 'sword' && slot !== 'firearm') return null;
    if (this.portCombat.drawn !== slot) this.portCombat.cooldown = 0;
    this.portCombat.drawn = slot;
    this.portCombat.combo = 0;
    const id = slot === 'firearm' ? lo.firearm.id : lo.sword.id;
    this.playerChar?.equipWeapon?.(slot, id);
    this.playerChar?.drawWeapon?.(slot); this.audio.sfx('draw');
    if (this.portView === 'first') {
      const rig = this.syncFirstPersonRig();
      if (rig) { rig.setWeapon(id); rig.setEnabled(true); }
    }
    this.portCombat.log.push({ type: 'draw', weapon: slot, item: id, t: +(performance.now() / 1000).toFixed(3) });
    return id;
  }

  holsterPortWeapon() {
    this.portCombat.drawn = 'none';
    this.playerChar?.holsterWeapon?.();
    if (this.portView === 'first') this.syncFirstPersonRig();
    this.portCombat.log.push({ type: 'holster', t: +(performance.now() / 1000).toFixed(3) });
  }

  primaryPortAction() {
    // The last blow of a fencing lesson, struck a moment late, is not steel drawn in the street.
    if (this.atEase > 0) return null;
    if (this.portCombat.drawn === 'firearm') return this.firePortFirearm();
    if (this.portCombat.drawn !== 'sword') this.drawPortWeapon('sword');
    return this.swordPortAttack();
  }

  swordPortAttack() {
    const c = this.portCombat;
    if (c.cooldown > 0) return false;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    if (c.drawn !== 'sword') this.drawPortWeapon('sword');
    const speed = clamp(1 + lo.sword.attackSpeed, 0.6, 1.7);
    c.cooldown = 0.42 / speed;
    c.combo = (c.combo + 1) % 3;
    this.playerChar?.setCombatStance?.('sword');
    this.playerChar?.playAction?.('swordAttack');
    this.fpRig?.triggerSwing();
    this.audio.sfx('sword');
    const target = this.findPortStrikeTarget(2.5 * (lo.sword.reach || 1.05));
    if (target) {
      target.character.playAction?.('hit');
      target.pause = Math.max(target.pause || 0, 1.25); this.watchmen.outrage(target);
      this.ui.toast(`Your ${lo.sword.name} connects — ${target.role} staggers!`, 'good', 1500);
    }
    c.log.push({ type: 'sword', weapon: lo.sword.id, combo: c.combo, hit: target?.role || null, t: +(performance.now() / 1000).toFixed(3) });
    return true;
  }

  firePortFirearm() {
    const c = this.portCombat;
    if (c.reload > 0) return false;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    if (c.drawn !== 'firearm') this.drawPortWeapon('firearm');
    if (c.cooldown > 0) return false;
    if (c.ammo <= 0) {
      this.ui.toast('Empty! Press R to reload.', 'bad', 1500);
      c.log.push({ type: 'dryFire', weapon: lo.firearm.id, t: +(performance.now() / 1000).toFixed(3) });
      return false;
    }
    c.ammo--;
    c.cooldown = 0.5;
    this.playerChar?.setCombatStance?.('firearm');
    this.playerChar?.playAction?.('pistolFire');
    this.fpRig?.triggerFire();
    this.audio.sfx('musket');
    const dir = this.portLookDirection();
    const eye = this.portEyePosition();
    const origin = eye.add(dir.scale(0.8)).subtract(new Vector3(0, 0.12, 0));
    this.spawnMuzzleFlash(origin, lo.firearm, dir);
    const target = this.findPortStrikeTarget(lo.firearm.range, 0.32);
    if (target) {
      target.character.playAction?.('hit');
      target.pause = Math.max(target.pause || 0, 1.6); this.watchmen.outrage(target, true);
      if (target.guard) target.stationary = false;
      this.ui.toast(`${lo.firearm.name} barks — ${target.role} is staggered by the shot!`, 'good', 1800);
    }
    c.lastShot = { weapon: lo.firearm.id, hit: target?.role || null, ammo: c.ammo, at: performance.now() / 1000 };
    c.log.push({ type: 'firearm', weapon: lo.firearm.id, hit: target?.role || null, ammo: c.ammo, t: +(performance.now() / 1000).toFixed(3) });
    return true;
  }

  reloadPortFirearm() {
    const c = this.portCombat;
    if (c.reload > 0) return false;
    const lo = effectiveLoadout(this.world.player, this.world.modifiers);
    if (c.drawn !== 'firearm') this.drawPortWeapon('firearm');
    c.reload = lo.firearm.reload;
    c.reloadMax = lo.firearm.reload;
    this.playerChar?.setCombatStance?.('firearm');
    this.playerChar?.playAction?.('pistolReload');
    this.fpRig?.triggerReload(lo.firearm.reload);
    this.audio.sfx('ui');
    this.ui.toast(`Reloading ${lo.firearm.name}… (${lo.firearm.reload.toFixed(1)}s)`, 'info', 1400);
    c.log.push({ type: 'reload', weapon: lo.firearm.id, duration: lo.firearm.reload, t: +(performance.now() / 1000).toFixed(3) });
    return true;
  }

  updatePortCombat(dt) {
    if (this.atEase > 0) this.atEase -= dt;
    const c = this.portCombat;
    this.watchmen.update(dt); if (!c) return;
    c.cooldown = Math.max(0, c.cooldown - dt);
    if (c.reload > 0) {
      c.reload = Math.max(0, c.reload - dt);
      if (c.reload <= 0.0001) {
        c.reload = 0;
        const lo = effectiveLoadout(this.world.player, this.world.modifiers);
        c.ammo = lo.firearm.shots;
        this.ui?.toast(`${lo.firearm.name} loaded.`, 'good', 1400);
        c.log.push({ type: 'loaded', weapon: lo.firearm.id, ammo: c.ammo, t: +(performance.now() / 1000).toFixed(3) });
      }
    }
    this._fadeMuzzle(dt);
    if (this.portView === 'first') {
      this.fpRig?.update(dt, { moving: this.portPlayerMoving || 0, sprint: !!this._portSprint, aiming: c.drawn === 'firearm' });
    }
  }

  /** Muzzle flash and powder smoke thin out. */
  _fadeMuzzle(dt) {
    for (const fx of this._muzzleFx) {
      fx.life -= dt;
      if (fx.mesh) { fx.mesh.scaling.setAll(fx.mesh.scaling.x + dt * (fx.drift ? 1.5 : 2.8)); if (fx.drift) { fx.mesh.position.addInPlace(fx.drift.scale(dt * fx.life)); fx.mesh.position.y += dt * 0.22; } fx.mesh.material && (fx.mesh.material.alpha = Math.max(0, fx.life / fx.maxLife) * 0.7); }
      if (fx.light) fx.light.intensity = Math.max(0, fx.life / fx.maxLife) * fx.baseIntensity;
      if (fx.life <= 0) { try { fx.mesh?.material?.dispose(); fx.mesh?.dispose(); fx.light?.dispose(); } catch { /* ignore */ } fx.dead = true; }
    }
    this._muzzleFx = this._muzzleFx.filter((f) => !f.dead);
  }

  _clearMuzzleFx() {
    for (const fx of this._muzzleFx || []) { try { fx.mesh?.material?.dispose(); fx.mesh?.dispose(); fx.light?.dispose(); } catch { /* ignore */ } }
    this._muzzleFx = [];
  }

  spawnMuzzleFlash(pos, firearm, dir) {
    try {
      const flash = MeshBuilder.CreateSphere('muzzleFlash', { diameter: 0.32, segments: 6 }, this.scene);
      const fm = new Mat('muzzleFlashMat', this.scene);
      fm.emissiveColor = new Color3(1, 0.72, 0.28); fm.diffuseColor = new Color3(1, 0.85, 0.45);
      fm.alpha = 0.75; fm.backFaceCulling = false;
      flash.material = fm; flash.position.copyFrom(pos.add(dir.scale(0.25)));
      flash.isPickable = false;
      const light = new PointLight('muzzleLight', pos.add(dir.scale(0.4)), this.scene);
      light.diffuse = new Color3(1, 0.72, 0.3); light.intensity = 14; light.range = 18;
      // Powder smoke puff.
      if (!this._puffTex || this._puffTex.getScene() !== this.scene) {
        const tex = this._puffTex = new DynamicTexture('puffTex', 128, this.scene, true), c = tex.getContext(); // a lumpy cloud, not a ball
        for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 5 + i * 1.25, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 27 - i * 0.5, q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,0.16)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 128, 128); }
        tex.hasAlpha = true; tex.update();
      }
      const smokes = Array.from({ length: 5 }, (_, i) => {
        const smoke = MeshBuilder.CreatePlane('muzzleSmoke', { size: 0.3 + i * 0.1 }, this.scene), sm = new Mat('muzzleSmokeMat', this.scene);
        sm.diffuseColor = new Color3(0.8, 0.8, 0.78); sm.diffuseTexture = this._puffTex; sm.useAlphaFromDiffuseTexture = true; sm.specularColor = Color3.Black(); sm.emissiveColor = new Color3(0.12, 0.12, 0.12); sm.alpha = 0.7; sm.backFaceCulling = false;
        smoke.material = sm; smoke.billboardMode = 7; smoke.rotation.z = i * 1.7; smoke.renderingGroupId = 1; smoke.position.copyFrom(pos.add(dir.scale(0.3 + i * 0.28)).add(new Vector3(0, 0.05, 0))); smoke.isPickable = false; return smoke;
      });
      this._muzzleFx.push({ mesh: flash, light, baseIntensity: 14, life: 0.11, maxLife: 0.11 });
      smokes.forEach((mesh, i) => this._muzzleFx.push({ mesh, light: null, life: 1.1 + i * 0.18, maxLife: 1.1 + i * 0.18, drift: dir.scale(1.3 - i * 0.2) }));
    } catch { /* visual only */ }
  }

  portLookDirection() {
    if (this.portView === 'first') {
      const p = clamp(-this.cameraPitch * 1.6, -1.05, 1.05);
      const cp = Math.cos(p);
      return new Vector3(Math.sin(this.cameraYaw) * cp, Math.sin(p), Math.cos(this.cameraYaw) * cp).normalize();
    }
    // Third person: aim horizontally from the camera yaw, slight downward if pitched.
    return new Vector3(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw)).normalize();
  }

  portEyePosition() {
    const g = this.portOrigin ? walkHeightAt(this.portVisual?.layout, this.charPos.x, this.charPos.z) : 2.2;
    return new Vector3((this.portOrigin?.x || 0) + (this.charPos?.x || 0), g + 1.68, (this.portOrigin?.z || 0) + (this.charPos?.z || 0));
  }

  findPortStrikeTarget(range, halfAngle = 1.0) {
    if (!this.portVisual || !this.portOrigin) return null;
    const dir = this.portLookDirection();
    const horiz = new Vector3(dir.x, 0, dir.z); if (horiz.lengthSquared() < 1e-4) horiz.set(0, 0, 1); horiz.normalize();
    const candidates = [];
    for (const c of this.portVisual.crowd || []) candidates.push(c);
    for (const g of this.portVisual.guards || []) candidates.push(g);
    let best = null, bestD = Infinity;
    for (const c of candidates) {
      const dx = c.x - this.charPos.x, dz = c.z - this.charPos.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.25 || d >= bestD) continue;
      const dot = (dx * horiz.x + dz * horiz.z) / d;
      if (Math.acos(clamp(dot, -1, 1)) > halfAngle) continue;
      best = c; bestD = d;
    }
    return best;
  }

  // Ray-AABB sweep for third-person camera collision (slab method, in world units).
  cameraCollisionRadius(layout, target, alpha, beta, desired) {
    const dx = Math.cos(alpha) * Math.sin(beta), dy = Math.cos(beta), dz = Math.sin(alpha) * Math.sin(beta);
    let maxR = desired;
    const hits = [];
    for (const b of layout.buildings || []) {
      if (b.open || b.h <= 2) continue;
      const minX = b.x - b.w / 2 - 0.75, maxX = b.x + b.w / 2 + 0.75;
      const minY = 2.2, maxY = 2.2 + b.h + 5.5;
      const minZ = b.z - b.d / 2 - 0.75, maxZ = b.z + b.d / 2 + 0.75;
      let tmin = 0, tmax = maxR;
      const axes = [[target.x, dx, minX, maxX], [target.y, dy, minY, maxY], [target.z, dz, minZ, maxZ]];
      let ok = true;
      for (const [o, d, mn, mx] of axes) {
        if (Math.abs(d) < 1e-6) { if (o < mn || o > mx) { ok = false; break; } }
        else {
          let t1 = (mn - o) / d, t2 = (mx - o) / d;
          if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) { ok = false; break; }
        }
      }
      if (ok && tmin > 0.35 && tmin < maxR) { maxR = Math.max(2.1, tmin - 0.45); hits.push(tmin); }
    }
    // Keep the lens above the terrain.
    for (let i = 0; i < 6; i++) {
      const px = target.x + dx * maxR, py = target.y + dy * maxR, pz = target.z + dz * maxR;
      const gy = walkHeightAt(layout, px, pz);
      if (py < gy + 0.55 && maxR > 2.1) maxR *= 0.85; else break;
    }
    maxR = Math.max(2.1, maxR);
    return { radius: +maxR.toFixed(2), desired, clamped: maxR < desired - 0.05, hitCount: hits.length };
  }

  updateCharacterWalk(dt, { speed = 5.2, bounds = false, crouch = false, command = false } = {}) {
    const input = this.input;
    input.invertY = !!this.settings.data.invertY;
    const look = input.lookDelta(dt);
    this.cameraYaw += look.dx;
    const first = this.portView === 'first';
    this.cameraPitch = clamp(this.cameraPitch + look.dy * 0.8, first ? -0.66 : -0.45, first ? 0.66 : 0.65);
    let mx = 0, mz = 0;
    if (input.isDown('forward')) mz += 1;
    if (input.isDown('back')) mz -= 1;
    if (input.isDown('left')) mx -= 1;
    if (input.isDown('right')) mx += 1;
    if (Math.abs(input.axis.y) > 0.1) mz -= input.axis.y;
    if (Math.abs(input.axis.x) > 0.1) mx += input.axis.x;
    const sprint = !crouch && !!input.isDown('sprint');
    this._portSprint = sprint;
    const weaponSlow = this.portCombat?.drawn === 'firearm' ? 0.86 : this.portCombat?.drawn === 'sword' ? 0.94 : 1;
    const spd = speed * (sprint && !this._limp ? 1.65 : 1) * weaponSlow;
    const len = Math.hypot(mx, mz);
    let moving = 0;
    // Weight: he gathers way and he pulls up, and half a stick is a stroll.
    const held = len > 0.01 && !this.uiPaused, want = held ? spd * Math.min(1, Math.max(0.28, len)) : 0;
    this._pace = (this._pace || 0) + (want - (this._pace || 0)) * (1 - Math.exp(-dt * (held ? 11 : 16)));
    if (held) this._stick = { x: mx / len, z: mz / len, yaw: this.cameraYaw };
    if (held || (this._pace > 0.4 && this._stick && !this.uiPaused)) {
      mx = this._stick.x; mz = this._stick.z;
      const go = this._stick.yaw, fwd = { x: Math.sin(go), z: Math.cos(go) };
      const right = { x: Math.cos(go), z: -Math.sin(go) };
      const dx = (fwd.x * mz + right.x * mx) * this._pace * dt;
      const dz = (fwd.z * mz + right.z * mx) * this._pace * dt;
      const town = this.mode === 'port' && held && this.portVisual?.layout, round = town && skirt(standsClear(town.obstacles || [], town.clutter || [], GIRTH), this.charPos, dx, dz, this._round ||= {});
      const next = this.resolveWalkCollision({ x: this.charPos.x + (round ? round.x : dx), z: this.charPos.z + (round ? round.z : dz) });
      const layout = this.portVisual?.layout;
      let ok = true;
      if (layout) {
        const r = Math.hypot(next.x, next.z);
        const onPier = !!deckAt(layout, next.x, next.z);
        const onDeck = shoreDeck(layout, next.x, next.z) != null || shoreDeck(layout, this.charPos.x, this.charPos.z) != null;
        if (!onPier && shoreDeck(layout, next.x, next.z) == null && islandHeightAt(layout, next.x, next.z) < 0.22) ok = false; // no walking into the sea
        if (r > layout.islandRadius * 1.15 || stairBlocks(layout, this.charPos, next, (x, z) => walkHeightAt(layout, x, z))) ok = false;
        // Cliffs and boulder slopes are too steep to climb.
        const step = Math.hypot(next.x - this.charPos.x, next.z - this.charPos.z);
        if (!onPier && !onDeck && r > layout.plateau && step > 1e-4
          && (islandHeightAt(layout, next.x, next.z) - islandHeightAt(layout, this.charPos.x, this.charPos.z)) / step > 1.25) ok = false;
      }
      if (ok) { this.charPos.x = next.x; this.charPos.z = next.z; }
      const targetHeading = Math.atan2(dx, dz);
      let dH = targetHeading - this.charHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      this.charHeading += dH * Math.min(1, dt * 11);
      moving = held ? (sprint && want > 6.2 ? 0.92 : want > 2.4 ? 0.7 : 0.45) : this._pace > 2.4 ? 0.7 : 0.45;
    } else {
      moving = 0;
    }
    if (bounds) {
      const layout = this.portVisual?.layout;
      if (layout) {
        const r = Math.hypot(this.charPos.x, this.charPos.z);
        if (r > layout.islandRadius * 1.15) {
          const s = layout.islandRadius * 1.15 / r;
          this.charPos.x *= s; this.charPos.z *= s;
        }
      }
    }
    const layout = this.portVisual?.layout;
    const floor = layout ? walkHeightAt(layout, this.charPos.x, this.charPos.z) : 2.2, was = this._floorY ?? floor;
    const groundY = this._floorY = Math.abs(floor - was) > 1.5 ? floor : was + (floor - was) * Math.min(1, dt * 14); // steps are taken in stride
    const wx = (this.portOrigin?.x || 0) + this.charPos.x;
    const wz = (this.portOrigin?.z || 0) + this.charPos.z;
    this.playerChar.setRotation(this.charHeading);
    this.playerChar.setPosition(wx, groundY, wz);
    if (crouch || this._low) {
      const pose = crouch ? (moving ? 'crouchWalk' : 'crouch') : null;
      if (pose !== this._low) { if (pose) this.playerChar.setBaseState?.(pose); else this.playerChar.setIdleMode?.(); this._low = pose; }
    }
    this.playerChar.watch = this.captainMinds(wx, groundY, wz);
    this.playerChar.update(dt, moving, 0);
    this.portPlayerMoving = moving;
    const cam = this.camera;
    if (this.freeCamera) return;
    if (first) {
      const eye = new Vector3(wx, groundY + 1.68, wz);
      const fpPitch = clamp(-this.cameraPitch * 1.6, -1.05, 1.05);
      const cp = Math.cos(fpPitch);
      const fwd = new Vector3(Math.sin(this.cameraYaw) * cp, Math.sin(fpPitch), Math.cos(this.cameraYaw) * cp);
      cam.target.copyFrom(eye.add(fwd.scale(10)));
      cam.alpha = -this.cameraYaw - Math.PI / 2;
      cam.beta = Math.PI / 2 + fpPitch;
      cam.radius = 10;
      this.cameraCollision = { radius: 0, desired: 0, clamped: false, firstPerson: true };
    } else {
      const target = new Vector3(wx, groundY + 1.45, wz);
      const alpha = -this.cameraYaw - Math.PI / 2;
      const desired = command ? 19 : this.portCombat?.drawn === 'firearm' ? 8.0 : 9.2;
      // Building footprints are in town-local space; test against the local target.
      const localTarget = new Vector3(this.charPos.x, groundY + 1.45, this.charPos.z), wish = clamp((command ? 1.06 : 1.34) + this.cameraPitch, 0.32, 1.47);
      // With a hillside at your back the lens climbs over it; it never looks out from inside the hill.
      const rise = layout ? hillRise((x, z) => walkHeightAt(layout, x, z), localTarget, this.cameraYaw, desired) : -1, need = Math.max(0, wish - (Math.PI / 2 - rise));
      this._camLift = need > (this._camLift || 0) ? need : (this._camLift || 0) + (need - (this._camLift || 0)) * (1 - Math.exp(-dt * 4)); const beta = clamp(wish - this._camLift, 0.32, 1.47);
      const cc = this.cameraCollisionRadius(layout || { buildings: [] }, localTarget, alpha, beta, desired);
      cam.target.copyFrom(target);
      cam.alpha = alpha;
      cam.beta = beta;
      cam.radius = cc.radius;
      this.cameraCollision = cc;
    }
    this.ocean.follow({ x: wx, z: wz });
  }

  // (as slim as the townsfolk, so the watch has no alley that he has not)
  resolveWalkCollision(pos) {
    const layout = this.portVisual?.layout;
    if (!layout) return pos;
    const obstacles = layout.obstacles || [];
    let { x, z } = pos;
    for (const o of obstacles) {
      if (o.climb) continue;
      const hw = o.w / 2 + GIRTH, hd = o.d / 2 + GIRTH;
      if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) < hd) {
        const dx = x - o.x, dz = z - o.z;
        // Off the corner he goes round it, not up against a square of air.
        const cx = Math.abs(dx) - o.w / 2, cz = Math.abs(dz) - o.d / 2;
        if (cx > 0 && cz > 0) { const d = Math.hypot(cx, cz); if (d < GIRTH && d > 1e-4) { x = o.x + Math.sign(dx) * (o.w / 2 + cx / d * GIRTH); z = o.z + Math.sign(dz) * (o.d / 2 + cz / d * GIRTH); } continue; }
        if (Math.abs(dx) / hw > Math.abs(dz) / hd) x = o.x + Math.sign(dx || 1) * hw;
        else z = o.z + Math.sign(dz || 1) * hd;
      }
    }
    for (const c of layout.clutter || []) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = c.r + 0.35; if (d < r && d > 1e-4) { x = c.x + (dx / d) * r; z = c.z + (dz / d) * r; } }
    for (const c of this.portVisual?.curfew ? [] : this.portVisual?.guards || []) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = 0.62; if (d < r && d > 1e-4) { x = c.x + (dx / d) * r; z = c.z + (dz / d) * r; } }
    return { x, z };
  }

  /** Tell the townsfolk what time it is, what the sky is doing and where the captain stands. */
  feedTownLife() {
    const life = this.portVisual?.life; if (!life) return;
    const w = this.world, ashore = this.mode === 'port' && this.charPos, c = life.ctx;
    c.world = w; c.hour = w.time.hour; c.storm = w.weather.storm || 0; c.rain = w.weather.rain || 0; c.lame = this._limp > 0; c.night = w.isNight();
    c.player = ashore ? this.charPos : null; c.armed = !!(ashore && this.portCombat.drawn !== 'none');
    const face = this.converse.soul; this.ui.caption(ashore && face ? life.speech.find((s) => s.agent === face) : null);
    this.ui.speech(ashore ? life.speech.filter((s) => s.agent !== face) : [], this.portVisual.root.position, this.scene, this.camera);
  }

  updateInteractions(port) {
    const layout = this.portVisual?.layout;
    if (!layout) return;
    const points = layout.points;
    const candidates = [];
    for (const [id, p] of Object.entries(points)) {
      if (!p || p.hidden || (id === 'plaza' && (!taleOf(port.id) || !storied(this.world, port) || hasHeard(this.world, port.id)))) continue; // the square has its story to give, once
      candidates.push({ id, label: p.label || id, x: p.x, z: p.z, r: id === 'dock' ? 12 : 10, within: id === 'dock' ? (x, z) => atDock(layout, p, x, z) : null });
    }
    // A mark on the quay, or a harbour master with something in his strongbox.
    const part = points.dock && fragmentsAt(this.world, port.id, 'quay')[0];
    if (part) candidates.push({ id: 'mark', label: part.holder === 'wall' ? 'The harbour wall' : 'The harbour master', x: points.dock.x - 11, z: points.dock.z - 7, r: 6 });
    // Daughter, and the governor's door.
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    if (daughter) candidates.push({ id: 'daughter', label: daughter.name, x: points.daughter?.x || 0, z: points.daughter?.z || 0, r: 3.5 });
    for (const f of layout.shore || []) candidates.push({ id: `shore:${f.kind}`, label: f.kind === 'tower' && !onTower(layout, this.charPos.x, this.charPos.z) ? 'The watchtower' : SPOTS[f.kind], ask: f.kind === 'tower' && !onTower(layout, this.charPos.x, this.charPos.z) ? 'take the stair up the outside' : null, ...shoreSpot(f) });
    const partner = this.converse.soul; // whoever one is talking to comes before anything else in reach
    const show = this.portVisual.stage?.now; if (show && !partner && Math.hypot(show.x - this.charPos.x, show.z - this.charPos.z) < 5.6) { this.happening(show, port); return; }
    let best = null, bd = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - this.charPos.x, c.z - this.charPos.z);
      if ((c.within ? c.within(this.charPos.x, this.charPos.z) : d < c.r) && d < bd) { bd = d; best = c; }
    }
    // Somebody within arm's reach outranks a doorway.
    const soul = partner || this.portVisual.life?.addressable(this.charPos);
    if (partner || soul && bd > 3.2 && !(soul.keeps && best?.id === `shore:${soul.keeps}` && landmarkOffer(this.world, port.id, soul.keeps).ready)) {
      this.interactCandidate = { id: 'townsperson', label: soul.name };
      this.ui.prompt(`<b>${soul.name}</b>, ${tradeLabel(soul.role)} \u2014 pass the time of day <kbd>E</kbd>`);
      if (this.input.consume('interact')) {
        const line = this.portVisual.life.address(soul); this.converse.begin(soul);
        if (tellsTales(soul.role) && storied(this.world, port) && taleOf(port.id) && !hasHeard(this.world, port.id)) { // strangers are asked in once; after that, talk is just talk
          this._tale = { port, speaker: soul.name, told: false };
          this.ui.dialogue({ speaker: `${soul.name}, ${tradeLabel(soul.role)}`, text: line, choices: [{ text: `Is there a story to ${port.name}?` }, { text: 'Good day to you.' }] });
        }
      }
      return;
    }
    this.interactCandidate = best;
    if (best) {
      const labels = {
        market: `Visit the market`, tavern: `Enter ${port.tavern || 'the tavern'}`, shipwright: 'Speak to the shipwright',
        governor: 'Call at the governor\u2019s house', church: 'Visit the church', prison: 'The prison',
        dock: 'Return to your ship', daughter: `Speak to ${daughter?.name || 'the governor\u2019s daughter'}`,
        mark: part ? `${termsFor(this.world, part).ask}${termsFor(this.world, part).cost ? ` (${termsFor(this.world, part).cost}g)` : ''}` : '',
        plaza: 'ask an old hand for the story of the place', chief: 'Speak to the cacique', mission: 'Visit the mission', shaman: 'Speak to the shaman',
      };
      this.ui.prompt(`<b>${best.label}</b> — ${best.ask || labels[best.id] || (best.id.startsWith('shore:') ? landmarkOffer(this.world, port.id, best.id.slice(6)).ask : 'interact')} <kbd>E</kbd>`);
      if (this.input.consume('interact')) this.interact(best.id, port);
    } else this.ui.prompt(null);
  }

  interact(id, port) {
    const w = this.world;
    if (id.startsWith('shore:')) { this.useShore(id.slice(6), port); return; }
    switch (id) {
      case 'market': this.openMarket(port.id); break;
      case 'tavern': this.openTavern(port.id); break;
      case 'shipwright': this.openShipyard(port.id); break;
      case 'governor': case 'chief': case 'mission': this.openGovernor(port.id); break;
      case 'plaza': this.tellTale(port, port.type === 'village' ? 'An elder' : port.type === 'mission' ? 'A lay brother' : 'An old hand in the square'); break;
      case 'mark': this.askFragment(fragmentsAt(w, port.id, 'quay')[0]?.id); break;
      case 'church': this.openChurch(port.id); break;
      case 'prison': this.openPrison(port.id); break;
      case 'daughter': this.cross('The Governor\u2019s Ball', port.name, () => this.startDance(port.id)); break;
      case 'dock': this.cross(this.world.ship.name, 'Back aboard.', () => this.leavePort()); break;
      default: this.ui.toast('Nothing here but gulls and gossip.', 'info'); break;
    }
  }

  /** Something is going on, and the captain is standing in it. */
  happening(show, port) {
    const w = this.world, k = show.kind, press = this.input.consume('interact'), look = this.input.consume('lookOver'), say = (r) => this.ui.toast(r.text || r.reason, r.ok ? 'good' : 'info', 8000); this.interactCandidate = { id: 'happening', label: show.name };
    if (k === 'auction') {
      const A = show.sale, lot = `${A.qty} tons of ${A.good.name.toLowerCase()}`;
      this.ui.prompt(A.sold ? '<b>The next lot is coming up.</b>' : A.holder === 'you' ? `<b>${lot}</b>: ${A.price} gold, and the bid is yours` : `<b>${lot}</b>: ${A.holder == null ? 'opening at' : `${A.price} bid, against you. Say`} ${A.ask} gold <kbd>E</kbd>${A.looked ? '' : ' \u00b7 look at the casks <kbd>C</kbd>'}`);
      if (look && !A.looked) this.ui.toast(A.look(), 'info', 7000); if (press && !A.sold) { const r = A.bid('you'); if (r.ok) { this.playerChar?.playAction?.('cheer'); this.audio.sfx('ding'); } else this.ui.toast(r.reason, 'bad', 3500); } return;
    }
    if (k === 'crabs') {
      const R = show.race, mine = R.bet ? R.field[R.bet.i] : null;
      this.ui.prompt(R.phase === 'betting' ? (mine ? `<b>${R.bet.stake} gold on ${mine.name}</b>. They go in ${Math.ceil(R.clock)}.` : `<b>${R.field.map((c) => `${c.name} ${c.odds}`).join(' \u00b7 ')}</b><br>off in ${Math.ceil(R.clock)} \u00b7 lay a bet <kbd>E</kbd>`) : R.phase === 'running' ? `<b>${mine ? `Come on, ${mine.name}!` : 'They are off!'}</b>` : `<b>${R.field[R.winner].name} wins it.</b>`);
      if (press && R.phase === 'betting' && !R.bet) this.crabBook(R); return;
    }
    const ask = { crier: `ask what he was not paid to shout (${TIP} gold)`, fiddle: `pay for the next tune (${GIFT.fiddle} gold)`, sermon: `put something in the box (${GIFT.sermon} gold)`, drill: 'count the garrison', areito: 'take a hand in it', story: 'sit down and listen' }[k];
    this.ui.prompt(`<b>${show.name}</b> \u2014 ${ask} <kbd>E</kbd>`); if (!press) return;
    if (k === 'crier') { const r = askCrier(w, port); if (r.ok) { this.audio.sfx('coin'); this.ui.dialogue({ speaker: 'The crier, quietly', text: r.text, choices: [{ text: 'I never heard it.' }] }); } else say(r); return; }
    if (k === 'story' && storied(w, port) && taleOf(port.id) && !hasHeard(w, port.id)) { this.tellTale(port, 'An elder'); return; }
    if (k === 'story') { this.ui.dialogue({ speaker: 'An elder', text: storyFor(w, port, w.rng), choices: [{ text: 'Go on.' }] }); return; }
    const r = takePart(w, port, k); if (r.ok) { if (GIFT[k]) this.audio.sfx('coin'); if (k === 'fiddle' || k === 'areito') this.playerChar?.playAction?.('dance'); } say(r);
  }
  /** The tout's prices. One crab may be turned over before the money goes down. */
  crabBook(R, note = '') {
    this._choose = (i) => {
      if (R.phase !== 'betting') { this.ui.toast('Too late. They are off.', 'bad'); return; } if (i >= 4) return; const c = R.field[i];
      this._choose = (j) => { if (j === 0) { const t = R.look(i); this.crabBook(R, t || 'You have turned over one already. The tout moves your hand away, politely.'); return; } const stake = [0, 10, 50][j]; if (!stake) return; const r = R.wager(this.world, i, stake); this.ui.toast(r.ok ? `${stake} gold on ${c.name}, at ${c.odds} to one.` : r.reason, r.ok ? 'gold' : 'bad', 4000); if (r.ok) this.audio.sfx('coin'); };
      this.ui.dialogue({ speaker: `${c.name}, ${c.odds} to one`, text: note || 'The tout spreads his arms. \u201CA champion, Captain. They are all champions.\u201D', choices: [{ text: 'Turn it over and have a look.' }, { text: '10 gold on it.' }, { text: '50 gold on it.' }, { text: 'Not that one.' }] });
    };
    this.ui.dialogue({ speaker: 'The tout', text: note || '\u201CFour crabs, four prices, and I have never met any of them before in my life.\u201D', choices: [...R.field.map((c) => ({ text: `${c.name}, ${c.odds} to one` })), { text: 'I will only watch.' }] });
  }
  /** Whatever the square has just done: heard, and settled up. */
  settleSquare() {
    const ev = this.portVisual?.staged; if (!ev) return; this.portVisual.staged = null; if (this.mode !== 'port') return;
    for (const e of ev) {
      if (e.sfx) this.audio.sfx(e.sfx, { pos: e.at, ...(e.drum ? { volume: e.loud ? 1.6 : 0.8, rate: e.loud ? 0.55 : 0.75 } : {}) });
      if (e.got) { this.audio.sfx('coin'); this.ui.toast(e.got.text, e.got.qty ? 'gold' : 'bad', 8000); }
      if (e.type === 'won' && e.bet) { this.audio.sfx(e.hit ? 'treasure' : 'error'); this.ui.toast(e.hit ? `${e.pay} gold. The tout pays you as if each coin were a tooth.` : 'Your crab is still thinking about it.', e.hit ? 'gold' : 'bad', 5000); }
    }
  }

  /** The name of whoever is minding a landmark, or of the place if nobody is about. */
  whoKeeps(kind) { const a = this.portVisual.life?.agents.filter((q) => q.keeps === kind && !q.inside).sort((p, q) => Math.hypot(p.x - this.charPos.x, p.z - this.charPos.z) - Math.hypot(q.x - this.charPos.x, q.z - this.charPos.z))[0]; return a && kind !== 'tower' ? `${a.name}, ${tradeLabel(a.role)}` : SPOTS[kind]; }

  /** Search the wreck, climb the tower, deal at the pans. */
  useShore(kind, port, share = 0) {
    if (kind === 'tower' && !onTower(this.portVisual.layout, this.charPos.x, this.charPos.z)) { this.ui.toast('The stair winds up the outside of the tower. The view is from the top.', 'info', 4000); return; }
    const o = landmarkOffer(this.world, port.id, kind);
    if (o.good && o.ready && o.qty > 0 && !share) {
      const half = Math.max(1, Math.floor(o.qty / 2)), full = GOOD_BY_ID.get(o.good).name.toLowerCase(); this._deal = { kind, port, half: o.qty > 1 };
      this.ui.dialogue({ speaker: this.whoKeeps(kind), text: `“${o.qty} tons of ${full} I can let you have, at ${o.price} gold the ton. You will not see that price in town.”`, choices: [{ text: `Take ${o.qty} tons for ${o.cost} gold.` }, ...(o.qty > 1 ? [{ text: `Take ${half} for ${half * o.price} gold.` }] : []), { text: 'Not today.' }] });
      return;
    }
    const res = useLandmark(this.world, port.id, kind, share || 1); if (!res.ok) { this.ui.toast(res.text, 'info', 4000); return; }
    this.audio.sfx(res.chart || kind === 'wreck' ? 'discover' : res.cost ? 'coin' : 'click');
    if (kind === 'tower' || kind === 'mole') { const f = this.portVisual.layout.shore.find((q) => q.kind === kind), e = f.pts?.at(-1) || f; this._vista = { x: e.x, y: f.pts ? 0 : f.y, z: e.z, t: kind === 'tower' ? 2 : 0, yaw: Math.atan2(e.x * 0.6, e.z + 40) }; }
    this.ui.dialogue({ speaker: this.whoKeeps(kind), text: res.text, choices: [{ text: kind === 'tower' ? 'Down again.' : kind === 'mole' ? 'Much obliged.' : 'Good.' }] });
    if (res.sails?.length) this.ui.toast('Pricked on your chart for three days.', 'info', 4000);
    this.autosave?.();
  }

  /** Be shown a part of a map, and told who has the next. */
  askFragment(id) {
    const w = this.world, res = recoverFragment(w, id);
    if (!res.ok) { this.ui.toast(res.reason, 'bad'); return; }
    this.audio.sfx('discover'); notifyQuest(w, 'fragmentFound', { fragment: res.fragment });
    const city = CITIES.find((c) => c.id === res.fragment.city);
    this.ui.dialogue({ speaker: res.fragment.name, text: `${res.told} The glyph is the ${res.glyph}. ${res.charted ? `The three parts make one map: ${city.name}, ${cityDirections(city).text}.` : res.next ? clueNow(w, res.next) : ''}`, choices: [{ text: 'Put it in the log.' }] });
    this.autosave?.();
  }

  // ---------- Panels ----------
  /** What to land tonight, and how long a string of men to lead. */
  openRun(portId = this._runPort) {
    const w = this.world, offers = runOffers(w, portId).filter((o) => o.tons > 0); if (!offers.length) { this.ui.toast('Nobody here wants anything you may not sell.', 'info'); return; }
    this._runPort = portId; const s = this._run = { good: offers[0].id, men: 3, ...this._run }; if (!offers.some((o) => o.id === s.good)) s.good = offers[0].id;
    s.men = Math.max(1, Math.min(s.men, Math.max(1, Math.min(6, Math.floor(w.ship.crew / 4))))); this.ui.runPanel(w, w.ports[portId], buyerAt(w, portId), offers, s);
  }
  openMarket(portId) {
    if (!portId) { this.ui.toast('You must be ashore to trade.', 'bad'); return; }
    if (!this.ui.currentPanel) askPrices(this.world, portId);
    const port = this.world.ports[portId];
    this.ui.marketPanel(this, this.world, port);
  }
  openTavern(portId) {
    if (!portId) { this.ui.toast('You must be ashore for the tavern.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.ui.tavernPanel(this, this.world, port, localErrand(this.world, portId));
  }
  openShipyard(portId) {
    if (!portId) { this.ui.toast('You must be ashore for the shipwright.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.ui.shipyardPanel(this, this.world, port);
  }
  openGovernor(portId) {
    if (!portId) { this.ui.toast('No governor will see you at sea.', 'bad'); return; }
    const port = this.world.ports[portId];
    this.currentGovernorMissions = governorMissions(this.world, portId);
    // Make the generated missions acceptable through the shared quest log.
    for (const q of this.currentGovernorMissions) {
      if (!this.world.quests.available.find((x) => x.id === q.id)) this.world.quests.available.push(q);
    }
    const cold = this.world.isHostile(port.owner, this.world.player.nation) && this.world.unwelcome(port); this._honour = cold ? null : confer(this.world, port.owner);
    this.ui.governorPanel(this, this.world, port); if (this._honour) { this.audio.sfx('ding'); this.ui.banner(`${this._honour.name} by the grace of ${theNation(port.owner)}`, 3600); this.autosave?.(); }
  }
  openChurch(portId) {
    const w = this.world;
    const port = w.ports[portId];
    const cost = Math.max(20, Math.round(w.player.gold * 0.02)), plain = reformed(port);
    this.ui.showScreen(`
      ${this.ui.panelHeader('The Church', plain ? 'Whitewash, hard benches and quiet politics.' : 'Candlelight, incense and quiet politics.')}
      <p class="flavor">${plain ? `The parson preaches to any nation that will sit still. He offers to pray for your voyage for ${cost} gold, or to tell you what the town is saying.` : `The priest hears confessions from every nation and sells absolution to all of them. He offers to bless your voyage for ${cost} gold, or to hear what the town is saying.`}</p>
      <div class="actions">
        <button class="btn" data-action="church-bless" data-value="${portId}" ${w.player.gold < cost ? 'disabled' : ''}>Make an offering (${cost}g) · +crew morale</button>
        <button class="btn" data-action="church-gossip" data-value="${portId}">Ask about the town</button>
        </div>${this.ui.askHTML(w, port, 'church')}<div class="actions">
        <button class="btn ghost" data-action="close-panel">Leave</button>
      </div>`, { id: 'church', className: 'church-screen', closeable: true });
  }
  openPrison(portId) {
    const w = this.world;
    const port = w.ports[portId];
    const hostile = unwelcome(w, port);
    this.ui.showScreen(`
      ${this.ui.panelHeader('The Prison', `${port.name} · ${hostile ? 'hostile soil' : 'lawful'}`)}
      <p class="flavor">${hostile ? 'The jailer counts his keys and does not look up. Somewhere below, a prisoner is singing an old Spanish song.' : 'The jailer is bored, the cells are half empty, and the prisoners are mostly debtors.'}</p>
      ${hostile ? '' : this.ui.kinHTML(w, port, 'prison')}
      <div class="actions">
        ${hostile ? `<button class="btn" data-action="start-stealth" data-value="${portId}">Sneak in after dark and free a prisoner</button>` : `<button class="btn" data-action="bribe-jailer" data-value="${portId}">Bribe the jailer (${Math.round(500 * (1 - (w.modifiers.bribe || 0)))}g)</button>${jailbreak.offer(port)}`}
        <button class="btn ghost" data-action="close-panel">Leave</button>
      </div>`, { id: 'prison', className: 'prison-screen', closeable: true });
  }

  getGossip(port) {
    const w = this.world;
    const lines = [];
    const wars = w.politics.wars, word = [tavernWord(w, port), plateWord(w), planters(w)].filter(Boolean); lines.push(...word.slice(0, 2));
    if (wars.length) {
      const [a, b] = wars[0];
      lines.push(`They say ${theNation(a)} and ${theNation(b)} are at each other's throats, over ${overWhat(w, a, b)}. Every prize is legal if you fly the right flag.`);
    } else lines.push('Peace, for now. The merchants are fat and the navies are bored.');
    const nemesis = NEMESES.filter((n) => !w.nemesisState[n.id]?.defeated).sort((a, b) => a.fame - b.fame)[0]; // the one a captain is likeliest to be ready for
    if (nemesis) lines.push(`${nemesis.name} was seen near ${w.ports[w.nemesisState[nemesis.id]?.lastSeen || nemesis.port]?.name || 'the Main'}. He left word for you: \u2018${nemesis.taunt}\u2019`);
    const city = CITIES.find((c) => w.cityState[c.id]?.discovered && !w.cityState[c.id]?.cleared);
    if (city) lines.push(`A diver swears the ${city.culture} ruins at ${city.name.split(',')[0]} are full of gold and snakes.`);
    else { // the talk that starts a trail goes into the log
      const lead = rumourLead(w, port.id); if (lead && noteLead(w, lead.id)) this.ui.toast('A rumour worth writing down. See Trails in your log.', 'info', 5000);
      lines.push(lead ? `There is a city in the jungle with steps that go down into water. The way was cut in pieces. ${clueNow(w, lead)}` : 'A drunk claims he has seen a city in the jungle with steps that go down into water.');
    }
    const poor = Object.values(w.ports).filter((p) => p.isPort && p !== port && p.wealth <= 1 && !p.makes?.food && !unwelcome(w, p)).sort((a, b) => priceFor(b, 'food', 'sell') - priceFor(a, 'food', 'sell'))[0];
    if (poor) lines.push(`${poor.name} is starving. A cargo of food would make a man a hero there.`);
    if (port.daughterId) lines.push('The governor\u2019s daughter is said to be cleverer than her father, and twice as dangerous.');
    return lines.slice(0, 6);
  }

  // ---------- Duel ----------
  startDuelMode({ duel, context, title, onEnd, deckOf = null, stage = null }) {
    if (this.world?.player && this.world?.ship && !duel.loadout) {
      duel.loadout = effectiveLoadout(this.world.player, this.world.modifiers);
      if (!duel.player.sword) duel.player.sword = duel.loadout.sword;
      if (!duel.player.firearm) duel.player.firearm = duel.loadout.firearm;
    }
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.preDuelMode = this.mode;
    this.mode = 'duel';
    this.duel = duel;
    this.duelTitle = title;
    this.duelContext = { context, onEnd, deckOf };
    duel.novice = (this.world?.player?.stats?.duelsWon || 0) < 3 && this.settings?.data.showTutorial !== false; this.ui.clearModeHud();
    this.ui.duelUI(duel, deckOf?.nemesisId ? NEMESIS_BY_ID.get(deckOf.nemesisId).name : deckOf?.name ? `Captain of ${/^(Le|La|Les|El|Los|Las|L'|De) ?/.test(deckOf.name) ? '' : 'the '}${deckOf.name.replace(/^The /, '')}` : duel.enemy?.name || 'Your enemy');
    this.ui.setControls('');
    this.ui.prompt(null);
    this.audio.setMode('combat', 1);
    // Two marks to fight on: given (ashore), or a clear stretch of the nearest deck.
    const deckVis = (deckOf && this.aiVisuals.get(deckOf.id)) || this.playerVisual;
    this.duelStage = stage;
    let pPos, ePos; const ground = stage ? null : deckVis?.duelGround?.(); this.duelView = ground?.view || DUEL_VIEW;
    if (ground) { pPos = new Vector3(...ground.player); ePos = new Vector3(...ground.enemy); } else if (stage) { pPos = stage.player.clone(); ePos = stage.enemy.clone(); } else {
      const L = deckVis?.cls?.length || 24, spot = deckVis?.clearings?.(3.6, 1)[0] || [0, L * 0.04, deckVis?.deckAt?.(L * 0.04) ?? 2.1];
      pPos = new Vector3(spot[0], spot[2], spot[1] + 1.15); ePos = new Vector3(spot[0], spot[2], spot[1] - 1.15);
      if (deckVis?.floorAt) { pPos.y = deckVis.floorAt(pPos.x, pPos.z); ePos.y = deckVis.floorAt(ePos.x, ePos.z); }
    }
    if (!this.duelPlayerChar) this.duelPlayerChar = createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' });
    const foeKind = deckOf?.nemesisId ? NEMESIS_LOOK[deckOf.nemesisId] || 'pirate' : (deckOf?.classId || deckOf?.shipClass) === 'war_canoe' ? 'native' : deckOf?.kind === 'navy' || context === 'watch' ? 'guard' : context === 'practice' ? 'crew' : context === 'rival' ? 'courtier' : this._guardianDuel ? 'native' : 'pirate', foes = (this._duelFoes ||= { pirate: this.duelEnemyChar });
    this.duelEnemyChar?.root.setEnabled(false);
    this.duelEnemyChar = (foes[foeKind] ||= createCharacter(this.scene, { kind: foeKind, female: false, name: `duelEnemy_${foeKind}` }));
    this.duelPlayerChar.root.setEnabled(true);
    this.duelEnemyChar.root.setEnabled(true);
    this.duelPlayerChar.setAnimationActive?.(true);
    this.duelEnemyChar.setAnimationActive?.(true);
    const lo = this.duel.loadout || (this.world?.player ? effectiveLoadout(this.world.player, this.world.modifiers) : null);
    this.duelPlayerChar.equipWeapon?.('sword', lo?.sword?.id || 'cutlass');
    this.duelPlayerChar.equipWeapon?.('firearm', lo?.firearm?.id || 'flintlock_pistol');
    this.duelPlayerChar.drawWeapon?.('sword');
    const enemyWeapons = deckOf?.kind === 'navy' ? ['broadsword', 'carbine'] : deckOf?.kind === 'nemesis' || context === 'rival' ? ['rapier', 'duelling_pistol'] : ['cutlass', 'flintlock_pistol'];
    this.duelEnemyChar.equipWeapon?.('sword', enemyWeapons[0]);
    this.duelEnemyChar.equipWeapon?.('firearm', enemyWeapons[1]);
    this.duelEnemyChar.drawWeapon?.('sword');
    // Give the duel a clear stage: deckhands step back to the rails while blades are out.
    if (!stage && this.playerVisual) this.playerVisual.root.setEnabled(true);
    if (this.playerVisual?.crew) for (const c of this.playerVisual.crew) { c.root.setEnabled(false); c.setAnimationActive?.(false); }
    // Fighters ride the deck they stand on.
    this.duelPlayerChar.root.parent = this.duelEnemyChar.root.parent = stage ? null : deckVis?.root || null;
    this.duelPlayerChar.setPosition(pPos.x, pPos.y, pPos.z);
    this.duelPlayerChar.setRotation(Math.atan2(ePos.x - pPos.x, ePos.z - pPos.z));
    this.duelEnemyChar.setPosition(ePos.x, ePos.y, ePos.z);
    this.duelEnemyChar.setRotation(Math.atan2(pPos.x - ePos.x, pPos.z - ePos.z));
    this.duelEnemyChar.setBaseState?.('swordIdle');
    if (stage && this.preDuelMode === 'port') { const o = this.portOrigin; this.portVisual?.life?.makeRoom({ x: (pPos.x + ePos.x) / 2 - o.x, z: (pPos.z + ePos.z) / 2 - o.z }, Math.atan2(pPos.x - ePos.x, pPos.z - ePos.z), context === 'practice' ? 6 : 0); }
    this.duelMarks = [pPos, ePos]; this.duelCenter = Vector3.Center(pPos, ePos).add(new Vector3(0, 1.05, 0));
    if (!stage && deckVis) this.duelCenter = Vector3.TransformCoordinates(this.duelCenter, deckVis.root.computeWorldMatrix(true));
    this.duelRoot = stage ? null : deckVis?.root || null; this.footwork = new Footwork(pPos, ePos); this._pendingStrike = null; this._measureT = 2.0; this._recoilDelay = null;
    if (context === 'boarding') this.boardingMelee(deckOf, deckVis);
    this.stunts?.dispose(); this.stunts = new Stunts(this.scene, { root: this.duelRoot, marks: this.duelMarks, player: this.duelPlayerChar, foe: this.duelEnemyChar, fx: this.naval, crate: duel.player.crate, ropes: duel.player.rope });
    this.duelStart = performance.now() / 1000;
    this.playerChar?.root.setEnabled(false);
  }

  updateDuel(dt, paused) {
    if (paused) return;
    const duel = this.duel;
    if (!duel) { this.mode = 'sail'; return; }
    if (this.input.consume('pause')) { if (duel.coach) { duel.struck = true; duel.finish('win'); } else { this.openPause(); return; } }
    if (duel.active) {
      if (this.input.consume('attackHigh')) this.duelAction('attack', 'high');
      if (this.input.consume('attackMid')) this.duelAction('attack', 'mid');
      if (this.input.consume('attackLow')) this.duelAction('attack', 'low');
      if (this.input.consume('attackLeft')) this.duelAction('attack', 'left');
      if (this.input.consume('attackRight')) this.duelAction('attack', 'right');
      if (this.input.consume('parry')) this.duelAction('parry');
      if (this.input.consume('feint')) this.duelAction('feint');
      if (this.input.consume('dodge')) this.duelAction('dodge');
      if (this.input.consume('kick')) this.duelAction('kick');
      if (this.input.consume('pistol')) this.duelAction('pistol');
      if (this.input.consume('throwCrate')) this.duelAction('crate');
      if (this.input.consume('swingRope')) this.duelAction('swing');
      if (this.input.consume('taunt')) this.duelAction('taunt');
      // The guard follows the hand: a held key, or a flick of the mouse. Let go and it comes back to the middle.
      const inp = this.input, look = inp.lookDelta(dt), G = (this._guard ||= { x: 0, y: 0, hold: 0, at: null }), key = inp.isDown('left') ? 'left' : inp.isDown('right') ? 'right' : inp.isDown('forward') ? 'high' : inp.isDown('back') ? 'low' : null;
      G.x = G.x * Math.exp(-dt * 7) + look.dx; G.y = G.y * Math.exp(-dt * 7) + look.dy; if (Math.hypot(G.x, G.y) > 0.045) { G.at = Math.abs(G.x) > Math.abs(G.y) ? (G.x < 0 ? 'left' : 'right') : G.y < 0 ? 'high' : 'low'; G.hold = 0.9; G.x = G.y = 0; }
      G.hold -= dt; if (G.hold <= 0) G.at = null; duel.setGuard(key || G.at || 'mid');
      this.duelPlayerChar?.setGuardLine?.(duel.player.guard); this.duelEnemyChar?.setGuardLine?.(duel.enemy.guard);
      if (inp.consume('fire') || (inp.pointerLocked && inp.consumeMouse(0))) this.duelAction('attack', duel.player.guard);
      if (inp.consumeMouse(2)) this.duelAction('parry');
      this.updateDeckFight(dt);
      // Player blows resolve when the blade actually arrives, not on the key press.
      if (this._pendingStrike) {
        const ps = this._pendingStrike; ps.t -= dt;
        if (duel.player.stagger > 0 || duel.player.hp <= 0 || !duel.active) this._pendingStrike = null;
        else if (ps.t <= 0) {
          this._pendingStrike = null;
          if (ps.kind === 'attack') { const r = duel.attack(ps.stance); if (r === 'hit') this.audio.sfx('sword'); else if (r === 'blocked') this.audio.sfx('clash'); }
          else if (ps.kind === 'kick') { const ok = duel.kick(); this.audio.sfx(ok ? 'hit' : 'sword'); }
        }
      }
      const events = duel.update(dt);
      this.duelPlayerChar?.setGuardLine?.(duel.player.guard); this.duelEnemyChar?.setGuardLine?.(duel.enemy.guard);
      for (const ev of events) { this.onDuelEvent(ev); this.heartens(ev); if (duel.coach && duel.active && duel.coach.hear(ev) === 'done') this.audio.sfx('ding'); }
      // The beaten blade stays in contact for its blow's hold frame, then the attacker reels.
      if (this._recoilDelay) { this._recoilDelay.t -= dt; if (this._recoilDelay.t <= 0) { const rd = this._recoilDelay; this._recoilDelay = null; this.duelEnemyChar?.playAction?.('stagger', { line: rd.line }); } }
    }
    // Camera circles the pair, leaning in.
    const t = performance.now() / 1000 - (this.duelStart || 0);
    const cam = this.camera;
    // Over the captain's shoulder, easing side to side with the fight.
    if (this.duelMarks && !this.freeCamera) {
      const M = this.duelRoot?.computeWorldMatrix(true), at = (v) => (M ? Vector3.TransformCoordinates(v, M) : v.clone()), a = at(this.duelMarks[0]), b = at(this.duelMarks[1]);
      const f = b.subtract(a).normalize(), V = this.duelView, r = new Vector3(f.z, 0, -f.x).scaleInPlace(V.side), sway = Math.sin(t * 0.3) * 0.22;
      const eye = a.subtract(f.scale(V.back)).add(r.scale(V.out + sway)).add(new Vector3(0, V.up, 0)), look = Vector3.Lerp(a, b, DUEL_LOOK).add(new Vector3(0, 1.18, 0));
      cam.lowerRadiusLimit = 1; cam.target = look; const d = eye.subtract(look); cam.radius = d.length(); cam.alpha = Math.atan2(d.z, d.x); cam.beta = Math.acos(d.y / d.length());
    }
    this.danceScene?.update(dt, this.dance, true);
    this.updateMelee(dt);
    this.stunts?.update(dt);
    // A little measure play between exchanges: one fencer takes a short step in or out, feet and body together.
    if (duel.active && this.footwork && !this.stunts?.busy && !this._pendingStrike) {
      this._measureT = (this._measureT ?? 2.0) - dt;
      const readyP = this.duelPlayerChar?.state === 'swordIdle', readyE = this.duelEnemyChar?.state === 'swordIdle';
      if (this._measureT <= 0 && readyP && readyE && !duel.enemy.attackQueued && duel.enemy.stagger <= 0 && duel.player.stagger <= 0) {
        this._measureT = 2.6 + Math.random() * 2.2;
        const k = Math.random() < 0.65 ? 1 : 0, dir = Math.random() < 0.55 ? 1 : -1;
        const ch = k === 0 ? this.duelPlayerChar : this.duelEnemyChar;
        if (this.footwork.step(k, dir)) ch?.playAction?.(dir > 0 ? 'stepAdvance' : 'stepRetreat');
      }
    }
    if (this.footwork) for (const k of [0, 1]) {
      const ch = k === 0 ? this.duelPlayerChar : this.duelEnemyChar; // a blow or parry interrupts a step where it stands
      if (this.footwork.stepping(k) && ch && ch.state !== 'stepAdvance' && ch.state !== 'stepRetreat') this.footwork.cancel(k);
    }
    if (this.footwork && !this.stunts?.busy && this.duelMarks) {
      const [a, b] = this.footwork.update(dt, duel.active), yaw = this.footwork.yaw; if (duel.active || duel.outcome !== 'loss') { this.duelPlayerChar?.setPosition(a.x, a.y, a.z); this.duelPlayerChar?.setRotation(yaw); } if (duel.active) { this.duelEnemyChar?.setPosition(b.x, b.y, b.z); this.duelEnemyChar?.setRotation(yaw + Math.PI); }
    }
    this.duelPlayerChar?.update(dt, 0);
    this.duelEnemyChar?.update(dt, 0);
    this.ui.updateDuelUI(duel, this.boardContext?.fight && this.duelContext?.context === 'boarding' ? this.boardContext : null, this.duelAnchor());
    if (!duel.active && !this._duelEnded) {
      this._duelEnded = true;
      const endingDuel = duel;
      setTimeout(() => {
        if (this.duel !== endingDuel) return;
        const result = { outcome: duel.outcome };
        this.cleanupDuel();
        this.duel = null;
        const modeBefore = this.mode;
        this.duelContext?.onEnd?.(result);
        this.ui.clearModeHud();
        if (this.mode === 'duel') this.mode = 'sail';
        this.audio.setMode('sail', 0.4);
      }, 1200);
    }
  }

  duelAction(kind, stance) {
    const duel = this.duel;
    if (!duel) return;
    let result;
    switch (kind) {
      case 'attack': {
        if (!duel.active || this._pendingStrike || duel.player.stagger > 0) { result = false; break; }
        if (duel.player.stamina < 8) { duel.player.exhaustFlash = 0.4; duel.emit('exhausted'); result = false; break; }
        const name = this.duelPlayerChar?.playAction?.(CUT[stance] || 'swordAttack');
        const strike = this.duelPlayerChar?.actionStrike?.() || 0.26;
        this._pendingStrike = { kind: 'attack', stance, t: Math.max(0.05, strike) };
        this.audio.sfx('sword'); result = true; break;
      }
      case 'parry': result = duel.parry(); if (result) { this.duelPlayerChar?.playAction?.('parry', { line: duel.player.guard }); this.audio.sfx('clash'); } break;
      case 'feint': result = duel.feint(); if (result) { this.duelPlayerChar?.playAction?.('feint'); this.audio.sfx('sword'); } break;
      case 'crate': if (this.stunts?.busy || !duel.player.crate) { result = false; break; } { const hit = duel.throwCrate(); this.stunts?.throw(hit); this.duelPlayerChar?.playAction?.('swordAttackB'); } break;
      case 'swing': if (this.stunts?.busy) { result = false; break; } result = duel.swing(); if (result) { this.stunts?.swing(result === 'hit'); this.audio.sfx('sword'); } else this.ui.toast(duel.player.rope ? 'No line within reach yet.' : 'There is no rigging here.', 'bad', 1000); break;
      case 'taunt': result = duel.taunt(); if (result) { const l = TAUNTS[Math.floor(Math.random() * TAUNTS.length)]; this.duelPlayerChar?.face?.say(l); this.ui.toast(`\u201C${l}\u201D`, 'good', 1800); } break;
      case 'dodge': result = duel.dodge(); if (result) { this.duelPlayerChar?.playAction?.('dodge'); this.audio.sfx('sword'); } break;
      case 'kick': {
        if (!duel.active || this._pendingStrike || duel.player.stagger > 0) { result = false; break; }
        if (duel.player.stamina < 18) { duel.player.exhaustFlash = 0.4; duel.emit('exhausted'); result = false; break; }
        this.duelPlayerChar?.playAction?.('kick');
        const strike = this.duelPlayerChar?.actionStrike?.() || 0.267;
        this._pendingStrike = { kind: 'kick', t: Math.max(0.05, strike) }; this.audio.sfx('sword'); result = true; break;
      }
      case 'pistol': {
        const had = duel.player.pistolShots;
        const ok = duel.pistol();
        if (ok) {
          this.duelPlayerChar?.drawWeapon?.('firearm');
          this.duelPlayerChar?.playAction?.('pistolFire');
          this.duelPlayerChar?.equipWeapon?.('firearm', duel.player.firearm?.id || 'flintlock_pistol');
          this.audio.sfx('musket');
          setTimeout(() => { if (this.duel?.active) this.duelPlayerChar?.drawWeapon?.('sword'); }, 620);
        }
        result = ok;
        break;
      }
      default: break;
    }
    if (result === false) this.audio.sfx('error');
  }

  onDuelEvent(ev) {
    if (this.duel?.coach && ev.type === 'victory') { this.duelEnemyChar?.setCombatStance?.(null); return; }
    if (ev.type === 'hit') { this.audio.sfx('hit'); this.duelPlayerChar?.playAction?.('hit', { line: ev.stance }); this.ui.toast(ev.wrong ? `Wrong line! Struck for ${ev.damage}.` : `You are struck for ${ev.damage}.`, 'bad', 1400); }
    if (ev.type === 'smashed') { this.audio.sfx('clash'); this.duelPlayerChar?.playAction?.('hit', { line: ev.stance }); this.ui.toast(`He beats down your guard: ${ev.damage}. Parry the heavy ones, or be elsewhere.`, 'bad', 2200); }
    if (ev.type === 'blocked') { this.audio.sfx('clash'); this.duelPlayerChar?.playAction?.('block', { line: ev.stance }); }
    if (ev.type === 'raiderHit') { this.audio.sfx('hit'); this.duelPlayerChar?.playAction?.('hit', { line: ev.stance }); this.raiderGoes(false); this.ui.toast(`A boarder cuts you for ${ev.damage}!`, 'bad', 1600); }
    if (ev.type === 'raiderMet') { this.audio.sfx('clash'); if (ev.how === 'beaten') this.duelPlayerChar?.playAction?.('parry', { line: ev.stance }); this.raiderGoes(ev.how === 'beaten'); this.ui.toast(ev.how === 'beaten' ? 'You cut him down as he comes.' : 'He goes past you.', 'good', 1400); }
    if (ev.type === 'enemyHit') { this.audio.sfx('sword'); this.duelEnemyChar?.setCombatStance?.('sword'); this.duelEnemyChar?.playAction?.('hit', { line: ev.stance }); }
    if (ev.type === 'parried') { this.audio.sfx('clash'); this.duelPlayerChar?.playAction?.('parryBeat', { line: ev.stance }); this._recoilDelay = { t: 0.07, line: ev.stance }; this.ui.toast('Parried!', 'good', 1200); }
    if (ev.type === 'crate' || ev.type === 'swing') setTimeout(() => { if (!this.duel) return; if (ev.connected) { this.audio.sfx('hit'); if (this.duel.active) this.duelEnemyChar?.playAction?.('hit'); } this.ui.toast(ev.type === 'crate' ? (ev.connected ? 'The crate bursts on him.' : 'He sidesteps the crate.') : ev.connected ? 'Both boots, full in the chest!' : 'You swing wide.', ev.connected ? 'good' : 'bad', 1400); }, ev.type === 'crate' ? 420 : 860);
    if (ev.type === 'enemyFeint') { const left = Math.max(0.3, this.duel?.enemy.windup || 0.48); this.duelEnemyChar?.playAction?.(CUT[ev.stance] || 'swordAttack', { land: left }); this.ui.toast('A feint! The blow comes elsewhere!', 'bad', 900); }
    if (ev.type === 'feintRead') this.ui.toast('You read his feint.', 'good', 900);
    if (ev.type === 'feint' && ev.opened) this.duelEnemyChar?.playAction?.('guardOpen');
    if (ev.type === 'telegraph') { this.duelEnemyChar?.drawWeapon?.('sword'); this.duelEnemyChar?.playAction?.(ev.heavy ? 'swordHeavy' : CUT[ev.stance] || 'swordAttack', { land: ev.windup }); if (ev.heavy) this.ui.toast('A great swinging blow! A guard will not stop it.', 'bad', 1300); }
    if (ev.type === 'enemyBlocked') { this.duelEnemyChar?.playAction?.('block', { line: ev.stance }); }
    if (ev.type === 'pistol' && ev.fired) { this.duelEnemyChar?.playAction?.('hit', { line: 'mid' }); this.duelPlayerChar?.playAction?.('hit', { line: 'mid' }); }
    if (ev.type === 'victory') { this.duelEnemyChar?.setCombatStance?.(null); if (!this.duel?.struck) this.duelEnemyChar?.playAction?.('death'); }
    if (ev.type === 'defeat') { this.duelPlayerChar?.setCombatStance?.(null); this.duelPlayerChar?.playAction?.('death'); }
    if (ev.type === 'victory') this.ui.banner('Victory');
    if (ev.type === 'defeat') this.ui.banner('You are beaten');
    if (ev.type === 'guardBroken') this.ui.toast('Your guard is broken!', 'bad', 1200);
    if (ev.type === 'exhausted') this.audio.sfx('error');
    if (ev.type === 'dodged') this.ui.toast('Dodged.', 'good', 900);
  }

  /** Make the boarding party a man at a time while the guns are still busy: all at once they stop the picture for a third of a second. */
  musterBoarders(enemy) {
    if (this.frame % 12 || !enemy || !peopleReady()) return;
    const low = this.renderer.quality === 'low', pool = (this._boarders ||= []), foe = enemy.kind === 'navy' ? 'soldier' : 'pirate';
    if (!this.duelPlayerChar) { this.duelPlayerChar = createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' }); this.duelPlayerChar.root.setEnabled(false); return; }
    for (let i = 0; i < (low ? 2 : 7); i++) for (const k of [0, 1]) {
      const pair = (pool[i] ||= []); if (pair[k]) continue;
      (pair[k] = this.makeBoarder(i, k, foe)).root.setEnabled(false); return;
    }
  }

  makeBoarder(i, k, foe) {
    const ch = createCharacter(this.scene, { kind: k ? foe : 'crew', name: `boarder${i}${k}` });
    ch.equipWeapon?.('sword', ['cutlass', 'boarding_axe', 'cutlass'][(i + k) % 3]); return ch;
  }

  /** Lay the ships side by side and let both crews at each other. */
  boardingMelee(enemy, deckVis) {
    if (!deckVis || !enemy) return;
    const own = this.playerVisual, gap = ((own?.cls?.beam || 6) + (deckVis.cls?.beam || 6)) / 2 + 0.7, h = enemy.heading || 0;
    Object.assign(this.body, { x: enemy.x + Math.cos(h) * gap, z: enemy.z - Math.sin(h) * gap, heading: h, speed: 0, sailState: 0 });
    this.grappled = { enemy, gap }; enemy.speed = 0;
    const foe = enemy.kind === 'navy' ? 'soldier' : 'pirate', pool = (this._boarders ||= []), low = this.renderer.quality === 'low';
    // Pairs fight wherever there is room, and first of all where the captain can see them over his enemy's shoulder.
    const [a, b] = this.duelMarks, f = b.subtract(a).normalize(), M = deckVis.root.computeWorldMatrix(true), inv = Matrix.Invert(M), mine = own ? own.root.computeWorldMatrix(true).multiply(inv) : null;
    if (own) { const x = enemy.x + Math.cos(h) * gap, z = enemy.z - Math.sin(h) * gap; own.root.position.x = x; own.root.position.z = z; own.root.rotation.set(0, h, 0, 'YXZ'); own.root.computeWorldMatrix(true).multiplyToRef(inv, mine); }
    const cam = a.subtract(f.scale(2.1)), room = (vis, m) => (vis?.clearings?.(1.7, 24) || []).map((c) => {
      const p = new Vector3(c[0], c[2], c[1]), q = m ? Vector3.TransformCoordinates(p, m) : p, d = q.subtract(cam), far = Math.hypot(d.x, d.z), ahead = (d.x * f.x + d.z * f.z) / Math.max(0.1, far), near = Math.min(Math.hypot(q.x - a.x, q.z - a.z), Math.hypot(q.x - b.x, q.z - b.z));
      return { vis, c, near, score: (ahead > 0.8 ? 0 : ahead > 0.5 ? 14 : 40) + Math.abs(far - 7) + (m ? 5 : 0) };
    });
    const spots = []; for (const s of [...room(deckVis), ...room(own, mine)].filter((s) => s.near > 2.3).sort((p, q) => p.score - q.score)) { if (spots.length >= (low ? 2 : 7)) break; if (spots.every((o) => o.vis !== s.vis || Math.hypot(o.c[0] - s.c[0], o.c[1] - s.c[1]) > 1.9)) spots.push(s); }
    this.melee = spots.map(({ vis, c }, i) => {
      const pair = (pool[i] ||= []); for (const k of [0, 1]) pair[k] ||= this.makeBoarder(i, k, foe);
      pair.forEach((ch, k) => {
        const z = c[1] + (k ? -0.7 : 0.7); ch.root.parent = vis.root; ch.setPosition(c[0], vis.floorAt?.(c[0], z) ?? c[2], z); ch.setRotation(k ? 0 : Math.PI);
        ch.root.setEnabled(false); ch.setAnimationActive?.(true); ch.drawWeapon?.('sword');
      });
      return { pair, kinds: ['crew', foe], who: [0, 1].map((k) => `boarder${i}${k}`), n: 0, vis, x: c[0], y: c[2], z: [c[1] + 0.7, c[1] - 0.7], gone: [0, 0], in: [0, 0], fresh: true };
    });
    this._comeUp = 0; // a pair to a frame: seven at once are a stumble
    // Grapnels hold her alongside.
    const L = Math.min(own?.cls?.length || 24, deckVis.cls?.length || 24) * 0.32;
    this.grapnels = [-L, -L * 0.3, L * 0.4, L].map((z, i) => {
      const eb = (deckVis.cls?.beam || 6) * 0.4, y = (deckVis.deckAt?.(z) ?? 2) + 0.9, path = Array.from({ length: 9 }, (_, k) => new Vector3(eb + (gap - eb * 1.0 - 1) * (k / 8), y - Math.sin((k / 8) * Math.PI) * 0.35 + (i % 2) * 0.2 * (k / 8), z + (i % 2 ? 0.5 : -0.4) * (k / 8)));
      const m = MeshBuilder.CreateTube('grapnel', { path, radius: 0.022, tessellation: 5 }, this.scene); const rope = (this._ropeMat ||= (() => { const r = new Mat('grapnelRope', this.scene); r.diffuseColor = new Color3(0.3, 0.23, 0.14); return r; })());
      m.material = rope; m.parent = deckVis.root; m.isPickable = false; return m;
    });
  }

  updateMelee(dt) {
    const g = this.grappled;
    if (g && this.playerVisual) {
      const h = g.enemy.heading || 0, x = g.enemy.x + Math.cos(h) * g.gap, z = g.enemy.z - Math.sin(h) * g.gap, r = this.playerVisual.root;
      Object.assign(this.body, { x, z, heading: h }); r.position.set(x, this.ocean.sampleHeight(x, z), z); r.rotation.set(0, h, 0, 'YXZ');
      this.playerVisual.update(dt, { sailState: 0, time: performance.now() / 1000, windDir: this.world.weather.windDir, windSpeed: this.world.weather.windSpeed });
    }
    if (this._comeUp < this.melee?.length) for (const ch of this.melee[this._comeUp++].pair) ch.root.setEnabled(true);
    for (const m of this.melee || []) m.pair.forEach((ch, k) => {
      const lie = m.lie?.[k]; if (lie) { // he staggers, goes down, and there he stays
        lie.t += dt; const u = Math.min(1, lie.t / 0.9), q = 1 - (1 - u) ** 2, x = m.x + (lie.x - m.x) * q, z = m.z[k] + (lie.z - m.z[k]) * q; ch.setPosition(x, m.vis.floorAt?.(x, z) ?? m.y, z); ch.setRotation((k ? 0 : Math.PI) + lie.yaw * q); ch.update(dt, 0);
        if (lie.t < 1.75) return; this.layOut(m, k, lie); m.lie[k] = null;
      }
      if (m.gone[k] > 0 && (m.gone[k] -= dt) <= 0) { if (!m.fresh) { m.gone[k] = 0.4; } else { m.in[k] = 1; ch.playAction?.('swordIdle'); } } // the next man steps over him
      if (m.in[k] > 0) m.in[k] = Math.max(0, m.in[k] - dt * 1.5);
      const z = m.z[k] + (k ? -1 : 1) * m.in[k] * 1.7; ch.setPosition(m.x, m.vis.floorAt?.(m.x, z) ?? m.y, z); ch.update(dt, m.in[k] > 0 ? 0.5 : 0);
    });
    const q = this.raider; if (q?.on) { q.t += dt; const u = q.leaving ? Math.max(0, 1 - q.t * 1.2) : Math.min(1, q.t / 0.8), p = Vector3.Lerp(q.from, q.to, q.dead ? 1 : u); q.ch.setPosition(p.x, p.y, p.z); q.ch.update(dt, !q.dead && u < 1 ? 0.6 : 0); if (q.dead && q.t > 1.75) { const p = q.to, r = q.ch.root; this.shipHands?.lay({ name: 'raider', kind: 'pirate', node: r.parent, x: p.x, y: p.y, z: p.z, yaw: r.rotation.y }, this.renderer.quality); } if ((q.leaving && q.t > 0.9) || (q.dead && q.t > 1.75)) { q.on = false; q.ch.root.setEnabled(false); q.ch.setAnimationActive?.(false); } }
  }
  /** The men you can see are the men who are fighting. */
  meleeEvent(e) {
    const m = this.melee?.[e.pair]; if (e.type === 'broken') { for (const x of this.melee || []) { const ch = x.pair[e.side ? 1 : 0], o = x.pair[e.side ? 0 : 1]; if (x.gone[e.side ? 1 : 0] <= 0) ch.playAction?.('hit'); if (x.gone[e.side ? 0 : 1] <= 0) o.playAction?.('cheer'); } return; }
    if (!m) return; if (e.type === 'meet') { m.fresh = true; return; }
    if (e.type === 'blow') { const a = m.pair[e.by], b = m.pair[1 - e.by]; if (m.gone[e.by] > 0 || m.gone[1 - e.by] > 0) return; a.playAction?.(['swordAttack', 'swordAttackB', 'swordHeavy'][Math.floor(Math.random() * 3)]); if (e.result !== 'down') b.playAction?.(e.result === 'parry' ? 'parry' : 'dodge'); if (e.result === 'parry' && Math.random() < 0.5) this.audio.sfx('clash', { pos: a.root.getAbsolutePosition() }); }
    if (e.type === 'down') { const k = e.side; if (m.gone[k] > 0) return; m.pair[k].playAction?.('death'); m.gone[k] = 2.4; m.fresh = false; (m.lie ||= [null, null])[k] = { ...this.fallsAt(m.vis, { x: m.x, z: m.z[k] }), t: 0, yaw: (Math.random() - 0.5) * 1.5 }; this.audio.sfx('hit', { pos: m.pair[k].root.getAbsolutePosition() }); }
  }
  /** Somewhere near `from` for a man to lie: not on another, nor under the captains' feet. */
  fallsAt(vis, from) {
    const near = (this.shipHands?.bodies || []).filter((b) => b.node === vis.root), on = vis.root === this.duelRoot; for (const m of this.melee || []) if (m.vis === vis) for (const l of m.lie || []) if (l) near.push(l);
    return restingPlace(from, { floorAt: vis.floorAt, bodies: near, keep: on ? [...this.duelMarks, Vector3.Center(...this.duelMarks)] : [] });
  }
  /** The dead man is left on the deck, and somebody else comes up in his place: another coat, another face. */
  layOut(m, k, lie) {
    const ch = m.pair[k], first = `${m.who[k]}`.split('~')[0], person = personFor(m.kinds[k], false, hashSeed(first)); this.shipHands?.lay({ name: m.who[k], kind: m.kinds[k], person, node: m.vis.root, x: lie.x, y: m.vis.floorAt?.(lie.x, lie.z) ?? m.y, z: lie.z, yaw: (k ? 0 : Math.PI) + lie.yaw }, this.renderer.quality);
    m.who[k] = `${first}~${++m.n}`; ch.setRotation(k ? 0 : Math.PI); const plug = ch.root.getChildMeshes().map((x) => x.material?.dyePlugin).find(Boolean); if (plug) { plug.kin = kinOf(person, hashSeed(m.who[k])); const cloth = wardrobeDye(m.kinds[k], m.who[k]); if (cloth) plug.dye = dyeColor(cloth); }
  }
  /** A sailor breaks from the press and comes at the captain. */
  raiderComes(side) {
    if (!this.duelRoot || !this.duelMarks) return; const q = (this.raider ||= { ch: createCharacter(this.scene, { kind: 'pirate', name: 'raider' }) }), [a, b] = this.duelMarks, f = b.subtract(a).normalize(), rt = new Vector3(f.z, 0, -f.x).scale(side === 'left' ? -1 : 1), vis = [...this.aiVisuals.values(), this.playerVisual].find((v) => v?.root === this.duelRoot);
    const at = (u, w) => { const p = a.add(rt.scale(u)).add(f.scale(w)); p.y = vis?.floorAt?.(p.x, p.z) ?? a.y; return Math.abs(p.y - a.y) > 0.6 ? null : p; }; const to = at(1.05, 0.5), from = at(2, 2.6) || to; if (!to) return;
    Object.assign(q, { on: true, t: 0, from, to, dead: false, leaving: false }); q.ch.root.parent = this.duelRoot; q.ch.root.setEnabled(true); q.ch.setAnimationActive?.(true); q.ch.equipWeapon?.('sword', 'cutlass'); q.ch.drawWeapon?.('sword'); q.ch.setRotation(Math.atan2(a.x - to.x, a.z - to.z)); q.ch.playAction?.('swordHeavy');
  }
  raiderGoes(dead) { const q = this.raider; if (!q?.on) return; q.t = 0; if (dead) { q.dead = true; q.ch.playAction?.('death'); } else q.leaving = true; }
  grenadoAt() { const m = this.melee?.[0]; const p = m ? m.pair[1].root.getAbsolutePosition().add(new Vector3(0, 0.4, 0)) : null; if (p) { this.naval.blast(p); this.naval.shake = 0.8; for (let i = 0; i < 2; i++) { const at = this.fallsAt(m.vis, { x: m.x + (i ? 0.8 : -0.8), z: m.z[1] - 1 }); this.shipHands?.lay({ name: `burst${i}${Math.round(p.x)}`, kind: m.kinds[1], node: m.vis.root, x: at.x, y: at.y, z: at.z, yaw: Math.random() * 6.28, fresh: true }, this.renderer.quality); } } this.audio.sfx('cannon', p ? { pos: p } : undefined); }
  /** Where the enemy's chest is on the glass, for the guard rose. */
  duelAnchor() {
    if (!this.duelMarks || !this.scene.activeCamera) return null; const M = this.duelRoot?.getWorldMatrix(), p = (this.footwork?.at[1] || this.duelMarks[1]).add(new Vector3(0, 1.14, 0)), v = Vector3.TransformCoordinates(M ? Vector3.TransformCoordinates(p, M) : p, this.scene.getTransformMatrix());
    return v.z > 0 && v.z < 1 ? { x: (v.x * 0.5 + 0.5) * 100, y: (0.5 - v.y * 0.5) * 100 } : null;
  }

  endMelee() {
    this.shipHands?.bury();
    if (this.raider) { this.raider.on = false; this.raider.ch.root.parent = null; this.raider.ch.root.setEnabled(false); this.raider.ch.setAnimationActive?.(false); }
    for (const m of this.melee || []) for (const ch of m.pair) { ch.playAction?.('swordIdle'); ch.setRotation(0); ch.root.parent = null; ch.root.setEnabled(false); ch.setAnimationActive?.(false); }
    for (const m of this.grapnels || []) m.dispose();
    // Cast off with sea room between the hulls.
    if (this.grappled) { const h = this.body.heading; this.body.x += Math.cos(h) * 9; this.body.z -= Math.sin(h) * 9; this.body.sailState = 1; }
    this.melee = this.grapnels = this.grappled = null;
  }

  cleanupDuel() {
    this.portVisual?.life?.makeRoom(null);
    this.stunts?.dispose(); this.stunts = null; this.endMelee(); this.duelStage = null; this.camera.lowerRadiusLimit = 6;
    for (const ch of [this.duelPlayerChar, this.duelEnemyChar]) if (ch) ch.root.parent = null;
    this.duelPlayerChar?.setAnimationActive?.(false);
    this.duelEnemyChar?.setAnimationActive?.(false);
    this.duelPlayerChar?.root.setEnabled(false);
    this.duelEnemyChar?.root.setEnabled(false);
    const shipShown = this.mode !== 'port' && this.mode !== 'stealth' && (this.playerVisual?.root.isEnabled?.() ?? false);
    if (this.playerVisual?.crew) for (const c of this.playerVisual.crew) {
      try { c.root.setEnabled(true); c.setAnimationActive?.(shipShown); } catch { /* ignore */ }
    }
    this._duelEnded = false;
  }

  // Deterministic immediate duel resolution for QA/debug APIs (normal play
  // keeps the 1.2 s beat after the final blow so the death pose is visible).
  debugFinishDuel() {
    const duel = this.duel;
    if (!duel) return false;
    duel.enemy.hp = 0;
    duel.finish('win');
    this._duelEnded = false;
    this.cleanupDuel();
    this.duel = null;
    this.duelContext?.onEnd?.({ outcome: duel.outcome });
    this.ui.clearModeHud();
    if (this.mode === 'duel') this.mode = 'sail';
    this.audio.setMode('sail', 0.4);
    return true;
  }

  prewarmDuel() {
    if (this.duelPlayerChar) return;
    this.duelPlayerChar = createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' });
    this.duelEnemyChar = createCharacter(this.scene, { kind: 'pirate', name: 'duelEnemy' });
    // Draw them once out of sight so PBR pipelines compile before the first duel.
    this.duelPlayerChar.root.position.set(0, -400, 0);
    this.duelEnemyChar.root.position.set(2, -400, 0);
    this.duelPlayerChar.root.setEnabled(true);
    this.duelEnemyChar.root.setEnabled(true);
    setTimeout(() => {
      if (this.mode === 'duel') return;
      this.duelPlayerChar?.setAnimationActive?.(false);
      this.duelEnemyChar?.setAnimationActive?.(false);
      this.duelPlayerChar?.root.setEnabled(false);
      this.duelEnemyChar?.root.setEnabled(false);
    }, 700);
  }

  // ---------- Dance ----------
  startDance(portId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    if (!daughter) { this.ui.toast('This governor has no daughter. Only ledgers.', 'info'); return; }
    const last = w.relations[daughter.id]?.lastDance; if (last != null && w.time.totalDays - last < 2) { this.ui.toast(`${daughter.name} danced with you this week. A second time would be remarked on.`, 'info', 5000); this.mode = 'port'; return; }
    const hasLute = !!(w.player.items.lute || w.player.items.violin);
    const dance = new DanceState({
      daughter,
      charm: w.player.charm,
      modifiers: w.modifiers,
      difficulty: w.difficulty === 'hard' ? 1.3 : 1,
      rng: w.rng.next.bind(w.rng),
      player: w.player,
      hasLute, visits: w.relations[daughter.id]?.danced || 0, nation: port.owner,
      novice: this.settings?.data.showTutorial !== false && !Object.values(w.relations).some((r) => r.danced),
    });
    this.dance = dance;
    this.preDanceMode = this.mode;
    this.mode = 'dance';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.danceScene = buildBallroom(this.scene, port, daughter); this.shutOut(true);
    this._danceShown = null; this._danceDone = this._danceOver = false; this._danceCam = null; this._tuneHeld = false;
    if (dance.rival) { // made ready behind the card
      const c = ((this._duelFoes ||= {}).courtier ||= createCharacter(this.scene, { kind: 'courtier', female: false, name: 'duelEnemy_courtier' })); c.root.setEnabled(false); this.duelPlayerChar ||= createCharacter(this.scene, { kind: 'captain', name: 'duelPlayer' }); this.duelPlayerChar.root.setEnabled(false); }
    dance.start();
    this.ui.danceUI(dance);
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('dance', 0.7);
    const rel = w.relations[daughter.id];
    if (!rel.met) {
      rel.met = true;
      this.ui.toast(`${port.governor} presents his daughter, ${daughter.name}.`, 'info', 5000);
    }
    this.ui.banner(`A dance with ${daughter.name}`, 2200);
    this.ui.prompt(null);
  }

  updateDance(dt, paused) {
    const dance = this.dance;
    if (!dance) { this.mode = 'sail'; return; }
    if (paused) { if (dance.phase === 'dancing' && !this._tuneHeld) { this._tuneHeld = true; this.audio.score?.hush(); } this.danceScene?.update(dt, dance); this.danceCamera(dt, dance); this.ui.updateDanceUI(dance); return; }
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (this.crossing) { this.danceScene?.update(dt, dance); this.danceCamera(1, dance); return; } // nobody strikes up until the card lifts
    if (dance.phase === 'dancing') {
      this.keepTime(dt, dance);
      const inp = this.input;
      for (const [dir, act] of [['up', 'danceUp'], ['down', 'danceDown'], ['left', 'danceLeft'], ['right', 'danceRight']]) { if (inp.consume(act)) this.danceHit(dir); else if (dance.holding?.dir === dir && !inp.isDown(act)) dance.release(dir); }
      if (inp.consume('fire') || inp.consumeMouse(0)) dance.hit('look');
      dance.update(dt);
      for (const e of dance.events.splice(0)) { if (e.type === 'movement' && dance.novice && e.n === 1) { this.ui.danceUI(dance); this.ui.banner('Now with the music', 1600); } this.ui.danceEvent(e); if (e.type === 'miss' || e.type === 'wrong') { this.danceScene.stumble(); this.audio.sfx('miss'); } else if (e.type === 'look' || e.type === 'turned') this.audio.sfx('dance'); }
      this.ui.updateDanceUI(dance);
    } else if (dance.phase === 'dialogue' && this._danceShown !== `talk${dance.movement}`) {
      this._danceShown = `talk${dance.movement}`; this.ui.modeHud.classList.add('hidden');
      setTimeout(() => { if (this.dance === dance && dance.phase === 'dialogue') this.ui.danceDialogue(dance); }, 900);
    } else if (this._danceOver && !this.crossing && !this.ui.currentPanel) { // the last word has been said
      const wed = this._wed; this._wed = null; if (wed) this.cross('The bells are rung', 'The crew behave, until the punch.', () => this.leaveBall());
      else this.cross('The last dance', this.world.ports[this.world.flags.atPort]?.name, () => this.leaveBall());
    } else if (dance.phase === 'done' && !this._danceDone) {
      this._danceDone = true; this.ui.hideScreen(); this.audio.score?.hush();
      if (dance.outcome.duel) this.danceDuel(dance); else setTimeout(() => { if (this.dance === dance) this.finishDance(); }, 700);
    }
    this.danceScene?.update(dt, dance); this.danceCamera(dt, dance);
  }

  /** The feet and the fiddles keep one clock: the tune's, whenever it can be heard. */
  keepTime(dt, dance) {
    if (dance.teaching) return;
    const score = this.audio.started && this.audio.score; if (!score) return;
    const start = () => { this._danceTune = dance.movement; this._tuneHeld = false; score.perform(dance.dance.tune, { pace: dance.dance.pace, delay: LEAD_IN - dance.time }); };
    if (this._danceTune !== dance.movement || this._tuneHeld) { start(); return; }
    const at = score.position(); if (at == null) return; const off = at + LEAD_IN - dance.time;
    if (Math.abs(off) > 0.3) start(); else dance.time += off * Math.min(1, dt * 4);
  }

  /** With the couple while they dance; over his shoulder while they talk. */
  danceCamera(dt, dance) {
    const sc = this.danceScene; if (!sc) return; const o = sc.origin, wed = dance.wedding, talk = !wed && (dance.phase === 'dialogue' || dance.phase === 'interlude' || this._danceOver), c = sc.couple, sway = Math.sin(performance.now() / 1000 * 0.16) * 0.7;
    const eye = wed ? [sway * 0.5, 1.62, -3.5] : talk ? [-1.42, 1.78, -1.02] : [c.x * 0.5 + sway, 2.0, c.z * 0.4 - 4.5], at = wed ? [0, 1.02, 0.6] : talk ? [0.42, 1.3, 0.06] : [c.x * 0.6, 0.86, c.z * 0.55];
    const k = this._danceCam ? 1 - Math.exp(-dt * (talk ? 3.2 : 2.4)) : 1, C = (this._danceCam ||= { eye: [0, 0, 0], at: [0, 0, 0] }); for (let i = 0; i < 3; i++) { C.eye[i] += (eye[i] - C.eye[i]) * k; C.at[i] += (at[i] - C.at[i]) * k; }
    const dx = C.eye[0] - C.at[0], dy = C.eye[1] - C.at[1], dz = C.eye[2] - C.at[2], r = Math.hypot(dx, dy, dz), cam = this.camera; cam.lowerRadiusLimit = 1;
    cam.target = new Vector3(o.x + C.at[0], o.y + C.at[1], o.z + C.at[2]); cam.radius = r; cam.beta = Math.acos(dy / r); cam.alpha = Math.atan2(dz, dx);
  }

  danceHit(dir) {
    return this.dance.hit(dir);
  }

  /** Between dances: her answer, then a gift if you have one, then whoever is waiting to cut in. */
  danceInterlude(said = null) {
    const dance = this.dance; if (!dance) return; if (said) this._danceSaid = said;
    if (dance.rivalWaits && this._danceAnswered) { dance.rival.met = true; this.ui.danceRival(dance); return; }
    this.ui.danceInterlude(dance, this._danceSaid, this.presents().length);
  }
  /** Anything in the chest that could be given to a lady. Never the coat off your back. */
  presents() { const items = this.world.player.items; return Object.keys(items).filter((id) => items[id] > 0 && ITEM_BY_ID.get(id) && (['gift', 'curio'].includes(ITEM_BY_ID.get(id).type) || id.includes(this.dance.daughter.likes))); }
  danceOn() {
    this.ui.hideScreen(); this._danceAnswered = false; if (!this.dance?.nextMovement()) return;
    this.ui.danceUI(this.dance); this.ui.banner(this.dance.dance.name, 1500);
  }

  /** Swords on the ballroom floor, to first blood. */
  danceDuel(dance) {
    const w = this.world, sc = this.danceScene, o = sc.origin, rival = dance.outcome.duel; this.ui.clearModeHud();
    const duel = new DuelState({ player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina }, modifiers: w.modifiers, loadout: effectiveLoadout(w.player, w.modifiers), crateAvailable: false, enemy: { skill: 5 + Math.min(4, Math.floor((w.player.fame || 0) / 25)), hp: 55, name: rival[0].toUpperCase() + rival.slice(1) }, rng: w.rng.next.bind(w.rng) });
    this.ui.toast(`The floor clears. \u201CTo first blood,\u201D says ${rival}.`, 'info', 4500);
    this.startDuelMode({ duel, context: 'rival', title: 'To First Blood', stage: { player: new Vector3(o.x - 1.15, o.y, o.z), enemy: new Vector3(o.x + 1.15, o.y, o.z) }, onEnd: (res) => {
      const won = res.outcome === 'win', q = dance.outcome; q.fought = won ? 'won' : 'lost'; q.affection = Math.max(0, Math.min(100, q.affection + (won ? 8 : -6))); if (!won) q.success = false;
      this.mode = 'dance'; this.cross(won ? 'First blood' : 'Blood on the marble', won ? `${rival} asks for a surgeon.` : 'Two of his friends help you up.', () => this.finishDance());
    } });
  }

  finishDance() {
    const dance = this.dance;
    const w = this.world;
    const daughter = dance.daughter;
    const port = homeOfDaughter(w, daughter.id) || w.ports[w.flags.atPort] || w.ports[daughter.port];
    const outcome = dance.outcome || dance.finish();
    const rel = applyDanceResult(w, daughter.id, outcome);
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.toast(outcome.summary, outcome.success ? 'gold' : 'info', 7000);
    if (outcome.success) {
      if ((rel.won = (rel.won || 0) + 1) <= 2) w.awardFame(2, `Courted ${daughter.name}`); // the Main soon tires of the same story
      w.player.stats.dancesWon++;
      if (dance.log.length) w.player.log.push({ day: w.time.day, year: w.time.year, text: `You danced with ${daughter.name}. Grace ${outcome.grace}, affection ${outcome.affection}.`, kind: 'romance' });
      if (outcome.info.length) {
        for (const info of outcome.info) {
          const text = this.confide(info.kind);
          if (!text) continue;
          this.ui.toast(text, 'gold', 9000);
        }
      }
      if (rel.marriageReady) this.ui.toast(`${daughter.name} would look favourably on a proposal.`, 'gold', 8000);
    }
    this._danceEndChoice = { daughterId: daughter.id, rel };
    this.ui.showScreen(`
      <div class="dialogue-card dance-card">
        <div class="speaker">${daughter.name}</div>
        <p class="line">${outcome.fought === 'lost' ? '\u201CThat was foolish, captain. Have the arm seen to.\u201D' : outcome.success ? '\u201CYou dance better than you talk, captain, and you talk well enough. Come back when the moon is up.\u201D' : outcome.why === 'words' ? '\u201CYour feet are very accomplished, captain.\u201D She does not mention the rest of you.' : '\u201CYou are kind, captain. Now, if you will excuse me, I should like to sit down.\u201D She is looking at her shoes.'}</p>
        ${outcome.reputation || outcome.scandal?.length ? `<p class="muted">${[outcome.reputation ? `The court thinks ${outcome.reputation > 0 ? 'better' : 'worse'} of you (${outcome.reputation > 0 ? '+' : ''}${outcome.reputation} standing).` : '', outcome.duel ? `Steel was drawn in the governor\u2019s house over ${daughter.name}, and by morning everyone will have seen it.` : outcome.courtesy ? 'Your manners were remarked on.' : '', outcome.scandal?.includes('a married captain') ? 'A married captain, dancing. There is talk.' : outcome.scandal?.length ? `Word will reach ${outcome.scandal.join(' and ')}.` : ''].filter(Boolean).join(' ')}</p>` : ''}
        <div class="actions">
          ${outcome.success && !w.player.marriedTo && rel.affection >= marryThreshold(w) ? '<button class="btn primary" data-action="dance-end">Ask for her hand</button>' : '<button class="btn" data-action="dance-end">Take your leave</button>'}
        </div>
      </div>`, { id: 'dance-end', className: 'dialogue-screen dance-talk' });
    this._danceOver = true;
  }

  /** What a governor's daughter can tell: a paper, a place to ask, or where a villain was seen. */
  confide(kind) {
    const w = this.world, news = villainNews(w), KNOWS = {
      villain: () => (news && news !== w.flags.confided ? (w.flags.confided = news) : null),
      treasure: () => { const lost = TREASURES.filter((t) => !w.treasureState[t.id]?.found && !(w.quests.maps || []).some((m) => m.treasureId === t.id)), t = lost[Math.floor(w.rng.next() * lost.length)]; return t && giveChart(w, t.id) !== false ? '\u201CThis was in my grandfather\u2019s prayer book.\u201D A chart, folded small, passes from her glove to yours.' : null; },
      city: () => { const f = promisedFragment(w); return f && noteLead(w, f.id) ? `She tells you where to ask. ${clueNow(w, f)}` : null; },
    };
    for (const k of [kind, 'villain', 'city', ...(w.quests.maps?.length ? [] : ['treasure'])]) { const text = KNOWS[k]?.(); if (text) return text; } // nobody whispers the same thing twice while she has something new
    return news;
  }

  /** The question has been asked, in front of everybody. */
  propose() {
    const id = this._danceEndChoice.daughterId, d = DAUGHTER_BY_ID.get(id); this._danceOver = true; this.dance.asked = true; this.audio.score?.hush();
    this.ui.showScreen(`<div class="dialogue-card dance-card"><div class="speaker">${d.name}</div><p class="line">${answerOf(d)}</p>
      <p class="muted">The room has stopped to listen. Even the fiddler has.</p>
      <div class="actions"><button class="btn primary" data-action="marry" data-value="${id}">Set the day</button><button class="btn ghost" data-action="close-panel">Wait for another evening</button></div></div>`, { id: 'proposal', className: 'dialogue-screen dance-talk' });
  }

  /** The same room, some weeks later, with everybody in it looking the one way. */
  wedding(res) {
    this._danceOver = false; this.ui.hideScreen(); this.audio.sfx('bell');
    this.cross('A wedding in the Indies', `${res.name} is given away by her father, at length.`, () => {
      this.dance.wedding = true; this._danceCam = null; this.ui.toasts.replaceChildren(); // what was said that evening is weeks old
      setTimeout(() => {
        if (!this.dance?.wedding) return; this.audio.sfx('bell'); this._wed = res;
        this.ui.showScreen(`<div class="dialogue-card dance-card"><div class="speaker">${res.father || 'The governor'}</div><p class="line">\u201CLook after her, captain. She will certainly look after you.\u201D</p>
          <p class="muted">He settles ${fmt(res.dowry)} gold on the two of you. ${res.nation === 'Netherlands' ? 'The Dutch' : { England: 'The English', France: 'The French', Spain: 'The Spanish' }[res.nation] || 'His people'} count you as family now. ${res.name} will keep house here, and an ear to her father\u2019s door: come home when you can.</p>
          <div class="actions"><button class="btn primary" data-action="close-panel">Take her arm</button></div></div>`, { id: 'wedding', className: 'dialogue-screen dance-talk wedding' }); this._danceOver = true;
      }, 2600);
    });
  }

  leaveBall() {
    this.mode = 'port';
    this.audio.setMode('port', 0.4);
    this.danceScene?.dispose();
    this.danceScene = null; this.shutOut(false);
    this.dance = null;
  }

  // ---------- Stealth ----------
  startStealth(portId, run = null) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    const layout = this.layoutFor(portId);
    this.portVisual = this.getPortVisual(port, { full: true });
    const lamps = [...layout.lanterns, ...layout.buildings.filter((b) => ['tavern', 'governor', 'prison'].includes(b.type)).map((b) => layout.points[b.type])].filter(Boolean);
    const stealth = new StealthState({
      world: w, guards: layout.guards, obstacles: layout.obstacles, nav: this.portVisual.life?.nav || null, lights: lamps, start: { x: layout.points.dock.x, z: layout.points.dock.z },
      prison: layout.points.prison || layout.points.chief || { x: 0, z: -30 }, desk: papersIn(w, portId) ? layout.points.governor || null : null, turnkey: true,
      cover: layout.clutter || [], wary: port.suspicion || 0, burned: !!w.flags.burned?.[portId],
      exit: layout.points.dock, difficulty: w.difficulty === 'hard' ? 1.4 : 1,
      disguise: (w.player.items.disguise_moustache ? 0.2 : 0) + (w.player.items.disguise_monk ? 0.35 : 0) + (w.modifiers.disguise || 0),
      night: true, rng: w.rng.next.bind(w.rng),
    });
    this.stealth = stealth; stealth.prisoner = run ? null : prisonerIn(w, portId); stealth.empty = !stealth.prisoner; stealth.camp = !layout.points.prison; stealth.haul = [];
    this.stealthPortId = portId;
    if (run) {
      const nav = stealth.nav, dock = layout.points.dock, doors = layout.buildings.filter((b) => b.type.startsWith('house') && b.w).map((b) => ({ ...frontOf(b, b.doorX || 0, 1.9), b })).filter((d) => !nav || (nav.nearest(d.x, d.z) >= 0 && nav.path(dock, d)));
      const door = cellarDoor(w, portId, doors, dock) || { ...layout.points.tavern }; stealth.desk = null; stealth.disguise = 0;
      stealth.runners = new Runners({ nav, boat: { x: dock.x, z: dock.z }, door, count: run.men, each: perHand(run.good), tons: run.tons, good: run.good }); stealth.guards = stealth.guards.filter((g) => !g.turnkey);
    }
    this.mode = 'stealth';
    this.cameraYaw = Math.PI; this.cameraPitch = 0.12;
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.stealthUI();
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('tense', 0.8);
    w.time.hour = 22;
    const _t0 = performance.now();
    // The docked flagship is not drawn while exploring ashore (it returns on
    // leaving port); keeps the town view clear and saves draw calls. Its crew
    // animations pause too so hidden rigs don't tick 65 bones every frame.
    if (this.playerVisual) this.playerVisual.root.setEnabled(false);
    this.setShipCrewAnimation(false);
    const cached = this.portVisuals.has(port.id);
    const townProf = townProfile(port, w);
    for (const [pid, pv] of this.portVisuals) if (pid !== port.id) pv.root.setEnabled(false);
    this.portVisual.root.setEnabled(true);
    const _t1 = performance.now();
    this.portVisual.populatePeople?.(); this.portVisual.breachFort?.((port || {}).breach || 0);
    this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
    this.portVisual.setNight(true);
    this.disposePortGI();
    this.portGI = createTownGI(this.scene, this.portVisual, { night: true });
    this.setAllDistantIslandsVisible(false);
    this.portOrigin = portPosition(port);
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.charPos = { x: layout.points.dock.x, z: layout.points.dock.z - 10 };
    this.cameraYaw = Math.PI;
    this.ui.banner(run ? 'A dark night, and the tide with you' : 'A hostile town at night');
    this.watch = new NightWatch(this.scene, this.portVisual, stealth, { heightAt: (x, z) => walkHeightAt(layout, x, z), color: layout.isVillage ? null : townProf.ownerColors?.coat });
    if (run) this.ui.toast(`Make for the blue lantern: ${buyerAt(w, portId).who} is waiting under it. The hands go where you go. Press ${this.keyCaps.say('F', 'stealth')} and they stand fast while you look round the corner.`, 'info', 11000);
    else this.ui.toast(stealth.prisoner ? stealth.camp ? `Tied up by the big house: ${describePrisoner(stealth.prisoner)}. One guard never goes far from the door.` : `In the cells: ${describePrisoner(stealth.prisoner)}. The turnkey walks up and down outside with the keys at his belt.` : `Nobody is held here this month.${stealth.desk ? ' The governor\u2019s papers may still be worth the walk.' : ''}`, 'info', 9000);
    if ((port.suspicion || 0) > 0.3) this.ui.toast('They remember the last time here. The watch is sharper.', 'bad', 6000);
  }

  updateStealth(dt, paused) {
    const stealth = this.stealth;
    if (!stealth) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.openPause(); return; }
    const low = this.input.isDown('crouch'), input = this.input;
    const busy = this._stealthBusy > 0; if (busy) { this._stealthBusy -= dt; this.playerChar.update(dt, 0); if (this._stealthBusy <= 0) this.playerChar.setIdleMode?.(); }
    this.updateCharacterWalk(busy ? 0 : dt, { speed: busy ? 0 : low ? 1.7 : 4.3, bounds: true, crouch: low });
    const moving = !!this.portPlayerMoving, player = { x: this.charPos.x, z: this.charPos.z, heading: this.charHeading, crouch: low, moving, sprint: moving && !!this._portSprint, lockpick: !!this.world.modifiers.lockpick };
    const atBoat = Math.hypot(player.x - stealth.exit.x, player.z - stealth.exit.z) < 9, foe = stealth.reach(player), task = stealth.task(player);
    // One key, one meaning at a time: the man in reach, then the work in hand, then the boat.
    if (input.consume('throwCrate') || input.consume('radial')) {
      const at = stealth.throwStone(player, this.cameraYaw); if (at) { const gy = walkHeightAt(this.portVisual.layout, at.x, at.z); this.audio.sfx('clash'); this.naval?.pebble?.(new Vector3(this.portOrigin.x + at.x, gy + 0.1, this.portOrigin.z + at.z)); this.ui.toast(at.heard ? 'It clatters. Somebody goes to look.' : 'It clatters away. Nobody near enough to care.', 'info', 2200); }
    }
    const string = stealth.runners;
    if (string && input.consume('fireWeapon')) { const held = string.hold(player); this.audio.sfx('click'); this.ui.toast(held ? 'They crouch where they are.' : 'They come on.', 'info', 1600); }
    let prompt = null;
    if (foe) {
      const clean = stealth.isBehind(foe, player) || !(foe.sees || foe.state === 'alert');
      prompt = clean ? `<kbd>E</kbd> Put him to sleep${foe.turnkey && !stealth.keys ? (stealth.camp ? ' and take his knife' : ' and take his keys') : ''}` : 'He is looking straight at you';
      if (input.consume('interact')) {
        const res = stealth.takedown(player, foe.id); this.playerChar.playAction?.('punch'); this._stealthBusy = 0.7;
        if (res.ok) { this.audio.sfx('hit'); this.ui.toast(res.keys ? `He folds up without a word, and ${stealth.camp ? 'his knife is' : 'the keys are'} yours.` : 'He folds up without a word. He will wake before long.', 'good', 3000); } else { this.audio.sfx('clash'); this.ui.toast(`${res.reason}!`, 'bad', 2500); }
      }
    } else if (task) {
      const label = task.id === 'cellar' ? 'Knock: two, and then one' : task.id === 'desk' ? 'Slip in and read the governor\u2019s papers' : (stealth.camp ? { keys: 'Cut his ropes', picks: 'Cut his ropes', force: 'Hack through his ropes (loud)' } : { keys: 'Unlock the cell', picks: 'Pick the lock', force: 'Force the lock (loud)' })[task.how];
      prompt = `Hold <kbd>E</kbd> ${label}`;
      if (input.isDown('interact') && !moving) {
        const res = stealth.work(dt, player); if (res?.reason) prompt = res.reason;
        else if (res && !res.done) prompt = `${label} <span class="job"><i style="width:${Math.round(res.u * 100)}%"></i></span>`;
      } else stealth.job = null;
      input.consume('interact');
    } else {
      stealth.job = null;
      if (atBoat) {
        prompt = stealth.prisonerFreed ? '<kbd>E</kbd> Away in the boat with him' : string?.stock && string.out.length ? `<kbd>E</kbd> Leave by boat, with ${string.left}t unsold` : '<kbd>E</kbd> Leave by boat';
        if (input.consume('interact')) { this.cross(this.world.ship.name, 'You pull for the ship.', () => this.finishStealth(stealth.prisonerFreed)); return; }
      } else input.consume('interact');
    }
    for (const ev of stealth.update(dt, player)) this.stealthEvent(ev, stealth);
    if (stealth.status === 'caught') { this.onStealthCaught(); return; }
    this.watch?.update(dt, player);
    this.ui.updateStealthUI(stealth, player, stealthGoal(stealth), this.cameraYaw);
    this.ui.prompt(prompt);
    this.audio.setMode(stealth.alarm ? 'combat' : 'tense', stealth.alarm ? 0.9 : Math.max(0.3, stealth.suspicion));
  }

  stealthEvent(ev, stealth) {
    const w = this.world, port = w.ports[this.stealthPortId], remember = (n) => { if (port) port.suspicion = Math.min(1.5, (port.suspicion || 0) + n); };
    const string = stealth.runners;
    if (ev.type === 'loaded') this.audio.sfx('click');
    if (ev.type === 'landed' && ev.tons) {
      const r = landGoods(w, this.stealthPortId, string.good, ev.tons); string.gold += r.gold; this.audio.sfx('coin');
      this.ui.toast(`${r.tons} tons down the steps, and ${fmt(r.gold)} gold up them.${string.left ? ` There are ${string.left} more in the boat.` : ' That is the last of it.'}`, 'gold', 6000);
      if (r.filled) { completeQuest(w, r.filled.id); }
    }
    if (ev.type === 'handTaken') { const n = ev.tons; dropGoods(w, string.good, n); w.ship.crew = Math.max(1, w.ship.crew - 1); this.audio.sfx('hit'); this.ui.toast(`They have one of the hands${n ? `, and ${n} tons with him` : ''}.`, 'bad', 4500); }
    if (ev.type === 'alarm' && ev.dropped) { dropGoods(w, string.good, ev.dropped); this.ui.toast(`Kegs go down in the street: ${ev.dropped} tons lost. The hands run for the boat.`, 'bad', 6000); }
    if (ev.type === 'spotted') { this.audio.sfx('error'); this.ui.toast('\u201cWho goes there?\u201d', 'bad', 2500); }
    if (ev.type === 'bang') this.audio.sfx('hit');
    if (ev.type === 'found') this.ui.toast('They have found one of their own in the street.', 'bad', 3500);
    if (ev.type === 'woke') this.ui.toast('Somebody is waking up with a sore head.', 'bad', 3000);
    if (ev.type === 'alarm') {
      this.audio.sfx('bell'); this.ui.banner('The alarm is up'); remember(0.3); this.ui.toast('Run! Get out of their sight and stay out of it, or make the boat.', 'bad', 5000);
      if (stealth.disguise > 0) { (w.flags.burned ||= {})[this.stealthPortId] = 1; stealth.burned = true; }
    }
    if (ev.type === 'lost') { this.ui.toast('They have lost you. The lanterns go back to their beats, slowly.', 'good', 4000); }
    if (ev.type === 'prisonerFreed') {
      const kin = stealth.prisoner?.kin; this.audio.sfx('discover'); this.ui.banner(kin ? `${stealth.prisoner.name}!` : 'The prisoner is free'); w.awardFame(4, 'Freed a prisoner', 'prisoner');
      gaolbreak(w, this.stealthPortId, stealth.prisoner?.name); jailbreak.offence(w, w.ports[this.stealthPortId]).forEach((t) => this.ui.toast(t, 'bad', 7000)); notifyQuest(w, 'prisonerFreed', { portId: this.stealthPortId }); w.player.stats.stealthRuns++;
      this.ui.toast(`${stealth.prisoner?.name || 'The prisoner'} keeps at your heels. Make for the boat.`, 'gold', 6000);
    }
    if (ev.type === 'papers') { const r = readPapers(w, this.stealthPortId); if (r) { this.audio.sfx('discover'); stealth.haul.push(...r.lines); this.ui.toast(r.lines.join(' '), 'gold', 14000); } }
  }

  finishStealth(success) {
    const w = this.world;
    const prisoner = this.stealth?.prisoner || null, alarmed = !!this.stealth?.alarm, string = this.stealth?.runners || null; this._stealthBusy = 0;
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.watch?.dispose(); this.watch = null; this.playerChar?.setIdleMode?.(); this._low = false;
    this.stealth = null;
    this.audio.setMode('sail', 0.4);
    // Place back at sea near the port.
    const port = w.ports[this.stealthPortId] || w.nearestPort(this.body.x, this.body.z, 1000)?.port;
    if (port) this.placeShipAt(port.id, 1.2);
    this.playerChar?.root.setEnabled(false);
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true);
    if (string) {
      if (string.landed) { w.player.stats.stealthRuns++; w.awardFame(string.lost ? 1 : 2, 'Ran goods ashore', 'smuggling'); }
      this.ui.banner(string.landed ? (string.lost || alarmed ? 'Away, lighter than you meant' : 'Not a dog barked') : 'Away with nothing sold');
      if (string.landed) this.ui.toast(`${string.landed} tons landed for ${fmt(string.gold)} gold${string.lost ? `, ${string.lost} lost` : ''}${string.taken ? `, and ${string.taken} ${string.taken > 1 ? 'hands' : 'hand'} taken` : ''}.`, string.lost ? 'info' : 'gold', 9000);
    } else if (success) {
      this.ui.banner(alarmed ? 'Away, and only just' : 'Away clean');
      const paid = deliverPrisoner(w, this.stealthPortId, prisoner); if (paid?.home) { const h = paid.home; setTimeout(() => this.whenQuiet(() => this.reunion(h)), 1800); } this.ui.toast(paid?.text || 'You row back to the ship with a freed prisoner and a story worth telling.', 'good', 9000);
      w.awardFame(2, 'Escaped a hostile port', 'escape');
    }
    this.autosave();
  }

  onStealthCaught() {
    const w = this.world, at = this.playerChar.root.position.clone(), yaw = this.playerChar.root.rotation.y;
    this.ui.banner('Caught!'); this.ui.toast('The sergeant of the watch steps in front of you. Cut your way out!', 'bad', 4500);
    const duel = new DuelState({ player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina }, modifiers: w.modifiers, loadout: effectiveLoadout(w.player, w.modifiers), crateAvailable: false, enemy: { skill: 6, hp: 85, name: 'the sergeant of the watch' }, rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy });
    this.playerChar.root.setEnabled(false);
    this.startDuelMode({ duel, context: 'watch', title: 'The Watch', stage: { player: at, enemy: new Vector3(at.x + Math.sin(yaw) * 2.3, at.y, at.z + Math.cos(yaw) * 2.3) }, onEnd: (res) => {
      if (res.outcome !== 'win') { this.gaol(); return; }
      this.ui.banner('Over the wall and away'); this.ui.toast(this.stealth?.prisonerFreed ? 'You both make the boat with the whole town awake behind you.' : 'You make the boat with the whole town awake behind you.', 'good', 6000);
      const port = w.ports[this.stealthPortId]; if (port) port.suspicion = Math.min(1.5, (port.suspicion || 0) + 0.3); this.cross(this.world.ship.name, 'The bells ring behind you.', () => this.finishStealth(!!this.stealth?.prisonerFreed));
    } });
  }

  gaol() {
    const w = this.world;
    this.ui.toast('Two nights in the cells. The governor keeps your cargo, much of your gold and some of your dignity.', 'bad', 8000);
    w.player.gold = Math.floor(w.player.gold * 0.6);
    for (const k of Object.keys(w.ship.cargo)) delete w.ship.cargo[k];
    w.time.hour = 8;
    w.advanceClock(TIME.secondsPerDay * 2);
    this.cross(this.world.ship.name, 'Two nights later.', () => this.finishStealth(false));
  }

  // ---------- Land battle ----------
  startLandBattle(portId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    const w = this.world;
    const port = w.ports[portId];
    if (!port) return;
    if (!this.landStartedFromPort) { /* noop */ }
    this.landPortId = portId; armHoles(true);
    this.mode = 'land';
    this.ui.hideScreen();
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.ui.setControls('');
    this.audio.setMode('combat', 0.9);
    if (!this.portVisual) {
      for (const [pid, pv] of this.portVisuals) if (pid !== portId) pv.root.setEnabled(false);
      this.portVisual = this.getPortVisual(port, { full: true });
      this.portVisual.root.setEnabled(true);
      this.portVisual.populatePeople?.(); this.portVisual.breachFort?.((port || {}).breach || 0);
      this.portVisual.root.position.set(portPosition(port).x, 0, portPosition(port).z);
      this.disposePortGI();
      this.portGI = createTownGI(this.scene, this.portVisual, { night: w.isNight() });
      this.setAllDistantIslandsVisible(false);
    }
    this.portOrigin = portPosition(port);
    // Companies form on the quay; the garrison musters where the town is open.
    const layout = this.portVisual.layout, nav = this.portVisual.life?.nav || null, near = (x, z) => { const c = nav ? nav.nearest(x, z) : -1; return c >= 0 ? nav.pos(c) : { x, z }; };
    const fort = layout.points.fort || layout.points.governor || layout.points.chief || { x: 0, z: -40 }, posts = [];
    for (const p of [layout.points.plaza, fort, ...layout.plan.squares, ...layout.plan.beats.flatMap((b) => b.patrol), layout.points.governor, layout.points.church]) {
      if (!p || p.z > 22) continue; const q = near(p.x, p.z); if (posts.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 13)) posts.push(q);
    }
    this.landBattle = new LandBattle({
      world: w, port, difficulty: w.difficulty === 'hard' ? 1.3 : 1, rng: w.rng.next.bind(w.rng), nav, obstacles: layout.obstacles, clutter: layout.clutter, buildings: layout.buildings, keep: near(fort.x, fort.z),
      spawns: { player: [[-9, 47], [9, 47], [-14, 54], [14, 54]].map(([x, z]) => near(x, z)), enemy: posts.length ? posts : [{ x: 0, z: -10 }] },
    });
    for (const sq of this.landBattle.playerSquads) { sq.follow = true; sq.order = { type: 'follow' }; }
    this.landFort = fort; this.ui.landUI(this.landBattle);
    const prof = townProfile(port, w);
    this.companies = new Companies(this.scene, this.portVisual, this.landBattle, {
      heightAt: (x, z) => walkHeightAt(layout, x, z), fx: this.naval, audio: this.audio, quality: this.renderer.quality,
      colors: { enemy: layout.isVillage ? null : prof.ownerColors?.coat }, nations: { player: w.player.nation, enemy: port.owner },
    });
    // The captain leads on foot.
    this.charPos = { x: 0, z: 50 }; this.charHeading = Math.PI; this.cameraYaw = Math.PI; this.cameraPitch = 0; this.portView = 'third'; this.landHp = 100;
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    const lo = effectiveLoadout(w.player, w.modifiers);
    this.playerChar.equipWeapon?.('sword', lo.sword.id);
    this.playerChar.equipWeapon?.('firearm', lo.firearm.id);
    this.playerChar.drawWeapon?.('sword');
    this.ui.banner(`The landing at ${port.name}`, 2600);
    this._flankT = this._flankT2 = this._heldT = 0;
    this.ui.toast('Your men follow you. Send them to walls and corners: the mark turns green where there is cover. Shake a squad with fire from two sides, then charge it. The gun crew breaks the fort.', 'info', 12000);
  }

  updateLand(dt, paused) {
    const battle = this.landBattle;
    if (!battle) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.openPause(); return; }
    const co = this.companies;
    ['shotRound', 'shotChain', 'shotGrape', 'squad4'].forEach((k, i) => { if (this.input.consume(k)) battle.select(i); });
    if (this.input.consume('crouch')) battle.order('hold');
    if (this.input.consume('drawWeapon')) { battle.order('charge'); this.audio.sfx('clash'); }
    if (this.input.consume('fireWeapon')) battle.order('follow');
    battle.captain = { x: this.charPos.x, z: this.charPos.z };
    if (this.input.mouse.seen && !this.input.usingPad && !this.input.usingTouch) { const u = this.input.mouse.at, e = u < 0.04 ? -1 : u > 0.96 ? 1 : 0; this.cameraYaw += e * dt * 1.7; } // the edge of the glass turns the view
    // Where the captain is pointing, and what kind of ground it is.
    const raw = this.pointerGround(), aim = raw && Math.hypot(raw.x - this.charPos.x, raw.z - this.charPos.z) < 95 ? raw : null, snug = aim && (battle.coverAt(aim.x, aim.z) > 0.25 ? aim : battle.coverSpot(aim.x, aim.z, 3)), spot = snug && battle.coverAt(snug.x, snug.z) > 0.25 ? snug : aim;
    co?.aimAt(spot, spot ? battle.coverAt(spot.x, spot.z) : 0);
    if (this.input.consume('interact')) { const r = battle.bombard(aim); this.ui.toast(r.ok ? `${r.onFort ? 'A salvo for the fort' : 'A salvo where you point'}. Heads down! ${r.left ? `${r.left} left.` : 'That was the last.'}` : r.reason, r.ok ? 'good' : 'bad', 3000); if (r.ok) this.audio.sfx('cannon'); }
    if ((this.input.mousePressed(0) || this.input.consume('sendSquad')) && spot) { battle.order('move', { x: spot.x, z: spot.z }); co?.flagOrder(spot); this.audio.sfx('ui'); }
    // Squads told to follow form up behind the captain.
    const h = this.charHeading, fall = battle.playerSquads.filter((q) => q.follow && q.status === 'active');
    fall.forEach((q, i) => { const a = (i - (fall.length - 1) / 2) * 8.5, b = -4.5; q.order = { type: 'follow', x: this.charPos.x + Math.cos(h) * a + Math.sin(h) * b, z: this.charPos.z - Math.sin(h) * a + Math.cos(h) * b }; });
    // Shells land after they are fired, perhaps after the field has been left: keep our own bearings.
    const { portOrigin: org, landFort: keep } = this, ground = this.portVisual.layout;
    const at = (p, y = 1) => new Vector3(org.x + p.x, walkHeightAt(ground, p.x, p.z) + y, org.z + p.z);
    for (const ev of battle.update(dt)) {
      if (ev.type === 'volley') co?.volley(ev.squad, ev.target);
      if (ev.held && !((this._heldT || 0) > battle.time)) { this._heldT = battle.time + 9; this.ui.toast(ev.squad.side === 'enemy' ? `${ev.squad.name} held their fire until your men were close. Shake them before you charge.` : `${ev.squad.name} held their fire, and gave them the lot.`, ev.squad.side === 'enemy' ? 'bad' : 'good', 4500); }
      if (ev.type === 'fort') { const f = this.landFort, p = { x: ev.target.x + (Math.random() - 0.5) * 5, z: ev.target.z + (Math.random() - 0.5) * 5 }, from = at(f, 8); this.naval.muzzle(from, at(p).subtract(from).normalize()); this.audio.sfx('cannon', { pos: from }); this.naval.later.push({ at: this.naval.t + 0.5, run: () => { this.naval.blast(at(p, 0.3)); this.naval.shake = Math.min(1, this.naval.shake + 0.35); } }); }
      if (ev.type === 'bombard') for (let i = 0; i < 9; i++) this.naval.later.push({ at: this.naval.t + 1.4 + i * 0.12, run: () => { const p = { x: ev.at.x + (Math.random() - 0.5) * (ev.onFort ? 16 : 13), z: ev.at.z - (ev.onFort ? 4 : 0) + (Math.random() - 0.5) * 13 }; this.naval.blast(at(p, ev.onFort ? 1 + Math.random() * 5 : 0.3)); this.audio.sfx('cannon', { pos: at(p) }); this.naval.shake = Math.min(1, this.naval.shake + 0.22); } });
      if (ev.type === 'gun') co?.gunFired(ev.squad, at(ev.at, ev.wall ? 3 : 0.6), ev);
      if (ev.type === 'shells' && ev.hit) this.ui.toast(`The salvo comes down. ${ev.hit} ${ev.hit > 1 ? 'men' : 'man'} hit.`, 'info', 2500);
      if (ev.type === 'house') this.houseHit(ev, at, battle);
      if (ev.type === 'flank' && ev.squad.side === 'player' && !((this._flankT || 0) > battle.time)) { this._flankT = battle.time + 14; this.ui.toast(`${ev.squad.name} have them in flank!`, 'good', 2500); }
      if (ev.type === 'flank' && ev.squad.side === 'enemy' && !((this._flankT2 || 0) > battle.time)) { this._flankT2 = battle.time + 14; this.ui.toast(`${ev.target.name} are taken in flank!`, 'bad', 2500); }
      if (ev.type === 'rout') { this.audio.sfx('bell'); this.ui.toast(ev.squad.side === 'enemy' ? `${ev.squad.name} breaks and runs!` : `${ev.squad.name} has broken.`, ev.squad.side === 'enemy' ? 'gold' : 'bad', 3500); }
    }
    const w = this.world, cracked = battle.fort.hp <= 0 ? 2 : battle.fort.hp < battle.fort.maxHp * 0.6 ? 1 : 0;
    if (cracked > (w.ports[battle.port?.id]?.breach || 0)) {
      const port = w.ports[battle.port.id]; port.breach = cracked; port.breachDay = w.time.totalDays;
      this.naval.later.push({ at: this.naval.t + 1.1, run: () => { this.portVisual?.breachFort?.(cracked); this.renderer.wake?.(); for (let i = 0; i < 5; i++) this.naval.blast(at({ x: keep.x + (ground.buildings.find((b) => b.fort)?.breachSide || 1) * (5 + Math.random() * 6), z: keep.z - 2 - Math.random() * 3 }, 1 + Math.random() * 4)); this.audio.sfx('cannon'); this.naval.shake = 1.3; } });
      this.ui.banner(cracked > 1 ? 'The wall is down!' : 'The curtain wall is cracking!');
    }
    this.landSwing = Math.max(0, (this.landSwing || 0) - dt);
    if (this.input.consume('fire') && this.landSwing <= 0) {
      this.landSwing = 0.5; this.playerChar.playAction?.('swordAttack'); this.audio.sfx('sword');
      const hit = co?.foeNear(this.charPos.x, this.charPos.z, 2.8);
      if (hit) { hit.v.s.soldiers = Math.max(0, hit.v.s.soldiers - 1); battle.applyCasualties(hit.v.s, 0); hit.v.s.morale = Math.max(0, hit.v.s.morale - 2); co.fall(hit.v, hit.m); this.audio.sfx('hit'); }
    }
    // A captain in the thick of it takes his share.
    const foe = co?.foeNear(this.charPos.x, this.charPos.z, 3.4);
    this.landHp = clamp(this.landHp + (foe ? -9 : 2.5) * dt, 0, 100);
    if (this.landHp <= 0) { this.landHp = 45; for (const q of battle.playerSquads) battle.applyCasualties(q, 0, 0), q.morale = Math.max(8, q.morale - 14); this.playerChar.playAction?.('hit'); this.ui.toast('You go down. Your men drag you clear, and their hearts sink.', 'bad', 4000); const back = battle.alive('player')[0]; if (back) this.charPos = { x: back.x, z: back.z }; }
    this.updateCharacterWalk(dt, { speed: 5.6, bounds: true, command: true });
    co?.update(dt);
    this.ui.updateLandUI(battle, this.landHp);
    this.ui.fieldLabels(battle.squads().filter((q) => q.status === 'active' && (q.side === 'player' || battle.spotted(q))).map((q) => ({ key: q.id, foe: q.side === 'enemy', chosen: q === battle.playerSquads[battle.selected], text: squadState(q, battle), name: q.name, men: q.soldiers, morale: q.morale, pos: at(q, 4) })), this.scene, this.camera);
    if (battle.status !== 'active' && !this._landEnded) {
      this._landEnded = true; co?.cheer(battle.status === 'victory' ? 'player' : 'enemy');
      setTimeout(() => { if (this.landBattle === battle) this.cross(battle.port?.name || this.world.ship.name, battle.status === 'victory' ? 'The town is yours.' : 'You fall back to the boats.', () => this.finishLandBattle()); }, 2600);
    }
  }

  /** A ball through somebody's front room. The hole opens as the smoke goes up. */
  houseHit({ scar, fire }, at, battle) {
    this.naval.later.push({ at: this.naval.t + 0.5 + Math.random() * 0.8, run: () => {
      const p = at(scar, 0); p.y = 2.2 + scar.y; this.showRuins(true); this.renderer.wake?.();
      this.naval.blast(p); this.naval.crash(p); this.audio.sfx('crash', { pos: p }); this.naval.shake = Math.min(1, this.naval.shake + 0.3);
      if (fire && this.fires.length < 4) this.fires.push({ at: p, left: 40 + Math.random() * 40 });
      if (battle.houses && !battle._told) { battle._told = true; this.ui.toast('That one went into a house. The town will be poorer for every wall you knock in, and it will not forget.', 'bad', 5000); }
    } });
  }
  /** Keep the wounds of whichever town is nearest on show, ashore or from the water. */
  showRuins(now = false) {
    if (!now && (this._ruinT = (this._ruinT || 0) - 1) > 0) return; this._ruinT = 45;
    const at = this.portVisual ? this.portVisual.root.position : this.world.playerPos; let best = null, bd = 1300;
    for (const p of Object.values(this.world.ports)) { if (!p.scars?.length) continue; const q = portPosition(p), d = Math.hypot(q.x - at.x, q.z - at.z); if (d < bd) { bd = d; best = p; } }
    (this.ruins ||= new Ruins(this.scene)).show(best, best ? portPosition(best) : null);
  }
  tendFires(dt) {
    for (const f of this.fires) { f.left -= dt; if (Math.random() < dt * 14 * Math.min(1, f.left / 15)) this.naval._put(this.naval.flame, 1, f.at, new Vector3(0, 1.6, 0), 0.6, 0.7); if (Math.random() < dt * 1.6) this.naval._put(this.naval.soot, 1, f.at, new Vector3(0, 2.4, 0), 0.5, 0.6); }
    this.fires = this.fires.filter((f) => f.left > 0);
  }

  pointerGround() {
    const e = this.scene.getEngine(), tap = this.input.tap, mid = this.input.pointerLocked || this.input.usingPad || this.input.usingTouch;
    const ray = this.scene.createPickingRay(tap ? tap.x * e.getRenderWidth() : mid ? e.getRenderWidth() / 2 : this.scene.pointerX, tap ? tap.y * e.getRenderHeight() : mid ? e.getRenderHeight() / 2 : this.scene.pointerY, Matrix.Identity(), this.camera);
    const plane = Plane.FromPositionAndNormal(new Vector3(0, 2.2, 0), new Vector3(0, 1, 0));
    const d = ray.intersectsPlane(plane);
    if (d == null) return null;
    const p = ray.origin.add(ray.direction.scale(d));
    return { x: p.x - this.portOrigin.x, z: p.z - this.portOrigin.z };
  }

  finishLandBattle() {
    const battle = this.landBattle;
    this._landEnded = false; armHoles(false);
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.audio.setMode('sail', 0.4);
    if (!battle) return;
    // Half of those who fell will be back on their feet; the rest are buried here.
    const lost = battle.playerSquads.reduce((n, q) => n + q.maxSoldiers - q.soldiers, 0); if (battle.status === 'victory') this.world.ship.crew = Math.max(1, this.world.ship.crew - Math.round(lost * 0.5 * (1 - Math.min(0.6, (this.world.modifiers.heal || 0) * 0.5))));
    this.companies?.dispose(); this.companies = null; this.ui.fieldLabels([], this.scene, this.camera); this.landBattle = null;
    this.playerChar?.holsterWeapon?.();
    this.playerChar?.root.setEnabled(false);
    if (battle.status === 'victory') {
      this.ui.banner('The town is taken!');
      capturePort(this.world, this.landPortId, this.world.player.nation, { player: true, note: 'Taken by landing party' });
      notifyQuest(this.world, 'portCaptured', { portId: this.landPortId });
      this.world.player.stats.landBattles++;
      this.audio.sfx('bell');
      this.ui.toast(`${this.world.ports[this.landPortId].name} flies your flag.`, 'gold', 8000);
      this.placeShipAt(this.landPortId, 0.6);
      if (fatherBehind(this.world, this.landPortId)) { const h = bringHome(this.world, 'father', 'storm'); this.ui.toast('Behind the town there is a hacienda with a wall round it, and one door bolted on the outside.', 'gold', 9000); setTimeout(() => this.whenQuiet(() => this.reunion(h)), 2600); }
      this.autosave();
    } else {
      this.ui.banner('The landing fails');
      this.world.ship.crew = Math.max(1, Math.floor(this.world.ship.crew * 0.75));
      const foes = battle.enemySquads, whole = foes.reduce((n, q) => n + q.maxSoldiers, 0), r = repulsed(this.world, this.landPortId, whole ? 1 - foes.reduce((n, q) => n + q.soldiers, 0) / whole : 0);
      this.ui.toast(r?.relief ? 'You fall back to the boats. The town holds, with fewer to hold it, and a transport is coming to make up the number.' : 'You fall back to the boats. The town holds.', 'bad', 8000);
      this.placeShipAt(this.landPortId, 1.2);
    }
    this.landBattle = null;
    if (this.portVisual) this.portVisual.root.setEnabled(false);
    this.portVisual = null;
    this.setAllDistantIslandsVisible(true);
  }

  // ---------- Treasure ----------
  startTreasure(treasureId) {
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this._treasureClaimed = false;
    const treasure = TREASURES.find((t) => t.id === treasureId);
    if (!treasure) return;
    this.dig = new DigState(treasure, { difficulty: this.world.difficulty === 'hard' ? 1.3 : 1, rng: this.world.rng.next.bind(this.world.rng) });
    this.mode = 'treasure';
    this.ui.clearModeHud();
    this.ui.setHudVisible(true);
    this.digScene = buildDigSite(this.scene, treasure, { quality: this.renderer.quality }); this.bindBathymetry(); this.wildGun = null; this._limp = 0;
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    const { spot, landing } = this.digScene.hunt; this.hunt = new Hunt(this.digScene.hunt, this.world.difficulty); this._soundT = 0;
    this.huntPos = { ...landing }; this.cameraYaw = Math.atan2(spot.x - landing.x, spot.z - landing.z); this.cameraPitch = 0.05;
    this.playerChar.setPosition(this.digScene.base.x + landing.x, this.digScene.heightAt(landing.x, landing.z), this.digScene.base.z + landing.z); this.playerChar.setRotation(this.cameraYaw); this.playerChar.setIdleMode?.();
    this.ui.banner(treasure.name, 2600); this.ui.setControls(this.controlsHint());
    this.audio.setMode('tense', 0.2);
    this.ui.modeHud.classList.remove('hidden'); this.ui.huntChart(treasure, this.hunt.chart);
  }

  /** Ashore with the chart: walk, take bearings, try the ground. */
  updateHunt(dt) {
    const h = this.hunt, s = this.digScene; s.update(dt, 0);
    const reef = h.plan.marks.find((m) => m.kind === 'reef'); if (reef && (this._reefT = (this._reefT || 0) - dt) < 0) { this._reefT = 1.4 + Math.random() * 2.2; const x = s.base.x + reef.x + (Math.random() - 0.5) * 20, z = s.base.z + reef.z; this.naval.breaker(x, z, Math.PI / 2, 0.3 + Math.random() * 0.3); this.audio.sfx('breaker', { pos: { x, y: 1, z }, volume: 0.5 }); }
    if (this._soundT > 0) { // the spade is in
      this._soundT -= dt; this.playerChar.update(dt, 0); if (this._soundT > 0) return;
      this.playerChar.setIdleMode?.(); const r = h.sound(this.huntPos);
      if (r.found) { this.beginDig(); return; }
      s.scar(this.huntPos.x, this.huntPos.z); this.world.advanceClock(TIME.secondsPerDay / 72); this.ui.toast(r.say, 'info', 9000); this.audio.sfx('miss');
    }
    this.updateRuinWalk(dt, s, this.huntPos, s.base); const busy = this.updateWilds(dt, s, this.huntPos, s.base);
    const facing = ((this.cameraYaw * 180 / Math.PI) % 360 + 360) % 360, sight = h.sighted(this.huntPos, facing);
    this.ui.huntCompass(`${compassPoint(facing)} ${degrees(facing)}`, sight);
    if (busy) return;
    this.ui.prompt('<kbd>E</kbd> try the ground here');
    if (this.input.consume('interact') || this.input.consume('fire')) { this._soundT = 1.5; this.playerChar.setBaseState?.('workHarvest'); this.audio.sfx('hit'); this.ui.prompt(null); }
  }

  /** The spade has struck something. */
  beginDig() {
    this.hunt.found = true; const treasure = this.dig.treasure, p = this.digScene.stand;
    this.playerChar.setPosition(p.x, p.y, p.z); this.playerChar.setRotation(p.yaw); this.playerChar.setBaseState?.('workHarvest');
    this.ui.toast('Loose sand, and something under it. This is the place.', 'gold', 5000); this.input.pressedSet.clear();
    this.ui.prompt('<kbd>Space</kbd> dig'); this.ui.setControls(this.controlsHint());
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="dance-wrap"><div class="dance-head"><div><span class="label">Digging</span><strong>${treasure.name}</strong></div><div class="grace"><span class="label">Depth</span><div class="bar"><div id="dig-progress" style="width:0%"></div></div></div><div><span class="label">Strikes</span><strong id="dig-strikes">0</strong></div></div><div class="dig-swing"><i></i><b id="dig-swing"></b></div><p class="dance-hint">Strike as the spade comes over the hole. ${treasure.clue}</p></div>`;
  }

  updateTreasure(dt, paused) {
    if (paused) return;
    if (this.input.consume('pause')) { this.openPause(); return; }
    if (!this.hunt.found && this.dig.status !== 'found') { this.updateHunt(dt); return; }
    this.dig.update(dt); { const m = document.getElementById('dig-swing'); if (m) m.style.left = `${50 + 50 * this.dig.swing}%`; }
    this.digScene.update(dt, this.dig.status === 'found' ? 1 : this.dig.progress / this.dig.required);
    this.playerChar.update(dt, 0); this.updateWilds(dt, this.digScene, null, this.digScene.base);
    const cam = this.camera, shot = this.digScene.camera;
    cam.target = shot.target.clone(); cam.alpha = -Math.PI / 2 + 0.4; cam.beta = shot.beta; cam.radius = shot.radius;
    this.ocean.follow({ x: this.digScene.origin.x, z: this.digScene.origin.z });
    if (this.dig.status === 'found' && !this._treasureClaimed) {
      this._treasureClaimed = true;
      const claim = claimTreasure(this.world, this.dig.treasure);
      this.ui.banner(`${this.dig.treasure.name} — ${fmt(claim.gold)} gold!`);
      notifyQuest(this.world, 'treasureFound', { treasure: this.dig.treasure });
      const relic = rollWeaponDiscovery(this.world, { source: 'treasure', chance: 0.6 });
      if (relic) {
        this.world.player.weaponsFound = (this.world.player.weaponsFound || 0) + 1;
        this.ui.toast(`Buried with the hoard: ${relic.name} (${relic.rarity}).`, 'gold', 7000);
      }
      this.audio.sfx('treasure');
      { const w = this.world; setTimeout(() => { if (this.mode === 'treasure' && this.world === w) this.cross(this.world.ship.name, 'It takes four of you to lift the chest.', () => this.finishTreasure(true)); }, 1200); }
      return;
    }
    if (this.input.consume('interact') || this.input.consume('fire')) {
      const before = this.dig.progress, res = this.dig.strike(), gain = this.dig.progress - before;
      this.audio.sfx(gain > 0 ? 'hit' : 'miss');
      this.ui.toast(gain >= 1 ? 'The spade bites.' : gain > 0 ? 'A glancing cut.' : 'Too soon. The sand slides back.', gain > 0 ? 'info' : 'bad', 900);
      const part = Math.floor(3 * this.dig.progress / this.dig.required); if (part > (this._digPart || 0) && part < 3) this.ui.toast(part === 1 ? 'Bones. They buried one of the diggers with it, to keep the secret.' : 'The spade rings on iron!', 'gold', 4500); this._digPart = part;
      const p = document.getElementById('dig-progress');
      if (p) p.style.width = `${100 * this.dig.progress / this.dig.required}%`;
      const s = document.getElementById('dig-strikes');
      if (s) s.textContent = this.dig.strikes;
      if (res.done) this.dig.status = 'found';
    }
  }

  finishTreasure(found) {
    this.mode = 'sail';
    this.ui.clearModeHud();
    this.ui.prompt(null);
    this.digScene?.dispose();
    this.digScene = null; if (this.world) this.bindBathymetry();
    this.dig = null; this.hunt = null; this._digPart = 0;
    this.playerChar?.setIdleMode?.();
    this.playerChar?.root.setEnabled(false);
    this.audio.setMode('sail', 0.4);
    if (!found) this.ui.toast('You leave the spade in the sand.', 'info');
    this.autosave();
  }

  // ---------- Lost city ----------
  startCity(cityId) {
    const city = CITIES.find((c) => c.id === cityId);
    if (!city) return;
    if (!this.world.cityState[cityId]?.discovered) { this.ui.toast('You have not charted this city.', 'bad'); return; }
    this.cityRun = new LostCityRun(city, { rng: this.world.rng.next.bind(this.world.rng), difficulty: (this.world.difficulty === 'hard' ? 1.3 : 1) * [1, 1, 0.65, 0.35][cityChainStatus(this.world, cityId).sets], player: this.world.player, door: doorOf(this.world, cityId) });
    this.mode = 'city';
    const been = this.world.cityState[cityId]; this.cityScene = buildRuinScene(this.scene, city, { door: this.cityRun.puzzle.sequence, quality: this.renderer.quality, relicTaken: !!been.relic }); this.bindBathymetry(); this.wildGun = null; this._limp = 0;
    this.jaguar = city.culture === 'Inca' ? null : new Jaguar(Math.random, { side: Math.random() < 0.5 ? -1 : 1, hurt: 13 + city.danger, ground: (x, z) => this.cityScene?.heightAt(x, z) > 0.7 }); this.ruinTraps = new RuinTraps(city, { difficulty: this.cityRun.difficulty });
    this.ui.clearModeHud();
    this.ui.banner(city.name, 3000);
    this.ui.setControls(this.controlsHint());
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="stealth-hud"><div id="city-goal">${city.desc}</div><div id="city-status"></div></div>`; this.ruinNotes();
    this.ui.hideScreen();
    if (!this.playerChar) this.playerChar = createCharacter(this.scene, { kind: 'captain', name: 'player' });
    this.playerChar.root.setEnabled(true);
    this.cityCharPos = { ...this.cityScene.spawn };
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.05;
    this.playerChar.setPosition(this.cityScene.origin.x + this.cityCharPos.x, this.cityScene.heightAt(this.cityCharPos.x, this.cityCharPos.z), this.cityScene.origin.z + this.cityCharPos.z);
    this.playerChar.setRotation(Math.PI);
    this.audio.setMode('tense', 0.4);
    this._guardianDuel = false;
    this._nearest ??= this.camera.lowerRadiusLimit; this.camera.lowerRadiusLimit = 1; this._cityDone = this._cityBack = !!been.cleared; this._ruinY = null;
    if (been.cleared) { this.cityRun.status = 'cleared'; this.ruinTraps.asleep = true; this.jaguar = null; this.ruinNotes(); this.ui.toast('The door still stands open. Behind the altar, the stair goes up.', 'info', 7000); }
  }

  updateRuinWalk(dt, site = this.cityScene, pos = this.cityCharPos, origin = site.origin) {
    const input = this.input;
    input.invertY = !!this.settings.data.invertY;
    const look = input.lookDelta(dt), A = site.ascent, was = { x: pos.x, z: pos.z };
    this.cameraYaw += look.dx;
    this.cameraPitch = clamp(this.cameraPitch + look.dy * 0.6, -0.4, 0.5);
    let mx = 0, mz = 0;
    if (input.isDown('forward')) mz += 1;
    if (input.isDown('back')) mz -= 1;
    if (input.isDown('left')) mx -= 1;
    if (input.isDown('right')) mx += 1;
    if (Math.abs(input.axis.y) > 0.1) mz -= input.axis.y;
    if (Math.abs(input.axis.x) > 0.1) mx += input.axis.x;
    const len = A?.climb ? 0 : Math.hypot(mx, mz);
    let moving = 0;
    const low = this._sneak = input.isDown('crouch'); this._limp = Math.max(0, (this._limp || 0) - dt);
    this._pace = (this._pace || 0) + ((len > 0.01 ? (low ? 2.1 : this._limp ? 2.8 : input.isDown('sprint') ? 7.5 : 5) : 0) - (this._pace || 0)) * (1 - Math.exp(-dt * 11)); const speed = this._pace;
    if (len > 0.01) {
      mx /= len; mz /= len;
      const fwd = { x: Math.sin(this.cameraYaw), z: Math.cos(this.cameraYaw) };
      const right = { x: Math.cos(this.cameraYaw), z: -Math.sin(this.cameraYaw) };
      pos.x += (fwd.x * mz + right.x * mx) * speed * dt;
      pos.z += (fwd.z * mz + right.z * mx) * speed * dt;
      const zz = site.summit?.z || 0, from = { x: was.x, z: was.z - zz }, to = { x: pos.x, z: pos.z - zz };
      if (A && this.cityRun?.status === 'cleared' && A.holds(from, to)) { const q = A.walk(from, to); pos.x = q.x; pos.z = q.z + zz; } else Object.assign(pos, site.resolve(pos, this.cityRun?.status));
      this.playerChar.setRotation(comeRound(this.playerChar.root.rotation.y, Math.atan2(fwd.x * mz + right.x * mx, fwd.z * mz + right.z * mx), dt, 9));
      moving = low || this._limp ? 0.35 : input.isDown('sprint') ? 0.92 : 0.7;
    }
    { const pose = A?.climb ? 'walk' : low ? (moving ? 'crouchWalk' : 'crouch') : null; if (A?.climb) { const o = onFace(A.climb.q, 0, -1); this.playerChar.setRotation(Math.atan2(o.x, o.z)); } if (pose !== this._ruinPose) { this._ruinPose = pose; if (pose) this.playerChar.setBaseState?.(pose); else this.playerChar.setIdleMode?.(); } }
    const floor = site.heightAt(pos.x, pos.z), stand = A?.h > 0.01 ? Math.max(site.summit.y + A.h, A.h < 1 ? floor : -9) : floor; this._ruinY = A && this._ruinY != null && !A.climb ? this._ruinY + (stand - this._ruinY) * (1 - Math.exp(-dt * 16)) : stand; const ground = this._ruinY;
    this.playerChar.setPosition(origin.x + pos.x, ground, origin.z + pos.z);
    this.playerChar.update(dt, moving);
    if (A) { // hand over hand: each takes a rung and holds it while the body goes by
      const c = A.climb && A.climb.t < 0.86 ? onFace(A.climb.q, 0, -1) : null;
      for (const [k, e, off] of [['l', -1, 0], ['r', 1, 0.36]]) this.playerChar.reach?.(k, c && new Vector3(origin.x + pos.x + c.x * 0.4 + c.z * e * 0.19, Math.floor((ground + 1.95 - off) / 0.72) * 0.72 + off, origin.z + pos.z + c.z * 0.4 - c.x * e * 0.19));
    }
    const cam = this.camera;
    if (this.freeCamera) return moving;
    const inWall = (k) => A?.h > 0.01 && [0.5, 1.15].some((m) => A.mass(pos.x + Math.cos(this.cameraYaw) * k * m, pos.z - site.summit.z - Math.sin(this.cameraYaw) * k * m) > A.h + 0.9), side = !inWall(0.75) ? 0.75 : !inWall(-0.75) ? -0.75 : 0; // the other shoulder, with a wall on this one
    this._shoulder = (this._shoulder ?? 0.75) + (side - (this._shoulder ?? 0.75)) * (1 - Math.exp(-dt * 7));
    const target = new Vector3(origin.x + pos.x + Math.cos(this.cameraYaw) * this._shoulder, ground + 1.5, origin.z + pos.z - Math.sin(this.cameraYaw) * this._shoulder); // over the shoulder: what is straight ahead must be in plain sight
    if (!cam.target) cam.target = target.clone();
    cam.target.copyFrom(target);
    cam.alpha = -this.cameraYaw - Math.PI / 2;
    { const q = this.naval.shake ** 2 * 0.35; if (q > 0.001) cam.target.addInPlaceFromFloats((Math.random() - 0.5) * q, (Math.random() - 0.5) * q, (Math.random() - 0.5) * q); }
    cam.beta = clamp(1.42 + this.cameraPitch, 0.5, 1.62);
    cam.radius = 5.4;
    if (A && this.cityRun?.status === 'cleared') { // the lens keeps out of the masonry
      const out = Math.sin(cam.beta), up = Math.cos(cam.beta), dx = Math.cos(cam.alpha) * out, dz = Math.sin(cam.alpha) * out; let far = 5.4;
      for (let d = 0.4; d <= 5.4; d += 0.2) if (A.mass(target.x + dx * d - origin.x, target.z + dz * d - origin.z - site.summit.z) + site.summit.y > target.y + up * d - 0.25) { far = Math.max(1, d - 0.3); break; }
      this._ruinFar = far < (this._ruinFar ?? 5.4) ? far : (this._ruinFar ?? 5.4) + (far - (this._ruinFar ?? 5.4)) * (1 - Math.exp(-dt * 3)); cam.radius = this._ruinFar;
    }
    this.ocean.follow({ x: origin.x + pos.x, z: origin.z + pos.z });
    return moving;
  }

  updateCity(dt, paused) {
    const run = this.cityRun;
    if (!run) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { if (this.cityScene.ascent?.taken && !this._cityBack) this.backAboard(); else this.openPause(); return; }
    const origin = this.cityScene.origin;
    this.cityScene.update(dt, performance.now() / 1000, run.status); this.cityScene.smoke(dt, this.naval);
    if (run.status === 'cleared') {
      this.updateRuinWalk(dt); this.updateWilds(dt, this.cityScene, this.cityCharPos, origin);
      // Walk to the altar and claim the treasury. After that the pyramid itself is there to be climbed.
      const d = Math.hypot(this.cityCharPos.x - this.cityScene.points.altar.x, this.cityCharPos.z - this.cityScene.points.altar.z);
      if (this._cityDone) { this.updateAscent(dt); return; }
      this.ui.prompt(d < 9 ? '<b>The altar</b> — <kbd>E</kbd> take the treasury' : 'The guardian is broken. The treasury waits at the altar.');
      if (d < 9 && this.input.consume('interact')) {
        this._cityDone = true;
        const res = run.finish(this.world);
        this.ui.banner(`The treasury of ${run.city.name}!`);
        this.ui.toast(`${fmt(res.gold)} gold and ${res.item ? ITEM_BY_ID.get(res.item)?.name : 'a relic'}.`, 'gold', 9000);
        this.audio.sfx('treasure'); this.ruinNotes();
        setTimeout(() => { if (this.cityRun === run && !this.crossing) this.ui.toast('Behind the altar a stair goes up the pyramid, broken in places. There is a temple at the top, and its door is shut.', 'info', 9000); }, 3500);
      }
      return;
    }
    if (run.status === 'beaten') return;
    this.updateRuinWalk(dt); this.updateWilds(dt, this.cityScene, this.cityCharPos, origin); if (this.updateJaguar(dt)) return;
    const pos = this.cityCharPos, traps = this.ruinTraps;
    if (run.status === 'exploring' || run.status === 'puzzle') {
      for (const e of traps.update(dt, pos)) {
        if (e.kind === 'click') { this.audio.sfx('hit', { volume: 0.4 }); continue; }
        if (e.kind === 'darts') { this.cityScene.loose(e.z, e.side); this.audio.sfx('sword'); continue; }
        this.audio.sfx('hit'); this.naval.shake = 0.8; if (e.push) Object.assign(pos, this.cityScene.resolve(e.push, run.status));
        this.ui.toast(e.say, 'bad', 3800);
        if (this.ruinHurt(e.hit)) return;
      }
      const room = ROOMS.filter((z) => pos.z < z).length;
      if (room > run.room) { run.reach(room); this.ui.toast(run.log[run.log.length - 1].text, 'info', 4000); this.ruinNotes(); }
    }
    this.cityScene.showTraps(dt, traps, (at, t) => this.naval.jet(at, t));
    if (run.status === 'exploring' || run.status === 'puzzle') {
      const near = this.cityScene.stelae.find((s) => Math.hypot(pos.x - s.x, pos.z - s.z) < 2.9);
      this.ui.prompt(near ? (run.puzzle.input.includes(near.g) ? `<b>The ${near.g}</b> \u2014 already pressed` : `<b>The ${near.g}</b> \u2014 <kbd>E</kbd> press the glyph`) : this.jaguar?.state === 'stalk' && this.jaguar.seen ? 'A jaguar. Hold its eye \u00b7 <kbd>F</kbd> fire' : null);
      if (near && this.input.consume('interact') && !run.puzzle.input.includes(near.g)) {
        const res = run.attemptGlyph(near.g); this.cityScene.lightGlyphs(run.puzzle.input);
        if (res.solved) { traps.asleep = true; this.audio.sfx('strike'); this.ui.toast('Stone grinds on stone. The traps fall still, and the door sinks into the ground.', 'gold', 7000); }
        else if (res.correct) { this.audio.sfx('anvil'); this.ui.toast(`The ${near.g} sinks in and stays.`, 'good'); }
        else { this.audio.sfx('sword'); this.naval.shake = 0.5; this.ui.toast('The glyph throws your hand back, and the others rise again.', 'bad', 5000); }
        this.ruinNotes();
      }
    } else if (run.status === 'guardian') {
      const g = this.cityScene.points.guardian;
      const d = Math.hypot(this.cityCharPos.x - g.x, this.cityCharPos.z - g.z);
      this.ui.prompt(d < 7 ? '<b>The guardian wakes.</b> Draw your blade!' : 'Something moves among the pillars.');
      if (d < 7 && !this._guardianDuel) {
        this._guardianDuel = true;
        this.playerChar.root.setEnabled(false);
        const duel = new DuelState({
          player: { hp: Math.max(40, run.hp), skill: duelSkill(this.world.player, this.world.modifiers), stamina: this.world.modifiers.stamina },
          enemy: { skill: 8 + run.city.danger * 0.3, hp: run.guardian.maxHp, name: 'The Guardian' },
          rng: this.world.rng.next.bind(this.world.rng), difficulty: 1.1 * this.world.difficultyData.enemyAccuracy, modifiers: this.world.modifiers, loadout: effectiveLoadout(this.world.player, this.world.modifiers), crateAvailable: false,
        });
        const at = this.playerChar.root.position, floor = at.y;
        this.startDuelMode({ duel, context: 'city', title: 'The Guardian', stage: { player: at.clone(), enemy: new Vector3(at.x, floor, at.z - 2.3) }, onEnd: (r) => {
          this.playerChar.root.setEnabled(true);
          if (r.outcome === 'win') {
            run.defeatGuardian();
            this.ui.toast('The guardian is broken. The way to the altar is open.', 'good', 6000);
            { const el = document.getElementById('city-status'); if (el) el.textContent = 'Claim the treasury at the altar.'; }
          } else {
            this.ui.toast('The guardian drives you back into the jungle.', 'bad', 6000);
            run.status = 'guardian';
            run.guardian.hp = run.guardian.maxHp;
            this._guardianDuel = false;
            this.cityCharPos = { x: 0, z: 12.5 };
          }
          this.mode = 'city';
          this.cityScene?.root.setEnabled(true);
          this.ui.modeHud?.classList.remove('hidden');
          this.cameraYaw = Math.PI;
          this.updateRuinWalk(0);
        } });
      }
      return;
    } else if (run.status === 'exploring') {
      this.ui.prompt('Walk deeper into the ruins.');
    }
  }

  /** The climb: vines, loose stones, and the mechanism before the temple. */
  updateAscent(dt) {
    const run = this.cityRun, s = this.cityScene, A = s.ascent, zz = s.summit.z, pos = this.cityCharPos, me = { x: pos.x, z: pos.z - zz }, say = (t) => this.ui.prompt(t);
    const at = (x, z) => ({ x: s.origin.x + x, y: s.summit.y + A.h, z: s.origin.z + z + zz });
    for (const e of A.update(dt, me)) {
      if (e.kind === 'crack') this.audio.sfx('hit', { volume: 0.4, pos: at(me.x, me.z) });
      if (e.kind === 'arrived') this.ruinNotes();
      if (e.kind === 'fall') { this.audio.sfx('hit'); this.audio.sfx('strike', { pos: at(me.x, me.z) }); this.naval.shake = 1; this.ui.toast('The ledge goes from under you. Loose stones will bear a runner, not a walker. There is always another way round.', 'bad', 6500); if (this.ruinHurt(e.hit)) return; }
    }
    if (A.up !== this._onTop) { this._onTop = A.up; this.ruinNotes(); }
    pos.x = me.x; pos.z = me.z + zz; if (A.climb) { say(null); return; }
    const vine = A.vineAt(me), i = A.standAt(me), lock = A.lock, go = this.input.consume('interact');
    if (vine) { say(vine.up ? '<b>Vines</b> \u2014 <kbd>E</kbd> climb' : '<b>Vines</b> \u2014 <kbd>E</kbd> climb down'); if (go && A.grab(me)) this.audio.sfx('hit', { volume: 0.3 }); return; }
    if (A.relicAt(me)) {
      const it = ITEM_BY_ID.get(RELICS[run.city.id]); say(`<b>${it.name}</b> \u2014 <kbd>E</kbd> take it`);
      if (go && run.takeRelic(this.world, it.id).ok) { A.taken = true; this.audio.sfx('treasure'); this.ui.banner(it.name); this.ui.toast(it.desc, 'gold', 10000); this.ruinNotes(); this.autosave(); }
      return;
    }
    if (i >= 0 && !lock.solved) {
      say({ bowls: '<b>A bowl of oil</b> \u2014 <kbd>E</kbd> touch it', moons: '<b>A moon of stone</b> \u2014 <kbd>E</kbd> turn it', weights: lock.state[i] ? '<b>An empty stand</b> \u2014 <kbd>E</kbd> take the idol back' : '<b>A golden idol</b> \u2014 <kbd>E</kbd> put it in the pan', chimes: '<b>A hanging stone</b> \u2014 <kbd>E</kbd> strike it' }[lock.kind]);
      if (go) {
        const res = lock.press(i); s.climb.touch(i);
        if (lock.kind === 'chimes') this.audio.sfx('ding', { rate: [1.5, 1.2, 0.95, 0.72][lock.sizes[i] - 1] }); else this.audio.sfx(lock.kind === 'weights' ? 'coin' : 'anvil');
        if (res.solved) { this.audio.sfx('strike'); this.ui.toast('Something heavy lets go inside the wall. The temple door sinks into its sill.', 'gold', 7000); }
        else if (!res.good) this.ui.toast('It rings wrong, and the others fall quiet.', 'bad', 3500);
        this.ruinNotes();
      }
      return;
    }
    say(A.nearLoose(me) ? 'These stones are loose. <kbd>Shift</kbd> run across, or go round the other way.' : A.taken ? '<kbd>Esc</kbd> go back to the ship' : null);
  }

  /** A wound taken in the ruins. True if it was one too many. */
  ruinHurt(hit) {
    const out = this.cityRun.wound(hit); this.ruinNotes(); if (!out) return false; this.ui.banner('Your men drag you out');
    this.cross(this.world.ship.name, 'You wake on your own deck, bandaged and empty-handed.', () => { adjustMorale(this.world, -6, 'The captain was carried out of the ruins.'); this.finishCity(false); }); return true;
  }

  /** What a beast with its blood up does to a captain: a warning, a rush, and teeth or horns if he is still there. */
  beastTemper(e, at, pos, resolve) {
    const kind = e.beast?.kind, told = this._told ||= new Set();
    if (e.kind === 'threat') { if (e.call) this.audio.sfx(e.call, { pos: at, rate: 0.85 }); if (WARNED[kind] && !told.has(kind)) { told.add(kind); this.ui.toast(WARNED[kind], 'bad', 6000); } }
    if (e.kind === 'brace' && e.call) this.audio.sfx(e.call, { pos: at, rate: 0.7 });
    if (e.kind === 'charge') this.audio.sfx(kind === 'dog' ? 'bark' : 'snarl', { pos: at, rate: kind === 'dog' ? 1.1 : 0.75 });
    if ((e.kind !== 'bite' && e.kind !== 'gore') || !pos || (e.kind === 'gore' && this._limp > 0)) return; // two sows do not queue for the same leg
    this.audio.sfx('hit'); this.naval.shake = 1; this._limp = { gore: 14 }[e.kind] || 25; const d = Math.hypot(pos.x - e.x, pos.z - e.z) || 1; Object.assign(pos, resolve({ x: pos.x + (pos.x - e.x) / d * 1.8, z: pos.z + (pos.z - e.z) / d * 1.8 }));
    this.ui.toast((e.kind === 'gore' && GORED[kind]) || 'It has your boot, and most of the calf inside it. You will not be running for a while.', 'bad', 6500); if (this.cityRun) this.ruinHurt(12);
  }

  /** The animals of a wild place, and a captain with a pistol among them. True while they have the captain's hands full. */
  updateWilds(dt, site, pos, base) {
    const W = site.wilds; this._fadeMuzzle(dt); if (!W) return false; const w = this.world, at = (e) => ({ x: base.x + e.x, y: 1.5, z: base.z + e.z });
    for (const e of W.update(dt, { player: pos, sneak: this._sneak, spare: this._limp > 0, night: w.isNight(), storm: w.weather.storm || 0, camera: this.camera })) {
      if (e.kind === 'parrots') this.audio.sfx('parrots', { pos: { ...at(e), y: e.y } });
      if (e.kind === 'splash') { this.audio.sfx('splash', { pos: at(e) }); this.naval.breaker(base.x + e.x, base.z + e.z, 0, 0.25); }
      if (e.kind === 'eyes' && !this._eyes) { this._eyes = true; this.ui.toast('That log has eyes. Leave it the width of a boat.', 'info', 5000); }
      if (e.kind === 'fawn' && !this._fawn) { this._fawn = true; this.ui.toast('A fawn, flat in the grass and not breathing. Its mother is somewhere behind you, making a show of herself.', 'info', 6000); }
      if (e.kind === 'cry') this.audio.sfx(e.call, { pos: at(e), rate: e.rate });
      if (e.kind === 'lunge') this.audio.sfx('snarl', { pos: at(e), rate: 0.6 });
      this.beastTemper(e, at(e), pos, (q) => site.resolve(q));
    }
    if (!pos || this.crossing) return false;
    const lo = effectiveLoadout(w.player, w.modifiers).firearm, gun = this.wildGun ||= { ammo: lo.shots, reload: 0, out: 0 }, p = this.playerChar;
    if (gun.reload > 0 && (gun.reload -= dt) <= 0) gun.ammo = lo.shots; if (gun.out > 0 && (gun.out -= dt) <= 0) { p.holsterWeapon?.(); p.setIdleMode?.(); this._ruinPose = null; }
    const cat = this.mode === 'city' && this.jaguar && !this.jaguar.gone && ['stalk', 'charge'].includes(this.jaguar.state) && this.jaguar.seen, seen = inSights(pos, this.cameraYaw, W.beasts, 42, W.clearTo), hid = seen ? W.cover(pos, seen.beast) : 0, heavy = (b) => b.brood?.some((q) => !q.gone);
    if (this.input.consume('fireWeapon')) {
      if (gun.reload > 0) { this.ui.toast('Still ramming the ball home.', 'bad', 1200); return false; }
      gun.ammo--; if (gun.ammo <= 0) { gun.reload = Math.max(3.5, lo.reload); gun.ammo = 0; } gun.out = 3.5; p.equipWeapon?.('firearm', lo.id); p.drawWeapon?.('firearm'); p.setRotation(this.cameraYaw); p.setCombatStance?.('firearm'); p.playAction?.('pistolFire'); this.audio.sfx('musket');
      const dir = new Vector3(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw)), from = p.root.position.add(new Vector3(0, 1.45, 0)).add(dir.scale(0.8)); this.spawnMuzzleFlash(from, lo, dir);
      if (cat) { this.jaguar.flee(); this.audio.sfx('snarl', { pos: at(this.jaguar) }); this.ui.toast('It goes over the wall in one bound. It will not try you again.', 'good', 5000); }
      else if (seen) { const b = seen.beast, name = GAME[b.kind].name; if (w.rng.next() < shotChance(b.kind, seen.dist, { range: lo.range, running: b.state === 'bolt' || b.ward?.do === 'charge', bushes: hid })) { W.drop(b); this.ui.toast(`Down goes the ${name}.`, 'good', 2600); } else this.ui.toast(hid ? `Leaves fly off a bush in front of the ${name}.` : `Bark flies off a tree behind the ${name}.`, 'bad', 2200); }
      W.alarm(pos.x, pos.z); return true;
    }
    const by = W.beasts.find((b) => !b.gone && !b.over && GAME[b.kind] && (b.dead || GAME[b.kind].hands) && Math.hypot(b.x - pos.x, b.z - pos.z) < 2.4), days = (t) => Math.max(1, Math.round(t / ((w.ship.crew || 1) * CREW.foodPerCrewPerDay)));
    if (by) {
      const g = GAME[by.kind], full = days(g.food), live = !by.dead;
      this.ui.prompt(`<b>${live ? 'A turtle' : `The ${g.name}`}</b> \u2014 <kbd>E</kbd> ${live ? 'turn it on its back for the pot' : 'call the men to carry it down'} \u00b7 ${full} day${full === 1 ? '' : 's'}\u2019 meat`);
      if (this.input.consume('interact')) { if (live) { by.over = true; W.drop(by); setTimeout(() => { if (site.wilds === W && !by.gone) W.take(by); }, 2600); } else W.take(by); w.ship.food = (w.ship.food || 0) + g.food; w.ship.shortWarned = false; const orphan = !live && heavy(by); if (!orphan) adjustMorale(w, 1.5, 'Fresh meat from the shore.'); w.advanceClock(TIME.secondsPerDay / 48); this.audio.sfx('ding'); this.ui.toast(live ? 'It takes two men and a great deal of language. Turtle for the whole ship.' : `The men sling the ${g.name} on an oar and carry it down to the boat. ${full} day${full === 1 ? '' : 's'}\u2019 meat.`, 'good', 5000); if (orphan) this.ui.toast('There was young with her. Nobody says much on the way down.', 'info', 5000); by.dead = true; return true; }
      return true;
    }
    if (this.mode === 'treasure' && seen && seen.dist < lo.range * 1.4) { this.ui.prompt(gun.reload > 0 ? 'Reloading\u2026' : `<kbd>F</kbd> shoot the ${GAME[seen.beast.kind].name} \u00b7 ${Math.round(seen.dist / 0.75)} paces${hid ? ' \u00b7 half hidden by bushes' : ''}${heavy(seen.beast) ? ' \u00b7 young at heel' : ''} \u00b7 <kbd>E</kbd> try the ground here`); return !this.input.isDown('interact'); }
    return false;
  }

  /** The cat that owns the ruins. True if it has finished the captain's visit. */
  updateJaguar(dt) {
    const j = this.jaguar, s = this.cityScene, pos = this.cityCharPos, status = this.cityRun.status; if (!j || !s?.wilds || status === 'guardian') return false;
    for (const e of j.update(dt, pos, this.cameraYaw, s.clearRun)) {
      const at = { x: s.origin.x + j.x, y: 1, z: s.origin.z + j.z };
      if (e.kind === 'growl') { this.audio.sfx('saw', { pos: at }); if (!this._catWarned) { this._catWarned = true; this.ui.toast('A cough in the trees, like a saw through wet timber. Something is walking with you. Find it, and keep your eyes on it.', 'bad', 8000); } }
      if (e.kind === 'yield') this.ui.toast('It holds your eye a while, yawns, and is not there any more.', 'info', 4500);
      if (e.kind === 'charge') this.audio.sfx('snarl', { pos: at });
      if (e.kind === 'balk') { this.audio.sfx('snarl', { pos: at }); this.ui.toast('You turn and roar at it. It swerves away into the leaves.', 'good', 4000); }
      if (e.kind === 'maul') { this.audio.sfx('hit'); this.naval.shake = 1.1; Object.assign(pos, s.resolve(e.push, status)); this.ui.toast('It takes you across the shoulders from behind, and is gone before you can stand.', 'bad', 5500); if (this.ruinHurt(e.hit)) return true; }
    }
    s.wilds.pose(j, dt); return false;
  }

  /** What the captain knows of the door, and how much more they can take. */
  ruinNotes() {
    const run = this.cityRun, el = document.getElementById('city-status'); if (!run || !el) return;
    if (run.status === 'cleared' && this._cityDone) { const A = this.cityScene.ascent; el.innerHTML = `<div class="ruin-hp"><i style="width:${run.hp}%"></i></div>${A.taken ? 'There is nothing more to find here.' : !A.up ? 'Find a way up the pyramid.' : A.lock.solved ? 'The temple stands open.' : { bowls: 'Carved over the door: \u201cLet none be dark. Each fire quarrels with its neighbours.\u201d', moons: 'Carved over the door: \u201cShe grows as you read, from the thinnest to the full.\u201d', weights: 'Carved over the door: \u201cGive back the weight of the stone, no more and no less.\u201d', chimes: 'Carved over the door: \u201cThe deepest voice speaks first, and the shrillest last.\u201d' }[A.lock.kind]}`; return; }
    const known = doorNotes(this.world, run.city.id).map((g, i) => { const done = i < run.puzzle.input.length; return `<span class="${done ? 'cut' : ''}">${g ? `the ${g}` : 'unread'}</span>`; }).join(' \u2192 ');
    el.innerHTML = `<div class="ruin-hp"><i style="width:${run.hp}%"></i></div>${run.status === 'guardian' ? 'The door is open.' : `Your painted skins give the order: ${known}`}`;
  }

  finishCity(cleared) {
    this.mode = 'sail';
    this._guardianDuel = false;
    this.ui.clearModeHud();
    this.ui.prompt(null);
    if (this._nearest != null) { this.camera.lowerRadiusLimit = this._nearest; this._nearest = null; }
    this.cityScene?.dispose();
    this.cityScene = null; if (this.world) this.bindBathymetry();
    this.cityRun = null;
    this.playerChar?.root.setEnabled(false);
    this.audio.setMode('sail', 0.4);
    if (cleared) {
      const relic = rollWeaponDiscovery(this.world, { source: 'lost_city', guaranteed: true });
      if (relic) {
        this.world.player.weaponsFound = (this.world.player.weaponsFound || 0) + 1;
        this.ui.toast(`Among the altar offerings: ${relic.name} (${relic.rarity}).`, 'gold', 8000);
      }
      this.ui.toast('You emerge from the jungle richer than any governor.', 'gold', 7000);
    }
    this.autosave();
  }

  // ---------- Battle theatre ----------
  openTheatre() {
    const replay = this.lastReplay;
    if (!replay?.ok) { this.ui.toast('No battle has been recorded yet. Fight one first.', 'bad'); return; }
    this.ui.hideScreen();
    this.ui.hideDialogue();
    this.ui.clearModeHud();
    this.theatreTime = 0;
    this.theatreSpeed = 1;
    this.theatrePaused = false;
    this.mode = 'theatre';
    this.playerVisual?.root.setEnabled(false);
    this.setShipCrewAnimation(false);
    for (const vis of this.aiVisuals.values()) vis.root.setEnabled(false); this.consorts.setEnabled(false);
    this.theatreMeshes = [
      buildSimpleShip(this.scene, replay.playerClass || 'sloop', { nation: this.world.player.nation, key: 'theatreP' }),
      buildSimpleShip(this.scene, replay.enemyClass || 'sloop', { nation: 'Pirate', key: 'theatreE' }),
    ];
    this.ui.modeHud.classList.remove('hidden');
    this.ui.modeHud.innerHTML = `<div class="stealth-hud"><div id="theatre-title" style="font-family:Cinzel,Georgia,serif;font-size:20px;color:#e8c26a;margin-bottom:6px">Battle Theatre</div><div id="theatre-clock">0.0 / ${replay.duration.toFixed(1)}s</div><div id="theatre-event" style="font-size:12px;color:#c8d2d6;margin-top:6px"></div><div style="font-size:10px;color:#8b9aa2;margin-top:6px"><kbd>Space</kbd> pause · <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> speed · <kbd>Esc</kbd> leave</div></div>`;
    this.ui.setControls('Battle theatre — <kbd>Esc</kbd> leave');
    this.ui.setHudVisible(true);
    this.audio.setMode('combat', 0.5);
    this.audio.sfx('board');
  }

  updateTheatre(dt, paused) {
    const replay = this.lastReplay;
    if (!replay) { this.mode = 'sail'; return; }
    if (paused) return;
    if (this.input.consume('pause')) { this.exitTheatre(); return; }
    if (this.input.consume('fire')) this.theatrePaused = !this.theatrePaused;
    if (this.input.consume('shotRound')) this.theatreSpeed = 0.5;
    if (this.input.consume('shotChain')) this.theatreSpeed = 1;
    if (this.input.consume('shotGrape')) this.theatreSpeed = 2;
    if (!this.theatrePaused) {
      this.theatreTime += dt * this.theatreSpeed;
      if (this.theatreTime > replay.duration) this.theatreTime = 0;
    }
    const f = replay.at(this.theatreTime);
    if (f) {
      const place = (mesh, s, offset) => {
        if (!s) { mesh.root.setEnabled(false); return; }
        mesh.root.setEnabled(true);
        const y = this.ocean.sampleHeight(s.x, s.z);
        mesh.root.position.set(s.x, y - 0.4, s.z);
        mesh.root.rotation.set(0, s.heading, 0);
        mesh.root.scaling.setAll(1);
      };
      place(this.theatreMeshes[0], f.player);
      place(this.theatreMeshes[1], f.enemy);
      const mx = ((f.player?.x || 0) + (f.enemy?.x || 0)) / 2;
      const mz = ((f.player?.z || 0) + (f.enemy?.z || 0)) / 2;
      const cam = this.camera;
      cam.target = new Vector3(mx, 4, mz);
      cam.alpha = -1.1 + Math.sin(this.theatreTime * 0.15) * 0.35;
      cam.beta = 1.2;
      cam.radius = 105;
      this.ocean.follow({ x: mx, z: mz });
      this.ensureIslandVisuals();
      }
    const clock = document.getElementById('theatre-clock');
    if (clock) clock.textContent = `${this.theatreTime.toFixed(1)} / ${replay.duration.toFixed(1)}s${this.theatrePaused ? ' · paused' : ` · ${this.theatreSpeed}×`}`;
    const ev = replay.eventsNear(this.theatreTime, 1.2);
    const evEl = document.getElementById('theatre-event');
    if (evEl) evEl.textContent = ev.slice(-2).map((e) => e.text).join(' · ') || '';
  }

  exitTheatre() {
    for (const m of this.theatreMeshes || []) m.dispose();
    this.theatreMeshes = [];
    this.ui.clearModeHud();
    this.playerVisual?.root.setEnabled(true);
    this.setShipCrewAnimation(true);
    for (const vis of this.aiVisuals.values()) vis.root.setEnabled(true); this.consorts.setEnabled(true);
    this.mode = 'sail';
    this.ui.setControls(this.controlsHint());
    this.audio.setMode('sail', 0.4);
  }

  // ---------- Menus / panels ----------
  /** Out of the ruins or off the treasure beach, whatever is left undone there. */
  backAboard() {
    if (this.crossing) return; const run = this.cityRun;
    if (this.mode === 'treasure') this.cross(this.world.ship.name, 'You leave the spade in the sand.', () => this.finishTreasure(false));
    else if (this.mode === 'city' && run) { const won = run.status === 'cleared' && this._cityDone && !this._cityBack; this.cross(this.world.ship.name, 'The jungle closes behind you.', () => this.finishCity(won)); }
  }
  openPause() {
    if (this.mode === 'title') return; if (this.photoMode) { this.togglePhotoMode(); return; }
    this.ui.hideDialogue();
    this.audio.sfx('ui');
    this.ui.pauseMenu(this.world, ['treasure', 'city'].includes(this.mode));
  }
  openMap() {
    if (!this.world) return;
    this._rememberPanelReturn();
    this.ui.mapScreen(this.world);
    requestAnimationFrame(() => {
      const c = document.getElementById('worldmap');
      if (c) this.ui.drawWorldMap(c, this.world);
    });
  }
  openLog() {
    if (!this.world) return;
    this._rememberPanelReturn();
    this.ui.logbook(this.world, this.uiState.logTab || 'journal');
  }
  _rememberPanelReturn() {
    if (this.mode === 'title') this._panelReturn = 'title';
    else if (this.ui.currentPanel === 'pause') this._panelReturn = 'pause';
  }
  openCodex() {
    this._rememberPanelReturn();
    this.ui.codexScreen(this.uiState.codexTab || 'Sailing');
  }
  openSettings() {
    this._rememberPanelReturn();
    this.ui.settingsScreen(this.settings);
  }
  openControls() {
    this._rememberPanelReturn();
    this.ui.controlsScreen();
  }
  openSaveMenu() {
    this._rememberPanelReturn();
    const expectedMode = this.mode;
    const expectedPanel = this.ui.currentPanel;
    const request = this._saveMenuRequest = (this._saveMenuRequest || 0) + 1;
    this.saves.list().then((list) => {
      if (request !== this._saveMenuRequest) return;
      if (this.mode !== expectedMode || this.ui.currentPanel !== expectedPanel) return;
      this.ui.saveSlots(list, 'save');
    }).catch(() => {});
  }
  openLoadMenu() {
    this._rememberPanelReturn();
    const expectedMode = this.mode;
    const expectedPanel = this.ui.currentPanel;
    const request = this._saveMenuRequest = (this._saveMenuRequest || 0) + 1;
    this.saves.list().then((list) => {
      if (request !== this._saveMenuRequest) return;
      if (this.mode !== expectedMode || this.ui.currentPanel !== expectedPanel) return;
      this.ui.saveSlots(list, 'load');
    }).catch(() => {});
  }
  closePanel() {
    this._unhear?.(); this._unhear = null; if (this.input) this.input.padAsk = null; // whatever key or button was being waited for
    const back = this._panelReturn;
    this._panelReturn = null;
    this.ui.hideScreen();
    this.ui.hideDialogue();
    if (this.input) this.input.enabled = true;
    if (back === 'pause' && this.world && this.mode !== 'title') this.openPause();
    else if (this.mode === 'title') this.toTitle();
  }
  openRadial() {
    const w = this.world;
    const items = [
      { action: 'open-map', label: 'Chart' },
      { action: 'open-log', label: 'Log' },
      { action: 'open-save', label: 'Save' },
      { action: 'open-settings', label: 'Settings' },
      { action: 'retire-confirm', label: 'Retire' },
      { action: 'close-panel', label: 'Resume' },
      { action: 'fleet-screen', label: 'Fleet' },
      { action: 'trade-routes', label: 'Routes' },
      { action: 'photo', label: 'Photo mode' },
    ];
    this.ui.showScreen(`<div class="radial-wrap"><h2>Captain's Wheel</h2><div class="radial">${items.map((i) => `<button class="btn" data-action="${i.action}">${i.label}</button>`).join('')}</div></div>`, { id: 'radial', className: 'radial-screen', closeable: true });
  }

  // ---------- Save / load ----------
  async autosave() {
    if (!this.world) return;
    try { await this.saves.save(this._saveState(), { slot: autoSlot(this.world), name: 'Autosave' }); this._saveFailed = false; } catch (e) { console.warn('[autosave]', e); if (!this._saveFailed) { this._saveFailed = true; this.ui.toast('Your career could not be saved. The browser may be out of room, or told to keep nothing.', 'bad', 9000); } }
  }

  _saveState() {
    const state = this.world.serialize();
    state.mode = this.mode;
    state.scene = sceneOf(this);
    state.replay = this.lastReplay?.serialize?.() || null;
    if (momentOf(this) === 'duel' && this.duel) {
      state.duel = {
        snapshot: this.duel.serialize(),
        title: this.duelTitle || 'Duel',
        context: this.duelContext?.context || 'test',
        board: this.boardContext ? {
          enemy: JSON.parse(JSON.stringify(this.boardContext.enemy)),
          fight: this.boardContext.fight?.serialize(), crew0: this.boardContext.crew0,
        } : null,
      };
    }
    state.view = {
      x: this.body?.x ?? this.world.playerPos?.x, z: this.body?.z ?? this.world.playerPos?.z,
      heading: this.body?.heading ?? 0, atPort: this.world.flags.atPort, mode: ashore(this) ? 'port' : 'sail',
      firstPerson: this.portView === 'first', charPos: this.charPos ? { x: this.charPos.x, z: this.charPos.z } : null,
      cameraYaw: this.cameraYaw ?? null, weaponDrawn: this.portCombat?.drawn || 'none',
    };
    return state;
  }

  /** True at the second press on the same button: some things are worth asking twice. */
  sureOf(key, warning) {
    if (this._sureKey === key && performance.now() - this._sureKeyAt < 6000) { this._sureKey = null; return true; }
    this._sureKey = key; this._sureKeyAt = performance.now(); this.ui.toast(warning, 'bad', 5000); return false;
  }
  async deleteSlot(slot) {
    if (!this.sureOf(`delete:${slot}`, 'Press again to burn that log. It cannot be mended.')) return;
    await this.saves.remove(slot); this.ui.saveSlots(await this.saves.list(), this.ui.saveMode || 'load');
  }

  async saveToSlot(slot) {
    const mode = this.mode, moment = momentOf(this), row = (await this.saves.list()).find((r) => r.id === slot);
    if (row && row.career !== (this.world.flags.career || null) && !this.sureOf(`over:${slot}`, 'That is another captain\u2019s career. Press again to write over it.')) return;
    try { await this.saves.save(this._saveState(), { slot, name: `${this.world.player.name} — ${this.world.time.year}` }); } catch (e) { console.warn('[save]', e); this.ui.toast('Your career could not be saved. The browser may be out of room, or told to keep nothing.', 'bad', 9000); return; }
    this.ui.toast(warnOf(moment), warnOf(moment) === 'Game saved' ? 'good' : 'info', 5000);
    if (mode === 'title') return;
    this._panelReturn = null;
    this.ui.hideScreen();
  }

  async continueGame() {
    const list = await this.saves.list().catch(() => []);
    const slot = list[0]?.id || 'auto';
    await this.loadFromSlot(slot);
  }

  async loadFromSlot(slot) {
    const before = this.world;
    try {
      const data = await this.saves.load(slot);
      this._panelReturn = null;
      this.ui.showLoading(true, 'Raising the Caribbean…'); await new Promise((r) => setTimeout(r, 50));
      this.applyLoadedState(data);
      this.ui.hideScreen();
      await this.raiseShores(); await this.rehearseFight(); this.ui.showLoading(false);
      this.ui.toast('Game loaded', 'good'); resume(this, data.scene);
      this.audio.start().then(() => this.audio.setMode('sail', 0.4));
    } catch (err) {
      this.ui.showLoading(false);
      this.lastLoadError = err.stack || err.message;
      console.error('[load]', err);
      this.ui.toast('That save is damaged and cannot be opened. Your other saves are not touched.', 'bad', 9000);
      if (this.world !== before) { this.world = null; await this.toTitle(); } // it broke halfway: neither the old career nor the new one is whole, so begin again from the title
    }
  }

  applyLoadedState(data) {
    const world = World.deserialize(migrate(data));
    this.bindWorld(world);
    this._prepareScene();
    this.world = world;
    if (!world.ship) world.giveStartingShip('sloop');
    this.mode = 'sail';
    this.body = new ShipBody({ x: data.view?.x ?? world.playerPos?.x ?? 0, z: data.view?.z ?? world.playerPos?.z ?? 0, heading: data.view?.heading ?? 0, classId: world.ship.classId, ocean: this.ocean });
    this.ensurePlayerVisual();
    this.ui.setHudVisible(true);
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    if (data.view?.atPort && data.view?.mode === 'port') {
      const portId = data.view.atPort;
      this.placeShipAt(portId, 0.4);
      this._keepPortView = data.view?.firstPerson ? 'first' : 'third';
      this._restoreCharPos = data.view?.charPos || null;
      this.enterPort(portId);
      if (this._restoreCharPos) { this.charPos.x = this._restoreCharPos.x; this.charPos.z = this._restoreCharPos.z; this._restoreCharPos = null;
        // Towns get rebuilt between versions: step out of any wall now standing there.
        for (let i = 0; i < 4; i++) Object.assign(this.charPos, this.resolveWalkCollision(this.charPos)); }
      if (data.view?.cameraYaw != null) this.cameraYaw = data.view.cameraYaw;
      if (data.view?.weaponDrawn && data.view.weaponDrawn !== 'none') this.drawPortWeapon(data.view.weaponDrawn);
    } else {
      world.flags.atPort = null;
    }
    this.sky.setVisible(true);
    this.lessons.seen = {}; this.lessons.skipFor(world);
    this.prewarmDuel(); this.prewarmShips();
    this.lastReplay = data.replay ? BattleReplay.deserialize(data.replay) : null;
    if (data.mode === 'duel' && data.duel?.snapshot) this.restoreDuel(data.duel);
  }
  heirScreen() { const w = this.world; this.createDraft.name = heirName(w.player.name); this.ui.createScreen(ERAS, NATIONS_DATA, this.createDraft, `${w.player.name} is done with the sea. Somebody in the family is not.`); }

  restoreDuel(saved) {
    const w = this.world; let deckOf = null;
    if (saved.board) { // back on her deck, with both crews at it: she is the ship in the world, not the copy of her in the log
      const id = saved.board.enemy.id; deckOf = w.entities.find((e) => e.id === id); if (!deckOf) w.entities.push(deckOf = saved.board.enemy);
      this.boardContext = { enemy: deckOf, fight: DeckFight.from(saved.board.fight, w.rng), crew0: saved.board.crew0 ?? w.ship.crew };
      const vis = this.aiVisuals.get(id) || this.raiseShip(deckOf); ride(vis, SHIP_BY_ID.get(deckOf.shipClass) || { draft: 1 }, deckOf, 0, this.ocean, w.weather, 0);
    }
    const duel = DuelState.from(saved.snapshot, { rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy });
    const context = saved.context || 'duel';
    const onEnd = (result) => {
      if (context === 'boarding') this.finishBoarding(result);
      else this.mode = 'sail';
    };
    this.mode = 'sail';
    this.startDuelMode({ duel, context, title: saved.title || 'Duel', onEnd, deckOf });
    this.ui.toast('Duel restored from save.', 'info', 3000);
  }

  // ---------- UI action routing ----------
  onUIInput(name, value) {
    if (name === 'name') { this.createDraft.name = value; return; }
    const numeric = ['musicVolume', 'sfxVolume', 'ambientVolume'];
    if (numeric.includes(name)) {
      const v = Number(value);
      this.settings.set(name, v);
      this.audio.setVolumes({ music: this.settings.data.musicVolume, sfx: this.settings.data.sfxVolume, ambient: this.settings.data.ambientVolume });
      const label = document.getElementById(`${name}-val`);
      if (label) label.textContent = `${Math.round(v * 100)}%`;
      return;
    }
    if (name === 'difficulty') {
      this.settings.set('difficulty', value);
      if (this.world) { this.world.difficulty = value; this.world.difficultyData = DIFFICULTY[value]; }
      return;
    }
    if (name === 'locale') { this.settings.set('locale', value); setLocale(value); return; }
    if (name === 'colorblind') { this.settings.set(name, value); return; }
    if (name === 'reduceMotion' || name === 'showFps' || name === 'showTutorial' || name === 'invertY') {
      this.settings.set(name, value === 'on' ? true : value === 'off' ? false : value);
      return;
    }
    if (name === 'subtitles') { this.settings.set(name, value === 'on' || value === true); return; }
    if (name === 'screenReader') { this.settings.set(name, value === 'on' || value === true); setReader(this.ui); return; }
    if (name === 'quality') {
      this.settings.set(name, value);
      const level = value === 'auto' ? this.renderer.autoQuality() : value;
      this.renderer.setQuality(level);
      return;
    }
    if (name === 'sensitivity') { this.settings.set(name, Number(value)); this.input.sensitivity = Number(value); return; }
    this.settings.set(name, value);
  }

  onUIAction(action, value, btn) {
    this.audio.sfx('ui');
    const w = this.world;
    switch (action) {
      case 'new-game': this.ui.createScreen(ERAS, NATIONS, this.createDraft); break;
      case 'heir-sails': this.beginHeir(); break;
      case 'mod-add': pickMod(this); break;
      case 'mod-remove': dropMod(this, value); break;
      case 'watch': this.watchmen.answer(value); break;
      case 'continue': this.continueGame(); break;
      case 'to-title': if (this.mode === 'sail' || this.mode === 'port') this.autosave(); this.toTitle(); break;
      case 'open-settings': this.openSettings(); break;
      case 'open-controls': this.openControls(); break;
      case 'open-codex': this.openCodex(); break;
      case 'open-theatre': this.openTheatre(); break;
      case 'open-load': this.openLoadMenu(); break;
      case 'open-save': this.openSaveMenu(); break;
      case 'open-map': this.openMap(); break;
      case 'open-log': this.openLog(); break;
      case 'open-crowns': this.uiState.logTab = 'crowns'; this.openLog(); break;
      case 'practise': this.closePanel(); startPractice(this); break;
      case 'carry-envoy': { const res = carryEnvoy(w, w.ports[w.flags.atPort], value); this.ui.toast(res.ok ? res.text : res.reason, res.ok ? 'gold' : 'bad', 9000); if (res.ok) { this.audio.sfx('ding'); this.openGovernor(w.flags.atPort); } break; }
      case 'open-tavern': this.openTavern(w.flags.atPort); break;
      case 'open-shipwright': this.openShipyard(w.flags.atPort); break;
      case 'open-market': this.openMarket(w.flags.atPort); break;
      case 'open-governor': this.openGovernor(w.flags.atPort); break;
      case 'open-prison': this.openPrison(w.flags.atPort); break;
      case 'open-church': this.openChurch(w.flags.atPort); break;
      case 'close-panel': this.closePanel(); break;
      case 'resume': this.closePanel(); break;
      case 'back-aboard': this.closePanel(); this.backAboard(); break;
      case 'credits': this._rememberPanelReturn(); this.ui.creditsScreen(); break;
      case 'choose-create': {
        const [k, v] = String(value).split(':');
        this.createDraft[k] = v;
        if (k === 'specialty') this.ui.toast(v, 'info', 1500);
        if (this.mode === 'retire') this.ui.createScreen(ERAS, NATIONS_DATA, this.createDraft, this.ui.overlay.querySelector('.panel-head p')?.textContent || ''); else this.ui.createScreen(ERAS, NATIONS_DATA, this.createDraft);
        this.ui.overlay.querySelector(`[data-value="${k}:${v}"]`)?.focus(); // the page was drawn again: keep the keyboard's place
        break;
      }
      case 'start-career': this.startNewGame(this.createDraft); break;
      case 'start-heir': this.heirScreen(); break;
      case 'retire-confirm':
        this.ui.showScreen(`${this.ui.panelHeader('Retire?', 'Your fame is written down. The sea keeps the rest.')}
          <p class="flavor">${this.world.player.family && Object.values(this.world.player.family).filter((f) => f.rescued).length ? 'Your rescued family will be at the quay.' : 'No one will be at the quay.'} Retiring ends this captain's career and opens the hall of fame. You may continue as your heir.</p>
          <div class="actions"><button class="btn primary" data-action="retire">Retire now</button><button class="btn ghost" data-action="close-panel">Not yet</button></div>`, { id: 'retire-confirm', className: 'retire-screen', closeable: true });
        break;
      case 'retire': this.retire(); break;
      case 'ruin': answer(this, value); break;
      case 'market-tab': this.uiState.marketTab = value; this.openMarket(w.flags.atPort); break;
      case 'trade': {
        const [side, goodId, qtyRaw] = String(value).split(':');
        const qty = qtyRaw === 'max' ? 9999 : Number(qtyRaw);
        const res = trade(w, w.flags.atPort, goodId, qty, side);
        if (!res.ok) this.ui.toast(res.reason, 'bad', 2000);
        else { this.audio.sfx('coin'); this.ui.toast(`${side === 'buy' ? 'Bought' : 'Sold'} ${res.qty} × ${GOODS.find((g) => g.id === goodId)?.name} for ${fmt(res.gold)}g`, 'gold', 2500); }
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'warehouse': {
        const [mode, goodId, qty] = String(value).split(':');
        const res = mode === 'deposit' ? warehouseDeposit(w, w.flags.atPort, goodId, 9999) : warehouseWithdraw(w, w.flags.atPort, goodId, 9999);
        if (!res.ok) this.ui.toast(res.reason, 'bad'); else this.audio.sfx('coin');
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'invest-warehouse': {
        const res = investWarehouse(w, w.flags.atPort);
        this.ui.toast(res.ok ? `Warehouse built for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'hire-crew': {
        const res = hireCrew(w, Number(value), w.flags.atPort);
        this.ui.toast(res.ok ? `${res.hired} hands hired for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'hire-specialist': {
        const res = this.company.hire(w.flags.atPort, value);
        this.ui.toast(res.ok ? `${res.who.name} signs on as ${res.who.trade.toLowerCase()}.` : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'deposit': case 'withdraw': {
        const res = action === 'deposit' ? deposit(w, Number(value)) : withdraw(w, Number(value)); this.ui.toast(res.ok ? `${fmt(res.gold)} gold ${action === 'deposit' ? 'left with the house' : 'brought aboard'}.` : res.reason, res.ok ? 'gold' : 'bad');
        if (res.ok) this.audio.sfx('coin'); this.openTavern(w.flags.atPort); break;
      }
      case 'borrow': case 'repay': {
        const res = action === 'borrow' ? borrow(w, w.flags.atPort) : repay(w); this.ui.toast(res.ok ? (res.sum ? `${fmt(res.sum)} gold, counted twice. ${fmt(res.owed)} to pay.` : 'Paid in full, and the paper burnt.') : res.reason, res.ok ? 'gold' : 'bad');
        if (res.ok) this.audio.sfx('coin'); this.openTavern(w.flags.atPort); break;
      }
      case 'victual': {
        const res = victual(w, w.flags.atPort, Number(value) || 90), market = this.ui.currentPanel === 'market';
        this.ui.toast(res.ok ? `${res.tons} tons of provisions struck below.` : res.reason, res.ok ? 'good' : 'bad'); if (res.ok) this.audio.sfx('coin');
        market ? this.openMarket(w.flags.atPort) : this.openTavern(w.flags.atPort); break;
      }
      case 'share-plunder': {
        const res = sharePlunder(w);
        this.ui.toast(res.ok ? `Shares paid: ${fmt(res.due)} gold. The crew cheers you to the rafters.` : res.reason, res.ok ? 'gold' : 'bad', 4500);
        if (res.ok) this.audio.sfx('coin');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'buy-round': {
        const res = buyRound(w);
        this.ui.toast(res.ok ? 'The crew drinks your health.' : res.reason, res.ok ? 'good' : 'bad');
        this.openTavern(w.flags.atPort);
        break;
      }
      case 'lay-up-ask': this.ui.layUpPanel(w, w.ports[w.flags.atPort]); break;
      case 'ask-fragment': this.closePanel(); this.askFragment(value); break;
      case 'buy-chart': {
        const res = buyChart(w, w.flags.atPort); this.ui.toast(res.ok ? `${res.treasure.name}: ${hoardDirections(res.treasure).text}. The chart is in your log.` : res.reason, res.ok ? 'gold' : 'bad', 7000);
        if (res.ok) this.audio.sfx('coin'); this.openTavern(w.flags.atPort); break;
      }
      case 'hear-tale': this.ui.hideScreen(); this.tellTale(w.ports[w.flags.atPort], 'The landlord'); break;
      case 'open-tavern-back': this.openTavern(w.flags.atPort); break;
      case 'lay-up': {
        this.ui.hushed = true; let r; try { r = layUp(w, value); } finally { this.ui.hushed = false; } if (!r.ok) { this.ui.toast(r.reason, 'bad'); break; }
        w.time.hour = 8; this.ui.newsPanel(w, w.ports[w.flags.atPort], r); this.audio.sfx('coin'); this.autosave(); break;
      }
      case 'rest-tavern': {
        this.restAtTavern();
        break;
      }
      case 'accept-quest': {
        const res = acceptQuest(w, value);
        this.ui.toast(res.ok ? `Accepted: ${res.quest.title}` : res.reason, res.ok ? 'good' : 'bad');
        this.ui.hideScreen();
        break;
      }
      case 'recruit-legend': {
        const [who, as] = String(value).split(':'), r = signOn(w, who, as); if (!r.ok) { this.ui.toast(r.reason, 'bad'); break; }
        this.audio.sfx('discover'); this.ui.toast(as === 'consort' ? `${r.legend.name} will sail in company with you.` : `${r.legend.name} joins your crew.`, 'gold', 6000); this.openTavern(w.flags.atPort);
        break;
      }
      case 'repair-ship': {
        const res = repairShip(w);
        this.ui.toast(res.ok ? `Refitted for ${res.cost} gold.` : res.reason, res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'fit-upgrade': {
        const res = fitUpgrade(w, value);
        this.ui.toast(res.ok ? `${res.item.name} fitted.` : res.reason, res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'buy-ship': {
        const res = buyShip(w, value, w.flags.atPort);
        this.ui.toast(res.ok ? `${res.ship.name} bought for ${res.price} gold.` : res.reason, res.ok ? 'good' : 'bad');
        if (res.ok) this.ensurePlayerVisual();
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'buy-item': {
        const res = buyItem(w, w.flags.atPort, value);
        this.ui.toast(res.ok ? `${res.item.name} bought for ${res.item.price} gold.` : res.reason, res.ok ? 'gold' : 'bad', 3000);
        if (res.ok) this.audio.sfx('coin');
        this.openMarket(w.flags.atPort);
        break;
      }
      case 'buy-weapon': {
        const res = buyWeapon(w, w.flags.atPort, value);
        this.ui.toast(res.ok ? `${res.item.name} purchased${res.equipped ? ' and equipped' : ''} for ${res.price} gold.` : res.reason, res.ok ? 'gold' : 'bad', 5000);
        if (res.ok) { this.audio.sfx('treasure'); this.refreshPlayerGear(); }
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'switch-flagship': {
        const res = switchFlagship(w, Number(value));
        if (res.ok) { this.ensurePlayerVisual(); this.ui.toast(`Your flag goes up in ${w.ship.name}, and your people go with it.`, 'good'); } else this.ui.toast(res.reason || 'No such ship', 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'sell-prize': {
        const res = sellPrize(w, Number(value));
        this.ui.toast(res.ok ? `Sold for ${res.value} gold.` : res.reason || 'No such prize', res.ok ? 'good' : 'bad');
        this.openShipyard(w.flags.atPort);
        break;
      }
      case 'request-letter': {
        const port = w.ports[w.flags.atPort];
        const res = requestLetter(w, factorAt(w, port) || port.owner); this.ui.toast(res.ok ? res.text : res.reason, res.ok ? 'gold' : 'bad', 7000);
        if (res.ok) { this.audio.sfx('ding'); this.openGovernor(w.flags.atPort); }
        break;
      }
      case 'buy-pardon': {
        const port = w.ports[w.flags.atPort];
        const cost = Math.max(300, Math.round(-w.reputation(port.owner) * 40));
        if (w.player.gold < cost) { this.ui.toast('Not enough gold.', 'bad'); break; }
        w.player.gold -= cost;
        w.addReputation(port.owner, 45); pardon(w, port.owner);
        this.ui.toast(`${port.owner} forgives you. For a price.`, 'good');
        this.openGovernor(w.flags.atPort);
        break;
      }
      case 'call-daughter': { const at = w.flags.atPort; this.cross('The Governor\u2019s Ball', w.ports[at]?.name, () => this.startDance(at)); break; }
      case 'council-raid': {
        const res = petition(w, w.ports[w.flags.atPort], value);
        this.ui.toast(res.ok ? res.text : res.reason, res.ok ? 'good' : 'bad', 7000); if (res.ok) { this.audio.sfx('ding'); this.openGovernor(w.flags.atPort); }
        break;
      }
      case 'fate': {
        const [id, fate] = String(value).split(':'), res = decideFate(w, id, fate); this.ui.toast(res.ok ? res.text : res.reason, res.ok ? 'gold' : 'bad', 8000);
        if (this.mode === 'port' && this.ui.currentPanel === 'governor') this.openGovernor(w.flags.atPort); else this.closePanel();
        this.autosave?.(); break;
      }
      case 'warn-port': { const res = warn(w, w.flags.atPort); this.ui.toast(res.ok ? res.text : res.reason, res.ok ? 'gold' : 'bad', 9000); if (res.ok) this.openGovernor(w.flags.atPort); break; }
      case 'visit-captive': this.openMercy(value); break;
      case 'church-bless': {
        const cost = Math.max(20, Math.round(w.player.gold * 0.02));
        if (w.player.gold >= cost) { w.player.gold -= cost; adjustMorale(w, 8, 'The priest blesses the voyage.'); this.ui.toast('The crew takes heart.', 'good'); }
        this.closePanel();
        break;
      }
      case 'church-gossip': { const talk = this.getGossip(w.ports[value]), n = (this._gossipAt ||= {})[value] = ((this._gossipAt[value] ?? -1) + 1) % talk.length; this.ui.toast(talk[n], 'info', 7000); break; }
      case 'start-stealth': this.cross(w.ports[value]?.name, 'You wait for dark.', () => { if (this.mode === 'port') this.leavePort(); this.startStealth(value); }); break;
      case 'bribe-jailer': {
        const fee = Math.round(500 * (1 - (w.modifiers.bribe || 0))), freed = (w.flags.debtors ||= {});
        const wanted = jailbreak.wanted(w, w.flags.atPort); // the man you were sent for is always for sale
        if (freed[w.flags.atPort] === w.time.year && !wanted) { this.ui.toast('He has let one go this year already. Any more and somebody will count.', 'bad'); break; }
        if (w.player.gold < fee) { this.ui.toast('Not enough gold.', 'bad'); break; }
        w.player.gold -= fee;
        freed[w.flags.atPort] = w.time.year; w.awardFame(Object.keys(freed).length <= 6 ? 1 : 0, 'Freed a debtor');
        this.ui.toast('A cell door opens. A debtor slips into the night.', 'good'); if (wanted) notifyQuest(w, 'prisonerFreed', { portId: w.flags.atPort });
        this.closePanel();
        break;
      }
      case 'kin': this.kinDo(value); break;
      case 'company': this.company.act(value); break;
      case 'customs': this.answerCustoms(value); break;
      case 'kin-say': if (this._home) this.ui.reunionPanel(w, this._home.id, this._home.road, Number(value)); break;
      case 'dance-choice': { const r = this.dance?.chooseOption(Number(value)); if (r) { this.audio.sfx(r.tone === 'chilled' ? 'miss' : 'dance'); this._danceAnswered = false; this.danceInterlude(r.reply); } break; }
      case 'dance-next': case 'dance-continue': if (!this.dance) break; this._danceAnswered = true; if (this.dance.rivalWaits) this.danceInterlude(); else this.danceOn(); break;
      case 'dance-gift': if (this.dance) this.ui.danceGifts(this.dance, this.presents().map((id) => ({ id, name: ITEM_BY_ID.get(id).name, n: w.player.items[id] }))); break;
      case 'dance-back': this.danceInterlude(); break;
      case 'dance-give': {
        if (!this.dance || !this.presents().includes(value)) break; const res = this.dance.giveGift(value.replace('gift_', '')); if (!res.ok) { this.ui.toast(res.reason, 'bad'); break; }
        if (--w.player.items[value] <= 0) delete w.player.items[value]; this.audio.sfx(res.liked ? 'discover' : 'dance');
        this.danceInterlude(res.liked ? `She opens it, and for a moment she is not anybody\u2019s daughter. \u201CHow did you know?\u201D` : 'She thanks you very nicely and gives it to a footman to hold.'); break;
      }
      case 'dance-rival': { const r = this.dance?.answerRival(value); if (!r) break; this.audio.sfx(r.won === false ? 'miss' : 'dance'); if (this.dance.phase === 'done') { this.ui.hideScreen(); this.ui.toast(r.text, 'info', 7000); } else this.danceInterlude(r.text); break; }
      case 'dance-end': {
        this.ui.hideDialogue();
        this.ui.hideScreen();
        const rel = this._danceEndChoice?.rel;
        if (rel && rel.affection >= marryThreshold(w) && !w.player.marriedTo && !rel.married) this.propose();
        break;
      }
      case 'marry': {
        const res = marry(w, value);
        if (!res.ok || !this.dance) { this.ui.toast(res.ok ? `You marry ${res.name}.` : res.reason, res.ok ? 'gold' : 'bad', 8000); this.closePanel(); } else this.wedding(res);
        break;
      }
      case 'come-home': {
        const kind = comeHome(w, value); if (!kind) break; const text = this.confide(kind), wife = DAUGHTER_BY_ID.get(value)?.name; w.time.hour = 8; w.ship.morale = Math.min(100, (w.ship.morale || 0) + 4); this.audio.sfx('discover');
        this.ui.showScreen(`${this.ui.panelHeader('An evening at home', wife)}
          <p class="flavor">Supper, a clean shirt, and nobody asking you for orders until morning.</p>
          <p class="gossip">${text || '\u201CNothing at all, for once. Father has been playing cards.\u201D'}</p>
          ${this.ui.actions([{ action: 'close-panel', label: 'Back to the ship' }])}`, { id: 'home', className: 'mercy-screen', closeable: true }); this.autosave();
        break;
      }
      case 'learn-skill': {
        const res = learnSkill(w.player, value);
        if (res.ok && res.node.effect?.fame) w.awardFame(res.node.effect.fame, res.node.name);
        this.ui.toast(res.ok ? `Learned ${res.node.name}.` : res.reason, res.ok ? 'good' : 'bad');
        this.openLog();
        break;
      }
      case 'equip-item': {
        const res = equipWeapon(w, value);
        if (res.ok) {
          if (res.key) w.player.equipped[res.key] = value;
          this.refreshPlayerGear();
          this.ui.toast(`${res.item.name} equipped.`, 'good');
        } else this.ui.toast(res.reason || 'Cannot equip that.', 'bad');
        if (this.ui.currentPanel === 'shipyard') this.openShipyard(w.flags.atPort);
        else this.openLog();
        break;
      }
      case 'dismiss-quartermaster': this.lessons.dismiss(); this.closePanel(); break;
      case 'log-tab': this.uiState.logTab = value; this.openLog(); break;
      case 'codex-tab': this.uiState.codexTab = value; this.ui.codexScreen(value); break;
      case 'save-slot': this.saveToSlot(value); break;
      case 'save-new': this.saveToSlot(newSlot()); break;
      case 'delete-slot': this.deleteSlot(value); break;
      case 'load-slot': this.loadFromSlot(value); break;
      case 'save-menu': this.openSaveMenu(); break;
      case 'close-settings': this.settings.applyAccessibility(); this.closePanel(); break;
      case 'fleet-screen': this.openFleet(); break;
      case 'trade-routes': this.openRoutes(); break;
      case 'run-good': this._run.good = value; this.openRun(); break;
      case 'run-men': this._run.men = Number(value); this.openRun(); break;
      case 'run-go': { const o = runOffers(w, this._runPort).find((x) => x.id === this._run.good); if (o?.tons) { const port = this._runPort, run = { good: o.id, tons: o.tons, men: this._run.men }; this.cross(w.ports[port].name, 'You wait for the moon to go in.', () => this.startStealth(port, run)); } break; }
      case 'open-run': this.openRun(w.flags.atPort); break;
      case 'route-create': {
        const [from, to, goodId] = String(value).split('>');
        const res = createTradeRoute(w, { from, to, goodId, shipClass: 'fluyt', captain: `Captain ${['Hale', 'Voss', 'Mercer'][Math.floor(Math.random() * 3)]}` });
        this.ui.toast(res.ok ? `${GOOD_BY_ID.get(goodId).name} will go from ${w.ports[from].name} to ${w.ports[to].name} while you are at sea.` : res.reason, res.ok ? 'good' : 'bad');
        this.openRoutes();
        break;
      }
      case 'reset-bindings': {
        this.settings.data.bindings = structuredClone(DEFAULT_BINDINGS);
        this.settings.save();
        this.input.load({ bindings: this.settings.data.bindings }); this.keyCaps.refresh(); if (this.ui.currentPanel === 'controls') this.ui.controlsScreen();
        this.ui.toast('Bindings reset.', 'good');
        break;
      }
      case 'reset-pads': this.settings.set('pads', {}); this.input.load({ pads: {} }); this.keyCaps.refresh(); this.ui.controlsScreen(); this.ui.toast('Gamepad buttons reset.', 'good'); break;
      case 'bind-pad': {
        if (!this.input.usingPad) { this.ui.toast('Pick up the gamepad to choose a button on it.', 'info', 3000); break; }
        const [place, order] = value.split(':'); this.ui.controlsScreen(value);
        this.input.padAsk = (button) => { this.input.setPad(place, order, button); this.settings.set('pads', structuredClone(this.input.pads)); this.keyCaps.refresh(); if (this.ui.currentPanel === 'controls') this.ui.controlsScreen(); };
        break;
      }
      case 'another-name': this.createDraft.name = townName(this.createDraft.nation || 'England', false, Math.floor(Math.random() * 997)).slice(0, 24); { const box = this.ui.overlay.querySelector('[data-input="name"]'); if (box) box.value = this.createDraft.name; } break;
      case 'fullscreen': fillScreen(); break;
      case 'bind-key':
        this._unhear?.(); this.ui.controlsScreen(value);
        this._unhear = listenForKey((code) => {
          this._unhear = null; const lost = code ? this.input.setBinding(value, code).filter((a) => !this.input.bindings[a].length) : [];
          if (code) { this.settings.data.bindings = structuredClone(this.input.bindings); this.settings.save(); this.keyCaps.refresh(); } if (this.ui.currentPanel === 'controls') this.ui.controlsScreen();
          if (lost.length) this.ui.toast(`No key left for: ${lost.map(nameOf).join(', ')}.`, 'bad', 6000);
        });
        break;
      case 'photo': this._panelReturn = null; this.closePanel(); if (!this.photoMode) this.togglePhotoMode(); break;
      case 'dialogue-choice': this.handleDialogueChoice(Number(value)); break;
      default: break;
    }
  }

  openFleet() { this.company.openFleet(); }

  openRoutes() {
    const w = this.world;
    const routes = (w.tradeRoutes || []).map((r) => `<div class="list-row"><div><strong>${r.captain}</strong><span>${w.ports[r.from]?.name} → ${w.ports[r.to]?.name} · ${GOOD_BY_ID.get(r.goodId)?.name || r.goodId} · ${r.runs} runs · ${fmt(r.profit)}g profit${r.note ? ` · ${r.note}` : ''}</span></div><span class="badge">${r.active ? 'active' : 'idle'}</span></div>`).join('') || '<p class="muted">No ships of yours are trading yet.</p>';
    const options = knownRoutes(w), price = Math.round(SHIP_BY_ID.get('fluyt').price * 0.8);
    this.ui.showScreen(`${this.ui.panelHeader('Trade Routes', 'Your captains carry cargo while you are at sea.')}
      ${routes}
      <h3>Establish a route</h3>
      <p class="muted">Out of your own book of prices. A ship and her captain cost ${fmt(price)} gold; wages come off the profit, and one run in twenty meets somebody like you.</p>
      ${options.map((o) => `<div class="list-row"><div><strong>${o.good.name}: ${w.ports[o.from].name} \u2192 ${w.ports[o.to].name}</strong><span>About ${fmt(o.run)} gold a run, by the prices last heard</span></div><button class="btn small" data-action="route-create" data-value="${o.from}>${o.to}>${o.good.id}" ${w.player.gold < price ? 'disabled' : ''}>Send a ship</button></div>`).join('') || '<p class="muted">Look into a few markets first. Nobody sends a ship on a guess.</p>'}
      <div class="actions"><button class="btn ghost" data-action="close-panel">Close</button></div>`, { id: 'routes', className: 'routes-screen', closeable: true });
  }

  restAtTavern() {
    const w = this.world;
    const cost = 40;
    if (w.player.gold < cost) { this.ui.toast('Not enough gold for a bed.', 'bad'); return; }
    w.player.gold -= cost;
    const hours = (24 - w.time.hour + 6) % 24 || 24;
    w.advanceClock(hours / 24 * TIME.secondsPerDay);
    w.player.gold += 0;
    this.ui.toast(`You sleep until dawn. The date is ${dateParts(w).day} ${dateParts(w).month}.`, 'info', 4000);
    this.autosave();
    this.ui.hideScreen();
  }

  /** He comes aft to your own cabin, and you have a good look at him. */
  openCustoms(port, stop, said = null) {
    const list = stop.goods.map((g) => `${g.qty} tons of ${g.name.toLowerCase()}`).join(' and ');
    this._customs = { ...this._customs, port, stop }; this._guest = { ...stop.kind, kin: 'officer' };
    this.ui.customsPanel(port, { note: said || stop.look, says: said ? null : `In the name of ${{ England: 'the King', France: 'His Most Christian Majesty', Spain: 'His Catholic Majesty', Netherlands: 'the States General' }[port.owner] || port.owner}, Captain. My clerk believes you carry ${list}, which are forbidden here. My clerk is seldom wrong, and never popular.`, choices: [
      ['declare', `Declare it and pay the duty (${stop.duty} gold)`], ['small', `Leave a small sum under the inkstand (${stop.small} gold)`], ['handsome', `Offer him something handsome (${stop.handsome} gold)`], ['papers', 'Send for the other set of papers'], ['refuse', 'Refuse the boarding and put to sea']] });
  }
  answerCustoms(value) {
    const at = this._customs; if (!at) return; const { port, stop } = at;
    if (value === 'papers') { at.asking = -1; at.wrong = 0; this.ui.customsPanel(port, { note: 'Your mate brings the other set. You have as long as it takes the officer to find his spectacles.', says: stop.papers.text, choices: [['next', 'Fold them up, and hand them over']] }); return; }
    if (at.asking != null) {
      if (at.asking >= 0 && Number(value) !== stop.papers.ask[at.asking].right) at.wrong++;
      const q = stop.papers.ask[++at.asking]; if (q) { this.ui.customsPanel(port, { note: 'He holds the papers where you cannot see them.', says: q.text, choices: q.options.map((t, i) => [i, t]) }); return; }
    }
    const res = customsChoice(this.world, port, stop, at.asking != null ? 'papers' : value, at.wrong); if (res.again) { this.openCustoms(port, stop, res.text); return; }
    this._customs = null; this.ui.hideScreen(); this.leaveRoom(); this.ui.toast(res.text, res.ok ? 'good' : 'bad', 8000); this.audio.sfx(res.ok ? 'coin' : 'hit');
    if (res.leave) this.cross(this.world.ship.name, 'Back aboard.', () => this.leavePort());
  }

  tellTale(port, speaker) {
    const tale = hearTale(this.world, port); if (!tale) { this._tale = null; this.ui.hideDialogue(); return; }
    this._tale = { port, speaker, told: true }; this.converse.tell(tale.text);
    this.ui.dialogue({ speaker: `${speaker} \u00b7 ${tale.title}`, text: tale.text, choices: [{ text: tale.fresh ? 'I will tell that one aboard.' : 'It gets better every time.' }] });
    if (tale.fresh) this.ui.toast(tale.fame ? `${tale.count} tales gathered. People begin to tell yours. Fame +${tale.fame}.` : 'A story for the night watch. The crew will like it.', tale.fame ? 'gold' : 'good', 4200);
  }

  handleDialogueChoice(idx) {
    if (this._choose) { const f = this._choose; this._choose = null; this.ui.hideDialogue(); f(idx); return; }
    if (this._deal) { const { kind, port, half } = this._deal; this._deal = null; this.ui.hideDialogue(); if (idx === 0 || (idx === 1 && half)) this.useShore(kind, port, idx ? 0.5 : 1); return; }
    if (this._tale) {
      const { port, speaker, told } = this._tale; this._tale = null;
      if (!told && idx === 0) this.tellTale(port, speaker); else this.ui.hideDialogue();
      return;
    }
    if (this._introChoices) {
      this._introChoices = false;
      const w = this.world;
      w.player.story.introSeen = true;
      this.ui.hideDialogue();
      this.world.log('The Montalban debt is sworn.', 'story'); this.swear(idx);
      this.lessons.offer();
      return;
    }
    if (this._portIntro) { this._portIntro = false; this.ui.hideDialogue(); return; }
    this.ui.hideDialogue();
  }

  // ---------- Failure / retirement / dynasty ----------
  onMutiny() { this.company.rising(); }
  /** The ringleader, by lantern light, with as much of the ship behind them as you have left them. */
  mutinyDuel(rising, done) {
    const w = this.world, duel = new DuelState({ player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina }, modifiers: w.modifiers, loadout: effectiveLoadout(w.player, w.modifiers), enemy: { skill: rising.foe, name: rising.lead.name }, rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy });
    this.leaveRoom(); this.startDuelMode({ duel, context: 'mutiny', title: 'The Ringleader', onEnd: (r) => { this.mode = 'sail'; done(r.outcome === 'win'); } });
  }

  retire() {
    const summary = retirementSummary(this.world);
    this.mode = 'retire';
    this.ui.retirementScreen(summary, this.world);
    this.audio.setMode('retire', 0.5);
    this.world.player.retired = true;
    this.world.player.retirement = summary;
  }

  beginHeir() {
    const w = this.world;
    const specialty = this.createDraft.specialty, typed = String(this.createDraft.name || '').trim();
    createHeir(w, { name: this.mode === 'retire' && typed && typed !== w.player.name ? typed : heirName(w.player.name), specialty, nation: w.player.nation });
    w.giveStartingShip('sloop');
    this._prepareScene();
    this.prewarmDuel(); this.prewarmShips();
    this.ui.hideScreen();
    this.mode = 'sail';
    this.placeShipAt(w.homePort || Object.values(w.ports).find((p) => p.isPort).id);
    this.ui.banner(`Generation ${w.dynasty.generation} — ${w.player.name}`);
    this.ui.toast('Your heir takes the family name to sea. The old fame still opens doors.', 'gold', 8000);
    this.audio.setMode('sail', 0.4);
    this.autosave();
  }

  togglePhotoMode() {
    this.photoMode = !this.photoMode;
    document.body.classList.toggle('photo', this.photoMode); if (!this.photoMode && this.mode === 'sail') this.camera.upperBetaLimit = 1.52;
    this.ui.toast(this.photoMode ? `${this.input.usingPad ? `Photo mode. The right stick looks round, and under water. ${this.keyCaps.say('F2')} brings everything back.` : this.input.usingTouch ? 'Photo mode. Drag to look round, and under water. The cross brings everything back.' : `Photo mode. Drag to look round, and under water. ${label(this.input.bindings.photo?.[0]) || 'Esc'} or Esc brings everything back.`}` : 'Photo mode off.', 'info', 2500);
  }

  skipHours(n) {
    const w = this.world;
    for (let i = 0; i < n; i++) w.advanceClock(TIME.secondsPerDay / 24);
    this.ui.toast('An hour passes.', 'info', 1200);
  }

  /** A villain found at home is pointed out, or he is one sail among ten. */
  quarry() {
    if (this.mode !== 'sail' || this.uiPaused || this.photoMode || this.crossing) return null;
    const e = this.world.entities.find((x) => x.alive && x.lair); return e ? { x: e.x, y: 14, z: e.z, label: e.name } : null;
  }
  /** Nothing is taught to a script, in a photograph, or to a captain who has switched it off. */
  get taught() { return this.settings.data.showTutorial !== false && this._tutorialStep <= 5 && !this.photoMode && !this.crossing; }
  _tutorialHtml() {
    const on = this.taught, goal = (on ? this.lessons.goal() : null) || this.quarry(), at = goal && (this.mode === 'port' ? { x: this.portOrigin.x + this.charPos.x, z: this.portOrigin.z + this.charPos.z } : this.body);
    (this.waymark ||= new Waymark(this.ui.hud)).update(goal, at, this.scene, this.camera); return on ? this.lessons.html() : null;
  }
  /** A new career opens off the harbour with bare yards, her head half towards it and the wind on her quarter. */
  layOff(portId) {
    const p = portPosition(this.world.ports[portId]), b = this.body; b.x = p.x + 60; for (let i = 0; i < 60 && this.portInReach(b.x, b.z)?.id === portId; i++) b.z += 15; if (!this.portInReach(b.x, b.z + 170)) b.z += 170; else for (let i = 0; i < 20 && this.portInReach(b.x, b.z)?.id !== portId; i++) b.z -= 10; // never within reach of somebody else's harbour
    b.heading = Math.PI - 0.75; b.speed = 0; b.sailState = 0; const w = this.world.weather; w.windDir = Math.PI * 0.2; w.windSpeed = 13;
    this.world.playerPos = { x: b.x, z: b.z }; this.world.playerHeading = b.heading;
  }
  /** What was sworn on the first day is worth something. */
  swear(i) {
    const w = this.world; w.player.story.vow = ['family', 'revenge', 'gold'][i] || 'family';
    if (i === 1) { w.player.skillPoints++; this.ui.toast('Your sword hand steadies. One skill point, in your log.', 'gold', 6000); }
    else if (i === 2) { w.player.gold += 250; this.ui.toast('You sell your father\u2019s ring. 250 gold.', 'gold', 6000); }
    else { w.ship.morale = Math.min(100, w.ship.morale + 12); this.ui.toast('The crew heard you. They have families too. Morale +12.', 'gold', 6000); }
  }
  /** The quartermaster has kept something back: a chart to the hoard nearest the ship. */
  keepsake() {
    const w = this.world, far = (t) => { const p = treasureWorldPos(t); return Math.hypot(p.x - this.body.x, p.z - this.body.z); };
    return unfoundTreasures(w).sort((a, b) => far(a) - far(b)).find((t) => giveChart(w, t.id)) || null;
  }

  // ---------- Debug / QA API ----------
  exposeDebugAPI() {
    const game = this;
    window.__GAME__ = {
      game,
      get world() { return game.world; },
      get mode() { return game.mode; },
      state() {
        const w = game.world;
        if (!w) return { mode: game.mode };
        return {
          mode: game.mode, year: w.time.year, day: w.time.day, hour: w.time.hour,
          gold: w.player.gold, fame: w.player.fame, age: w.player.age,
          port: w.flags.atPort, ship: w.ship?.name, hull: w.ship?.hull,
          crew: w.ship?.crew, morale: w.ship?.morale, food: w.ship?.food,
          pos: w.playerPos, entities: w.entities.length, quests: w.quests.active.length,
          availableQuests: w.quests.available.length, familyRescued: Object.values(w.player.family).filter((f) => f.rescued).length,
          shipsSunk: w.player.stats.shipsSunk, portsTaken: w.player.stats.portsTaken,
          fps: Math.round(game._fps), backend: game.renderer?.backend,
        };
      },
      async newGame(opts = {}) { await game.startNewGame(opts); return window.__GAME__.state(); },
      async step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) game.update(dt); return window.__GAME__.state(); },
      async sailTo(portId) { game.debugSailTo(portId); return window.__GAME__.state(); },
      async dock() { const p = game.dockCandidate || game.world.ports[game.currentPortId]; if (p) game.enterPort(p.id); return window.__GAME__.state(); },
      async leavePort() { game.leavePort(); return window.__GAME__.state(); },
      async openMarket() { game.openMarket(game.world.flags.atPort); return true; },
      async openTavern() { game.openTavern(game.world.flags.atPort); return true; },
      async openShipyard() { game.openShipyard(game.world.flags.atPort); return true; },
      async openGovernor() { game.openGovernor(game.world.flags.atPort); return true; },
      async trade(goodId, qty, side) { return trade(game.world, game.world.flags.atPort, goodId, qty, side); },
      async startDuel(opts = {}) {
        const w = game.world;
        const duel = new DuelState({ player: { skill: opts.playerSkill ?? 8 }, enemy: { skill: opts.enemySkill ?? 4, name: opts.enemyName ?? 'Test Captain', hp: opts.enemyHp ?? 60 }, rng: w.rng.next.bind(w.rng), difficulty: 1 });
        game.startDuelMode({ duel, context: 'test', title: 'Test Duel', onEnd: (r) => { game.debugDuelResult = r; game.mode = 'sail'; } });
        return true;
      },
      async duelAction(kind, stance) { game.duelAction(kind, stance); return game.duel ? { hp: game.duel.player.hp, ehp: game.duel.enemy.hp } : null; },
      async winDuel() { game.debugFinishDuel(); return true; },
      async startDance(portId) { game.startDance(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async danceHit(dir) { game.danceHit(dir); return game.dance?.grace; },
      async finishDance() { if (game.dance) game.finishDance(); return true; },
      async startStealth(portId) { game.startStealth(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async startLand(portId) { game.startLandBattle(portId || game.world.flags.atPort || 'tortuga'); return true; },
      async startTreasure(id) { game.startTreasure(id); return true; },
      async startCity(id) { game.startCity(id); return true; },
      async spawnEnemy(kind = 'pirate') { const e = spawnEncounter(game.world, { kind, nation: kind === 'pirate' ? 'Pirate' : 'Spain', distance: 150 }); return e?.id; },
      async fire() { if (game.combatTarget) { const e = game.world.entities.find((x) => x.id === game.combatTarget); if (e) game.fireBroadside(e); } return true; },
      async ageYears(n = 5) { const w = game.world; for (let i = 0; i < n * 45; i++) w.advanceClock(TIME.secondsPerDay); game._lastAgingDay = 0; w.checkAging(); return window.__GAME__.state(); },
      async retire() { game.retire(); return true; },
      async heir() { game.beginHeir(); return window.__GAME__.state(); },
      async loadRaw(slot) { const d = await game.saves.load(slot); return { mode: d.mode, hasDuel: !!d.duel, snapshot: d.duel?.snapshot ? Object.keys(d.duel.snapshot) : null, context: d.duel?.context }; },
      async lastLoadError() { return game.lastLoadError || null; },
      async save(slot = 'qa') { await game.saves.save(game._saveState(), { slot, name: 'QA Save' }); return true; },
      async load(slot = 'qa') { await game.loadFromSlot(slot); return window.__GAME__.state(); },
      async click(action, value) { game.onUIAction(action, value); return true; },
      async theatre() { game.openTheatre(); return { mode: game.mode, frames: game.lastReplay?.frames.length, duration: game.lastReplay?.duration }; },
      async exitTheatre() { game.exitTheatre(); return game.mode; },
      async press(action) { game.input.pressedSet.add(action); return true; },
      async frameStats() { return game.frameStats(); },
      async resetFrameStats() { game.resetFrameStats(); return true; },
      async enterTimings() { return { ...(game.enterTimings || {}), boardingMs: game.boardingMs }; },
      async giInfo() { return { probe: !!game.portGI?.probe, materials: game.portGI?.materials || 0, godRays: !!game.godRays, engine: game.renderer.engine.name }; },
      async assetInfo() { return { ...assetStats(), people: peopleReady(), outfitClips: [...getAssetLib().clipMeta.keys()].length }; },
      async oceanInfo() {
        const o = game.ocean;
        return {
          status: o?.computeStatus, frames: o?.compute?.frames || 0, dispatched: o?.compute?.dispatched || 0,
          errors: o?.compute?.errors || [], maxHeight: o?.maxHeight, backend: game.renderer?.backend,
          engine: game.renderer?.engine?.name,
        };
      },
      async oceanParity() { return game.ocean?.debugParity?.(); },
      async previewPort(id) {
        const port = game.world.ports[id];
        if (!port) return { ok: false, reason: 'no port' };
        try {
          const pv = buildPortVisuals(game.scene, port, { quality: 'low' });
          const info = { ok: true, buildings: pv.layout.buildings.length, points: Object.keys(pv.layout.points).length, npcs: Object.values(pv.npcs).filter(Boolean).length, style: pv.layout.style, type: port.type };
          pv.dispose();
          return info;
        } catch (e) { return { ok: false, reason: e.message }; }
      },
      async previewShip(id) {
        try {
          const vis = buildShipMesh(game.scene, id, { nation: 'Spain', nameKey: `qa_${id}`, quality: game.renderer.quality });
          const info = { ok: true, children: vis.root.getChildMeshes().length, cls: vis.cls.name, rig: vis.rig, sails: vis.sails.length, crew: vis.crew.length, pennants: vis.pennants.length, masts: vis.masts.length, vertices: vis.root.getChildMeshes().reduce((n, m) => n + m.getTotalVertices(), 0) };
          vis.dispose();
          return info;
        } catch (e) { return { ok: false, reason: e.message }; }
      },
      async uiText() { return { overlay: document.getElementById('overlay')?.innerText || '', modeHud: document.getElementById('mode-hud')?.innerText || '' }; },
      // ---- On-foot / character / town / fauna / weapon verification API ----
      async setView(v) { if (game.mode !== 'port') return game.portView; game.portView = v === 'first' ? 'first' : 'third'; game.applyPortView(); return game.portView; },
      async toggleView() { return game.togglePortView(); },
      async drawWeapon(slot = 'sword') { return game.drawPortWeapon(slot); },
      async holster() { game.holsterPortWeapon(); return true; },
      async attack() { return game.primaryPortAction(); },
      async fireWeapon() { return game.firePortFirearm(); },
      async reloadWeapon() { return game.reloadPortFirearm(); },
      async stepPort(dt = 1 / 30, n = 1) { for (let i = 0; i < n; i++) game.update(dt); return window.__GAME__.portInfo(); },
      async portInfo() {
        const pc = game.portCombat || {};
        const lo = game.world?.player ? effectiveLoadout(game.world.player, game.world.modifiers) : null;
        return {
          mode: game.mode, view: game.portView, charPos: game.charPos ? { ...game.charPos } : null, heading: game.charHeading,
          camera: { alpha: game.camera.alpha, beta: game.camera.beta, radius: game.camera.radius, fov: game.camera.fov, target: game.camera.target?.asArray?.() },
          cameraCollision: game.cameraCollision, playerRig: game.playerChar?.debugInfo?.() || null,
          playerAnim: game.playerChar?.animationSnapshot?.() || null,
          fpRig: game.fpRig?.debugInfo?.() || null,
          bodyVisible: game.playerChar?.root?.isEnabled?.() ?? null,
          weapon: { drawn: pc.drawn, ammo: pc.ammo, reload: pc.reload, cooldown: pc.cooldown, combo: pc.combo, log: (pc.log || []).slice(-12), lastShot: pc.lastShot || null, loadout: lo },
          town: game.portVisual?.townInfo?.() || null,
          cameraClamped: !!game.cameraCollision?.clamped,
        };
      },
      async townInfo() { return game.portVisual?.townInfo?.() || null; },
      async faunaInfo() { return { town: game.portVisual?.fauna?.info || null, ocean: game.wildlife?.info?.() || null }; },
      async weaponLoadout() { return game.world?.player ? effectiveLoadout(game.world.player, game.world.modifiers) : null; },
      async armoury(portId = null) {
        const p = game.world?.ports?.[portId || game.world?.flags?.atPort || game.world?.homePort];
        return p ? weaponStockFor(p, game.world).map((w) => ({ id: w.id, name: w.name, slot: w.slot, rarity: w.rarity, price: w.price, family: w.family, owned: w.owned, equipped: w.equipped })) : [];
      },
      async buyWeapon(itemId, portId = null) { return buyWeapon(game.world, portId || game.world.flags.atPort || game.world.homePort, itemId); },
      async equipWeapon(itemId) { const r = equipWeapon(game.world, itemId); if (r.ok) { game.refreshPlayerGear(); if (game.portView === 'first') game.syncFirstPersonRig(); } return r; },
      async weaponsOwned() { return { items: { ...(game.world?.player?.items || {}) }, equipped: { ...(game.world?.player?.equipped || {}) }, discovered: [...(game.world?.player?.discoveredWeapons || [])] }; },
      async camera(opts = {}) {
        game.freeCamera = opts.free !== false;
        if (opts.alpha != null) game.camera.alpha = opts.alpha;
        if (opts.beta != null) game.camera.beta = opts.beta;
        if (opts.radius != null) game.camera.radius = opts.radius;
        if (opts.offset) game.camera.target = game.camera.target.clone().add(new Vector3(opts.offset[0], opts.offset[1], opts.offset[2]));
        return true;
      },
      async dispose() { game.ui.hideScreen(); game.renderer.dispose(); },
    };
  }

  debugSailTo(portId) {
    const port = this.world.ports[portId];
    if (!port) return;
    if (this.mode !== 'sail') {
      this.ui.hideScreen();
      if (this.portVisual) { this.portVisual.root.setEnabled(false); this.portVisual = null; /* it stays in the cache, so it must stay whole */ }
      this.ui.clearModeHud();
      this.mode = 'sail';
    }
    const layout = this.layoutFor(portId);
    const pp = portPosition(port), dock = layout.points?.dock || { x: 0, z: 62 };
    // In the harbour mouth, inside the go-ashore reach: deterministic QA can sailTo and dock or press E.
    this.body.x = pp.x + dock.x; this.body.z = pp.z + dock.z + 80;
    this.body.heading = Math.PI * 1.04;
    this.body.speed = 2;
    this.world.playerPos = { x: this.body.x, z: this.body.z };
    this.world.flags.atPort = null;
    this.currentPortId = portId;
    this.ensurePlayerVisual();
    this.ensureIslandVisuals();
    // Set dock candidate directly for deterministic QA.
    this.dockCandidate = port;
  }
}

// Static data used by the create screen.
import { ERAS as ERAS_DATA, NATIONS as NATIONS_DATA } from '../sim/content.js';
const ERAS = ERAS_DATA;
const NATIONS = NATIONS_DATA;

function makeDummyWorld() {
  return { time: { hour: 12 }, weather: { storm: 0, cloud: 0.2, rain: 0, lightning: 0 }, player: {} };
}
