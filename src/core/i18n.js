// The languages of the game. The code is written in English and src/locales/en.json is the catalogue of all of it that a
// player can read, gathered by tools/extract-strings.mjs. The other files there put it into other tongues; phrasebook.js
// swaps the words as they reach the page. To add a language, write its file and name it here.
import { Phrasebook, PageTranslator } from './phrasebook.js';

export const LOCALES = { en: { name: 'English' }, es: { name: 'Español', load: () => import('../locales/es.json') }, fr: { name: 'Français', load: () => import('../locales/fr.json') } };

let current = 'en', book = null, page = null;
const wish = { n: 0 };

/** Change language. What is on the screen follows as soon as the words have been fetched. */
export async function setLocale(locale) {
  const l = LOCALES[locale] ? locale : 'en', mine = ++wish.n; let next = null;
  if (LOCALES[l].load) { try { const m = await LOCALES[l].load(); next = new Phrasebook(m.default || m, l); } catch (e) { console.warn(`The words for ${l} could not be loaded`, e); return current; } }
  if (mine !== wish.n) return current; // changed again meanwhile
  current = l; book = next;
  if (globalThis.document?.body) { document.documentElement.lang = l; (page ||= new PageTranslator(document.body)).use(book); }
  return current;
}
export function getLocale() { return current; }
/** What has been shown in English for want of a translation. */
export function missed() { return book ? [...book.missed] : []; }
/** English left standing inside a line that was otherwise translated. */
export function half() { return book ? [...book.half] : []; }
/** For words that are drawn and not written on the page. */
export function say(text) { return book ? book.say(text) : text; }
