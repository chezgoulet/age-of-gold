// The captain's dealings with the ship's company: prizes and who commands them,
// the posts, the people who come aft with a grievance, and the night they do not.
import { SHIP_BY_ID, GOOD_BY_ID } from '../sim/content.js';
import { ShipBody } from '../render/ship.js';
import { switchFlagship, sellPrize } from '../sim/combat.js';
import { setGoldCache, SPECIALIST_BY_ID } from '../sim/crew.js';
import { CREW } from '../sim/config.js';
import { face } from './ruin.js';
import { POSTS, COMPLAINT, Rising, accuse, answer, appoint, cruiseOdds, handled, inCompany, maroon, mendCost, oddsWord, prizeCrew, sendCruising, sendHands, setPost, strayRisk, forHire, signOn, fleetWages } from '../sim/company.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), fmt = (n) => Math.round(n).toLocaleString('en-US');
const WOMEN = new Set(['Moll', 'Nan', 'Bess', 'In\u00e9s', 'Marguerite', 'Amara']), isWoman = (n) => WOMEN.has(String(n).split(' ')[0]);
export const mood = (l) => (l < 25 ? 'sullen' : l < 45 ? 'grumbling' : l < 70 ? 'steady' : l < 88 ? 'loyal' : 'would follow you anywhere');
const stars = (n) => '\u2605'.repeat(n) + '\u2606'.repeat(Math.max(0, 5 - n));
const btn = (value, label, { kind = '', off = false } = {}) => `<button class="btn small ${kind}" data-action="company" data-value="${esc(value)}" ${off ? 'disabled' : ''}>${label}</button>`;

/** Every ship but your own, one line each. */
export const fleetRows = (w, sell = false) => (w.fleet || []).map((p, i) => `<div class="list-row"><div><strong>${esc(p.name)}</strong><span>${SHIP_BY_ID.get(p.classId)?.name} \u00b7 hull ${Math.round(100 * p.hull / p.hullMax)}% \u00b7 ${p.crew} hands \u00b7 ${p.master ? esc(p.master.name) : '<b class="forbid">no master</b>'} \u00b7 ${p.order === 'cruise' ? `cruising, ${Math.max(1, Math.ceil(p.voyage.due - w.time.totalDays))} nights` : inCompany(w).indexOf(p) < 3 ? 'in company' : 'astern'}</span></div><div class="row-btns">${btn(`ship:${i}`, 'Orders')}${sell && p.order !== 'cruise' ? `<button class="btn small ghost" data-action="sell-prize" data-value="${i}">Sell</button>` : ''}</div></div>`).join('') || '<p class="muted">Board a ship and take her, and she is yours to send where you like.</p>';
/** The posts, the strongbox and the specialists, for the crew page of the log. */
export function companyHTML(world) {
  const s = world.ship, cache = s.goldCache || 0, enough = s.crew * CREW.cacheGoldPerCrew, spec = Object.entries(s.specialists || {});
  return `<h3>The fleet</h3>${fleetRows(world)}<h3>Posts</h3><div class="posts">${Object.entries(POSTS).map(([k, P]) => { const h = (s.hands || []).find((x) => x.name === s.posts?.[k]); return `<div class="post ${h ? 'filled' : ''}"><strong>${P.name}</strong><span>${h ? `${esc(h.name)}, ${h.trade.toLowerCase()} ${stars(h.skill)}${h.trade === P.trade ? '' : ' <i>(not the trade)</i>'}` : `Wants a ${P.trade.toLowerCase()}`}</span><em>${P.desc}</em><div class="row-btns">${[...(s.hands || [])].filter((x) => x !== h && !Object.values(s.posts || {}).includes(x.name)).sort((a, b) => (b.trade === P.trade ? 10 : 0) + b.skill - (a.trade === P.trade ? 10 : 0) - a.skill).slice(0, 3).map((x) => btn(`post:${k}:${x.name}`, `${esc(x.name)} ${'\u2605'.repeat(x.skill)}`, { kind: x.trade === P.trade ? '' : 'ghost' })).join('')}</div></div>`; }).join('')}</div>
    <h3>Specialists</h3>${spec.map(([id, e]) => `<div class="list-row"><div><strong>${esc(e.name || SPECIALIST_BY_ID.get(id)?.name)}, ${SPECIALIST_BY_ID.get(id)?.name.toLowerCase()}</strong><span>${esc(SPECIALIST_BY_ID.get(id)?.desc)}${e.quirk ? ` ${esc(e.name.split(' ')[0])} ${esc(e.quirk)}.` : ''}</span></div><em>${(e.k ?? 1) > 1.2 ? 'a master' : (e.k ?? 1) < 0.8 ? 'learning' : 'able'}</em></div>`).join('') || '<p class="muted">None aboard. Look for them in taverns.</p>'}
    <h3>The strongbox</h3><div class="list-row"><div><strong>${fmt(cache)} gold lies in the great cabin, where everybody can see the lid</strong><span>Nobody burns a bank he has a share in. ${cache >= enough ? 'There is enough here that no crew of yours will rise.' : `At ${fmt(enough)} gold, a thousand for every hand, there can be no mutiny.`}</span></div><div class="row-btns">${btn('cache:1000', 'Add 1,000', { off: world.player.gold < 1000 })}${btn(`cache:${Math.max(0, enough - cache)}`, 'Fill it', { off: cache >= enough || world.player.gold < enough - cache })}${btn(`cache:${-cache}`, 'Empty it', { kind: 'ghost', off: !cache })}</div></div>`;
}
/** Those with a trade who are drinking in this tavern. */
export function hireHTML(world, port) {
  const s = world.ship; return forHire(world, port.id).map((c) => { const old = s.specialists?.[c.id], worse = old && (old.k ?? 1) >= c.k; return `<div class="list-row"><div><strong>${esc(c.name)}, ${c.trade.toLowerCase()}</strong><span>${c.grade === 'master' ? 'A master of it' : c.grade === 'green' ? 'Still learning' : 'Knows the work'}, and ${esc(c.quirk)}. ${esc(c.desc)}${old ? ` <i>${worse ? `${esc(old.name)} is as good.` : `Better than ${esc(old.name)}.`}</i>` : ''}</span></div><button class="btn small" data-action="hire-specialist" data-value="${c.id}" ${worse || world.player.gold < c.price ? 'disabled' : ''}>${c.price}g</button></div>`; }).join('') || '<p class="muted">Nobody with a trade is looking for a berth here just now. Come back in a few weeks, or try another port.</p>';
}

