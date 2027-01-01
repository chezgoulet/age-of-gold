// What captains do to one another. Pirates run down merchantmen, the navies hunt
// pirates and each other's flags in wartime, a cruiser keeps company with a fat
// convoy, and anyone overmatched runs for the nearest friendly guns. None of it
// needs the player, who may watch, join in, or pick up the pieces.
import { clamp } from '../core/rng.js';
import { SHIP_BY_ID } from './content.js';
import { portPosition, islandReach, toOpenWater } from './geography.js';
import { factionsAtWar } from './politics.js';
import { resolveBroadside } from './combat.js';
import { sailFoe, bears, reloadTime, pointOfSail } from './seafight.js';
import { theNation, ADJECTIVE } from './nations.js';

export const CHASE = { eyes: 760, fear: 420, guns: 125, close: 210, alongside: 48, spell: 14, rest: 150 };
const TRADERS = new Set(['merchant', 'smuggler']);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** How much a captain would mind meeting this ship. */
export function might(e) { return ((SHIP_BY_ID.get(e.shipClass)?.maxGuns || 4) - (e.gunsLost || 0) + 2) * (0.35 + 0.65 * (e.crew || 1) / Math.max(1, e.crewMax || e.crew || 1)) * (0.3 + 0.7 * (e.hull ?? 1) / Math.max(1, e.hullMax || e.hull || 1)); }

/** Would this captain fire on that flag? */
export function preysOn(world, e, o) {
  if (e === o || o.kind === 'nemesis' || o.special || e.special) return false;
  if (e.kind === 'pirate') return TRADERS.has(o.kind) && o.nation !== 'Pirate' && o.nation !== 'Native';
  if (e.kind === 'navy') return o.kind === 'pirate' || o.nation === 'Pirate' || factionsAtWar(world, e.nation, o.nation);
  return false;
}
/** Ships whose business is already spoken for: under fire from the captain, on blockade, or named in a commission. */
function spoken(world) { const s = new Set(); for (const q of world.quests?.active || []) if (q.targetEntityId != null) s.add(q.targetEntityId); return (e) => !e.alive || e.engaged || e.station || s.has(e.id); }

/** What there is to want or fear, as scores for the utility table in ai.js. */
export function prospects(world, e, storm = 0) {
  const busy = spoken(world), out = []; if (busy(e) || e.special) return out;
  const taken = e.ai?.foe != null && world.entities.find((o) => o.id === e.ai.foe && o.alive && o.struck === e.id); if (taken) return [{ mode: 'chase', score: 4, foe: taken.id }]; // nobody leaves a prize lying to
  const mine = might(e), others = world.entities.filter((o) => o !== e && !busy(o) && !o.special); let prey = null, best = 0, threat = null, worst = 0;
  for (const o of others) {
    const d = gap(e, o); if (d > CHASE.eyes) continue; const odds = mine / Math.max(0.5, might(o));
    if (preysOn(world, e, o) && !o.struck && !((e.rested || 0) > 0)) { const s = 1.45 + Math.min(0.5, odds * 0.25) - d / CHASE.eyes * 0.5 - storm * 0.7 - (odds < 0.6 ? 1 : 0) + (e.ai?.foe === o.id ? 0.25 : 0); if (s > best) { best = s; prey = o; } }
    if (preysOn(world, o, e) && (d < CHASE.fear || o.ai?.foe === e.id) && odds < 1.1) { const s = 1.5 + (1 - d / CHASE.eyes) + (o.ai?.foe === e.id ? 0.5 : 0) - (e.kind === 'navy' ? 0.5 : 0); if (s > worst) { worst = s; threat = o; } }
  }
  if (prey) out.push({ mode: 'chase', score: best, foe: prey.id });
  if (threat) out.push({ mode: 'evade', score: worst, foe: threat.id });
  if (e.kind === 'navy' && !prey) { // a trader of her own flag, and nobody already with her
    const ward = others.filter((o) => TRADERS.has(o.kind) && o.nation === e.nation && gap(e, o) < 620 && !others.some((x) => x.ai?.mode === 'escort' && x.ai.foe === o.id)).sort((a, b) => gap(e, a) - gap(e, b))[0];
    const peril = (world.politics.wars || []).some((p) => p.includes(e.nation)) || others.some((o) => o.kind === 'pirate' && gap(e, o) < CHASE.eyes);
    if (ward) out.push({ mode: 'escort', score: peril ? 1.15 : 0.95, foe: ward.id });
  }
  if (storm > 0.55 && e.kind !== 'navy') out.push({ mode: 'shelter', score: 1.1 + storm * 0.5 });
  return out;
}

