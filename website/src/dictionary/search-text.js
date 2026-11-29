const nonAscii = /[^\x00-\x7f]/;
const alternateApostrophe = /[\u2018\u2019\u02bc\u0060\uff07]/;
const alternateDash = /[\u2010-\u2015\u2212]/;
const irregularSpacing = /\s{2,}|[^\S ]| '|'\s/u;

export function accentKey(value) {
  let key = String(value ?? '').toLowerCase().trim();
  if (nonAscii.test(key)) key = key.normalize('NFC');
  if (alternateApostrophe.test(key)) key = key.replace(/[\u2018\u2019\u02bc\u0060\uff07]/g, "'");
  if (alternateDash.test(key)) key = key.replace(/[\u2010-\u2015\u2212]/g, '-');
  if (irregularSpacing.test(key)) key = key.replace(/\s+/g, ' ').replace(/ *' */g, "'");
  return key;
}

const foldAccents = value => nonAscii.test(value)
  ? value.replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{M}/gu, '')
  : value;
export const canonical = value => foldAccents(accentKey(value));

export const hasHan = value => /\p{Script=Han}/u.test(value);

export function stripGrammarTags(value) {
  return value.replace(/\s*\((?:n\.\s*)?(?:m\.|f\.|pl\.|m\.\/f\.)\)/gi, '').trim();
}

export function stripArticle(value) {
  // "le film" and "l’école" have articles. "lever", "laver" and "descendre" do not.
  return value.replace(/^(?:(?:le\/la|un\/une|de la|du|des|les|le|la|un|une)\s+|l['’](?=\p{L}))/iu, '').trim();
}

export function stripReflexive(value) {
  return value.replace(/^(?:se\s+|s['’](?=\p{L}))/iu, '').trim();
}

export function meaningParts(value) {
  return accentKey(value).split(/[；;，,／/、]+/u).map(part => part.trim()).filter(Boolean);
}

export function prepareLookupText(value) {
  const exact = accentKey(value);
  return {exact, folded: foldAccents(exact)};
}

export const trimSentencePunctuation = text => text.replace(/[.!?…]+$/u, '').trimEnd();

export function chineseSenses(meanings) {
  const exact = new Set();
  const plain = new Set();
  const notes = [];
  for (const value of meanings) {
    const full = accentKey(value);
    exact.add(full);
    const withoutNotes = full.replace(/[（(]([^）)]*)[）)]/gu, (_, note) => {
      notes.push(note);
      return '';
    });
    // Separators inside a usage note do not create standalone definitions.
    for (const sense of meaningParts(full.replace(/[（(][^）)]*[）)]/gu, note =>
      note.replace(/[；;，,／/、]/gu, ' ')))) exact.add(sense);
    for (const sense of meaningParts(withoutNotes)) plain.add(sense);
  }
  return {exact, plain, notes};
}

export function chineseMatch({exact, plain, notes}, query) {
  if (exact.has(query)) return 1300;
  if (plain.has(query)) return 1240;
  let contained = Infinity;
  for (const sense of plain) {
    if (sense.startsWith(query)) return 920;
    if (sense.includes(query)) contained = Math.min(contained, sense.length);
  }
  if (Number.isFinite(contained)) return 680 - Math.min(contained * 4, 160);
  return notes.some(note => note.includes(query)) ? 460 : 0;
}

export function textMatchScore(text, query) {
  if (text.exact === query.exact) return 800;
  if (text.folded === query.folded) return 700;
  if (text.exact.startsWith(query.exact)) return 460;
  if (text.folded.startsWith(query.folded)) return 390;
  if (text.folded.includes(query.folded)) return 170;
  return 0;
}

// Cache only immutable bank arrays. Part/theme filtering remains the caller's responsibility.
const textbookSearchCache = new WeakMap();
export function filterTextbookWords(entries, rawQuery) {
  const query = prepareLookupText(rawQuery);
  if (!query.exact) return entries;
  let searchable = textbookSearchCache.get(entries);
  if (!searchable) {
    searchable = entries.map(entry => ({
      entry,
      french: [entry.fr, stripArticle(stripGrammarTags(entry.fr)), entry.lemma_in_book].filter(Boolean).map(prepareLookupText),
      chinese: [entry.zh, ...meaningParts(entry.zh)].map(prepareLookupText),
    }));
    textbookSearchCache.set(entries, searchable);
  }
  return searchable
    .map(({entry, french, chinese}) => ({
      entry,
      score: Math.max(0, ...[...french, ...chinese].map(text => textMatchScore(text, query))),
    }))
    .filter(item => item.score)
    .sort((a, b) => b.score - a.score)
    .map(item => item.entry);
}
