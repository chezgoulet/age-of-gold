// Puts the game into another language where its words reach the page. The code writes English; a catalogue in src/locales,
// keyed by that English (tools/extract-strings.mjs gathers it), says it in the other tongue. A key may have holes, {0} and
// so on, for names and sums that are only known in play; what fills them is translated in its turn.

const HOLE = /\{(\d+)\}/g, escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), letters = (s) => s.replace(/[^\p{L}]/gu, '').length;
const QUOTES = { es: ['«', '»'], fr: ['« ', ' »'] };
const DATES = { es: (d, m, y) => `${d} de ${m} de ${y}`, fr: (d, m, y) => `${d === '1' ? '1er' : d} ${m} ${y}` };
/** Three plain words in a row are English prose; less than that may be a name or a sum, which can stand in any language. */
const prose = (s) => /(?:^|\s)\p{Ll}+[,;]?\s+(?:\S+\s+)?\p{Ll}+[,;]?\s+(?:\S+\s+)?\p{Ll}+/u.test(s);
const JOINS = {
  es: [[/\b([Dd])e el (?=\p{Ll})/gu, '$1el '], [/\b([Aa]) el (?=\p{Ll})/gu, '$1l ']],
  fr: [[/\bau (?=est\b|ouest\b)/gu, 'à l’'], [/\b([Dd])e le (?=\p{Ll})/gu, '$1u '], [/\b([Dd])e les (?=\p{Ll})/gu, '$1es '], [/(^|[\s(])à le (?=\p{Ll})/gu, '$1au '], [/(^|[\s(])à les (?=\p{Ll})/gu, '$1aux '], [/\b([Dd])e (?=[aeiouyâàéèêîôûAEIOUYÂÀÉÈÊÎÔÛ])/gu, '$1’']],
};

/** "Wealth {1} · {2}" also teaches "Wealth {0}". */
function pieces(from, to) {
  const a = from.split(' · '), b = to.split(' · '), holes = (s) => (s.match(HOLE) || []).join(); if (a.length < 2 || a.length !== b.length) return [];
  return a.map((p, i) => [p, b[i]]).filter(([p, q]) => holes(p) === holes(q) && letters(p) > 1).map(([p, q]) => { const n = p.match(HOLE) || [], name = (s) => s.replace(HOLE, (h) => `{${n.indexOf(h)}}`); return [name(p), name(q)]; });
}

export class Phrasebook {
  constructor(table, lang = '') {
    this.exact = new Map(); this.moulds = []; this.known = new Map(); this.lang = lang; this.missed = new Set(); this.half = new Set(); // English that went by untranslated, whole or inside another line
    for (const [from, to] of [...Object.entries(table).flatMap(([a, b]) => pieces(a, b)), ...Object.entries(table)]) {
      if (!from.includes('{')) { this.exact.set(from, to); continue; }
      const parts = from.split(/\{\d+\}/), lit = parts.reduce((a, b) => (letters(b) > letters(a) ? b : a), ''), weight = parts.reduce((n, p) => n + letters(p), 0);
      if (weight < 2) continue;
      const two = parts.indexOf(' ', 1); this.moulds.push({ lit, weight, to, pair: two > 0 && two < parts.length - 1 ? two - 1 : undefined, re: new RegExp(`^${parts.map(escape).join('(.*?)')}$`, 's') });
    }
    this.moulds.sort((a, b) => b.weight - a.weight); this.firm = this.moulds.filter((m) => m.weight >= 8); this.loose = this.moulds.filter((m) => m.weight < 8);
  }
  /** The text in the other language, or as it was where nobody has translated it. */
  say(text) {
    if (!text || !/\p{L}{2}/u.test(text)) return text;
    let out = this.known.get(text); if (out !== undefined) return out;
    const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text); const got = this._find(core.replace(/\s+/g, ' '), 0); if (got === undefined && this.missed.size < 2000) this.missed.add(core); out = before + this._join(got ?? core) + after;
    if (this.known.size > 4000) this.known.clear(); this.known.set(text, out); return out;
  }
  _join(s) { for (const [re, to] of JOINS[this.lang] || []) s = s.replace(re, to); return s; }
  _find(s, depth) {
    if (!s) return undefined;
    const e = this.exact.get(s) ?? this._cased(s); if (e !== undefined) return e; if (depth > 4 || !/\p{L}{2}/u.test(s)) return undefined;
    const day = /^(\d{1,2}) (\p{L}+) (\d{4})$/u.exec(s), month = day && DATES[this.lang] && this.exact.get(day[2]); if (month) return DATES[this.lang](day[1], month, day[3]);
    const end = /^(· )?(.*?)( ·)?$/s.exec(s); if (end[1] || end[3]) { const t = this._find(end[2], depth + 1); return t === undefined ? undefined : (end[1] || '') + t + (end[3] || ''); } // beside a name in its own tag
    if (/^[,.] ./.test(s)) { const t = this._find(s.slice(2), depth + 1); if (t !== undefined) return s.slice(0, 2) + t; } // a clause hung on the end
    const said = /^[“"]([^“”"]+)[”"]$/.exec(s); if (said) { const t = this._find(said[1], depth + 1), [a, b] = QUOTES[this.lang] || ['“', '”']; return t === undefined ? undefined : a + t + b; }
    return this._mould(this.firm, s, depth) ?? this._split(s, /(?<=[.!?…][”"’)]?) (?=\S)/, ' ', depth) ?? this._split(s, / · /, ' · ', depth) ?? this._split(s, /; /, '; ', depth) ?? this._mould(this.loose, s, depth) ?? this._told(s, depth) ?? this._split(s, /, /, ', ', depth);
  }
  /** A speaker's name, and what he says. */
  _told(s, depth) {
    const m = /^(\p{Lu}[^:.!?“”]{1,44}: )(.+)$/su.exec(s), t = m ? this._find(m[2], depth + 1) : undefined; return t === undefined ? undefined : m[1] + t;
  }
  /** "sugar" is known if "Sugar" is, and the other way about. */
  _cased(s) {
    const c = s[0], other = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase(); if (other === c) return undefined;
    const e = this.exact.get(other + s.slice(1)); if (e === undefined) return undefined; return c === c.toLowerCase() ? e[0].toLowerCase() + e.slice(1) : e[0].toUpperCase() + e.slice(1);
  }
  _mould(list, s, depth) {
    for (const m of list) {
      if (!s.includes(m.lit)) continue; const hit = m.re.exec(s); if (!hit) continue;
      if (m.weight < 8 && hit.slice(1).some((v) => (v.length > 40 || /[.!?](?!\d)/.test(v)) && this._find(v, depth + 1) === undefined)) continue; // too small a mould for a whole sentence
      const put = (v) => this._find(v, depth + 1) ?? (prose(v) ? undefined : v), fill = hit.slice(1).map(put);
      if (m.pair !== undefined && fill.includes(undefined)) { // two holes with only a space between: the name may be longer than one word
        const words = `${hit[m.pair + 1]} ${hit[m.pair + 2]}`.split(' ');
        for (let k = 1; k < Math.min(words.length, 7); k++) { const a = words.slice(0, k).join(' '), rest = this._find(words.slice(k).join(' '), depth + 1); if (rest !== undefined) { fill[m.pair] = put(a); fill[m.pair + 1] = rest; hit[m.pair + 1] = a; hit[m.pair + 2] = ''; break; } }
      }
      if (fill.includes(undefined)) continue; // never half in one language
      if (m.weight < 8 && fill.some((v, i) => v === hit[i + 1] && /^\p{Ll}{2,}/u.test(v))) continue; // a small mould takes names and sums, not loose English
      hit.slice(1).forEach((v, i) => { if (fill[i] === v && /(?:^|\s)\p{Ll}{2,}/u.test(v) && this.half.size < 2000) this.half.add(v); });
      return m.to.replace(HOLE, (_, i) => fill[i] ?? '');
    }
    return undefined;
  }
  _split(s, at, glue, depth) {
    const bits = s.split(at); if (bits.length < 2) return undefined;
    let any = false, half = false; const out = bits.map((b) => { const t = this._find(b, depth + 1); if (t !== undefined) { any = true; return t; } if (glue === ' · ') { if (/\p{L}{2}/u.test(b)) this.missed.add(b); } else if (prose(b)) half = true; return b; });
    return any && !half ? out.join(glue) : undefined;
  }
}

const NAMES = ['title', 'aria-label', 'placeholder', 'alt'], SKIP = 'script,style,textarea,[translate="no"]';
/** Keeps everything under `root` in the phrasebook's language as the game writes to it. Set `book` to null for English. */
export class PageTranslator {
  constructor(root) { this.root = root; this.was = new WeakMap(); this.book = null; this.eyes = new MutationObserver((list) => this._seen(list)); }
  use(book) {
    this.eyes.disconnect(); this.book = book; this._tree(this.root);
    if (book) this.eyes.observe(this.root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: NAMES });
  }
  _seen(list) {
    for (const m of list) if (m.type === 'childList') m.addedNodes.forEach((n) => this._tree(n)); else if (m.type === 'characterData') this._text(m.target); else this._attr(m.target, m.attributeName);
    this.eyes.takeRecords(); // our own writing
  }
  _tree(n) {
    if (n.nodeType === 3) { this._text(n); return; } if (n.nodeType !== 1 || n.closest(SKIP)) return;
    const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (walk.nextNode()) this._text(walk.currentNode);
    for (const a of NAMES) { if (n.hasAttribute(a)) this._attr(n, a); n.querySelectorAll(`[${a}]`).forEach((k) => this._attr(k, a)); }
  }
  _text(n) {
    if (!n.data.trim() || n.parentElement?.closest(SKIP)) return; const old = this.was.get(n), src = old && n.data === old.out ? old.src : n.data, out = this.book ? this.book.say(src) : src;
    if (out !== n.data) n.data = out; if (this.book) this.was.set(n, { src, out }); else this.was.delete(n);
  }
  _attr(n, a) {
    if (n.closest(SKIP)) return; const v = n.getAttribute(a); if (!v) return; let all = this.was.get(n); if (!all) this.was.set(n, all = {}); const old = all[a], src = old && v === old.out ? old.src : v, out = this.book ? this.book.say(src) : src;
    all[a] = { src, out }; if (out !== v) n.setAttribute(a, out);
  }
}
