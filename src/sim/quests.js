// Quests: a persistent generated contract board (30+ live contracts at world
// creation), governor missions shaped by live simulation state, and event-driven
// progress hooks used by combat, stealth, trade, treasure and conquest.
import { word } from './deeds.js';
import { POINTS } from './clues.js';
import { serve } from './honours.js';
import { envoyLanded } from './affairs.js';
import { haul, seasonWind } from './trades.js';
import { contrabandAt } from './economy.js';
import { clamp } from '../core/rng.js';
import { QUEST_TEMPLATES, GOODS, NEMESES, LEGENDS, CITIES } from './content.js';
import { passage, portPosition } from './geography.js';
import { unfoundTreasures } from './treasure.js';
import { TRAIL, giveChart, noteLead } from './clues.js';
import { forecast } from './history.js';
import { goodKnown, yearOf, strangers } from './settlements.js';
import { christen, borneNow } from './ai.js';
import { startConvoy, startCourier, convoyTick, release } from './convoy.js';

let seq = 0;
const AFLOAT = new Set(['escort', 'intercept', 'bounty', 'hunt']); // work with another ship in it
/** Places with somebody in them to write a contract, or to sign for one. */
const peopled = (world) => Object.values(world.ports).filter((p) => !['shore', 'camp'].includes(p.stage));

export function createQuestLog(world) {
  seq = 0;
  const available = [];
  // Four contracts per template, spread across ports: 40 live contracts.
  for (const template of QUEST_TEMPLATES) {
    for (let i = 0; i < 4; i++) available.push(generateQuest(world, template, { board: available }));
  }
  return { available, active: [], completed: [], failed: [], boardDay: world.time.totalDays };
}

