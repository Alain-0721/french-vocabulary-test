import {accentKey, canonical, stripArticle, stripGrammarTags, trimSentencePunctuation} from './search-text.js';
import {ONLINE_DICTIONARIES, onlineSourceLabel} from './online.js';

export const ACCENTS = ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'ù', 'û', 'ô', 'î', 'ï', 'œ'];
export const frenchTokens = /([\p{Script=Latin}][\p{Script=Latin}\p{M}]*(?:[-'’][\p{Script=Latin}][\p{Script=Latin}\p{M}]*)*)/gu;
export const quickVerbs = ['être', 'avoir', 'aller', 'faire', 'prendre', 'venir', 'pouvoir', 'vouloir', 'savoir', 'suivre'];

const joiners = /['’\-]/gu;
let referencePromise;

export function loadReferenceContent() {
  referencePromise ??= import('./reference-content.js').then(({default: reference}) => ({
    passages: reference.passages,
    examples: reference.examples.map(([fr, zh, source]) => ({fr, zh, source, text: indexText(fr)})),
  })).catch(error => {
    referencePromise = undefined;
    throw error;
  });
  return referencePromise;
}

function indexText(text) {
  return ' ' + canonical(text).replace(/[^\p{L}' -]+/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
}

function phraseKey(text) {
  return canonical(stripArticle(trimSentencePunctuation(stripGrammarTags(accentKey(text)))));
}

export function phraseInText(dictionary, tokens, index) {
  if (!dictionary) return null;
  for (let length = Math.min(8, tokens.length); length >= 2; length--) {
    for (let start = Math.max(0, index - length + 1); start <= Math.min(index, tokens.length - length); start++) {
      const word = tokens.slice(start, start + length).join(' ');
      const phrase = dictionary.matchPhrase(word);
      if (phrase) return {word, entry: phrase.entry};
    }
  }
  return null;
}

export function exampleForms(entry, model, hits = []) {
  const names = new Set([phraseKey(entry.fr)]);
  for (const form of [...(model?.f.present || []), ...(model?.f.imperfect || []), model?.pp, ...hits.map(hit => hit.surface)]) {
    if (!form) continue;
    for (const option of form.split(/\s+\/\s+/)) names.add(canonical(option));
  }
  return [...names];
}

export function examplesFor(entry, model, hits = [], referenceExamples = []) {
  const keys = exampleForms(entry, model, hits)
    .filter(name => name.length >= 3)
    .map(name => ' ' + name + ' ');
  const examples = new Map();
  for (const group of entry.senseGroups || []) {
    for (const {example} of group.senses) {
      examples.set(accentKey(example.fr), {...example, source: '词典义项'});
    }
  }
  for (const example of entry.onlineData?.examples || []) {
    examples.set(accentKey(example.fr), {...example, source: '词典精选'});
  }
  for (const example of referenceExamples) {
    if (examples.size >= 12) break;
    if (keys.some(key => example.text.includes(key) || example.text.replace(joiners, ' ').includes(key))) {
      const id = accentKey(example.fr);
      if (!examples.has(id)) examples.set(id, example);
    }
  }
  return [...examples.values()];
}

export function relatedPhrases(dictionary, entry) {
  const head = indexText(phraseKey(entry.fr));
  if (head.trim().length < 2) return [];
  return dictionary.entries.filter(candidate =>
    candidate.key !== entry.key &&
    candidate.sources.length &&
    phraseKey(candidate.fr).includes(' ') &&
    indexText(phraseKey(candidate.fr)).includes(head),
  ).slice(0, 8);
}

export function entryGloss(entry, full = false) {
  const remote = entry.sourceOrigin === 'online-live' && entry.onlineData;
  const preview = full && entry.senseGroups?.flatMap(({senses}) => senses).slice(0, 3).map(({zh}) => zh).join('；');
  return {
    text: remote?.sections?.[0]?.definitions?.[0] || preview || (full ? entry.zhList.join('；') : entry.zhList[0]),
    lang: remote ? ONLINE_DICTIONARIES[remote.source ?? 'en']?.lang : undefined,
  };
}

export function sourceLabel(entry) {
  if (entry.sources?.[0]) return entry.sources[0].bookName;
  if (entry.sourceOrigin === 'online-live') return onlineSourceLabel(entry.onlineData?.source);
  return entry.conjModelId ? '动词变位库' : '离线扩展';
}

export function dailySentence(index, examples = []) {
  return examples.length ? examples[index % examples.length] : null;
}
