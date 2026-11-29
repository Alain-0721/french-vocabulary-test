import {conjugationQuery, eachConjugatedForm, makePronominalModel} from './conjugation.js';
import {accentKey, canonical, stripArticle, stripGrammarTags, trimSentencePunctuation} from './search-text.js';

export const phraseKey = value => canonical(stripArticle(trimSentencePunctuation(stripGrammarTags(accentKey(value)))));

const verbHead = /^(?:(se |s')?(en )?)?([\p{L}]+)(?: (.+))?$/u;
const clitics = /^((?:me|te|se|nous|vous) |[mts]')?(en )?(.+)$/u;
const modifierAfterAuxiliary = /^((?:(?:me|te|se|nous|vous|en) |[mts]')*)([\p{L}]+) (?:pas|plus|jamais|deja|toujours|bien)(?= )/u;

function verbForm(value) {
  const [, reflexive, en, rest] = clitics.exec(value) || [];
  const pronoun = reflexive?.endsWith("'") ? reflexive[0] + 'e ' : reflexive || '';
  return {form: pronoun + rest, hasEn: Boolean(en)};
}

function indexForms(model) {
  const forms = new Map();
  eachConjugatedForm(model, (value, hit) => {
    if (hit.kind !== 'form' || hit.withoutClitic) return;
    const {form} = verbForm(canonical(value));
    if (!forms.has(form)) forms.set(form, []);
    forms.get(form).push(hit);
  });
  return forms;
}

export function createPhraseMatcher(phrases, models, regularModel) {
  let endings;
  let auxiliaries;
  const indexedForms = new WeakMap();

  function indexEndings() {
    const byLemma = new Map(models().map(model => [canonical(model.id), model]));
    auxiliaries = new Set(['avoir', 'etre'].flatMap(id => Object.values(byLemma.get(id)?.f || {}).flat())
      .filter(form => form && /^\p{L}+$/u.test(form)).map(canonical));
    const reflexives = new Map();
    const groups = new Map();
    for (const [phrase, entry] of phrases) {
      const [, reflexive, en, base, ending = ''] = verbHead.exec(phrase) || [];
      if (!base || (!ending && !en)) continue;
      let bare = byLemma.get(base);
      if (!bare && regularModel) {
        const originalHead = verbHead.exec(accentKey(entry.fr))?.[3];
        if (originalHead && canonical(originalHead) === base) {
          bare = regularModel(originalHead);
          if (bare) byLemma.set(base, bare);
        }
      }
      const id = (reflexive || '') + base;
      let model = reflexive ? byLemma.get(id) : bare;
      if (!model && reflexive && bare) {
        // Se rendre compte keeps rendu invariable because compte is the direct object.
        const agreement = base !== 'rendre' || !ending.startsWith('compte');
        const key = id + ':' + agreement;
        if (!reflexives.has(key)) reflexives.set(key, makePronominalModel(id, '', bare, agreement));
        model = reflexives.get(key);
      }
      if (!model) continue;
      if (!groups.has(ending)) groups.set(ending, []);
      groups.get(ending).push({entry, model, requiresEn: Boolean(en)});
    }
    return groups;
  }

  function inflected(value, subject) {
    const words = value.split(' ');
    for (let i = 1; i <= Math.min(words.length, 6); i++) {
      const candidates = endings.get(words.slice(i).join(' '));
      if (!candidates) continue;
      const {form, hasEn} = verbForm(words.slice(0, i).join(' '));
      for (const {entry, model, requiresEn} of candidates) {
        if (hasEn !== requiresEn) continue;
        if (!indexedForms.has(model)) indexedForms.set(model, indexForms(model));
        const hits = indexedForms.get(model).get(form);
        if (hits?.some(hit => !subject || (hit.personIdx === subject.person && hit.tense !== 'imperative' &&
            (!subject.subjunctive || hit.tense.startsWith('subjunctive'))))) return entry;
      }
    }
    return null;
  }

  return function matchPhrase(raw) {
    const text = trimSentencePunctuation(accentKey(raw));
    if (!text.includes(' ') || text.length > 120) return null;
    const direct = phrases.get(phraseKey(text));
    if (direct) return {entry: direct, inflected: false};
    if (!/^[\p{L}' -]+$/u.test(text)) return null;
    endings ??= indexEndings();
    const parsed = conjugationQuery(text);
    const subject = parsed?.inversion ? null : parsed;
    const value = canonical(subject?.form || text);
    let entry = inflected(value, subject);
    if (!entry) {
      const clean = value.replace(/^(?:ne |n')/u, '').replace(modifierAfterAuxiliary, (part, clitic, aux) =>
        auxiliaries.has(aux) ? clitic + aux : part);
      if (clean !== value) entry = inflected(clean, subject);
    }
    return entry ? {entry, inflected: true} : null;
  };
}