export function generateQuest(world, template, opts = {}) {
  const rng = world.rng, instead = () => generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'bounty_pirate'), { origin: opts.origin, board: opts.board });
  // A town to take has to be an enemy's, a man to hunt has to be loose, and a cell has to have a door.
  const prey = template.type === 'hunt' ? quarry(world) : null; if (template.type === 'hunt' && !prey) return instead();
  for (const k of ['origin', 'dest']) if (opts[k]) opts = { ...opts, [k]: world.ports[opts[k].id] };
  const live = Object.values(world.ports), but = (l, p) => l.filter((q) => q.id !== p?.id), full = live.filter((p) => p.type === 'port');
  if (!opts.dest && template.type === 'conquest') { const foes = but(full, opts.origin).filter((p) => isPrey(world, p)); if (!foes.length) return instead(); const dest = rng.pick(foes); opts = { ...opts, dest, origin: opts.origin || rng.pick(but(peopled(world), dest)) }; }
  if (!opts.dest && template.type === 'rescue') opts = { ...opts, dest: rng.pick(but(full, opts.origin)) };
  if (!opts.dest && template.type === 'escort') { // somewhere her own flag may trade, and near enough to be worth the insurance
    const from = opts.origin || rng.pick(peopled(world)), here = portPosition(from), own = from.owner, far = (p) => Math.hypot(portPosition(p).x - here.x, portPosition(p).z - here.z);
    const near = but(full, from).filter((p) => far(p) > 700 && !world.isHostile(p.owner, own)).sort((a, b) => far(a) - far(b)).slice(0, 8); if (near.length) opts = { ...opts, origin: from, dest: rng.pick(near) };
  }
  if (!opts.dest && template.type === 'delivery') { const l = but(peopled(world), opts.origin).filter((p) => p.type !== 'village' && !world.unwelcome(p)); if (!l.length) return instead(); const dest = rng.pick(l); opts = { ...opts, dest, origin: opts.origin || rng.pick(but(peopled(world), dest)) }; } // passengers go where the ship may put them down
  // A hoard or a fragment that somebody is paid to fetch has to be there to find.
  const hoards = template.type === 'treasure' && world.treasureState ? unfoundTreasures(world) : null, parts = template.type === 'explore' ? TRAIL.filter((f) => f.part < 3 && !world.fragmentState?.[f.id]?.found) : null;
  if (hoards?.length === 0 || parts?.length === 0) return generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'bounty_pirate'), opts);
  const hoard = hoards && rng.pick(hoards), part = parts && rng.pick(parts);
  if (hoard) opts = { ...opts, dest: world.ports[hoard.nearPort] }; if (part) opts = { ...opts, origin: world.ports[part.port] };
  const all = peopled(world), towns = all.filter((p) => p.isPort), ends = template.type === 'conquest' ? towns : all;
  let originPort = opts.origin || rng.pick(all);
  let destPort = opts.dest || rng.pick(ends);
  if (destPort.id === originPort.id && !hoard) { if (opts.dest && !opts.origin) originPort = rng.pick(all.filter((p) => p.id !== destPort.id)); else destPort = rng.pick(ends.filter((p) => p.id !== originPort.id)); } // a place chosen for what it has, a gaol or a law, is kept
  let banned = null; // a run needs a port that forbids something
  if (template.type === 'smuggle') {
    const law = (p) => contrabandAt(p);
    if (!law(destPort).size) { const strict = towns.filter((p) => p.id !== originPort.id && law(p).size); if (!strict.length) return generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'bounty_pirate'), opts); destPort = rng.pick(strict); }
    banned = law(destPort);
  }
  const good = rng.pick(GOODS.filter((g) => goodKnown(g.id, yearOf(world)) && (banned ? banned.has(g.id) : g.id !== 'food')));
  const qty = rng.int(6, 24);
  // A ship with a job of her own is named as her country names ships, and no two on the boards or in sight alike.
  const flag = template.type === 'escort' ? originPort.owner : template.type === 'intercept' ? destPort.owner : 'Pirate', log = world.quests, spoken = borneNow(world);
  for (const o of [...(opts.board || []), ...(log?.available || []), ...(log?.active || [])]) spoken.add(o.targetName);
  const roll = prey ? 0 : rng.next(), target = prey?.name || (AFLOAT.has(template.type) ? christen(flag, roll, spoken) : null);
  const rewardGold = template.reward?.gold || [400, 900];
  const gold = Math.round(rng.int(rewardGold[0], rewardGold[1]) * (1 + (world.era?.strength?.[originPort.nation] || 3) * 0.03) * (world.ports?.[originPort.id]?.policy === 'privateers' ? 1.25 : 1));
  const vars = {
    target, origin: originPort.name, dest: destPort.name, orbit: rng.pick(all).name,
    qty, good: good.name, port: originPort.name,
  };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? k);
  const q = {
    id: `q_${++seq}_${template.id}`,
    template: template.id,
    type: template.type,
    title: fill(template.title),
    brief: fill(template.brief),
    objective: fill(template.objective),
    reward: { gold, fame: template.reward?.fame || 2, item: template.reward?.item || null },
    origin: originPort.id,
    dest: destPort.id,
    targetName: target,
    goodId: good.id,
    qty,
    risk: template.risk || 2,
    status: 'available',
    acceptedDay: null,
    deadlineDay: null,
    deadlineDays: template.deadlineDays || 12,
    progress: 0,
    targetEntityId: null,
    escortEntityId: null,
    targetNemesis: prey?.id || null,
    contraband: !!template.contraband,
    turnInPort: originPort.id,
    treasureId: hoard?.id || null, fragmentId: part?.id || null,
  };
  return q;
}

/** The least of the men still to be beaten. */
const quarry = (world) => NEMESES.filter((n) => !world.nemesisState?.[n.id]?.defeated).sort((a, b) => a.fame - b.fame)[0] || null;
/** A town whose flag already treats the captain as an enemy. */
const isPrey = (world, p) => p.owner !== world.player.nation && p.owner !== 'Pirate' && world.shunned(p.owner);
/** An offer the world has overtaken: the town has struck, or the man is beaten. */
export const moot = (world, q) => (q.type === 'conquest' && world.ports[q.dest]?.owner === world.player.nation) || (q.type === 'hunt' && !!q.targetNemesis && !!world.nemesisState[q.targetNemesis]?.defeated);