/** The speed the wind allows on this heading, and the heading a square-rigger can really steer. */
export function underWind(world, e, want) {
  const w = world.weather, rel = wrap(want - w.windDir);
  if (Math.abs(rel) < 0.7) { if (!e.tack || (e.tackT = (e.tackT || 0) - 1 / 60) <= 0) { e.tack = e.tack ? -e.tack : Math.sign(rel) || 1; e.tackT = 14; } want = w.windDir + e.tack * 0.74; } else e.tack = 0;
  return want;
}
export const way = (world, e) => (0.42 + 0.68 * pointOfSail(e.heading || 0, world.weather.windDir).efficiency) * clamp(0.6 + (world.weather.windSpeed ?? 12) / 30, 0.6, 1.35);

const haven = (world, e) => { let best = null, bd = 2400; for (const p of Object.values(world.ports)) { if (!p.isPort || (p.owner || p.nation) !== e.nation) continue; const q = portPosition(p), d = Math.hypot(q.x - e.x, q.z - e.z); if (d < bd) { bd = d; best = { p, x: q.x, z: q.z, d }; } } return best; };

/** Where the business in hand takes her. Null when it is over, or when the guns are steering. */
export function errand(world, e, dt) {
  const mode = e.ai.mode, o = world.entities.find((x) => x.id === e.ai.foe && x.alive);
  if (mode === 'shelter') { const h = haven(world, e); if (!h) return { x: e.x + Math.sin(world.weather.windDir + Math.PI) * 400, z: e.z + Math.cos(world.weather.windDir + Math.PI) * 400, k: 0.5 }; return { x: h.x, z: h.z, k: h.d < islandReach(h.p) + 150 ? 0.06 : 1, port: h.p.id }; }
  if (!o || o.engaged || gap(e, o) > CHASE.eyes * 1.4) { e.ai.foe = null; e.ai.mode = null; return null; }
  if (mode === 'escort') { const s = Math.sin(o.heading || 0), c = Math.cos(o.heading || 0), side = e.id % 2 ? 1 : -1; return { x: o.x + c * side * 85 - s * 20, z: o.z - s * side * 85 - c * 20, k: gap(e, o) > 140 ? 1.05 : clamp((o.speed || 6) / Math.max(1, e.speed || 6), 0.4, 1) }; }
  if (mode === 'evade') { const h = haven(world, e), dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz) || 1; const toward = h && ((h.x - e.x) * dx + (h.z - e.z) * dz) / (h.d * d) > -0.35; return toward ? { x: h.x, z: h.z, k: 1, port: h.p.id } : { x: e.x + dx / d * 600, z: e.z + dz / d * 600, k: 1 }; }
  if (mode === 'chase') { const lead = Math.min(20, gap(e, o) / 14); return { x: o.x + Math.sin(o.heading || 0) * (o.speed || 0) * lead, z: o.z + Math.cos(o.heading || 0) * (o.speed || 0) * lead, k: 1.08, foe: o }; }
  return null;
}

