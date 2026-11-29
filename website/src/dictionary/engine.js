import {buildRegularConjugation, conjugationQuery, eachConjugatedForm, makePronominalModel, TENSE_LABELS} from './conjugation.js';
import {accentKey, canonical, chineseMatch, chineseSenses, hasHan, prepareLookupText, stripArticle,
  stripGrammarTags, stripReflexive, trimSentencePunctuation} from './search-text.js';
import {isVerb, nominalForm, nominalHits, possibleRegularInfinitive, regularVerbGroup, singleWord, textbookAlias,
  withoutElision} from './word-forms.js';
import {lookupTermForEntry, normalizeOnlineTerm, onlineEntryKey} from './online.js';
import {createPhraseMatcher, phraseKey} from './phrase-forms.js';

const tagless = text => stripGrammarTags(accentKey(text));
const hasNounTag = text => /\((?:m\.|f\.|pl\.|m\.\/f\.)\)/i.test(text);
const diacritics = text => /\p{M}|[œæ]/u.test(text.normalize('NFD'));
const sentenceEntry = text => /\s/u.test(text) && /[.!?…]\s*$/u.test(text);
const boundedWords = value => ' ' + value.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

const reflexives = [
  ['se lever', '起身；起床'], ['se laver', '洗漱'], ['s’habiller', '穿衣'],
  ['se réveiller', '醒来'], ['s’appeler', '名叫'], ['se promener', '散步'],
  ['se comprendre', '理解自己；互相理解'], ['se parler', '互相说话', false],
  ['se rappeler', '记得；回想起', false], ['se remettre', '恢复；重新振作'],
  ['s’inscrire', '注册；报名'], ['se battre', '奋斗；抗争'], ['s’endormir', '入睡'],
];

function asModel(model, ipa) {
  return {
    id: model.id, zh: model.zh, fam: model.family, pp: model.participle, aux: model.auxiliary,
    fs: model.futureStem, f: model.forms, fw: model.familyWords, note: model.note, ipa: ipa || '',
  };
}

function nounGender(fr, pos) {
  if (/\(m\.\/f\.\)|^le\/la |^un\/une /i.test(fr)) return 'mf';
  if (/\(m\.\)|^(?:le|un) /i.test(fr) || /^n\.m\./i.test(pos || '')) return 'm';
  if (/\(f\.\)|^(?:la|une) /i.test(fr) || /^n\.f\./i.test(pos || '')) return 'f';
  if (/\(pl\.\)|^(?:les|des) /i.test(fr)) return 'pl';
  return '';
}

function headKey(fr, model, pos, full) {
  if (model) return 'verb:' + accentKey(model.id);
  const gender = nounGender(fr, pos);
  const head = stripArticle(full);
  const taggedNoun = head !== full || gender;
  if (taggedNoun && singleWord.test(head)) return 'noun:' + head + ':' + (gender || 'unknown');
  return 'word:' + full;
}

function inferPos(fr, model, pos, full) {
  if (pos) return pos;
  if (model) return stripReflexive(model.id) === model.id ? 'v.' : 'v.pron.';
  const gender = nounGender(fr);
  if (gender) return 'n.' + (gender === 'mf' ? 'm./f.' : gender + '.');
  if (stripArticle(full) !== full) return 'n.';
  if (/\(e\)(?:s)?$/iu.test(fr)) return 'adj. / n.';
  return /\s/u.test(fr) ? 'loc.' : '';
}