// Governor missions are generated from the live world, not a static list.
export function governorMissions(world, portId) {
  const port = world.ports[portId];
  if (!port) return [];
  const rng = world.rng;
  const out = [];
  const copy = (q) => ({ ...q, id: `${q.id}_gov${Math.floor(rng.next() * 1e6)}` });
  const hostilePorts = Object.values(world.ports).filter((p) => p.isPort && p.owner !== port.owner && p.owner !== world.player.nation && world.isHostile(port.owner, p.owner));
  if (hostilePorts.length) {
    // A crown sends its friends where its own ships are already going.
    const plan = forecast(world, 1.2).find((e) => e.by === port.owner && ['take', 'sack'].includes(e.kind) && hostilePorts.some((p) => p.id === e.port)), target = plan ? world.ports[plan.port] : rng.pick(hostilePorts);
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'take_port'), { origin: port, dest: target })));
  }
  if (port.wealth < 3) {
    const young = peopled(world).filter((p) => p.isPort && p.owner === port.owner && p !== port && p.population < 600).sort((a, b) => (b.founded || 0) - (a.founded || 0))[0]; // the newest colony wants hands most
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'deliver_immigrants'), { origin: port, dest: young || ((l) => (l.length ? rng.pick(l) : null))(peopled(world).filter((p) => p !== port && ['port', 'haven'].includes(p.type) && !world.unwelcome(p))) })));
  }
  if (world.politics.wars.some(([a, b]) => a === port.owner || b === port.owner)) {
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'intercept_dispatch'), { origin: port })));
  }
  if (world.entities.some((e) => e.kind === 'nemesis' && e.alive)) {
    out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'bounty_nemesis'), { origin: port })));
  }
  out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'smuggle_contraband'), { origin: port })));
  // A cacique and a friar have their own errands, and nobody offers the same one twice.
  const own = strangers(port) ? [['castaways', 'soldiers'].includes(port.folk) ? 'treasure_voyage' : 'rescue_prisoner'] : { village: ['rescue_prisoner', 'treasure_voyage', 'chart_fragment'], mission: ['deliver_immigrants', 'rescue_prisoner', 'escort_merchant'] }[port.type];
  if (own) out.length = 0;
  for (const id of own || ['bounty_pirate', 'escort_merchant', 'rescue_prisoner']) if (own || (out.length < 3 && !out.some((q) => q.template === id))) out.push(copy(generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === id), { origin: port })));
  // Trim to three, deterministic per port/day.
  const seed = (world.time.totalDays * 7 + portId.length * 13) % Math.max(1, out.length);
  const picked = [];
  for (let i = 0; i < Math.min(3, out.length); i++) picked.push(out[(seed + i) % out.length]);
  return picked;
}

/** Somebody has already been: usually you. */
const spoiled = (world, q) => !!(world.treasureState[q.treasureId]?.found || world.fragmentState[q.fragmentId]?.found);

