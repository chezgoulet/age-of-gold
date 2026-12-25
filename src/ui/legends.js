// The famous, at their table in the tavern: what they say, and the two ways to hire them.
import { SHIP_BY_ID } from '../sim/content.js';
import { legendsAshore, consortPrice, tradeOf, vesselOf } from '../sim/legends.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), fmt = (n) => Math.round(n).toLocaleString('en-US');
const SERVES = { Gunner: 'gunner', Fighter: 'fighter', Fiddler: 'heart of the crew', Helmsman: 'helmsman' };
export function legendsHTML(world, port) {
  const list = legendsAshore(world, port.id); if (!list.length) return ''; const gold = world.player.gold, day = Math.floor(world.time.totalDays);
  return `<h3>Legends Ashore</h3>${list.map((l) => { const at = consortPrice(l), full = (world.fleet || []).length >= 8; return `<div class="legend-card"><strong translate="no">${esc(l.name)}</strong><p>${esc(l.desc)}</p><p class="says">\u201c${esc(l.lines[day % l.lines.length])}\u201d</p>
    <button class="btn small" data-action="recruit-legend" data-value="${l.id}:officer" ${gold < l.recruitCost ? 'disabled' : ''}>Sign on as ${SERVES[tradeOf(l)]} \u00b7 ${fmt(l.recruitCost)}g</button>
    <button class="btn small" data-action="recruit-legend" data-value="${l.id}:consort" title="${esc(vesselOf(l))}, ${esc(SHIP_BY_ID.get(l.ship)?.name)}" ${gold < at || full ? 'disabled' : ''}>Sail in company \u00b7 ${esc(SHIP_BY_ID.get(l.ship)?.name)} \u00b7 ${fmt(at)}g</button></div>`; }).join('')}`;
}