export class CompanyDesk {
  constructor(game) { this.g = game; this.prize = null; this.trouble = null; this.rise = null; }
  get w() { return this.g.world; }
  say(text, kind = 'info', ms = 6000) { this.g.ui.toast(text, kind, ms); }

  // ---------------------------------------------------------------- prizes
  openPrize(p, fresh = false) {
    if (!p || !this.w.fleet.includes(p)) return; this.prize = p; this.fresh = fresh; const w = this.w, s = w.ship, c = SHIP_BY_ID.get(p.classId), least = prizeCrew(p.classId), away = p.order === 'cruise', h = p.master;
    const hands = [...(s.hands || [])].sort((a, b) => b.skill * 14 + b.loyalty - a.skill * 14 - a.loyalty).slice(0, 5), risk = strayRisk(h), odds = cruiseOdds(p);
    this.g.ui.showScreen(`${this.g.ui.panelHeader(fresh ? `${p.name} is yours` : p.name, `${c?.name} \u00b7 ${c?.maxGuns} guns \u00b7 hull ${Math.round(p.hull / p.hullMax * 100)}% \u00b7 hold ${Object.entries(p.cargo || {}).map(([id, n]) => `${Math.round(n)}t ${GOOD_BY_ID.get(id)?.name.toLowerCase() || id}`).join(', ') || 'empty'}`)}
      ${away ? `<p class="flavor">She is out of sight, with ${esc(h?.name || 'nobody')} commanding. Look for her in about ${Math.max(1, Math.ceil(p.voyage.due - w.time.totalDays))} nights.</p>` : `
      <h3>Who commands her</h3>
      ${h ? `<div class="list-row chosen"><div><strong>${esc(h.name)}</strong><span>${h.trade} ${stars(h.skill)} \u00b7 ${esc(h.trait)}</span></div><em>${mood(h.loyalty)}</em></div>` : '<p class="muted">Nobody yet. Whoever goes leaves your own deck, with whatever they were good at.</p>'}
      ${hands.map((x) => `<div class="list-row"><div><strong>${esc(x.name)}</strong><span>${x.trade} ${stars(x.skill)} \u00b7 ${esc(x.trait)}${Object.entries(s.posts || {}).filter(([, n]) => n === x.name).map(([k]) => ` \u00b7 ${POSTS[k].name.toLowerCase()}`).join('')}</span></div><em>${mood(x.loyalty)}</em>${btn(`master:${x.name}`, h ? 'Instead' : 'Give her')}</div>`).join('')}
      <h3>Hands aboard her: ${p.crew} of ${p.crewMax}</h3><p class="muted">${least} can sail her. The more there are, the faster she loads. You keep ${s.crew} of ${s.crewMax}.</p>
      <div class="row-btns">${btn('hands:-10', '\u221210', { off: p.crew < 1 || s.crew >= s.crewMax })}${btn('hands:-1', '\u22121', { off: p.crew < 1 || s.crew >= s.crewMax })}${btn('hands:1', '+1', { off: s.crew <= 4 || p.crew >= p.crewMax })}${btn('hands:10', '+10', { off: s.crew <= 4 || p.crew >= p.crewMax })}</div>
      <h3>Orders</h3>
      <p class="flavor">${handled(p) && p.hull <= p.hullMax * 0.3 ? `She is too badly holed to go off alone. ${esc(h.name.split(' ')[0])} will patch her as you sail, or a shipyard will do it in a morning.` : handled(p) ? `On her own: ${oddsWord(odds).toLowerCase()}.${risk > 0.1 ? ` And ${esc(h.name.split(' ')[0])} is ${mood(h.loyalty)}. A ship is a great temptation to the ${mood(h.loyalty)}.` : ''}` : `She wants a master${p.crew < least ? ` and ${least - p.crew} more hands` : ''} before she can go anywhere without you.`}</p>`}
      ${away ? this.g.ui.actions([{ action: 'close-panel', label: 'Very well', kind: 'primary' }]) : `<div class="actions">${`<button class="btn primary" data-action="close-panel">Keep company with me</button>`}<button class="btn" data-action="company" data-value="cruise" ${handled(p) && p.hull > p.hullMax * 0.3 ? '' : 'disabled'}>Go and find us something (10 nights)</button><button class="btn" data-action="company" data-value="command">Shift my flag to her</button><button class="btn ghost" data-action="company" data-value="scuttle">Take off her people and sink her</button></div>`}`, { id: 'prize', className: 'fleet-screen', closeable: true });
  }
  openFleet() {
    const w = this.w, c = SHIP_BY_ID.get(w.ship.classId);
    this.g.ui.showScreen(`${this.g.ui.panelHeader('Your Fleet', `${w.fleet.length ? `${w.fleet.length} ship${w.fleet.length > 1 ? 's' : ''} besides your own` : 'One ship, so far'} \u00b7 ${fmt(fleetWages(w))} gold a month in their wages`)}
      <div class="list-row chosen"><div><strong>${esc(w.ship.name)}</strong><span>${c?.name} \u00b7 hull ${Math.round(w.ship.hull / w.ship.hullMax * 100)}% \u00b7 ${w.ship.crew} hands</span></div><em>your flag</em></div>
      ${fleetRows(w)}
      ${this.g.ui.actions([{ action: 'close-panel', label: 'Close' }])}`, { id: 'fleet', className: 'fleet-screen', closeable: true });
  }
  homecoming(r) {
    const g = this.g, title = { good: `${r.ship.name} is back`, thin: `${r.ship.name} is back, no richer`, bad: `${r.ship.name} is back, badly hurt`, lost: `${r.ship.name} is lost`, strayed: `${r.ship.name} is not coming back` }[r.kind];
    g.audio.sfx(r.kind === 'good' ? 'treasure' : r.kind === 'thin' ? 'ding' : 'error'); g.whenQuiet(() => g.ui.dialogue({ speaker: `${title}${r.ship.master && r.kind !== 'lost' && r.kind !== 'strayed' ? ` \u00b7 ${r.ship.master.name}` : ''}`, text: r.text, choices: [{ text: { good: 'Well done.', thin: 'The sea owes us one.', bad: 'Get the wounded below.', lost: 'Read their names tonight.', strayed: 'I will know that ship again.' }[r.kind] }] }), 4000);
  }

