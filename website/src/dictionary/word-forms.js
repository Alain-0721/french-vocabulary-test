import {canonical, stripArticle, stripReflexive} from './search-text.js';

export const singleWord = /^[\p{L}]+(?:[-'][\p{L}]+)*$/u;
const elidedPrefix = /^(?:[ldjmtsnc]|qu)'(?=\p{L})/u;
export const withoutElision = word => {
  if (!singleWord.test(word)) return '';
  const bare = word.replace(elidedPrefix, '');
  return bare === word ? '' : bare;
};
export const isVerb = pos => /^(?:v(?:[ti]?\b|\.|$)|verb(?:e)?\b|(?:规则)?动词)/iu.test(pos || '');
const isFunctionWord = pos => /^(?:art|adv|prép|prep|pron|conj|interj|dét|det)\./iu.test(pos || '');

export function textbookAlias(form, headword) {
  if (!form || /[,;。.]/u.test(form)) return '';
  const trimmed = form.trim();
  return trimmed.length <= Math.max(headword.length + 12, 36) && trimmed.split(/\s+/u).length <= 4 ? trimmed : '';
}

export function nominalForm(form, pos, pairedAdjectives) {
  const head = stripArticle(form);
  const optionalFeminine = head.endsWith('(e)');
  const word = optionalFeminine ? head.slice(0, -3) : head;
  if (!singleWord.test(word) || isVerb(pos) || isFunctionWord(pos)) return null;
  const gendered = head === form && (optionalFeminine || pairedAdjectives ||
    /(?:^|\s)adj\.|^n\.m\.\/f\./iu.test(pos));
  return {word, gendered};
}

const inflectionRules = [
  [/aux$/u, 'al', 4, false, 1140, '名词或形容词复数 (-al → -aux)'],
  [/euses?$/u, 'eux', 4, false, 1140, '阴性词形 (-eux → -euse)'],
  [/ives?$/u, 'if', 4, false, 1140, '阴性词形 (-if → -ive)'],
  [/trices?$/u, 'teur', 4, false, 1140, '阴性词形 (-teur → -trice)'],
  [/iennes?$/u, 'ien', 4, false, 1140, '阴性词形 (-ien → -ienne)'],
  [/elles?$/u, 'el', 4, true, 1130, '阴性形容词 (-el → -elle)'],
  [/es$/u, '', 4, true, 1120, '阴性形容词复数'],
  [/[sx]$/u, '', 3, false, 1110, '名词或形容词复数'],
  [/e$/u, '', 4, true, 1100, '阴性形容词'],
];

export function nominalHits(exact, folded, lookupNominal, inflections) {
  if (!singleWord.test(exact) || exact.length < 3) return [];
  const hits = [];
  const seen = new Set();
  function add(lemma, note, score, genderedOnly = false) {
    for (const candidate of lookupNominal(lemma)) {
      if ((genderedOnly && !candidate.gendered) || seen.has(candidate.entry.key)) continue;
      seen.add(candidate.entry.key);
      hits.push({lemma, note, score, entryKey: candidate.entry.key});
    }
  }
  const known = Object.hasOwn(inflections, folded) ? inflections[folded] : null;
  if (known) add(known.lemma, known.note, 1160);
  if (!hits.length) {
    for (const [suffix, replacement, minLength, genderedOnly, score, note] of inflectionRules) {
      if (exact.length > minLength && suffix.test(exact)) add(exact.replace(suffix, replacement), note, score, genderedOnly);
    }
  }
  return hits;
}

export function regularVerbGroup(infinitive, pos, irregularFamilies, knownNonVerbs) {
  const bare = stripReflexive(infinitive);
  const word = canonical(bare);
  if (!isVerb(pos) || !singleWord.test(bare) || bare.length < 5 ||
      irregularFamilies.has(word) || knownNonVerbs.has(word)) return null;
  if (word.endsWith('er')) return 'er';
  // The infinitive of a third-group verb can have the same ending as a regular verb.
  if (word.endsWith('ir') && !/(?:enir|tir|mir|vir|vrir|frir|eillir|ourir|ouillir|fuir)$/u.test(word)) return 'ir';
  if (/(?:[td]re|ordre|ondre)$/u.test(word)) return 're';
  return null;
}

export function possibleRegularInfinitive(form) {
  const imperfect = /^([\p{Script=Latin}]{4,})(?:aient|ait|ais)$/u.exec(form);
  if (imperfect) return imperfect[1].replace(/ge$/u, 'g').replace(/ç$/u, 'c') + 'er';
  // An unrestricted -ent rule would suggest verbs for many nouns and adjectives.
  const present = /^([\p{Script=Latin}]{3,}qu)ent$/u.exec(form);
  return present ? present[1] + 'er' : null;
}