function headPreference(fr) {
  if (/^(?:le\/la|le|la|les)\s|^l['’]/iu.test(fr)) return 2 + Number(hasNounTag(fr));
  return Number(hasNounTag(fr));
}

function aliasesFor(entry, prepare, tagForms) {
  const full = tagForms(entry.fr);
  const head = stripArticle(full);
  const primary = new Set([full, head]);
  const weak = new Set();
  const components = new Set([full]);
  for (const articleForm of entry.searchForms) {
    const form = tagForms(articleForm);
    const withoutArticle = stripArticle(form);
    const set = withoutArticle === head ? primary : weak;
    set.add(form);
    set.add(withoutArticle);
    components.add(form);
    if (/^(?:le\/la|un\/une)\s/u.test(form)) continue;
    for (const part of form.split(/\s*[,;=≠/]\s*|\s+-\s+/u)) {
      if (part === form || part.length < 3) continue;
      components.add(part);
      weak.add(stripArticle(part));
    }
  }
  for (const aliases of [primary, weak]) {
    for (const form of aliases) if (form.includes('(e)')) {
      aliases.add(form.replaceAll('(e)', ''));
      aliases.add(form.replaceAll('(e)', 'e'));
    }
  }
  return {
    primary: [...primary].filter(Boolean).map(prepare),
    weak: [...weak].filter(form => form && !primary.has(form)).map(prepare),
    components,
  };
}

function distance(a, b) {
  const rows = [Array.from({length: b.length + 1}, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = Number(a[i - 1] !== b[j - 1]);
      row[j] = Math.min(row[j - 1] + 1, rows[i - 1][j] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
      }
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

const conjugationIndexes = new WeakMap();
const emptyFormIndex = () => ({words: new Map(), byLastWord: new Map()});

function addModelForms({words, byLastWord}, key, model, prepare) {
  const entryKey = 'verb:' + key;
  const source = {entryKey, model};
  const tails = new Set();
  eachConjugatedForm(model, (form, hit) => {
    const space = form.lastIndexOf(' ');
    if (space !== -1) {
      tails.add(form.slice(space + 1));
      return;
    }
    const {exact: match, folded} = prepare(form);
    let hits = words.get(folded);
    if (!hits) words.set(folded, hits = []);
    hits.push({kind: hit.kind, tense: hit.tense, surface: hit.surface, personIdx: hit.personIdx,
      withoutClitic: hit.withoutClitic, form, match, modelId: model.id, entryKey});
  });
  for (const tail of tails) {
    const last = prepare(tail).folded;
    let models = byLastWord.get(last);
    if (!models) byLastWord.set(last, models = new Set());
    models.add(source);
  }
}

function indexConjugation(models, lexicon) {
  const cached = conjugationIndexes.get(models);
  if (cached?.lexicon === lexicon) return cached;
  const byModel = new Map(models.map(model => {
    const record = asModel(model, lexicon.modelIpa[model.id]);
    record.zh = lexicon.modelMeanings?.[model.id] || record.zh;
    return [accentKey(model.id), record];
  }));
  for (const [key, meta] of Object.entries(lexicon.regular)) {
    const fr = meta.fr || key;
    const name = accentKey(fr);
    if (!byModel.has(name)) byModel.set(name, buildRegularConjugation(fr, meta.zh, meta.grp, {
      ipa: meta.ipa, pronominal: stripReflexive(name) !== name,
    }));
  }
  for (const [list, group] of [['er', 'er'], ['ir', 'ir'], ['re', 're'], ['pronominalEr', 'er'], ['pronominalIr', 'ir']]) {
    for (const id of lexicon.textbookRegular?.[list] || []) {
      const key = accentKey(id);
      if (!byModel.has(key)) byModel.set(key, buildRegularConjugation(id, '', group, {pronominal: list.startsWith('pronominal')}));
    }
  }
  for (const [id, zh, agreement] of reflexives) {
    const key = accentKey(id);
    const basic = stripReflexive(accentKey(id));
    const base = byModel.get(basic);
    if (base) byModel.set(key, makePronominalModel(id, zh, base, agreement));
    else if (basic.endsWith('er')) byModel.set(key, buildRegularConjugation(id, zh, 'er', {pronominal: true, agreement}));
    if (lexicon.modelIpa[id] && byModel.has(key)) byModel.get(key).ipa = lexicon.modelIpa[id];
  }
  const forms = emptyFormIndex();
  const prepare = memoizeText(prepareLookupText);
  for (const [key, model] of byModel) addModelForms(forms, key, model, prepare);
  const irregularFamilies = new Set(models.flatMap(model => (model.familyWords || []).map(canonical)));
  const index = {lexicon, byModel, forms, irregularFamilies};
  conjugationIndexes.set(models, index);
  return index;
}

function memoizeText(normalize) {
  const cache = new Map();
  return text => {
    if (!cache.has(text)) cache.set(text, normalize(text));
    return cache.get(text);
  };
}

export function createDictionary(rows, models, lexicon) {
  const {byModel, forms, irregularFamilies} = indexConjugation(models, lexicon);
  const importedModels = new Map();
  const importedForms = emptyFormIndex();
  const prepare = memoizeText(prepareLookupText);
  const prepareTags = memoizeText(tagless);
  const tagForms = memoizeText(text => trimSentencePunctuation(prepareTags(text)));
  const phraseTokens = memoizeText(boundedWords);
  const knownNonVerbs = new Set();
  for (const row of [...rows, ...lexicon.offline]) {
    if (isVerb(row.pos)) continue;
    const full = tagForms(row.fr);
    const head = stripArticle(full);
    if (singleWord.test(head) && (/^(?:n\.|adj\.|noun\b|nom\b|名词|形容词)/iu.test(row.pos || '') || full !== head || hasNounTag(row.fr))) {
      knownNonVerbs.add(prepare(head).folded);
    }
  }
  const entries = new Map();
  const online = new Map();
  const verbEntries = new Map();
  function add(fr, zh, ipa, pos, source, enrichment, model, aliases = []) {
    const full = prepareTags(fr);
    const key = headKey(fr, model, pos, full);
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        key, fr, ipa: '', pos: inferPos(fr, model, pos, full), zhList: [], sources: [], searchForms: new Set(),
        conjModelId: model?.id || null, onlineData: null, senseGroups: lexicon.senseGroups?.[key],
        sourceOrigin: source ? 'local' : model ? 'conjugation' : 'offline-pack',
      };
      entries.set(key, entry);
    }
    const preferHead = source && headPreference(fr) > headPreference(entry.fr);
    if (preferHead) entry.fr = fr;
    if (ipa && (!entry.ipa || preferHead)) entry.ipa = ipa;
    if (zh && !entry.zhList.includes(zh)) entry.zhList.push(zh);
    if (source) entry.sources.push(source);
    if (enrichment) entry.onlineData = enrichment;
    for (const form of [fr, ...aliases]) if (form) entry.searchForms.add(form);
    if (model) verbEntries.set(accentKey(model.id), entry);
    return entry;
  }

  for (const {fr, zh, ipa, pos, lemma, ...source} of rows) {
    const full = tagForms(fr);
    const canBeVerb = !hasNounTag(fr) && stripArticle(full) === full && (!pos || isVerb(pos));
    let model = canBeVerb && (byModel.get(full) || importedModels.get(full));
    if (canBeVerb && !model) {
      const group = regularVerbGroup(full, pos, irregularFamilies, knownNonVerbs);
      if (group) {
        model = buildRegularConjugation(full, zh, group, {ipa, pronominal: stripReflexive(full) !== full});
        importedModels.set(full, model);
        addModelForms(importedForms, full, model, prepare);
      }
    }
    add(fr, zh, ipa, pos, {...source, zh}, null, model, [textbookAlias(lemma, fr)]);
  }
  for (const item of lexicon.offline) {
    const fr = /^n\.m\.\s*\/\s*v\./iu.test(item.pos || '') ? 'le ' + item.fr : item.fr;
    const model = item.regularGroup || isVerb(item.pos) ? byModel.get(tagForms(fr)) : null;
    const entry = add(fr, item.zh, item.ipa, item.pos, null, item, model, item.aliases);
    if (fr !== item.fr) entry.pos = 'n.m.';
  }
  for (const [key, model] of byModel) {
    const existing = verbEntries.get(key);
    if (existing) {
      if (!existing.ipa) existing.ipa = model.ipa;
      if (!existing.onlineData) existing.onlineData = lexicon.enrichment[canonical(model.id)] || null;
    } else {
      add(model.id, model.zh, model.ipa, null, null, lexicon.enrichment[canonical(model.id)], model);
    }
  }

  const all = [...entries.values()];
  let localByTerm;
  function localEntriesForTerm(term) {
    const word = normalizeOnlineTerm(term);
    if (!word) return [];
    if (!localByTerm) {
      localByTerm = new Map();
      for (const entry of all) {
        const head = lookupTermForEntry(entry);
        if (!head) continue;
        if (!localByTerm.has(head)) localByTerm.set(head, []);
        localByTerm.get(head).push(entry);
      }
    }
    return localByTerm.get(word) || [];
  }
  const lemmas = new Map();
  let nominalEntries = [];
  const suggestionHeads = new Map();
  const phrases = new Map();
  const phraseAliases = new Map();
  const wordIndex = all.map(entry => {
    const head = prepare(entry.fr);
    const {primary, weak, components} = aliasesFor(entry, prepare, tagForms);
    const isSentence = sentenceEntry(entry.fr);
    const lemma = prepare(stripArticle(tagForms(entry.fr)).replaceAll('(e)', '')).folded;
    if (!suggestionHeads.has(lemma)) suggestionHeads.set(lemma, entry);
    if (!isSentence && !entry.conjModelId) nominalEntries.push({entry, components});
    entry.aliases = [...entry.searchForms];
    if (!isSentence && lemma.includes(' ') && !phrases.has(lemma)) phrases.set(lemma, entry);
    for (const alias of entry.onlineData?.aliases || []) phraseAliases.set(phraseKey(alias), entry);
    return {entry, head, primary, weak, phraseForms: null, isSentence};
  });
  for (const [alias, entry] of phraseAliases) if (!phrases.has(alias)) phrases.set(alias, entry);
  const matchPhrase = createPhraseMatcher(phrases, () => [...byModel.values(), ...importedModels.values()], word =>
    regularVerbGroup(word, 'v.', irregularFamilies, knownNonVerbs) === 'er' ? buildRegularConjugation(word, '', 'er') : null);
  let chineseIndex;

  function lookupNominal(lemma) {
    if (nominalEntries) {
      for (const {entry, components} of nominalEntries) {
        for (const component of components) {
          const paired = components.has(component + 'e') ||
            (component.endsWith('e') && components.has(component.slice(0, -1)));
          const form = nominalForm(component, entry.pos, paired);
          if (!form) continue;
          const key = prepare(form.word).folded;
          let candidates = lemmas.get(key);
          if (!candidates) lemmas.set(key, candidates = []);
          candidates.push({entry, gendered: form.gendered});
        }
      }
      nominalEntries = null;
    }
    return lemmas.get(canonical(lemma)) || [];
  }

  function materializeOnlineEntry(preset) {
    const key = onlineEntryKey(preset.fr);
    const entry = {
      key, fr: preset.fr, ipa: preset.ipa || '', pos: preset.pos || '', zhList: [preset.zh].filter(Boolean),
      sources: [], aliases: [preset.fr], conjModelId: null, onlineData: preset, sourceOrigin: 'online-live',
    };
    online.set(key, entry);
    return entry;
  }

  function suggest(query) {
    if (query.length < 4 || query.length > 30 || !singleWord.test(query)) return [];
    const threshold = query.length > 6 ? 2 : 1;
    const suggestions = [];
    for (const [head, entry] of suggestionHeads) {
      if (head[0] !== query[0] || !singleWord.test(head) || Math.abs(head.length - query.length) > threshold) continue;
      const count = distance(head, query);
      if (count <= threshold) suggestions.push({entry, distance: count});
    }
    return suggestions.sort((a, b) => a.distance - b.distance || b.entry.sources.length - a.entry.sources.length)
      .slice(0, 5);
  }

  const compounds = new Map();
  function formsFor(folded) {
    const space = folded.lastIndexOf(' ');
    if (space === -1) {
      const local = forms.words.get(folded);
      const imported = importedForms.words.get(folded);
      return local && imported ? [...local, ...imported] : local || imported || [];
    }
    if (compounds.has(folded)) return compounds.get(folded);
    const last = folded.slice(space + 1);
    const models = [...(forms.byLastWord.get(last) || []), ...(importedForms.byLastWord.get(last) || [])];
    const hits = [];
    for (const {model, entryKey} of models) {
      eachConjugatedForm(model, (form, hit) => {
        const lastSpace = form.lastIndexOf(' ');
        if (lastSpace === -1 || canonical(form.slice(lastSpace + 1)) !== last) return;
        const {exact: match, folded: normalized} = prepareLookupText(form);
        if (normalized === folded) hits.push({...hit, match, form, modelId: model.id, entryKey});
      });
    }
    if (compounds.size >= 80) compounds.delete(compounds.keys().next().value);
    compounds.set(folded, hits);
    return hits;
  }

  function reverseLookup(raw) {
    const {exact, folded} = prepareLookupText(trimSentencePunctuation(accentKey(raw)));
    const parsed = conjugationQuery(exact);
    const seen = new Set();
    const hits = [];
    function collect(candidates, match, personPenalty = 0) {
      const exactModels = new Set(candidates.filter(hit => hit.match === match).map(hit => hit.modelId));
      for (const hit of candidates) {
        const accentOk = hit.match === match;
        if (!accentOk && exactModels.has(hit.modelId)) continue;
        const id = [hit.modelId, hit.tense || hit.kind, hit.personIdx, hit.surface].join(':');
        if (seen.has(id)) continue;
        seen.add(id);
        const common = hit.tense === 'present' ? 2 : hit.kind === 'participle' ? 1 : 0;
        const score = (accentOk ? 1220 : 1080) - (hit.withoutClitic ? 45 : 0) - personPenalty + common;
        hits.push({...hit, accentOk, score});
      }
    }
    const direct = formsFor(folded);
    collect(direct, exact);
    if (parsed && (!parsed.inversion || !direct.length)) {
      const candidates = formsFor(canonical(parsed.form)).filter(hit => hit.kind === 'form' &&
        hit.tense !== 'imperative' && (!parsed.subjunctive || hit.tense.startsWith('subjunctive')));
      const byPerson = candidates.filter(hit => hit.personIdx === parsed.person);
      if (byPerson.length || parsed.inversion) collect(byPerson, parsed.form);
      else collect(candidates, parsed.form, 230);
    }
    return hits.sort((a, b) => b.score - a.score);
  }

  function search(rawQuery, limit = 40) {
    const started = performance.now();
    const original = accentKey(rawQuery);
    const {exact, folded} = prepareLookupText(trimSentencePunctuation(original));
    const matches = new Map();
    let bestScore = 0;
    const boost = (entry, score, matchReason) => {
      if (score > (matches.get(entry.key)?.score || 0)) {
        matches.set(entry.key, {entry, score, matchReason});
        bestScore = Math.max(bestScore, score);
      }
    };
    let reverseHits = [], lemmaHits = [], phraseHit = null, infinitiveHint = null;
    if (!exact) return {items: [], total: 0, reverseHits, lemmaHits, suggestions: [], latencyMs: 0};
    if (hasHan(exact)) {
      const query = exact.replace(/[。！？]+$/u, '').trimEnd();
      chineseIndex ??= all.map(entry => ({
        senses: chineseSenses([...entry.zhList, ...(entry.senseGroups || []).flatMap(group => group.senses.map(sense => sense.zh))]),
        aliases: new Set(entry.onlineData?.zhAliases || []),
      }));
      for (let i = 0; i < all.length; i++) {
        const {senses, aliases} = chineseIndex[i];
        if (aliases.has(query)) boost(all[i], 1330, '中文用法匹配');
        const score = chineseMatch(senses, query);
        if (score) boost(all[i], score, score >= 1240 ? '中文释义匹配' : score === 460 ? '释义注释包含' : '释义包含');
      }
    } else {
      const hasAccent = diacritics(exact);
      const phraseQuery = folded.length > 1 && /\p{L}|\p{N}/u.test(folded) ? boundedWords(folded) : '';
      for (const row of wordIndex) {
        const {entry, head, primary, weak, isSentence} = row;
        const sentencePenalty = isSentence ? 120 : 0;
        if (head.exact === original) boost(entry, 1500, '精确词头');
        else if (primary.some(alias => alias.exact === exact)) boost(entry, 1440, '精确词形匹配');
        else if (head.folded === folded || primary.some(alias => alias.folded === folded)) {
          boost(entry, hasAccent ? 1050 : 1350, '忽略重音匹配');
        } else if (weak.some(alias => alias.exact === exact)) boost(entry, 1000 - sentencePenalty, '词条内词形');
        else if (weak.some(alias => alias.folded === folded)) boost(entry, 950 - sentencePenalty, '词条内词形 · 忽略重音');
        else if (primary.some(alias => alias.exact.startsWith(exact))) boost(entry, 760 - sentencePenalty, '前缀联想');
        else if (primary.some(alias => alias.folded.startsWith(folded))) boost(entry, 720 - sentencePenalty, '前缀联想');
        else if (phraseQuery) {
          row.phraseForms ??= [...primary, ...weak].map(alias => phraseTokens(alias.folded)).join('|');
          if (row.phraseForms.includes(phraseQuery)) boost(entry, 440 - sentencePenalty, '词组包含');
        }
      }
      const phrase = matchPhrase(exact);
      if (phrase) {
        boost(phrase.entry, phrase.inflected ? 1420 : 1430, phrase.inflected ? '词组变位还原' : '词组匹配');
        if (phrase.inflected) phraseHit = {entryKey: phrase.entry.key, surface: exact};
      }
      reverseHits = reverseLookup(exact);
      for (const hit of reverseHits) {
        boost(entries.get(hit.entryKey), hit.score, hit.kind === 'participle'
          ? '过去分词'
          : '变位反查 · ' + TENSE_LABELS[hit.tense]);
      }
      lemmaHits = nominalHits(exact, folded, lookupNominal, lexicon.inflections);
      for (const hit of lemmaHits) {
        boost(entries.get(hit.entryKey), hit.score, '词形还原 · ' + hit.lemma);
      }
      const bare = bestScore < 1000 && withoutElision(exact);
      if (bare) {
        const bareFolded = canonical(bare);
        for (const {entry, primary, isSentence} of wordIndex) {
          if (isSentence) continue;
          if (primary.some(alias => alias.exact === bare)) boost(entry, 1150, '省音还原');
          else if (primary.some(alias => alias.folded === bareFolded)) boost(entry, 1070, '省音还原 · 忽略重音');
        }
        const lowered = hit => ({...hit, score: Math.max(1040, hit.score - 80)});
        reverseHits = reverseLookup(bare).filter(hit => hit.score >= 1000).map(lowered);
        for (const hit of reverseHits) {
          boost(entries.get(hit.entryKey), hit.score, '省音还原 · ' + (TENSE_LABELS[hit.tense] || '过去分词'));
        }
        lemmaHits = nominalHits(bare, bareFolded, lookupNominal, lexicon.inflections).map(lowered);
        for (const hit of lemmaHits) boost(entries.get(hit.entryKey), hit.score, '省音还原 · ' + hit.lemma);
      }
      if (bestScore < 1000 && !knownNonVerbs.has(folded)) {
        const candidate = possibleRegularInfinitive(exact);
        if (candidate && regularVerbGroup(candidate, 'v.', irregularFamilies, knownNonVerbs) &&
            !byModel.has(candidate) && !importedModels.has(candidate)) infinitiveHint = candidate;
      }
    }
    const items = [...matches.values()].sort((a, b) =>
      b.score - a.score || a.entry.fr.length - b.entry.fr.length || b.entry.sources.length - a.entry.sources.length);
    return {
      items: items.slice(0, limit), total: items.length, reverseHits, lemmaHits, phraseHit, infinitiveHint,
      suggestions: items.some(item => item.score >= 700) || hasHan(exact) ? [] : suggest(folded),
      latencyMs: Number((performance.now() - started).toFixed(2)),
    };
  }

  function findExact(fr) {
    const key = tagless(fr);
    return wordIndex.find(({head, primary}) => head.exact === key || primary.some(alias => alias.exact === key))?.entry
      || online.get(onlineEntryKey(fr)) || null;
  }
  return {
    entries: all, search, reverseLookup, findExact, materializeOnlineEntry, matchPhrase, localEntriesForTerm,
    getEntryByKey: key => entries.get(key) || online.get(key) || null,
    resolveConjModel: entry => entry?.conjModelId ? byModel.get(accentKey(entry.conjModelId)) || importedModels.get(accentKey(entry.conjModelId)) || null : null,
  };
}

export function pickConjHit(entry, hits) {
  return hits?.find(hit => hit.entryKey === entry?.key) || null;
}