  // ---------------------------------------------------------------- grievances
  guest(name, kin = 'hand') { this.g._guest = { kind: 'crew', female: isWoman(name), kin }; this.g.leaveRoom(); }
  head(ev) { // something has come to a head
    if (ev.type === 'kept') { this.say('You kept your word, and the whole ship knows it.', 'good', 7000); return; } if (ev.type === 'broken') { this.say('The week is out, and you did not do what you said. Nobody mentions it. That is worse.', 'bad', 8000); return; }
    this.trouble = ev; this.g.whenQuiet(() => (ev.type === 'robin' ? this.robin() : this.deputation()), 4000);
  }
  deputation(said = null) {
    const { id, who } = this.trouble, C = COMPLAINT[id], w = this.w, cost = mendCost(w, id); if (!said) { this.guest(who); this.g.audio.sfx('door'); }
    this.g.ui.showScreen(`${this.g.ui.panelHeader('A Word, Captain', `${who}, for the hands`)}${said ? `<p class="kin-says">${esc(said)}</p>${this.g.ui.actions([{ action: 'close-panel', label: 'Carry on', kind: 'primary' }])}`
      : `<p class="flavor">${esc(who)} comes aft with a hat in both hands. Nobody sends the worst of them for this. They send the best.</p><p class="kin-says">\u201C${esc(C.say.replace('{n}', w.ship.crew > 20 ? 'A good many' : 'Some'))}\u201D</p><div class="choices"><button class="choice-btn" data-action="company" data-value="answer:mend" ${w.player.gold < cost ? 'disabled' : ''}>${C.mend} (${fmt(cost)} gold)</button><button class="choice-btn" data-action="company" data-value="answer:promise">\u201C${C.promise}. You have my word.\u201D</button><button class="choice-btn" data-action="company" data-value="answer:refuse">\u201CThe sea is wide, and the pay is what it is. Go forward.\u201D</button></div>`}`, { id: 'trouble', className: 'mercy-screen', closeable: !!said });
  }
  robin(said = null, name = null) {
    const R = this.trouble.ring || {}, w = this.w, of = (n) => (w.ship.hands || []).find((h) => h.name === n); if (!said && !name) { const loyal = (w.ship.hands || []).filter((h) => !R.names.includes(h.name)).sort((a, b) => b.loyalty - a.loyalty)[0]; this.messenger = loyal?.name || 'The cook'; this.guest(this.messenger); this.g.audio.sfx('door'); }
    this.g.ui.showScreen(`${this.g.ui.panelHeader('A Round Robin', 'Found nailed to the mainmast')}${said ? `<p class="kin-says">${esc(said)}</p>${this.g.ui.actions([{ action: 'close-panel', label: 'Carry on', kind: 'primary' }])}`
      : name ? `<p class="kin-says">${esc(name)}, you think.</p><p class="muted">You had better be right.</p><div class="choices"><button class="choice-btn" data-action="company" data-value="accuse:talk:${esc(name)}">Send for ${esc(name.split(' ')[0])}, alone, and bring a bottle</button><button class="choice-btn" data-action="company" data-value="accuse:boat:${esc(name)}">Put ${esc(name.split(' ')[0])} over the side in a boat</button><button class="choice-btn" data-action="company" data-value="robin">Look at the paper again</button></div>`
      : `<p class="flavor">${esc(this.messenger)} brings it to you folded. They have signed it in a ring, so that no name stands first. It says the ship is unhappy, and that you know why.</p><ul class="clues">${R.clues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><h3>Who began it?</h3>${R.names.map(of).filter(Boolean).map((h) => `<div class="list-row"><div><strong>${esc(h.name)}</strong><span>${h.trade} \u00b7 of ${esc(h.from)} \u00b7 ${stars(h.skill)}</span></div>${btn(`suspect:${h.name}`, 'This one')}</div>`).join('')}<div class="choices"><button class="choice-btn" data-action="company" data-value="burn">Burn it, and say nothing</button></div>`}`, { id: 'trouble', className: 'mercy-screen', closeable: !!said });
  }
  rising() {
    if (this.rise) return; this.rise = new Rising(this.w); const g = this.g; g.whenQuiet(() => { g._guest = { kind: 'pirate', female: isWoman(this.rise.lead.name), rising: true }; g.leaveRoom(); g.audio.sfx('bell'); g.audio.setMode('tense', 0.9); this.deck(); }, 4000);
  }
  deck(to = null, said = null) {
    const R = this.rise, tag = (x) => `<span class="${x.with ? 'with' : x.wavers ? 'wavers' : 'against'}">${esc(x.h.name)}</span>`, pct = Math.round(R.share * 100);
    this.g.ui.showScreen(`${this.g.ui.panelHeader('Mutiny', `${R.lead.name}, ${R.lead.trade.toLowerCase()}, with a cutlass`)}
      <p class="flavor">${said ? esc(said) : `They come aft in the middle watch with lanterns, and ${esc(R.lead.name)} comes first. \u201CWe signed articles, Captain. You did not keep them. Stand away from the wheel.\u201D`}</p>
      <div class="sides"><div class="bar"><i style="width:${pct}%"></i></div><p>${pct}% of the ship is behind you${R.broken ? '. They can count.' : `. At 62% they will not fight.`}</p><p>${R.sides.map(tag).join(' ')}</p></div>
      ${R.broken ? `<div class="choices"><button class="choice-btn" data-action="company" data-value="deck:broken">\u201CLook behind you, ${esc(R.lead.name.split(' ')[0])}.\u201D</button></div>`
      : to ? `<p class="kin-says">${esc(to)} will not meet your eye.</p><div class="choices">${R.appeals(to).map((o, i) => `<button class="choice-btn" data-action="company" data-value="appeal:${i}:${esc(to)}">${esc(o.text)}</button>`).join('')}</div>`
      : `${R.words ? `<h3>You have breath for ${R.words === 2 ? 'two of them' : 'one more'}</h3><div class="row-btns">${R.pick.filter((x) => !R.said.includes(x.h.name)).map((x) => btn(`call:${x.h.name}`, `Call on ${esc(x.h.name)}`)).join('') || '<span class="muted">There is nobody left who might listen.</span>'}</div>` : ''}<div class="choices"><button class="choice-btn" data-action="company" data-value="deck:fight">Draw, and settle it with ${esc(R.lead.name)} (${R.foe > 6 ? 'who has the deck behind them' : R.foe > 4.6 ? 'who keeps glancing round' : 'who is already losing them'})</button><button class="choice-btn" data-action="company" data-value="deck:yield">Give them what they came for</button></div>`}`, { id: 'rising', className: 'mercy-screen', closeable: false });
  }
  settle(how) {
    const g = this.g, w = this.w, R = this.rise, res = R.settle(how); this.rise = null; g.ui.hideScreen(); g.leaveRoom(); g.audio.setMode('sail', 0.4); w.log(res.text, 'crew');
    if (res.kind === 'marooned') { maroon(w, R); face(g, 'mutiny', () => { const port = w.nearestPort(g.body.x, g.body.z, 1e9)?.port; g.cross('Second Chance', 'A beach, a bottle and a compass. Three weeks later, somebody else\u2019s old sloop.', () => { if (g.mode === 'port') g.leavePort(); if (port) g.placeShipAt(port.id, 1.2); g.ensurePlayerVisual(); g.mode = 'sail'; this.say(res.text, 'bad', 11000); g.autosave(); }); }); return; }
    g.ui.banner({ broken: 'Nobody follows him', won: 'The deck is yours', parted: 'They go their own way' }[res.kind].replace('him', isWoman(R.lead.name) ? 'her' : 'him')); this.say(res.text, res.kind === 'parted' ? 'bad' : 'good', 10000); g.autosave();
  }

  act(value) {
    const g = this.g, w = this.w, [verb, a, ...rest] = String(value).split(':'), b = rest.join(':');
    switch (verb) {
      case 'post': setPost(w.ship, a, b); g.audio.sfx('click'); (g.uiState.logTab = 'crew', g.openLog()); break;
      case 'cache': { const r = setGoldCache(w, (w.ship.goldCache || 0) + Number(a)); this.say(r.ok ? `The strongbox holds ${fmt(r.cache)} gold.` : r.reason, r.ok ? 'gold' : 'bad', 3000); if (r.ok) g.audio.sfx('coin'); (g.uiState.logTab = 'crew', g.openLog()); break; }
      case 'ship': this.openPrize(w.fleet[Number(a)]); break;
      case 'master': appoint(w.ship, this.prize, a); g.audio.sfx('click'); this.openPrize(this.prize, this.fresh); break;
      case 'hands': sendHands(w, this.prize, Number(a)); this.openPrize(this.prize, this.fresh); break;
      case 'cruise': { const r = sendCruising(w, this.prize); this.say(r.ok ? `${this.prize.name} hauls her wind and stands away. Ten nights.` : r.reason, r.ok ? 'good' : 'bad'); if (r.ok) g.closePanel(); break; }
      case 'command': { const at = { x: this.prize.x, z: this.prize.z, heading: this.prize.heading }, i = w.fleet.indexOf(this.prize), r = switchFlagship(w, i); if (!r.ok) { this.say(r.reason, 'bad'); break; } if (g.mode === 'sail') { const near = Number.isFinite(at.x) && Math.hypot(at.x - g.body.x, at.z - g.body.z) < 800; const old = w.fleet.at(-1); old.x = g.body.x; old.z = g.body.z; old.heading = g.body.heading; g.body = new ShipBody({ x: near ? at.x : g.body.x, z: near ? at.z : g.body.z, heading: near ? at.heading || 0 : g.body.heading, classId: w.ship.classId, ocean: g.ocean }); } g.ensurePlayerVisual(); g.closePanel(); this.say(`Your flag goes up in ${w.ship.name}. Your people come across with their chests.`, 'gold'); break; }
      case 'scuttle': { const p = this.prize, back = Math.min(p.crew, w.ship.crewMax - w.ship.crew); w.ship.crew += back; if (p.master) w.ship.hands.push(p.master); w.fleet = w.fleet.filter((q) => q !== p); for (const [id, n] of Object.entries(p.cargo || {})) { const room = Math.floor(((SHIP_BY_ID.get(w.ship.classId)?.cargo || 0) - Object.entries(w.ship.cargo).reduce((t, [k, q]) => t + q * (GOOD_BY_ID.get(k)?.weight || 1), 0)) / (GOOD_BY_ID.get(id)?.weight || 1)), t = Math.max(0, Math.min(n, room)); if (t) w.ship.cargo[id] = (w.ship.cargo[id] || 0) + t; } g.closePanel(); this.say(`${p.name} goes down with her sails set. What was worth carrying is in your hold.`); break; }
      case 'answer': { const r = answer(w, this.trouble.id, a); if (!r.ok) this.say(r.reason, 'bad'); else { if (a === 'mend') g.audio.sfx('coin'); this.deputation(r.text); } break; }
      case 'suspect': this.robin(null, a); break; case 'robin': this.robin(null, null); break;
      case 'accuse': { const r = accuse(w, b, a); g.audio.sfx(r.right ? 'ding' : 'error'); this.robin(r.text); break; }
      case 'burn': w.ship.trouble.ring = null; w.log('A round robin went into the galley fire unread, or so you said.', 'crew'); g.closePanel(); break;
      case 'call': this.deck(a); break;
      case 'appeal': { const o = this.rise.appeals(b)[Number(a)], t = this.rise.appeal(b, o.right); g.audio.sfx(o.right ? 'ding' : 'error'); this.deck(null, t); break; }
      case 'deck': if (a === 'broken') this.settle('broken'); else if (a === 'yield') this.settle('lost'); else g.mutinyDuel(this.rise, (won) => this.settle(won ? 'won' : 'lost')); break;
      default:
    }
  }
  sell(i) { return sellPrize(this.w, i); }
  hire(portId, id) { return signOn(this.w, portId, id); }
}
