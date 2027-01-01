// How nations are said in a sentence.
const upper = (s) => s[0].toUpperCase() + s.slice(1);
export const ADJECTIVE = { England: 'English', France: 'French', Spain: 'Spanish', Netherlands: 'Dutch' };
/** A nation as one says it in a sentence, and its adjective with the right article. */
export const theNation = (n) => (n === 'Netherlands' ? 'the Netherlands' : n);
export const ofNation = (n) => { const a = ADJECTIVE[n] || n; return `${/^[aeiou]/i.test(a) ? 'an' : 'a'} ${a}`; };
/** The same at the head of a sentence. */
export const TheNation = (n) => upper(theNation(n));
