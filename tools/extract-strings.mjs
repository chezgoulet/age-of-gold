#!/usr/bin/env node
// Gathers every piece of English the player can read into src/locales/en.json, the catalogue that the other languages are
// written against. Text is taken as it reaches the page: a template's holes become {0}, {1}..., and markup splits it.
//   node tools/extract-strings.mjs          write the catalogue and say how much each language covers
//   node tools/extract-strings.mjs --todo   list what a language still lacks:  --todo es [ui|game|sim|scene|data]
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'rolldown/parseAst';

const LISTS = { ui: ['src/ui'], game: ['src/game'], sim: ['src/sim', 'src/core'], scene: ['rooms', 'happenings', 'port', 'townplan'].map((f) => `src/render/${f}.js`), data: ['src/data'] };
const files = (d) => (d.endsWith('.js') ? [d] : readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)])));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&times;/g, '×').replace(/&mdash;/g, '—');

/** Text as separate nodes on the page: cut at tags, trimmed, holes numbered afresh. */
export function pieces(raw) {
  return raw.replace(/<[^<>]*>/g, '\u0001').replace(/<[^<>]*$/, '\u0001').replace(/^[^<>]*?"[^<>]*>/, '\u0001').split('\u0001').map((s) => { let n = 0; return decode(s).replace(/\u0002/g, () => `{${n++}}`).replace(/\s+/g, ' ').trim(); }).filter(readable);
}
/** Is this something a person reads, and not a key, a colour, a path or a selector? */
export function readable(s) {
  const bare = s.replace(/\{\d+\}/g, '').trim(); if (!/[A-Za-z]{2}/.test(bare)) return false;
  if (/^(#|\.|--|\(pointer|https?:|\/|data:|rgba?\(|url\(|assets\/)/.test(bare) || /[{}=]|=>|:[^;]*;|;$|\w;\w|\bvar\b|\bvec\d|px\b|\bdeg\b|vh\b|ease-/.test(bare) || /^[\w-]+\.(js|json|glb|png|webp|bin|ogg|mp3|hdr)$/.test(bare)) return false;
  if (/^[MLCQZHV][\d.\s,-]/.test(bare) || /^[a-z0-9]+([A-Z_:./-][A-Za-z0-9_:./-]*)*$/.test(bare)) return false; // a path, or an identifier
  if (/\bease$|\w-screen\b|^M\{\d|^(Test|QA) |^YXZ$|^\{\d\}>/.test(s)) return false; // style, classes, drawing and test names
  if (/^(Key|Digit|Arrow|Mouse|Gamepad|Shift|Control)[A-Z0-9]\w*$/.test(bare)) return false;
  return /\s/.test(bare) || /^[A-ZÉ][a-zé’'-]+[.!?:…]?$/.test(bare) || /^[A-Z]{3,}$/.test(bare);
}
function walk(n, visit, up = null) { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach((k) => walk(k, visit, up)); return; } if (n.type) { if (visit(n, up) === false) return; } for (const k in n) if (k !== 'type' && typeof n[k] === 'object') walk(n[k], visit, n.type ? n : up); }

export function fromCode(src) {
  const out = new Set(), take = (raw) => pieces(raw).forEach((p) => out.add(p));
  walk(parseAst(src), (n, up) => {
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return false;
    if (n.type === 'CallExpression' && !(n.callee.property?.name === 'log' && !/^(console|Math)$/.test(n.callee.object?.name)) && /^(querySelector(All)?|getElementById|addEventListener|warn|error|log|getContext|startsWith|includes|endsWith|test|play|cue|hashSeed|\$)$/.test(n.callee.property?.name || n.callee.name || '')) { n.arguments.forEach((a) => { if (!/Literal$/.test(a.type)) walk(a, visitIn, n); }); return false; }
    return visitIn(n, up);
  });
  function visitIn(n, up) {
    if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) return false; // a comparison
    if (n.type === 'ThrowStatement') return false;
    if (n.type === 'VariableDeclarator' && /^PAINTED_/.test(n.id.name || '')) return false; // lettering on a wall, in the language of whoever painted it
    if (n.type === 'BinaryExpression' && n.operator === '+') { const s = joined(n); if (s) { take(s); walkHoles(n); return false; } }
    if (n.type === 'TemplateLiteral') { take(n.quasis.map((q) => q.value.cooked).join('\u0002')); return true; }
    if (n.type === 'Literal' && typeof n.value === 'string') { if (up?.type === 'Property' && up.key === n) return true; take(n.value); }
    return true;
  }
  function joined(n) { if (n.type === 'BinaryExpression' && n.operator === '+') { const a = joined(n.left), b = joined(n.right); return a === null && b === null ? null : (a ?? '\u0002') + (b ?? '\u0002'); } if (n.type === 'Literal' && typeof n.value === 'string') return n.value; if (n.type === 'TemplateLiteral') return n.quasis.map((q) => q.value.cooked).join('\u0002'); return null; }
  function walkHoles(n) { if (n.type === 'BinaryExpression' && n.operator === '+') { walkHoles(n.left); walkHoles(n.right); } else if (n.type === 'TemplateLiteral') n.expressions.forEach((e) => walk(e, visitIn, n)); else if (n.type !== 'Literal') walk(n, visitIn, n); }
  return [...out];
}
export function fromData(value, out = new Set()) { if (typeof value === 'string') pieces(value.replace(/\{[a-z]\w*\}/gi, '\u0002')).forEach((p) => out.add(p)); else if (value && typeof value === 'object') Object.values(value).forEach((v) => fromData(v, out)); return [...out]; }

export function catalogue() {
  const out = {};
  for (const [list, dirs] of Object.entries(LISTS)) { const seen = new Set(); for (const d of dirs) for (const f of files(d).sort()) { if (/character_styles|garment_recipes|i18n\.js|replay\.js|playstyles\.js|officers\.js/.test(f)) continue; const txt = readFileSync(f, 'utf8'); if (f.endsWith('.json')) fromData(JSON.parse(txt)).forEach((s) => seen.add(s)); else if (f.endsWith('.js')) fromCode(txt).forEach((s) => seen.add(s)); } out[list] = [...seen]; }
  const html = readFileSync('index.html', 'utf8').replace(/[\s\S]*<body>/, '').replace(/<script[\s\S]*/, ''); out.ui = [...new Set([...pieces(html), ...out.ui])];
  const had = new Set(); for (const k in out) out[k] = out[k].filter((s) => !had.has(s) && had.add(s)); return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const all = catalogue(), [, , flag, lang, only] = process.argv, table = (l) => (existsSync(`src/locales/${l}.json`) ? JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8')) : {});
  if (flag === '--todo') { const t = table(lang); for (const k in all) if (!only || only === k) all[k].filter((s) => !(s in t)).forEach((s) => console.log(s)); } else {
    writeFileSync('src/locales/en.json', `${JSON.stringify(all, null, 1)}\n`); const total = Object.values(all).flat().length;
    console.log(Object.entries(all).map(([k, v]) => `${k} ${v.length}`).join(', '), `= ${total}`); for (const l of ['es', 'fr']) { const t = table(l); console.log(l, Object.entries(all).map(([k, v]) => `${k} ${v.filter((s) => s in t).length}/${v.length}`).join(', ')); }
  }
}
