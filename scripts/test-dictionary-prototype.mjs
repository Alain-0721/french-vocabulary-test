import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createDictionary, pickConjHit} from '../website/src/dictionary/engine.js';
import {buildRegularConjugation, formatConjugation} from '../website/src/dictionary/conjugation.js';
import {accentKey, canonical, filterTextbookWords} from '../website/src/dictionary/search-text.js';
import {parseWiktionaryDefinitions} from '../website/src/dictionary/online.js';
import {examplesFor, loadReferenceContent, phraseInText} from '../website/src/dictionary/dictionary-content.js';
import {readDictionaryPreferences, recordDictionaryVisit, DEFAULT_FOLDER} from '../website/src/dictionary/dictionary-preferences.js';
import bank from '../website/src/grammar-preview/conjugation-bank.json' with {type: 'json'};
import lexicon from '../website/src/dictionary/lexicon.json' with {type: 'json'};
import reference from '../website/src/dictionary/reference-content.json' with {type: 'json'};

const {passages, examples: referenceExamples} = await loadReferenceContent();
const protoUrl = new URL('../franlumi-dictionary-prototype.html', import.meta.url);
const html = fs.readFileSync(protoUrl, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.ok(scripts.length >= 2, 'Expected at least 2 inline <script> blocks');

for (const source of scripts) new Function(source);
const {books, words, prototypeExamples, prototypePassages} = new Function(scripts[0] +
  '\nreturn {books: BOOKS_META, words: RAW_TEXTBOOK_ROWS, prototypeExamples: GRAMMAR_SENTENCES, prototypePassages: READING_PASSAGES};')();
const rows = words.map(([source, entryId, fr, zh, ipa]) => ({fr, zh, ipa, entryId, bookName: books[source].name}));
const dictionary = createDictionary(rows, bank.models, lexicon);
const api = {...dictionary, canonical, accentKey, pickConjHit, parseWiktionaryDefinitions};
const B = buildRegularConjugation;
const S = query => dictionary.search(query, 10);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}\n  ${err?.stack || err}`);
  }
}

// 1. Avoir & être auxiliaries
test('auxiliaries: parler uses avoir', () => {
  const m = B('parler', '', 'er');
  assert.equal(m.aux, 'avoir');
  assert.equal(m.f['compound-past'][0], 'ai parlé');
});

test('auxiliaries: arriver uses être with agreement and elided auxiliaries', () => {
  const m = B('arriver', '', 'er');
  assert.equal(m.aux, 'être');
  assert.deepEqual(m.f['compound-past'], [
    'suis arrivé(e)',
    'es arrivé(e)',
    'est arrivé(e)',
    'sommes arrivé(e)s',
    'êtes arrivé(e)(s)',
    'sont arrivé(e)s',
  ]);
  assert.equal(m.f.pluperfect[0], 'étais arrivé(e)');
  assert.equal(m.f['future-perfect'][0], 'serai arrivé(e)');
  assert.equal(m.f['conditional-past'][0], 'serais arrivé(e)');
  assert.equal(m.f['subjunctive-past'][0], 'sois arrivé(e)');
  assert.equal(m.f['recent-past'][0], 'viens d’arriver');
  assert.equal(m.f.ongoing[0], 'suis en train d’arriver');
});

test('auxiliaries: descendre defaults to être with dual-aux note', () => {
  const m = B('descendre', '', 're');
  assert.equal(m.aux, 'être');
  assert.equal(m.f['compound-past'][0], 'suis descendu(e)');
  assert.match(m.note, /avoir/);
});

test('auxiliaries: passer defaults to avoir', () => {
  const m = B('passer', '', 'er');
  assert.equal(m.aux, 'avoir');
});

// 2. Imperatives
test('imperative: finir keeps -s', () => {
  const m = B('finir', '', 'ir');
  assert.deepEqual(m.f.imperative, [null, 'finis', null, 'finissons', 'finissez', null]);
});

test('imperative: attendre keeps -s', () => {
  const m = B('attendre', '', 're');
  assert.equal(m.f.imperative[1], 'attends');
});

test('imperative: parler drops -s', () => {
  const m = B('parler', '', 'er');
  assert.equal(m.f.imperative[1], 'parle');
});

// 3. Spelling-change -er verbs
test('spelling: lever (e -> è)', () => {
  const m = B('lever', '', 'er');
  assert.deepEqual(m.f.present, ['lève', 'lèves', 'lève', 'levons', 'levez', 'lèvent']);
  assert.equal(m.f.future[0], 'lèverai');
  assert.equal(m.f.conditional[0], 'lèverais');
  assert.equal(m.f.subjunctive[0], 'lève');
  assert.equal(m.f.subjunctive[3], 'levions');
  assert.equal(m.f.imperative[1], 'lève');
});

test('spelling: espérer (é -> è in present, é kept in future)', () => {
  const m = B('espérer', '', 'er');
  assert.deepEqual(m.f.present, ['espère', 'espères', 'espère', 'espérons', 'espérez', 'espèrent']);
  assert.equal(m.f.future[0], 'espérerai');
});

test('spelling: protéger (é -> è + ge)', () => {
  const m = B('protéger', '', 'er');
  assert.equal(m.f.present[0], 'protège');
  assert.equal(m.f.present[3], 'protégeons');
  assert.equal(m.f.imperfect[0], 'protégeais');
  assert.equal(m.f.future[0], 'protégerai');
});

test('spelling: acheter (e -> è)', () => {
  const m = B('acheter', '', 'er');
  assert.equal(m.f.present[0], 'achète');
  assert.equal(m.f.future[0], 'achèterai');
});

test('spelling: rappeler (-eler -> -elle)', () => {
  const m = B('rappeler', '', 'er');
  assert.equal(m.f.present[0], 'rappelle');
  assert.equal(m.f.present[3], 'rappelons');
});

test('spelling: payer (-yer -> -ie)', () => {
  const m = B('payer', '', 'er');
  assert.equal(m.f.present[0], 'paie');
  assert.equal(m.f.future[0], 'paierai');
});

test('spelling: manger (-ger)', () => {
  const m = B('manger', '', 'er');
  assert.equal(m.f.present[3], 'mangeons');
});

test('spelling: commencer (-cer)', () => {
  const m = B('commencer', '', 'er');
  assert.equal(m.f.present[3], 'commençons');
});

test('spelling: chercher and vexer have no false è', () => {
  assert.equal(B('chercher', '', 'er').f.present[0], 'cherche');
  assert.equal(B('vexer', '', 'er').f.present[0], 'vexe');
});

// 4. Pronominal verbs
test('pronominal: se lever', () => {
  const m = B('lever', '', 'er', {pronominal: true});
  assert.equal(m.id, 'se lever');
  assert.equal(m.aux, 'être');
  assert.deepEqual(m.f.present, ['me lève', 'te lèves', 'se lève', 'nous levons', 'vous levez', 'se lèvent']);
  assert.deepEqual(m.f['compound-past'], [
    'me suis levé(e)',
    't’es levé(e)',
    's’est levé(e)',
    'nous sommes levé(e)s',
    'vous êtes levé(e)(s)',
    'se sont levé(e)s',
  ]);
  assert.equal(m.f.pluperfect[0], 'm’étais levé(e)');
  assert.deepEqual(m.f.imperative, [null, 'lève-toi', null, 'levons-nous', 'levez-vous', null]);
  assert.equal(m.f['near-future'][0], 'vais me lever');
  assert.equal(m.f['recent-past'][0], 'viens de me lever');
});

test('pronominal: s’habiller elision', () => {
  const m = B('habiller', '', 'er', {pronominal: true});
  assert.equal(m.id, 's’habiller');
  assert.equal(m.f.present[0], 'm’habille');
  assert.equal(m.f.present[2], 's’habille');
  assert.equal(m.f.present[3], 'nous habillons');
  assert.equal(m.f['near-future'][0], 'vais m’habiller');
  assert.equal(m.f['recent-past'][2], 'vient de s’habiller');
  assert.equal(m.f.imperative[1], 'habille-toi');
});

test('pronominal: se lever dictionary entry resolves with pronominal model', () => {
  const entry = api.findExact('se lever');
  assert.ok(entry, 'Expected se lever entry in dictionary');
  const model = api.resolveConjModel(entry);
  assert.ok(model);
  assert.equal(model.f.present[0], 'me lève');
  assert.equal(model.aux, 'être');
});

// 5. Search & reverse conjugation / deduction
test('search: prise resolves to prendre participle', () => {
  const res = S('prise');
  assert.ok(res.reverseHits.some(h => h.modelId === 'prendre' && h.kind === 'participle'));
});

test('search: venue resolves to venir', () => {
  const res = S('venue');
  assert.ok(res.reverseHits.some(h => h.modelId === 'venir'));
});

test('search: allés resolves to aller without inventing a person', () => {
  const res = S('allés');
  assert.ok(res.reverseHits.some(h => h.modelId === 'aller' && h.kind === 'participle'));
  assert.equal(res.reverseHits.find(h => h.modelId === 'aller').personIdx, -1);
});

test('search: sortissons does not generate a false sortir form', () => {
  const res = S('sortissons');
  assert.ok(!res.reverseHits.some(h => h.modelId === 'sortir'));
});

test('search: plus has no participle hit from plaire/pleuvoir', () => {
  const res = S('plus');
  assert.ok(!res.reverseHits.some(h => h.modelId === 'pleuvoir'));
  assert.ok(!res.reverseHits.some(h => h.kind === 'participle' && (h.modelId === 'plaire' || h.modelId === 'pleuvoir')));
});

test('search: finies resolves to finir participle', () => {
  const res = S('finies');
  assert.ok(res.reverseHits.some(h => h.modelId === 'finir' && h.kind === 'participle'));
});

test('search: choisies and réussies are standalone past participles', () => {
  const resC = S('choisies');
  assert.ok(
    resC.reverseHits.some(
      h => h.kind === 'participle' && h.modelId === 'choisir' && h.personIdx === -1 && h.tense === undefined
    )
  );
  const resR = S('réussies');
  assert.ok(resR.reverseHits.some(h => h.kind === 'participle' && h.modelId === 'réussir'));
});

test('search: attendaient deduces attendre imperfect personIdx 5', () => {
  const res = S('attendaient');
  assert.ok(
    res.reverseHits.some(
      h =>
        h.kind === 'form' &&
        api.canonical(h.modelId) === 'attendre' &&
        h.tense === 'imperfect' &&
        h.personIdx === 5
    )
  );
});

test('search: arrivée deduces arriver', () => {
  const res = S('arrivée');
  assert.ok(res.reverseHits.some(h => api.canonical(h.modelId) === 'arriver'));
});

test('search: lève includes entry resolving to me lève', () => {
  const res = S('lève');
  assert.ok(res.items.some(item => api.resolveConjModel(item.entry)?.f.present[0] === 'me lève'));
});

// 6. Existing demo regressions
test('demo: etre -> être', () => {
  assert.equal(S('etre').items[0]?.entry.fr, 'être');
});

test('demo: pris -> prendre', () => {
  assert.equal(api.canonical(S('pris').items[0]?.entry.fr), 'prendre');
});

test('demo: suis -> être and suivre', () => {
  const ids = S('suis').reverseHits.map(h => h.modelId);
  assert.ok(ids.includes('être'));
  assert.ok(ids.includes('suivre'));
});

test('demo: chevaux -> cheval lemma', () => {
  assert.equal(S('chevaux').lemmaHits[0]?.lemma, 'cheval');
});

test('demo: apartement -> appartement suggestion', () => {
  assert.ok(S('apartement').suggestions[0]?.entry.fr.includes('appartement'));
});

test('demo: poste -> la poste & le poste as top two', () => {
  const top2 = S('poste').items.slice(0, 2).map(i => i.entry.fr).sort();
  assert.deepEqual(top2, ['la poste', 'le poste']);
});

test('demo: 青春期 -> adolescence', () => {
  assert.ok(S('青春期').items[0]?.entry.fr.includes('adolescence'));
});

test('demo: éphémère -> éphémère', () => {
  assert.equal(S('éphémère').items[0]?.entry.fr, 'éphémère');
});

// 7. Round 2: ranking, lemmatizer, accent sensitivity, pronominal separation, banner, online parser
test('ranking & lemma: appelle -> appeler without appel noun lemma', () => {
  const res = S('appelle');
  assert.equal(res.items[0]?.entry.fr, 'appeler');
  assert.ok(!res.lemmaHits.some(h => h.lemma === 'appel'));
});

test('lemma: porte does not strip feminine -e onto port noun', () => {
  assert.ok(!S('porte').lemmaHits.some(h => h.lemma === 'port'));
});

test('lemma & ranking: grande matches grand adjective rather than topic line', () => {
  const top = S('grande').items[0]?.entry.fr || '';
  assert.notEqual(top, 'la taille : petit ≠ grand');
  assert.ok(top.includes('grand'));
});

test('accent: achète prioritizes present tense over acheté', () => {
  const res = S('achète');
  assert.ok(res.items[0]?.matchReason.includes('现在时'));
  assert.equal(res.reverseHits[0]?.tense, 'present');
});

test('pronominal separation: comprendre stays distinct from se comprendre', () => {
  assert.equal(S('comprendre').items[0]?.entry.fr, 'comprendre');
  const top3 = S('comprends').items.slice(0, 3).map(i => i.entry.fr);
  assert.ok(top3.includes('comprendre'));
  assert.ok(top3.includes('se comprendre'));
});

test('accent: été ranks noun l’été first above être participle', () => {
  const top = S('été').items[0]?.entry.fr || '';
  assert.ok(top.includes('été'));
  assert.notEqual(top, 'être');
});

test('banner hit matching: suis matches être and not la Suisse', () => {
  const res = S('suis');
  const suisse = res.items.find(i => /suisse/i.test(i.entry.fr))?.entry;
  assert.ok(suisse, 'Expected a Suisse entry in suis results');
  assert.equal(api.pickConjHit(suisse, res.reverseHits), null);
  const etre = res.items.find(i => i.entry.fr === 'être')?.entry;
  assert.ok(etre, 'Expected être entry in suis results');
  assert.equal(api.pickConjHit(etre, res.reverseHits)?.modelId, 'être');
});

test('online parser: parseWiktionaryDefinitions strips HTML and decodes entities', () => {
  const parsed = api.parseWiktionaryDefinitions({
    fr: [
      {partOfSpeech: 'Verb', definitions: [{definition: 'to <a href="/wiki/whisper">whisper</a> &amp; murmur'}]},
      {partOfSpeech: 'Noun', definitions: [{definition: 'an &#xE9;lan'}]},
    ],
    en: [{partOfSpeech: 'Noun', definitions: [{definition: 'English headword'}]}],
  });
  assert.deepEqual(parsed, [
    {pos: 'verb', definitions: ['to whisper & murmur']},
    {pos: 'noun', definitions: ['an élan']},
  ]);
  assert.deepEqual(api.parseWiktionaryDefinitions({}), []);
});

test('accentKey normalizes curly apostrophe and case while keeping accents', () => {
  assert.equal(api.accentKey('L’École'), "l'école");
});

test('exact verb headwords keep their own meanings and present tense', () => {
  for (const [fr, zh, first] of [
    ['lever', /举起/, 'lève'],
    ['laver', /清洗/, 'lave'],
    ['courir', /跑步/, 'cours'],
    ['secourir', /救助/, 'secours'],
    ['descendre', /下来/, 'descends'],
    ['se comprendre', /理解/, 'me comprends'],
  ]) {
    const entry = S(fr).items[0]?.entry;
    assert.equal(entry?.fr, fr);
    assert.match(entry.zhList.join(' '), zh);
    assert.equal(api.resolveConjModel(entry).f.present[0], first);
  }
  assert.equal(api.resolveConjModel(S('le sourire').items[0].entry), null);
  assert.equal(api.resolveConjModel(S('sourit').items[0].entry).id, 'sourire');
});

test('regular future plural forms reuse the displayed conjugation', () => {
  assert.equal(S('choisir').items[0]?.entry.fr, 'choisir');
  for (const [input, verb, person] of [
    ['choisirons', 'choisir', 3], ['choisirez', 'choisir', 4], ['réussiront', 'réussir', 5],
  ]) {
    const result = S(input);
    const entry = result.items[0]?.entry;
    assert.equal(entry.fr, verb);
    const hit = api.pickConjHit(entry, result.reverseHits);
    assert.equal(hit.tense, 'future');
    assert.equal(hit.personIdx, person);
    assert.equal(api.resolveConjModel(entry).f.future[person], input);
  }
});

test('accents and explicit noun articles win over alternatives', () => {
  for (const [query, fr] of [
    ['côté', 'côté'], ['côte', 'la côte'], ['la cote', 'la cote'],
    ['la tâche', 'la tâche'], ['la tache', 'la tache'], ['la poste', 'la poste'], ['le poste', 'le poste'],
  ]) assert.equal(S(query).items[0]?.entry.fr, fr);
});

test('full textbook search normalizes blanks, accents and apostrophes', () => {
  const book = JSON.parse(fs.readFileSync(new URL('../assets/textbook-bank.json', import.meta.url), 'utf8'));
  for (const [q, fr] of [[' eduquer ', 'éduquer'], [' éduquer ', 'éduquer'], ["l'autorisation", 'l’autorisation (f.)']]) {
    assert.equal(filterTextbookWords(book, q)[0]?.fr, fr);
  }
  assert.equal(filterTextbookWords(book, '  '), book);
});

test('counts represent every result before paging', () => {
  const first = dictionary.search('a', 40);
  const more = dictionary.search('a', 80);
  assert.ok(first.total > 80);
  assert.equal(first.total, more.total);
  assert.equal(first.items.length, 40);
  assert.equal(more.items.length, 80);
  assert.deepEqual(first.items.map(a => a.entry.key), more.items.slice(0, 40).map(a => a.entry.key));
});

test('display and reverse lookup handle French subject elision', () => {
  const form = formatConjugation('je', 'ai aimé', 'compound-past');
  assert.equal(form, 'j’ai aimé');
  assert.equal(api.pickConjHit(S(form).items[0].entry, S(form).reverseHits)?.personIdx, 0);
  assert.equal(formatConjugation('tu', 'choisis', 'imperative'), 'choisis');
  assert.equal(formatConjugation('il', 'aille', 'subjunctive'), 'qu’il aille');
  assert.equal(formatConjugation('je', 'hais', 'present'), 'je hais');
});

test('verified textbook verbs have forms while nouns do not acquire invented ones', () => {
  assert.equal(S('nous appliquons').items[0]?.entry.fr, 'appliquer');
  assert.equal(S('nous nous épanouissons').items[0]?.entry.fr, 's’épanouir');
  assert.equal(S('janvierez').reverseHits.length, 0);
  assert.equal(S('premièrez').reverseHits.length, 0);
});

test('the production dictionary retains the prototype examples and all four reading texts', () => {
  assert.equal(reference.examples.length, 605);
  assert.deepEqual(reference.examples, prototypeExamples);
  assert.equal(passages.length, 4);
  assert.deepEqual(passages.map(p => p.pairs.map(row => row.fr)), prototypePassages.map(p => p.pairs.map(row => row.fr)));
  const prendre = dictionary.findExact('prendre');
  const examples = examplesFor(prendre, dictionary.resolveConjModel(prendre), [], referenceExamples);
  assert.ok(examples.some(example => example.fr.includes('ont pris') && example.zh));
});

test('context lookup finds the longest actual textbook expression around a clicked word', () => {
  assert.equal(phraseInText(dictionary, ['voulait', 'prendre', 'soin', 'de', 'ses', 'grands-parents'], 2)?.entry.fr, 'prendre soin');
  assert.equal(phraseInText(dictionary, ['pour', 'briser', 'la', 'glace', 'avec'], 3)?.entry.fr, 'briser la glace');
  assert.equal(phraseInText(dictionary, ['je', 'suis', 'ici'], 2), null);
});

test('existing formal bookmarks are kept when adding folders, notes and history', () => {
  const legacy = {saved: [{key: 'verb:suivre', fr: 'suivre', zhList: ['跟随']}], online: false};
  const upgraded = readDictionaryPreferences('dictionary', {getItem: () => JSON.stringify(legacy)});
  assert.equal(upgraded.saved[0].key, legacy.saved[0].key);
  assert.equal(upgraded.saved[0].folder, DEFAULT_FOLDER);
  assert.equal(upgraded.saved[0].mastered, false);
  assert.equal(upgraded.online, false);
  assert.deepEqual(upgraded.history, []);
  assert.deepEqual(readDictionaryPreferences('dictionary', {getItem: () => '{"saved":[]}'}).saved, []);
  const first = {key: 'verb:être', query: 'suis'};
  const next = {key: 'verb:suivre', query: 'suis'};
  assert.deepEqual(recordDictionaryVisit(recordDictionaryVisit([first], next), {...first, query: ' SUIS '}), [
    {...first, query: ' SUIS '}, next,
  ]);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
