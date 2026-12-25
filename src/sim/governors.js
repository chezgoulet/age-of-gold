// Governors decide. Each week every governor weighs a handful of policies
// against the state of the town, the war, the sea lanes and the player's name,
// and takes the one that matters most and can be afforded.
import { clamp } from '../core/rng.js';
import { portPosition } from './geography.js';

const week = 7;
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

export function governorView(world, port) {
  const at = portPosition(port), owner = port.owner, wars = world.politics?.wars || [], food = port.market?.food;
  let pirates = 0; for (const e of world.entities || []) if (e.alive && (e.kind === 'pirate' || e.kind === 'nemesis') && Math.hypot(e.x - at.x, e.z - at.z) < 1500) pirates++;
  const h = world.weather?.hurricane;
  return {
    owner, atWar: wars.some(([a, b]) => a === owner || b === owner), pirates, hunger: food ? clamp(1 - food.stock / Math.max(1, food.target * 0.5), 0, 1) : 0,
    rep: world.reputation?.(owner) || 0, fame: world.player?.fame || 0, storm: !!h && Math.hypot(h.x - at.x, h.z - at.z) < 2200,
    battered: port.stormDay != null && world.time.totalDays - port.stormDay < 45 || (port.scars?.length || 0) > 2,
  };
}

/** Policies in no particular order: what each is worth now, its price and its effect. */
export const POLICIES = {
  relief: { cost: 260, score: (p, v) => v.hunger * 0.9 + p.unrest * 0.5 + (v.battered ? 0.5 : 0), apply: (p) => { if (p.market.food) p.market.food.stock += p.market.food.target * 0.45; p.unrest = Math.max(0, p.unrest - 0.18); }, say: 'opens the granary and sets a price on bread' },
  rebuild: { cost: 420, score: (p, v) => (v.battered ? 0.85 : 0) * (1.1 - p.prosperity), apply: (p) => { p.prosperity = Math.min(1.1, p.prosperity + 0.14); }, say: 'pays every idle hand to raise roofs' },
  fortify: { cost: 620, score: (p, v) => (4 - p.defense) * 0.16 * (v.atWar ? 1.7 : 0.7) + v.pirates * 0.07, apply: (p) => { p.defense = Math.min(4, p.defense + 1); }, say: 'mounts new guns on the wall' },
  levy: { cost: 180, score: (p, v) => (v.atWar ? 0.42 : 0.1) + (p.garrison < 60 ? 0.25 : 0) + (p.siege ? 0.3 : 0), apply: (p) => { p.garrison = Math.min(600, Math.round(p.garrison * 1.12 + 8)); p.unrest = clamp(p.unrest + 0.04, 0, 1); }, say: 'beats the drum for recruits' },
  patrol: { cost: 300, score: (p, v) => v.pirates * 0.2 + (v.rep < -30 ? 0.35 : 0), apply: (p, w) => { const at = portPosition(p); w.ai?.spawnShip?.({ kind: 'navy', nation: p.owner, x: at.x + 420, z: at.z + 420 }); }, say: 'sends a warship out after pirates' },
  privateers: { cost: 60, score: (p, v) => (v.atWar ? 0.38 : 0) + (v.rep > 20 ? 0.2 : 0), apply: () => {}, say: 'offers a bounty on enemy sails' },
  warrant: { cost: 0, score: (p, v) => (v.rep < -40 ? 0.4 + Math.min(0.4, v.fame / 250) : 0), apply: () => {}, say: 'posts a warrant for a certain captain' },
  tax: { cost: 0, score: (p) => (p.treasury < 250 ? 0.55 : 0.12) * (1 - p.unrest) - (p.taxRate > 0.1 ? 0.5 : 0), apply: (p) => { p.taxRate = Math.min(0.16, p.taxRate + 0.03); p.unrest = clamp(p.unrest + 0.05, 0, 1); }, say: 'raises the harbour dues' },
  easeTax: { cost: 0, score: (p) => (p.taxRate > 0.05 ? p.unrest * 0.8 + (p.treasury > 900 ? 0.3 : 0) : 0), apply: (p) => { p.taxRate = Math.max(0.03, p.taxRate - 0.03); p.unrest = Math.max(0, p.unrest - 0.06); }, say: 'lowers the harbour dues' },
  festival: { cost: 340, score: (p, v) => (v.atWar || v.battered || v.storm ? 0 : 0.2 + (p.treasury > 1200 ? 0.25 : 0)), apply: (p) => { p.prosperity = Math.min(1.2, p.prosperity + 0.04); p.unrest = Math.max(0, p.unrest - 0.1); }, say: 'orders fiddlers, fireworks and roast pig' },
};

export function decidePolicy(world, port) {
  const v = governorView(world, port); let best = null, top = 0.18; // below this, a governor plays cards
  for (const [id, p] of Object.entries(POLICIES)) { if (p.cost > port.treasury) continue; const s = p.score(port, v) * (port.policy === id ? 0.7 : 1); if (s > top) { top = s; best = id; } }
  return best;
}

export function governorTick(world) {
  const day = Math.floor(world.time.totalDays), out = [];
  for (const port of Object.values(world.ports)) {
    if (port.type === 'village' || port.isHaven || port.owner === 'Pirate' || port.owner === 'Native') continue;
    port.treasury ??= 300 + port.wealth * 220; port.taxRate ??= 0.05;
    if (port.governedDay === day || (day + hash(port.id)) % week !== 0) continue;
    port.governedDay = day; port.treasury = Math.min(4000, port.treasury + Math.round(port.wealth * port.prosperity * port.taxRate * 1900));
    const id = decidePolicy(world, port); port.policy = id; if (!id) continue;
    port.treasury -= POLICIES[id].cost; POLICIES[id].apply(port, world); out.push({ port, id });
    world.events?.emit?.('policy', { portId: port.id, id, text: `The governor of ${port.name} ${POLICIES[id].say}.` });
  }
  return out;
}