export function acceptQuest(world, questId, { fromGovernor = false } = {}) {
  const log = world.quests;
  const idx = log.available.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false, reason: 'No such contract' };
  if (log.active.length >= 6) return { ok: false, reason: 'You already carry six commissions' };
  if (spoiled(world, log.available[idx])) { log.available.splice(idx, 1); return { ok: false, reason: 'You have already found what they are after' }; }
  if (moot(world, log.available[idx])) { log.available.splice(idx, 1); return { ok: false, reason: 'That business has been settled already.' }; }
  const q = log.available.splice(idx, 1)[0];
  if (q.treasureId) giveChart(world, q.treasureId);
  if (q.fragmentId) noteLead(world, q.fragmentId);
  q.status = 'active';
  if (world.modifiers?.missions) q.reward.gold = Math.round(q.reward.gold * (1 + 0.25 * world.modifiers.missions)); // a favourite is paid as one
  if (q.type === 'escort') startConvoy(world, q); else if (q.type === 'intercept') startCourier(world, q);
  q.acceptedDay = world.time.totalDays;
  q.deadlineDay = world.time.totalDays + q.deadlineDays;
  log.active.push(q);
  world.log(`Accepted: ${q.title}.`, 'quest');

  // Spawn whatever the contract needs to exist in the world.
  if (q.type === 'bounty' || q.type === 'hunt') {
    if (q.type === 'hunt' && NEMESES.length) {
      const n = NEMESES.find((x) => x.id === q.targetNemesis) || quarry(world) || NEMESES[0];
      q.targetNemesis = n.id; q.targetName = n.name;
      world.nemesisState[n.id].hunting = true;
      q.targetEntityId = null;
    } else {
      const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: (world.playerPos?.x ?? 14040) + world.rng.float(-350, 350), z: (world.playerPos?.z ?? 5504) + world.rng.float(-350, 350), name: q.targetName });
      q.targetEntityId = e.id;
    }
  }

  if (q.type === 'deliver' || q.type === 'delivery') {
    q.passengers = q.qty;
  }
  world.events.emit('questAccepted', { quest: q });
  return { ok: true, quest: q };
}

export function abandonQuest(world, questId) {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1); release(world, q); q.targetEntityId = q.escortEntityId = null;
  q.status = 'available';
  q.deadlineDay = null;
  log.available.push(q);
  return { ok: true };
}

export function completeQuest(world, questId, { silent = false } = {}) {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1); release(world, q);
  q.status = 'completed';
  q.completedDay = world.time.totalDays;
  log.completed.push(q);
  world.player.gold += q.reward.gold;
  world.player.stats.goldEarned += q.reward.gold;
  world.player.stats.questsDone++;
  world.awardFame(q.reward.fame || 2, `Completed: ${q.title}`, 'quest');
  if (q.envoy) q.told = envoyLanded(world, q); else serve(world, world.ports[q.origin]?.owner, ['conquest', 'hunt', 'bounty', 'intercept', 'escort'].includes(q.type) ? 4 : 1.5, 'ran her errands');
  if (q.reward.item) {
    world.player.items[q.reward.item] = (world.player.items[q.reward.item] || 0) + 1;
  }
  q.standing = word(world, q, true);
  if (!silent) {
    world.events.emit('questComplete', { quest: q });
    world.log(`Completed ${q.title}. ${q.reward.gold} gold.`, 'quest');
  }
  return { ok: true, quest: q };
}

export function failQuest(world, questId, reason = 'The deadline passed.') {
  const log = world.quests;
  const idx = log.active.findIndex((q) => q.id === questId);
  if (idx < 0) return { ok: false };
  const [q] = log.active.splice(idx, 1); release(world, q);
  q.status = 'failed';
  q.failReason = reason;
  log.failed.push(q); q.standing = word(world, q, false);
  world.log(`Failed: ${q.title}. ${reason}`, 'quest');
  world.events.emit('questFailed', { quest: q });
  return { ok: true };
}

export function questTick(world, dt) {
  if (!world.quests) return;
  for (const q of [...world.quests.active]) {
    if (q.deadlineDay != null && world.time.totalDays > q.deadlineDay) { failQuest(world, q.id, 'The deadline passed.'); continue; }
    if (q.type === 'delivery' && world.flags.atPort === q.dest) { completeQuest(world, q.id); continue; }
    if (q.type === 'escort' || q.type === 'intercept') {
      const r = convoyTick(world, q); if (r) { if (r.done) completeQuest(world, q.id); else failQuest(world, q.id, r.failed); continue; }
    }
    if ((q.type === 'bounty' || q.type === 'intercept') && q.targetEntityId) {
      const t = world.entities.find((e) => e.id === q.targetEntityId);
      if (!t && q.type === 'intercept') startCourier(world, q);
      else if (!t) { // beaten ships are reported when they strike; this one only sailed out of sight
        const p = world.playerPos || { x: 14040, z: 5504 }, a = world.rng.float(0, Math.PI * 2);
        const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: p.x + Math.cos(a) * 900, z: p.z + Math.sin(a) * 900, name: q.targetName }); q.targetEntityId = e?.id ?? null;
      }
    }
    if (q.type === 'hunt' && q.targetNemesis && world.nemesisState[q.targetNemesis]?.defeated) {
      completeQuest(world, q.id);
    }
    // A smuggler's contract fills only through the cellar door: see landGoods in smuggle.js.
    if (spoiled(world, q)) completeQuest(world, q.id);
    if (q.type === 'conquest' && world.ports[q.dest]?.type === 'village' && ['shore', 'camp'].includes(world.ports[q.dest].stage)) { failQuest(world, q.id, 'There is nothing left there to take.'); continue; }
    if (q.type === 'conquest' && moot(world, q)) failQuest(world, q.id, 'Somebody else took the town first.'); // when it is you, notifyQuest has already paid
  }
}

