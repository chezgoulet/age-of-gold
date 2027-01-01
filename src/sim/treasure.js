// Treasure maps, digging, map-fragment chains and lost-city expeditions.
// The clue text is authoritative data; these functions resolve where the hoard
// is, whether the spade finds it, and what waits inside the ruins.
import { found } from './deeds.js';
import { clamp } from '../core/rng.js';
import { TREASURES, CITIES, FRAGMENTS, PORT_BY_ID } from './content.js';
import { treasurePosition, cityPosition } from './geography.js';

export function treasureWorldPos(t) {
  return treasurePosition(t);
}
export function cityWorldPos(c) {
  return cityPosition(c);
}

export function unfoundTreasures(world) {
  return TREASURES.filter((t) => !world.treasureState[t.id]?.found);
}

export function nearestTreasure(world, x, z, radius = 40) {
  let best = null, bd = radius;
  for (const t of unfoundTreasures(world)) {
    const p = treasureWorldPos(t);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = t; }
  }
  return best ? { treasure: best, dist: bd, pos: treasureWorldPos(best) } : null;
}

export function knownMaps(world) {
  return (world.quests.maps || []).map((m) => ({ ...m, treasure: TREASURES.find((t) => t.id === m.treasureId) }));
}

// Digging is a small timing challenge. The spade swings; strike as it comes over
// the hole and it bites. Strike wild and the sand slides back in. Deeper is faster.
export class DigState {
  constructor(treasure, { difficulty = 1, rng = Math.random } = {}) {
    this.treasure = treasure;
    this.required = 3 + 2 * (treasure?.depth || 1);
    this.phase = 0.9;
    this.progress = 0;
    this.strikes = 0;
    this.status = 'digging';
    this.rng = typeof rng === 'function' ? { next: rng } : rng;
    this.difficulty = difficulty;
    this.lastStrike = null;
    this.events = [];
  }
  update(dt) { if (this.status === 'digging') this.phase += dt * (2.3 + 1.5 * this.progress / this.required) * (0.7 + 0.3 * this.difficulty); }
  /** Where the spade hangs, -1 to 1, with the hole at 0. */
  get swing() { return Math.sin(this.phase); }
  strike(accuracy = 1 - Math.abs(this.swing)) {
    if (this.status !== 'digging') return this.lastStrike;
    this.strikes++;
    const gained = accuracy > 0.55 ? 1 : accuracy > 0.25 ? 0.5 : -0.5;
    this.progress = clamp(this.progress + gained, 0, this.required);
    this.lastStrike = { gained, progress: this.progress, done: this.progress >= this.required };
    this.events.push({ type: 'strike', ...this.lastStrike });
    if (this.progress >= this.required) {
      this.status = 'found';
      this.events.push({ type: 'found', treasure: this.treasure });
    }
    return this.lastStrike;
  }
}

export function claimTreasure(world, treasure) {
  if (!treasure) return { ok: false };
  const st = world.treasureState[treasure.id] || (world.treasureState[treasure.id] = {});
  if (st.found) return { ok: false, reason: 'Already found' };
  st.found = true;
  st.foundDay = world.time.totalDays;
  const gold = treasure.gold;
  world.player.gold += gold;
  world.player.stats.goldEarned += gold;
  world.player.stats.treasuresFound++;
  world.awardFame(2, `Found ${treasure.name}`);
  if (treasure.item) world.player.items[treasure.item] = (world.player.items[treasure.item] || 0) + 1;
  found(world, 'hoard', world.ports[treasure.nearPort], treasure.name);
  world.log(`Raised ${treasure.name}: ${gold} gold.`, 'treasure');
  world.events.emit('treasureFound', { treasure });
  return { ok: true, gold, item: treasure.item || null };
}

// ---- Map fragments ----
export function fragmentsForCity(cityId, world) {
  return FRAGMENTS.filter((f) => f.city === cityId).map((f) => ({ ...f, found: !!world.fragmentState[f.id]?.found }));
}

export function cityChainStatus(world, cityId) {
  const frags = fragmentsForCity(cityId, world);
  // Three parts make a set, and any whole set charts the city. The other sets warn of what waits there.
  const sets = [...new Set(frags.map((f) => f.chain))].filter((c) => frags.every((f) => f.chain !== c || f.found)).length;
  return { total: frags.length, found: frags.filter((f) => f.found).length, sets, complete: sets > 0 };
}

export function findFragment(world, fragmentId) {
  const frag = FRAGMENTS.find((f) => f.id === fragmentId);
  if (!frag) return { ok: false };
  const st = world.fragmentState[fragmentId] || (world.fragmentState[fragmentId] = {});
  if (st.found) return { ok: false, reason: 'Already recovered' };
  st.found = true;
  st.foundDay = world.time.totalDays;
  world.player.items.map_fragment = (world.player.items.map_fragment || 0) + 1;
  world.awardFame(1, `Recovered ${frag.name}`);
  world.log(`Recovered a map fragment: ${frag.name}.`, 'treasure');
  const status = cityChainStatus(world, frag.city), charted = status.complete && !world.cityState[frag.city].discovered;
  if (charted) {
    world.cityState[frag.city].discovered = true;
    world.awardFame(4, `Chart complete: ${CITIES.find((c) => c.id === frag.city)?.name}`);
    world.events.emit('cityDiscovered', { cityId: frag.city });
  }
  world.events.emit('fragmentFound', { fragment: frag, complete: charted });
  return { ok: true, fragment: frag, cityComplete: status.complete, charted };
}

