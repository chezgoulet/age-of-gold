// The mods corner of the settings screen.
import { readMod, applyMod } from '../sim/mods.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const modsHTML = (mods = []) => `<h3>Mods</h3><p class="muted">A mod is a JSON file of ships, goods or items.</p>${mods.map((m, i) => `<div class="list-row"><div><strong translate="no">${esc(m.name)}</strong><span>${m.count} added</span></div><button class="btn small ghost" data-action="mod-remove" data-value="${i}">Remove</button></div>`).join('')}<button class="btn small" data-action="mod-add">Add a mod</button>`;

export function pickMod(game) {
  const box = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', id: 'mod-file', hidden: true });
  document.getElementById('mod-file')?.remove(); document.body.appendChild(box);
  box.addEventListener('change', async () => { const f = box.files?.[0]; box.remove(); if (!f) return; takeMod(game, f.size > 400000 ? 'x'.repeat(400001) : await f.text(), f.name.replace(/\.json$/i, '')); });
  box.click();
}
export function takeMod(game, text, file) {
  const mod = readMod(text, file); if (!mod.ok) { game.ui.toast(`That mod could not be read. ${mod.errors.slice(0, 3).join('; ')}`, 'bad', 8000); return false; }
  applyMod(mod); const list = game.settings.data.mods = (game.settings.data.mods || []).filter((m) => m.name !== mod.name); list.push({ name: mod.name, count: mod.count, content: mod.content }); game.settings.save();
  game.ui.toast(mod.errors.length ? `Mod added, but some of it was left out. ${mod.errors.slice(0, 3).join('; ')}` : 'Mod added.', mod.errors.length ? 'info' : 'good', 6000);
  if (game.ui.currentPanel === 'settings') game.ui.settingsScreen(game.settings); return true;
}
export function dropMod(game, i) { game.settings.data.mods.splice(Number(i), 1); game.settings.save(); game.ui.settingsScreen(game.settings); game.ui.toast('Mod removed. Its goods and ships leave when the game is next opened.', 'info', 6000); }