// Notification hook from gameplay systems.
export function notifyQuest(world, type, data = {}) {
  if (!world.quests) return;
  for (const q of [...world.quests.active]) {
    if (type === 'shipDefeated' && q.targetEntityId === data.entityId) completeQuest(world, q.id);
    if (type === 'treasureFound' && q.type === 'treasure' && (!q.treasureId || q.treasureId === data.treasure?.id)) completeQuest(world, q.id);
    if (type === 'portCaptured' && q.type === 'conquest' && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'prisonerFreed' && q.type === 'rescue' && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'docked' && (q.type === 'delivery') && q.dest === data.portId) completeQuest(world, q.id);
    if (type === 'fragmentFound' && q.type === 'explore' && (!q.fragmentId || q.fragmentId === data.fragment?.id)) completeQuest(world, q.id);
    if (type === 'nemesisDefeated' && q.targetNemesis === data.nemesisId) completeQuest(world, q.id);
  }
}

/** There is always somebody in a harbour with a letter or a cousin to send. */
export function localErrand(world, portId, { nearest = false } = {}) {
  const log = world.quests, port = world.ports[portId], open = (p) => p && p.id !== portId && !world.unwelcome(p) && !(p.blockade && world.isHostile(p.blockade, world.player.nation)), mine = (q) => q.type === 'delivery' && q.origin === portId && open(world.ports[q.dest]); if (!port || !['port', 'haven'].includes(port.type)) return null;
  const here = portPosition(port), wind = seasonWind(world.time.day), far = (p) => haul(here, portPosition(p), wind), green = (world.player.stats.questsDone || 0) < 3; // a new captain is found something with the wind behind it
  const had = [...log.available, ...log.active].filter(mine).sort((a, b) => far(world.ports[a.dest]) - far(world.ports[b.dest]))[0]; if (had && !nearest && !(green && far(world.ports[had.dest]) > 2600 && !log.active.includes(had) && !had.local)) { const i = log.available.indexOf(had); if (i > 4) log.available.unshift(...log.available.splice(i, 1)); return had; }
  const by = (l) => l.filter(open).sort((a, b) => far(a) - far(b)).slice(0, 5), all = Object.values(world.ports);
  let near = by(all.filter((p) => p.type === 'port')); const wild = !near.length; if (wild) near = by(all.filter((p) => p.type === 'haven' || p.population >= 20)); // before there were colonies, somebody still wanted hatchets
  if (!near.length) return null;
  near = near.filter((p) => far(p) <= Math.max(4500, far(near[0])));
  if (green && !nearest) { const round = new Map(near.map((p) => { const o = portPosition(p); return [p, far(p) * Math.max(1, passage(port, p) / Math.hypot(o.x - here.x, o.z - here.z))]; })); near.sort((a, b) => round.get(a) - round.get(b)); near = near.filter((p, i) => i < 2 && round.get(p) <= round.get(near[0]) * 1.4); } // a town over the hill may be a week away by water
  const q = generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === 'deliver_immigrants'), { origin: port, dest: nearest ? near[0] : world.rng.pick(green ? near.slice(0, 2) : near) }), to = world.ports[q.dest].name; q.reward.gold = Math.round(q.reward.gold * 0.6 * Math.max(0.4, Math.min(1, far(world.ports[q.dest]) / 3200))); // paid by the mile, and a mile to windward is a long one
  if (wild) Object.assign(q, { title: 'Hatchets and Needles', brief: `They have hides and smoke at ${to}, and nothing to cut or sew with. Carry a chest of trade goods there from ${port.name}.`, objective: `Carry trade goods to ${to}` });
  q.local = true; log.available.unshift(q); return q;
}