// ---- Lost cities ----
export function discoverableCities(world) {
  return CITIES.map((c) => ({ city: c, status: cityChainStatus(world, c.id), discovered: !!world.cityState[c.id]?.discovered, cleared: !!world.cityState[c.id]?.cleared }));
}

export const GLYPHS = ['jaguar', 'serpent', 'sun', 'moon', 'rain', 'maize'];

export class LostCityRun {
  constructor(city, { rng = Math.random, difficulty = 1, player = null, door = null } = {}) {
    this.city = city;
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a), pick: (arr) => arr[Math.floor(rng() * arr.length)] } : rng;
    this.difficulty = difficulty;
    this.room = 0;
    this.maxRoom = 4;
    this.traps = 0;
    this.hp = 100;
    this.puzzle = door ? { sequence: [...door], input: [], solved: false } : this.makePuzzle();
    this.attempts = 0;
    this.guardian = { hp: 80 + (city.danger || 3) * 20, maxHp: 80 + (city.danger || 3) * 20, defeated: false };
    this.status = 'exploring';
    this.log = [];
    this.reward = city.treasure;
  }

  makePuzzle() {
    const seq = [];
    const pool = GLYPHS.slice();
    for (let i = 0; i < 3; i++) seq.push(pool.splice(Math.floor(this.rng.next() * pool.length), 1)[0]);
    return { sequence: seq, input: [], solved: false };
  }

  /** A walker has got through a gate. */
  reach(room) { while (this.room < room) { this.room++; this.log.push({ room: this.room, text: ['A court of standing stones. The slabs behind you settle.', 'A second court. Something heavy swings behind you.', 'The last court, and the glyph door.'][Math.min(2, this.room - 1)] }); } if (this.room >= 3 && this.status === 'exploring') this.status = 'puzzle'; }

  /** Hurt by the ruin itself. Returns true if it is more than anyone can take. */
  wound(n) { this.traps++; this.hp = Math.max(0, this.hp - n); if (this.hp <= 0) this.status = 'beaten'; return this.hp <= 0; }

  // A ruin room settled by a roll, for careers simulated without a walker
  // (playstyles.js). In play the traps are in sim/ruins.js.
  advance({ careful = true } = {}) {
    if (this.status !== 'exploring') return { ok: false };
    this.room++;
    const hazard = this.rng.next();
    this.log.push({ room: this.room, text: ['A corridor of carved stone.', 'A flooded stair.', 'A hall of broken idols.', 'The inner sanctum.'][Math.min(3, this.room - 1)] });
    if (hazard < 0.22 * this.difficulty) {
      this.traps++;
      const dmg = Math.round(this.rng.float(8, 24) * (careful ? 0.6 : 1));
      this.hp = Math.max(1, this.hp - dmg);
      this.log.push({ room: this.room, text: `A dart trap! You lose ${dmg} health.` });
    }
    if (this.room >= 3) this.status = 'puzzle';
    return { ok: true, room: this.room, hp: this.hp, status: this.status };
  }

  attemptGlyph(glyph) {
    if (this.status !== 'puzzle' && this.status !== 'exploring') return { ok: false, status: this.status };
    this.attempts++;
    const { sequence } = this.puzzle;
    const idx = this.puzzle.input.length;
    if (sequence[idx] === glyph) {
      this.puzzle.input.push(glyph);
      if (this.puzzle.input.length === sequence.length) {
        this.puzzle.solved = true;
        this.status = 'guardian';
        this.log.push({ text: 'The glyphs sink into the wall. A door opens — and something wakes behind it.' });
      }
      return { ok: true, correct: true, solved: this.puzzle.solved };
    }
    this.puzzle.input = [];
    this.hp = Math.max(1, this.hp - 6);
    return { ok: true, correct: false, hp: this.hp };
  }

  /** What the temple on the summit keeps, once its door is open. */
  takeRelic(world, item) {
    const st = world.cityState[this.city.id] || (world.cityState[this.city.id] = {}); if (st.relic || !item) return { ok: false };
    st.relic = true; world.player.items[item] = (world.player.items[item] || 0) + 1; world.awardFame(4, `Climbed to the temple of ${this.city.name}`);
    world.log(`You brought a relic down from the summit of ${this.city.name}.`, 'treasure'); return { ok: true, item };
  }

  // The guardian is resolved by a duel in the 3D scene; this reports state.
  defeatGuardian() {
    if (this.status !== 'guardian') return { ok: false };
    this.guardian.defeated = true;
    this.status = 'cleared';
    this.log.push({ text: 'The guardian falls. The treasury is yours.' });
    return { ok: true };
  }

  finish(world) {
    if (this.status !== 'cleared') return { ok: false };
    const st = world.cityState[this.city.id] || (world.cityState[this.city.id] = {});
    st.cleared = true;
    st.clearedDay = world.time.totalDays;
    world.player.gold += this.reward?.gold || 0;
    world.player.stats.goldEarned += this.reward?.gold || 0;
    world.player.stats.citiesFound++;
    world.awardFame(10, `Explored ${this.city.name}`);
    if (this.reward?.item) world.player.items[this.reward.item] = (world.player.items[this.reward.item] || 0) + 1;
    { const at = cityWorldPos(this.city), port = Object.values(world.ports).filter((p) => p.isPort !== false).sort((a, b) => Math.hypot(a.coords.x - at.x, a.coords.z - at.z) - Math.hypot(b.coords.x - at.x, b.coords.z - at.z))[0]; found(world, 'city', port, this.city.name); }
    world.log(`You plundered ${this.city.name}: ${this.reward?.gold || 0} gold.`, 'treasure');
    world.events.emit('cityCleared', { city: this.city });
    return { ok: true, gold: this.reward?.gold || 0, item: this.reward?.item || null };
  }
}