/** The guns. Returns true while the fight itself is steering this ship. */
export function engage(world, e, dt) {
  const o = e.ai?.mode === 'chase' && world.entities.find((x) => x.id === e.ai.foe && x.alive); if (!o || o.engaged) return false;
  const d = gap(e, o), rng = world.rng, cls = SHIP_BY_ID.get(o.shipClass) || {};
  if (o.struck) return alongside(world, e, o, d, dt);
  if (d > CHASE.close) return false;
  if (e.ai.openedOn !== o.id && d < CHASE.guns) { e.ai.openedOn = o.id; tell(world, 'opens', e, o); }
  const wind = { dir: world.weather.windDir, speed: world.weather.windSpeed }; sailFoe(e, { x: o.x, z: o.z, heading: o.heading || 0, speed: o.speed || 0, length: cls.length, guns: cls.maxGuns }, dt, { wind, skill: 0.4, rng }); e.fleeing = false; toOpenWater(e, 25);
  volley(world, e, o, d, dt); if (o.alive && !o.struck) volley(world, o, e, d, dt);
  return true;
}
function volley(world, e, o, d, dt) {
  e.fireTimer = Math.max(0, (e.fireTimer ?? 3) - dt); if (e.fireTimer > 0 || d > CHASE.guns || !bears(e, o)) return;
  const rng = world.rng, guns = SHIP_BY_ID.get(e.shipClass)?.maxGuns || 4, hands = clamp(0.4 + (e.crew || 1) / Math.max(1, e.crewMax || 1), 0.4, 1); e.fireTimer = reloadTime(e, 0.35, rng) * 1.5; // short-handed trades, at no great hurry
  const type = e.kind === 'pirate' && (o.sails ?? 1) > 0.55 && rng.next() < 0.5 ? 'chain' : 'round'; // she is worth more afloat
  const res = resolveBroadside(world, { ...e, classId: e.shipClass }, o, type, { range: d, shots: Math.max(1, Math.round(guns / 2 * hands)), scale: 0.45, rng, bearing: Math.atan2(o.x - e.x, o.z - e.z) });
  world.events.emit('seaVolley', { from: e.id, to: o.id, res, type });
  if (o.hull <= 0) return lost(world, e, o);
  const spirit = o.hull / Math.max(1, o.hullMax || 1), hearts = (o.crew || 0) / Math.max(1, o.crewMax || 1);
  if (TRADERS.has(o.kind) && preysOn(world, e, o) && (spirit < 0.45 || hearts < 0.25 || (spirit < 0.75 && might(e) > might(o) * 3 && rng.next() < 0.2))) { o.struck = e.id; o.strikeT = CHASE.spell; o.ai.mode = 'struck'; tell(world, 'strikes', e, o); }
}
/** Colours down: she lies to while they empty her. */
function alongside(world, e, o, d, dt) {
  if (o.struck !== e.id) { e.ai.foe = null; e.ai.mode = null; return false; }
  o.speed = 0; if (d > CHASE.alongside) return false; e.speed = 0; if ((o.strikeT -= dt) > 0) return true;
  for (const [id, n] of Object.entries(o.cargo || {})) { e.cargo = e.cargo || {}; e.cargo[id] = (e.cargo[id] || 0) + n; missed(world, o, id, n); }
  e.gold = (e.gold || 0) + Math.round((o.gold || 0) * 0.9); e.valuable = (e.valuable || 0) + Math.round((o.valuable || 0) * 0.6); o.gold = Math.round((o.gold || 0) * 0.1); o.valuable = Math.round((o.valuable || 0) * 0.1); o.cargo = {}; o.robbed = true;
  delete o.struck; o.ai.mode = 'trade'; o.ai.timer = 30; o.ai.foe = null; tell(world, 'plundered', e, o); done(e); return true;
}
/** Finished with a chase, either end of it. `rested` counts down; `sated` in seafight.js is a clock time and concerns only the player. */
export function done(e) { e.rested = CHASE.rest; e.ai.foe = null; e.ai.mode = e.kind === 'navy' ? 'patrol' : e.kind === 'merchant' || e.kind === 'smuggler' ? 'trade' : 'raid'; }
function lost(world, e, o) { o.alive = false; o.sunk = true; for (const [id, n] of Object.entries(o.cargo || {})) missed(world, o, id, n); tell(world, 'sinks', e, o); done(e); e.gold = (e.gold || 0) + Math.round((o.gold || 0) * 0.3); }
/** The town she was bound for goes short. */
function missed(world, o, id, n) { const p = world.ports[o.goalPort], m = p?.market?.[id]; if (!TRADERS.has(o.kind) || !m) return; m.stock = Math.max(0, m.stock - Math.round(n * 0.6)); p.prosperity = Math.max(0, (p.prosperity ?? 0.5) - 0.004); }