/** What is pinned up in this tavern: the town's own work first, then its neighbours', and the kinds mixed while there are kinds to mix. */
export function tavernBoard(world, portId, errand = null, n = 5) {
  const from = world.ports[portId], here = from ? portPosition(from) : world.playerPos || { x: 0, z: 0 }, way = new Map(world.quests.available.map((q) => { const p = world.ports[q.origin] && portPosition(world.ports[q.origin]); return [q, q === errand ? -3 : q.origin === portId ? (q.type === 'delivery' ? -2 : -1) : p ? Math.hypot(p.x - here.x, p.z - here.z) : 1e9]; }));
  const left = [...way.keys()].sort((a, b) => way.get(a) - way.get(b)), out = [], kinds = new Set();
  for (const q of left) if (out.length < n && !kinds.has(q.type)) { kinds.add(q.type); out.push(q); }
  for (const q of left) if (out.length < n && !out.includes(q)) out.push(q);
  return out;
}

export function refreshBoard(world) {
  // Add fresh contracts over time, keeping the board alive.
  const log = world.quests, today = Math.floor(world.time.totalDays);
  if (log.swept !== today) { // what the wars have settled comes off the board, and something else goes up
    log.swept = today; const stale = log.available.filter((q) => (q.type === 'conquest' ? !isPrey(world, world.ports[q.dest]) : q.type === 'delivery' ? world.unwelcome(world.ports[q.dest]) : moot(world, q)));
    if (stale.length) log.available = log.available.filter((q) => !stale.includes(q)).concat(stale.map((q) => generateQuest(world, QUEST_TEMPLATES.find((t) => t.id === q.template))));
  }
  if (world.time.totalDays - log.boardDay < 5) return;
  log.boardDay = world.time.totalDays;
  log.available = log.available.filter((q) => !spoiled(world, q));
  const template = world.rng.pick(QUEST_TEMPLATES);
  log.available.push(generateQuest(world, template));
  if (log.available.length > 48) log.available.splice(0, log.available.length - 48);
}

export function questSummary(world) {
  const log = world.quests;
  return {
    available: log.available.length,
    active: log.active.map((q) => ({ ...q, daysLeft: q.deadlineDay ? Math.max(0, Math.ceil(q.deadlineDay - world.time.totalDays)) : null })),
    completed: log.completed.length,
    failed: log.failed.length,
  };
}

/** Which way a place lies and how far, in round figures, for a captain with no chart open. */
export function whither(from, to) {
  if (!to) return null; const x = to.x - from.x, z = to.z - from.z; return { to: POINTS[((Math.round(Math.atan2(x, z) / (Math.PI / 4)) % 8) + 8) % 8], yards: Math.max(100, Math.round(Math.hypot(x, z) * 1.09 / 100) * 100) };
}

export function questMarkers(world) {
  const active = world.quests.active.map((q) => {
    const p = world.ports[q.dest], ship = ['bounty', 'intercept'].includes(q.type) && world.entities.find((e) => e.id === q.targetEntityId && e.alive); // a ship is where she is, not where she is bound
    return { quest: q, pos: ship ? { x: ship.x, z: ship.z } : p ? portPosition(p) : null, kind: q.type };
  });
  const v = world.flags?.voyage, to = v && !v.done && world.ports[v.dest]; if (to && ['market', 'chart', 'passage', 'sell', 'hands'].includes(v.step)) active.push({ quest: null, pos: portPosition(to), kind: 'voyage' }); // where the quartermaster is taking us
  return active.filter((m) => m.pos);
}
