// Mods: a JSON file the player picks in the settings, checked entry by entry
// before it is allowed anywhere near the registry.
import { registerContent } from './content.js';

const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b, ID = /^[a-z][a-z0-9_]{1,40}$/;
const KINDS = {
  ships: { need: { price: [1, 1e6], length: [6, 80], beam: [1, 20], draft: [0.2, 8], masts: [1, 4], maxGuns: [0, 120], maxCrew: [2, 900], cargo: [1, 2000], speed: [2, 25], turn: [0.1, 6], hull: [10, 5000], armor: [0, 100], eraMin: [1500, 1800] }, text: ['name', 'class', 'rig'], list: 'nations' },
  goods: { need: { base: [1, 5000], weight: [0.1, 20] }, text: ['name'] },
  items: { need: { price: [0, 1e6] }, text: ['name', 'type'], types: ['upgrade', 'instrument', 'tool', 'curio', 'gift', 'social'] },
};
/** Names end up in the page, so nothing in a mod may carry markup, and nothing may touch an object's prototype. */
function clean(v, depth = 0) {
  if (typeof v === 'string') return v.replace(/[<>&"`]/g, '').slice(0, 400); if (v === null || typeof v !== 'object') return typeof v === 'number' && !Number.isFinite(v) ? 0 : v; if (depth > 4) return null;
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => clean(x, depth + 1));
  return Object.fromEntries(Object.entries(v).filter(([k]) => /^\w{1,40}$/.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k)).map(([k, x]) => [k, clean(x, depth + 1)]));
}

/** Read a mod. Good entries are kept and bad ones named, so that one slip does not lose the rest. */
export function readMod(text, file = 'mod') {
  const errors = [], content = {}; let raw;
  if (String(text).length > 400000) return { ok: false, errors: ['The file is too large.'] };
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ['The file is not valid JSON.'] }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['The file is not a mod.'] };
  for (const [kind, rule] of Object.entries(KINDS)) for (const x of Array.isArray(raw[kind]) ? raw[kind].slice(0, 100) : []) {
    const e = clean(x), bad = !e || typeof e !== 'object' || !ID.test(e.id || '') ? 'id' : rule.text.find((k) => typeof e[k] !== 'string' || !e[k]) || Object.entries(rule.need).find(([k, [a, b]]) => !num(e[k], a, b))?.[0] || (rule.list && !(Array.isArray(e[rule.list]) && e[rule.list].length) ? rule.list : null) || (rule.types && !rule.types.includes(e.type) ? 'type' : null);
    if (bad) errors.push(`${kind}/${e?.id || '?'}: ${bad}`); else (content[kind] ||= []).push(e);
  }
  const count = Object.values(content).reduce((n, l) => n + l.length, 0);
  if (!count) return { ok: false, errors: errors.length ? errors : ['There are no ships, goods or items in it.'] };
  return { ok: true, name: clean(String(raw.name || file)).slice(0, 60), count, content, errors };
}
export function applyMod(mod) { for (const kind of Object.keys(KINDS)) if (mod?.content?.[kind]?.length) registerContent(kind, mod.content[kind]); }
