// The state of the crowns, on one page of the log: how each of them stands and
// what it thinks of you, who is sore with whom and why, and what there is in it
// for a captain who can read a chart.
import { PAIRS, OLD, quarrel, mood, crownsReport, chances, enemiesOf, envoyTerms, envoyPort } from '../sim/affairs.js';
import { PERKS, nextHonour, honourOf } from '../sim/honours.js';
import { TheNation, theNation } from '../sim/nations.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), fmt = (n) => Math.round(n).toLocaleString('en-US');
const MOOD = { war: 'At war', bitter: 'Close to war', uneasy: 'Uneasy', quiet: 'At peace' }, COLOUR = { England: '#c8443c', France: '#5b7fd0', Spain: '#d9a93a', Netherlands: '#d97a35' };
const towns = (n) => (n === 1 ? '1 town' : `${n} towns`);
/** The next step up, and what it still wants. */
export function honourLine(world, nation) {
  const next = nextHonour(world, nation); if (!next) return 'She has nothing higher to give you.';
  return next.left > 0 ? `${next.name} next: ${fmt(next.left)} more in service.` : next.ready ? `${next.name} is yours for the asking. See any of her governors.` : `${next.name} next, when she likes you better (${next.rep} reputation).`;
}
export function crownsHTML(world) {
  const cards = crownsReport(world).map((r) => `<div class="crown-card" style="--flag:${COLOUR[r.nation]}"><strong>${r.nation}</strong><p>${towns(r.towns)}${r.rich ? `, ${r.rich} rich` : ''} \u00b7 ${r.wars.length ? `at war with ${r.wars.map(theNation).join(' and ')}` : 'at peace'}</p>
    <p>${r.honour ? `You are her ${r.honour.name}.` : 'You hold no rank with her.'} Reputation ${r.rep}.${r.shunned ? ' <em class="bad">Her harbours are closed to you.</em>' : ''}</p><div class="bar"><div class="fill" style="width:${r.next ? Math.min(100, Math.round(100 * r.next.service / r.next.need)) : 100}%;background:var(--flag)"></div></div><p class="muted">${honourLine(world, r.nation)}</p></div>`).join('');
  const rows = PAIRS.map(([a, b]) => ({ a, b, q: quarrel(world, a, b), m: mood(world, a, b) })).sort((x, y) => (y.m === 'war') - (x.m === 'war') || y.q.sore - x.q.sore).map(({ a, b, q, m }) => `<div class="quarrel ${m}"><span>${a} \u00b7 ${b}</span><div class="bar"><div class="fill" style="width:${m === 'war' ? 100 : Math.round(q.sore)}%"></div></div><b>${MOOD[m]}</b>${q.cause ? `<p class="muted">Over ${esc(q.cause.text)}, ${q.cause.year}.${q.cause.mine ? ' That was you.' : ''}</p>` : m === 'quiet' ? '' : `<p class="muted">An old sore: ${esc(OLD[[a, b].sort().join('|')])}.</p>`}</div>`).join('');
  const news = chances(world);
  return `<div class="crowns"><h3>Worth a captain\u2019s while</h3>${news.map((c) => `<p class="chance">${esc(c.text)}</p>`).join('') || '<p class="muted">Nothing is stirring. It will not last.</p>'}
    <h3>The four crowns</h3><div class="crown-grid">${cards}</div><h3>Who is sore with whom</h3>${rows}
    <p class="muted">Prizes taken under a crown\u2019s letter, raids and lost towns make a quarrel worse. Envoys and stopped dispatches make it better. Service is prizes, errands, envoys, blockades broken and towns taken, and a governor confers what it has earned.</p></div>`;
}
/** Envoys, as a governor will offer them. */
export function envoyRows(world, port) {
  return enemiesOf(world, port.owner).map((foe) => { const t = envoyTerms(world, port.owner, foe), to = envoyPort(world, port, foe), no = world.reputation(port.owner) < t.rep ? `needs ${t.rep} reputation` : world.player.gold < t.gold ? 'you cannot pay' : world.quests.active.some((q) => q.envoy) ? 'you have an envoy aboard' : ''; return to && `<div class="list-row"><div><strong>Carry an envoy, and end the war with ${esc(theNation(foe))}</strong><span>${fmt(t.gold)} gold in presents, ${fmt(Math.round(t.gold * 1.4))} back when he lands at ${esc(to.name)}${no ? ` \u00b7 ${no}` : ''}</span></div><button class="btn small" data-action="carry-envoy" data-value="${foe}" ${no ? 'disabled' : ''}>Take him</button></div>`; }).filter(Boolean).join('');
}
/** What the governor has just hung round your neck, and where you stand. */
export function honourHTML(world, port, given) {
  const h = honourOf(world, port.owner); return `${given ? `<div class="honour"><strong>${TheNation(port.owner)} makes you ${given.name}.</strong><p>${given.acres} acres go with it. ${PERKS[given.id]}</p></div>` : ''}<p class="muted">${h ? `Rank: ${h.name}. ` : ''}${honourLine(world, port.owner)}</p>`;
}
