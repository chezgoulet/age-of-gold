// What a night raid is for: who is in the cells, and what the governor has left
// on his desk. Everything read there is true of the running world.
import { hashString } from '../core/rng.js';
import { NEMESES, PORT_BY_ID } from './content.js';
import { townName } from './gossip.js';
import { directions, giveChart, noteLead, rumourLead } from './clues.js';
import { bringHome, kinPrisoner } from './kin.js';
import { unfoundTreasures } from './treasure.js';

const GAOL = 90, DESK = 120; // days before the cells fill, and before there is anything new to read

/** The man in the cell tonight, or null while it stands empty. */
export function prisonerIn(world, portId) {
  const port = world.ports[portId], day = world.time.totalDays; if (!port) return null;
  const quest = (world.quests?.active || []).some((q) => q.type === 'rescue' && q.dest === portId), kin = kinPrisoner(world, portId); if (kin) return { ...kin, quest };
  if (port.gaolDay != null && day - port.gaolDay < GAOL && !quest) return null;
  const h = hashString(`${world.seed}:${portId}:${Math.floor((port.gaolDay ?? 0))}`), kind = ['hand', 'heir', 'smuggler', 'hand'][h % 4];
  return { name: townName(world.player.nation, false, h >>> 3), kind, quest };
}
const WHO = {
  hand: 'a topman taken off a prize, waiting on the hangman',
  heir: 'a merchant\u2019s son, held until his father remembers to pay',
  smuggler: 'a smuggler who knows one thing too many',
};
export const describePrisoner = (p) => (p.kin ? `${p.name}, your own ${p.kin}` : `${p.name}, ${WHO[p.kind]}`);

/** He is aboard. Pay what is owed. */
export function deliverPrisoner(world, portId, p = prisonerIn(world, portId)) {
  if (!p) return null;
  if (p.kin) return { ...p, home: bringHome(world, p.kin, 'raid'), text: `${p.name} is in the boat, and does not let go of your sleeve.` };
  world.ports[portId].gaolDay = world.time.totalDays; const ship = world.ship;
  if (p.kind === 'heir') { const gold = 500 + hashString(p.name) % 7 * 100; world.player.gold += gold; return { ...p, text: `${p.name}\u2019s father pays ${gold} gold to have him back, and asks no questions about the damp.` }; }
  if (p.kind === 'smuggler') {
    const mapped = new Set((world.quests.maps || []).map((m) => m.treasureId)), t = unfoundTreasures(world).filter((x) => !mapped.has(x.id))[0];
    if (t && giveChart(world, t.id)) return { ...p, chart: t.id, text: `${p.name} pays the way smugglers do: with somebody else\u2019s chart. ${t.name}, near ${PORT_BY_ID.get(t.nearPort)?.name || 'these waters'}.` };
  }
  const add = Math.max(0, Math.min(3, (ship.crewMax || 0) - ship.crew)); ship.crew += add; ship.morale = Math.min(100, ship.morale + 6);
  return { ...p, text: add ? `${p.name} signs the articles, and so do two friends who were in the next cell. The hands cheer you up the side.` : `${p.name} is a berth you have not got, but the hands cheer you up the side.` };
}

/** Is there anything new on the governor\u2019s desk? */
export const papersIn = (world, portId) => { const d = world.ports[portId]?.papersDay; return d == null || world.time.totalDays - d >= DESK; };
/** What a governor's daughter hears at breakfast about the worst man on the Main. */
export function villainNews(world) {
  for (const e of world.entities || []) { const n = e.alive && e.nemesisId && NEMESES.find((x) => x.id === e.nemesisId), st = n && world.nemesisState?.[n.id]; if (!st || st.defeated) continue; const d = directions({ x: e.x, z: e.z }); st.lastSeen = d.port || st.lastSeen; return `\u201C${n.name} was sighted this week ${d.text}. Father burned the letter. I had read it.\u201D`; }
  const n = NEMESES.find((x) => { const st = world.nemesisState?.[x.id]; return st && !st.defeated && st.lastSeen && PORT_BY_ID.get(st.lastSeen); });
  return n ? `\u201C${n.name} has been putting in at ${PORT_BY_ID.get(world.nemesisState[n.id].lastSeen).name}. You did not hear it from me.\u201D` : null;
}
/** Read them. Every line can be acted on. */
export function readPapers(world, portId) {
  const port = world.ports[portId]; if (!papersIn(world, portId)) return null; port.papersDay = world.time.totalDays;
  const lines = [], at = (e) => directions({ x: e.x, z: e.z }).text;
  for (const e of world.entities || []) {
    if (!e.alive || !e.nemesisId || lines.length) continue; const n = NEMESES.find((x) => x.id === e.nemesisId); if (n) { lines.push(`${n.name} was sighted this week ${at(e)}.`); const st = world.nemesisState?.[n.id]; if (st) st.lastSeen = directions(e).port; }
  }
  const rich = (world.entities || []).filter((e) => e.alive && (e.kind === 'treasure' || e.kind === 'merchant')).sort((a, b) => (b.valuable || 0) - (a.valuable || 0))[0];
  if (rich) lines.push(`${{ England: 'An English', France: 'A French', Spain: 'A Spanish', Netherlands: 'A Dutch' }[rich.nation] || 'A'} ${rich.kind === 'treasure' ? 'treasure ship' : 'merchantman, deep laden,'} was last reported ${at(rich)}${rich.goalPort ? `, bound for ${PORT_BY_ID.get(rich.goalPort)?.name}` : ''}.`);
  const lead = rumourLead(world, portId); if (lines.length < 3 && lead && noteLead(world, lead.id)) lines.push(`A friar in ${PORT_BY_ID.get(lead.port)?.name} has been asking after painted skins. It goes in your notes.`);
  const gold = 150 + (port.wealth || 2) * 40; world.player.gold += gold; lines.push(`And ${gold} gold in the drawer, for the trouble.`);
  return { lines, gold };
}