export function chaseTick(world, dt) {
  for (const e of world.entities) {
    if (e.rested > 0) e.rested = Math.max(0, e.rested - dt);
    if (e.struck && !world.entities.some((x) => x.id === e.struck && x.alive && x.ai?.foe === e.id)) { delete e.struck; if (e.ai) { e.ai.mode = 'trade'; e.ai.foe = null; } } // whoever took her has gone, or been driven off
  }
}

// ---- News of it ----
/** Foreign names bring their own article, or want none. */
export const the = (n) => (/^(Le|La|L'|Les|El|Los|Las|De|Het|San|Santa|Santo|Nuestra|Lucky|St)\b/.test(n || '') ? n : `the ${n}`);
const A = (n) => (n === 'Pirate' ? 'pirate' : ADJECTIVE[n] || n), LIVES = { opens: 0, strikes: 0, plundered: 60, sinks: 60 };
const kindOf = (e) => (e.kind === 'pirate' ? 'pirate' : `${A(e.nation)} ${e.kind === 'navy' ? 'cruiser' : e.kind === 'smuggler' ? 'smuggler' : 'merchantman'}`);
const an = (s) => (/^[aeiou]/i.test(s) ? `an ${s}` : `a ${s}`);
function tell(world, what, e, o) {
  const text = {
    opens: `${cap(an(kindOf(e)))} has opened fire on ${an(kindOf(o))}, ${the(o.name)}.`, strikes: `${cap(the(o.name))} has struck her colours to ${an(kindOf(e))}.`,
    plundered: `${cap(the(o.name))} has been stripped and let go. ${cap(the(e.name))} is low in the water with what was hers.`, sinks: `${cap(the(o.name))} has gone down under the guns of ${an(kindOf(e))}.`,
  }[what];
  world.events.emit('seaAffair', { what, by: e.id, to: o.id, x: o.x, z: o.z, text });
  if (LIVES[what]) { const l = (world.flags.seaNews ||= []); l.push({ what, day: world.time.totalDays, x: Math.round(o.x), z: Math.round(o.z), ship: o.name, of: o.nation, by: e.kind === 'pirate' ? 'Pirate' : e.nation, to: o.goalPort || null, good: Object.keys(o.cargo || {})[0] || null }); if (l.length > 8) l.shift(); }
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Sea news as a town would tell it, freshest first. */
export function seaNews(world, port) {
  return (world.flags.seaNews || []).filter((n) => world.time.totalDays - n.day < 45).map((n) => {
    const mine = n.to === port.id, own = (port.owner || port.nation) === n.of, who = n.by === 'Pirate' ? 'pirates' : `the ${A(n.by)}`;
    const text = n.what === 'plundered' ? (mine ? `${cap(the(n.ship))} came in with nothing in her but her crew. ${cap(who)} had the rest. We were waiting on that cargo.` : `${cap(who)} stripped ${the(n.ship)} to the ballast and wished her a good day.`)
      : n.of === 'Pirate' ? `They sank a pirate, ${the(n.ship)}. The gulls have been very cheerful about it.` : mine ? `${cap(the(n.ship))} was coming here. ${cap(who)} got to her first, and now nobody is coming here.` : `${cap(the(n.ship))} is gone. ${cap(who)} did it, in broad daylight, with everybody looking.`;
    return { topic: 'sea', weight: mine ? 5 : own ? 3 : 1.6, text };
  }).reverse();
}

/** The captain has beaten a ship that had somebody else under her guns. */
export function rescued(world, enemy) {
  const o = enemy.ai && world.entities.find((x) => x.id === enemy.ai.wasOn && x.alive); if (!o || !TRADERS.has(o.kind) || !preysOn(world, enemy, o)) return null;
  delete o.struck; if (o.ai) { o.ai.mode = 'trade'; o.ai.foe = null; } if (o.nation === 'Pirate' || o.nation === 'Native') return null;
  const gift = 60 + Math.round(((o.gold || 0) * 0.15 + (o.valuable || 0) * 0.1) / 10) * 10; world.player.gold += gift; world.player.stats.goldEarned += gift; world.addReputation(o.nation, 5); world.awardFame(1, `Saved ${the(o.name)}`, 'rescue_ship');
  const text = `${cap(the(o.name))} sends a boat across with ${gift} gold and a cheese. ${cap(theNation(o.nation))} will hear of this.`; world.log(text, 'navy'); return text;
}
