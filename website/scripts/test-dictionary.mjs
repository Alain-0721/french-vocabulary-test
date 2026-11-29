import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = [
  "export {ensureAllBuiltinBooksLoaded} from './src/data/book-loader.js';",
  "export {createDictionary} from './src/dictionary/engine.js';",
  "export {formatConjugation, buildRegularConjugation} from './src/dictionary/conjugation.js';",
  "export {examplesFor, frenchTokens, loadReferenceContent, phraseInText} from './src/dictionary/dictionary-content.js';",
  "export {CHINESE_SENSE_VERSION, hasCurrentDefinitions, normalizeOnlineEntry} from './src/dictionary/online.js';",
  "export {cachedOnlineWord, onlineResultFor, readOnlineCache, rememberOnlineWord} from './src/dictionary/dictionary-online-cache.js';",
  "export {emptyNotebook, mergeNotebooks, readNotebookImport} from './src/dictionary/dictionary-notebook-data.js';",
  "export {dictionaryPreferencesKey, prepareNotebookMigration, readDictionaryPreferences, writeDictionaryPreferences} from './src/dictionary/dictionary-preferences.js';",
  "export {freshMulti, restoreMulti} from './src/multi-learning.js';",
  "export {dehydrateBundleForLocal, hydrateBundleForWire, rehydrateBundleSync} from './src/storage/compact-bundle.js';",
  "export {handleApi} from './cloudflare/worker.js';",
  "export {parseCSVText} from './src/vocabulary-import.js';",
  "export {default as bank} from './src/grammar-preview/conjugation-bank.json';",
  "export {default as lexicon} from './src/dictionary/lexicon.json';",
].join('\n');
const {outputFiles} = await build({
  stdin: {contents: source, resolveDir: root, sourcefile: 'dictionary-test-entry.js'},
  bundle: true, write: false, platform: 'node', format: 'cjs', define: {'import.meta.env.VITE_NATIVE_APP': '"false"'},
});
const bundled = {exports: {}};
new Function('require', 'module', 'exports', outputFiles[0].text)(createRequire(import.meta.url), bundled, bundled.exports);
const {
  ensureAllBuiltinBooksLoaded, createDictionary, formatConjugation, buildRegularConjugation, examplesFor, frenchTokens,
  loadReferenceContent, phraseInText,
  CHINESE_SENSE_VERSION, hasCurrentDefinitions, normalizeOnlineEntry, cachedOnlineWord, onlineResultFor, readOnlineCache, rememberOnlineWord,
  emptyNotebook, mergeNotebooks, readNotebookImport, dictionaryPreferencesKey, prepareNotebookMigration,
  readDictionaryPreferences, writeDictionaryPreferences,
  freshMulti, restoreMulti, dehydrateBundleForLocal, rehydrateBundleSync, hydrateBundleForWire, handleApi, parseCSVText, bank, lexicon,
} = bundled.exports;

const books = await ensureAllBuiltinBooksLoaded();
const reference = await loadReferenceContent();
const rows = books.flatMap(book => (book.bank || []).map(word => ({
  fr: word.fr, zh: word.zh, ipa: word.ipa, pos: word.pos, lemma: word.lemma_in_book,
  entryId: word.id, bookId: book.id, bookName: book.name,
})));
const times = [];
let dictionary;
for (let i = 0; i < 3; i++) {
  const models = structuredClone(bank.models);
  const started = performance.now();
  dictionary = createDictionary(rows, models, lexicon);
  times.push(Math.round(performance.now() - started));
}
const search = (term, limit = 100) => dictionary.search(term, limit);
const first = term => search(term, 1).items[0];

test('cold full-bank index stays under budget and preserves subjects and compound tenses', t => {
  t.diagnostic('Cold index samples: ' + times.join(', ') + ' ms');
  assert.ok([...times].sort((a, b) => a - b)[1] < 200, 'Median of cold builds took at least 200 ms');
  const cases = [
    ['j’ai', 'avoir', 'present', 0], ['il est', 'être', 'present', 2], ['elle va', 'aller', 'present', 2],
    ['qu’il soit', 'être', 'subjunctive', 2], ['que j’aie', 'avoir', 'subjunctive', 0],
    ['nous sommes allés', 'aller', 'compound-past', 3], ['je me lève', 'se lever', 'present', 0],
    ['je viens d’habiter', 'habiter', 'recent-past', 0], ['nous levons', 'lever', 'present', 3],
  ];
  for (const [term, modelId, tense, person] of cases) {
    assert.ok(search(term).reverseHits.some(hit =>
      hit.modelId === modelId && hit.tense === tense && hit.personIdx === person && hit.score >= 1200), term);
  }
});

test('noun and adjective inflections restore textbook lexemes without false lemmas', () => {
  const cases = {
    petites: 'petit', grandes: 'grand', françaises: 'français', actrices: 'acteur', sportives: 'sportif',
    voitures: 'voiture', chats: 'chat', écoles: 'école', villes: 'ville', films: 'film',
    problèmes: 'problème', idées: 'idée', questions: 'question', réponses: 'réponse',
    travaux: 'travail', animaux: 'animal', livres: 'livre', maisons: 'maison', amis: 'ami',
  };
  for (const [term, lemma] of Object.entries(cases)) {
    const result = search(term);
    assert.ok(result.items[0]?.score >= 1000, term);
    assert.ok(result.lemmaHits.some(hit => hit.lemma === lemma && hit.entryKey === result.items[0].entry.key), term);
  }
  assert.equal(first('appelle').entry.fr, 'appeler');
  assert.ok(!search('appelle').lemmaHits.some(hit => hit.lemma === 'appel'));
  assert.ok(!search('porte').lemmaHits.some(hit => hit.lemma === 'port'));
});

test('elided words retain conjugation and noun metadata, with native headwords taking precedence', () => {
  for (const [query, model] of [
    ['n’ai', 'avoir'], ["n'est", 'être'], ['n’ont', 'avoir'], ['s’est', 'être'], ['t’es', 'être'],
    ['l’avait', 'avoir'], ['c’était', 'être'],
  ]) {
    const result = search(query);
    assert.equal(result.items[0]?.entry.fr, model, query);
    assert.ok(result.items[0].score >= 1040, query);
    assert.ok(result.reverseHits.some(hit => hit.entryKey === result.items[0].entry.key), query);
  }
  for (const [query, lemma] of [['d’amis', 'ami'], ['d’écoles', 'école'], ['d’idées', 'idée'], ['ans', 'an']]) {
    const result = search(query);
    assert.ok(result.items[0]?.score >= 1000, query);
    assert.ok(result.lemmaHits.some(hit => hit.lemma === lemma && hit.entryKey === result.items[0].entry.key), query);
  }
  for (const pronoun of ['on', 'elle', 'ils']) assert.equal(first('qu’' + pronoun).entry.fr, pronoun);
  assert.equal(first('l’école').entry.fr, 'l’école');
  assert.equal(first('m’appelle').entry.fr, 's’appeler');
  assert.equal(first('rendez-vous').entry.fr, 'le rendez-vous');
});

test('point lookup covers at least 95 percent of the four reading passages', t => {
  assert.equal(reference.passages.length, 4);
  assert.equal(reference.examples.length, 605);
  let total = 0;
  let covered = 0;
  const missing = new Set();
  for (const {pairs} of reference.passages) {
    for (const {fr} of pairs) {
      const words = fr.split(frenchTokens).filter((_, index) => index % 2);
      words.forEach((word, index) => {
        total++;
        if (first(word)?.score >= 1000 || phraseInText(dictionary, words, index)) covered++;
        else missing.add(word);
      });
    }
  }
  t.diagnostic(`${covered}/${total} tokens. Remaining: ${[...missing].join(', ')}`);
  assert.ok(covered / total >= 0.95);
});

test('inflected phrases allow regular verb heads and common modifiers after an auxiliary', () => {
  for (const [query, lemma] of [
    ['brise la glace', 'briser la glace'], ['n’a pas pris soin', 'prendre soin'], ['a déjà pris soin', 'prendre soin'],
    ['Il n’a jamais pris soin', 'prendre soin'],
  ]) {
    const result = search(query);
    assert.equal(result.items[0]?.entry.fr, lemma, query);
    assert.equal(result.phraseHit?.entryKey, result.items[0].entry.key, query);
  }
  assert.equal(phraseInText(dictionary, ['Il', 'n’a', 'pas', 'pris', 'soin'], 2)?.entry.fr, 'prendre soin');
});

test('an unknown regular form suggests an infinitive without inserting a dictionary match', () => {
  for (const [query, lemma] of [['téléphonait', 'téléphoner'], ['dessinaient', 'dessiner'], ['remarquent', 'remarquer']]) {
    const result = search(query);
    assert.equal(result.infinitiveHint, lemma, query);
    assert.ok(!result.items.some(item => item.score >= 1000), query);
  }
  for (const query of ['couraient', 'le président', 'patient', 'bâtiment', 'en marchant']) {
    assert.equal(search(query).infinitiveHint, null, query);
  }
});

test('topic labels and interior substrings are ignored, and punctuation separates examples from headwords', () => {
  for (const term of ['pris', 'prise']) {
    assert.equal(first(term).entry.fr, 'prendre');
    assert.ok(!search(term).items.some(item => /^(le logo|l’activité|l’entreprise)/u.test(item.entry.fr)));
  }
  assert.ok(search('merci').items.some(item => item.entry.fr === 'Merci.' && item.score >= 1000));
  assert.equal(first('d’accord').entry.fr, 'D’accord !');
  assert.ok(first('d’accord').score >= 1000);
  assert.equal(first('belge').entry.fr, 'la Belgique – belge');
  assert.ok(first('belge').score >= 1000);
  assert.deepEqual(search('belge').suggestions, []);
});

test('function words have meanings and examples, IPA is complete, and aspirated h blocks elision', () => {
  for (const term of ['du', 'plus', 'très', 'le', 'il', 'elle', 'où', 'dont', 'qu’est-ce que']) {
    const {entry, score} = first(term);
    assert.equal(entry.fr, term);
    assert.equal(score, 1500);
    assert.ok(entry.ipa && entry.zhList.length && entry.onlineData?.examples?.length, term);
  }
  assert.deepEqual(dictionary.entries.filter(entry => !entry.ipa), []);
  for (const [word, present, recent] of [
    ['hurler', 'je hurle', 'viens de hurler'], ['hausser', 'je hausse', 'viens de hausser'],
    ['harceler', 'je harcèle', 'viens de harceler'], ['habiter', 'j’habite', 'viens d’habiter'],
  ]) {
    const model = buildRegularConjugation(word, '', 'er');
    assert.equal(formatConjugation('je', model.f.present[0], 'present'), present);
    assert.equal(model.f['recent-past'][0], recent);
  }
});

test('inversion preserves imperative forms and inflected expressions resolve to the textbook phrase', () => {
  for (const [term, model, tense] of [
    ['Peut-on', 'pouvoir', 'present'], ['avez-vous', 'avoir', 'present'],
    ['parle-t-elle', 'parler', 'present'], ['levez-vous', 'se lever', 'imperative'],
    ['assieds-toi', 's’asseoir', 'imperative'],
  ]) assert.ok(search(term).reverseHits.some(hit => hit.modelId === model && hit.tense === tense), term);
  const passage = ['Il', 'a', 'pris', 'soin', 'de', 'ses', 'grands-parents'];
  for (const index of [2, 3]) assert.equal(phraseInText(dictionary, passage, index)?.entry.fr, 'prendre soin');
  const csv = 'id,unite,partie,group,fr,zh,pos\n1,1,1,Test,balafrer,划出伤痕,动词\n2,1,1,Test,un dîner,晚餐,n.m.';
  const importedRows = parseCSVText(csv, 'Test.csv').entries.map(word => ({...word, bookId: 'test'}));
  assert.equal(importedRows[0].pos, '动词');
  const imported = createDictionary([...rows, ...importedRows], bank.models, lexicon);
  assert.equal(imported.search('balafraient').reverseHits[0]?.modelId, 'balafrer');
  assert.ok(!imported.search('sortissons').reverseHits.length);
  assert.ok(!imported.search('allés').reverseHits.some(hit => hit.modelId !== 'aller'));
  assert.ok(!imported.resolveConjModel(imported.search('un dîner').items[0].entry));
});

test('Chinese standalone senses outrank incidental notes', () => {
  assert.equal(first('人').entry.fr, 'une personne');
  assert.match(first('电影').entry.fr, /film|cinéma/u);
  assert.match(first('青春期').entry.fr, /adolescence/u);
  const tiny = createDictionary([{fr: 'personne test', zh: '人（普通义项）'}, {fr: 'terme test', zh: '词（这里也提到；人）'}], [], {
    ...lexicon, offline: [], regular: {}, textbookRegular: {},
  });
  assert.deepEqual(tiny.search('人').items.map(item => item.score), [1240, 460]);
});

test('commonly used expressions match inflected phrases, Chinese queries and usage examples', () => {
  for (const word of ['heureusement', 'désormais', 'vraisemblablement', 'au fur et à mesure', 'faire attention à', 'avoir du mal à']) {
    const {entry} = first(word);
    assert.equal(entry.fr, word);
    assert.ok(entry.ipa && entry.onlineData?.examples?.[0]?.zh, word);
  }
  for (const [query, expected] of [
    ['prend soin', 'prendre soin'], ['il a pris soin', 'prendre soin'], ['nous avons pris soin de', 'prendre soin'],
    ['j’en ai marre', 'en avoir marre'], ['je m’en suis rendu compte', 'se rendre compte de'],
    ['elle s’est rendu compte', 'se rendre compte de'], ['elle s’en est sortie', 's’en sortir'],
    ['nous avons tenu compte de', 'tenir compte de'], ['vous faites attention à', 'faire attention à'],
    ['j’ai pris rendez-vous', 'prendre rendez-vous'], ['elle se souvient de', 'se souvenir de'],
  ]) {
    const result = search(query);
    assert.equal(result.items[0]?.entry.fr, expected, query);
    assert.equal(result.phraseHit?.entryKey, result.items[0]?.entry.key, query);
  }
  for (const query of ['elle avons pris soin', 'il a rendu compte', 'elle s’est rendue compte']) {
    assert.equal(search(query).phraseHit, null, query);
  }
  for (const query of ['想念', '思念', '我想你。']) {
    assert.equal(first(query).entry.fr, 'manquer à');
    assert.match(first(query).entry.onlineData.usage, /Tu me manques/);
  }
  assert.equal(first('勉强应付').entry.fr, 'se débrouiller');
  assert.equal(first('tu me manques').entry.fr, 'manquer à');
});

test('grouped Chinese senses keep their examples, enter reverse search and respect noun gender', () => {
  for (const [key, groups] of Object.entries(lexicon.senseGroups)) {
    const entry = dictionary.getEntryByKey(key);
    assert.ok(entry?.ipa, key);
    assert.deepEqual(entry.senseGroups, groups);
    const senses = groups.flatMap(group => group.senses);
    const examples = examplesFor(entry, dictionary.resolveConjModel(entry), [], reference.examples);
    for (const {zh, pattern, example} of senses) {
      assert.ok(zh && pattern && example.zh, key);
      assert.ok(examples.some(line => line.fr === example.fr && line.zh === example.zh), key);
    }
  }
  assert.equal(first('prendre').entry.senseGroups.flatMap(group => group.senses).length, 12);
  assert.equal(first('服用药物').entry.key, 'verb:prendre');
  assert.ok(search('汇价').items.some(({entry}) => entry.key === 'noun:cours:m'));
  const gender = term => first(term).entry.senseGroups.flatMap(group => group.senses.map(sense => sense.zh));
  assert.ok(gender('la poste').includes('邮政；邮递业务'));
  assert.ok(gender('le poste').includes('岗位；职位'));
  assert.ok(!gender('la poste').includes('岗位；职位'));
});

function storage() {
  const values = new Map();
  return {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
}
const onlineData = (fr = 'éphémère') => ({fr, sections: [{pos: 'adjective', definitions: ['Short-lived.']}]});

test('the client cache persists validated words, expires them, and ignores invalid responses', () => {
  const disk = storage();
  const saved = normalizeOnlineEntry(onlineData(), 'éphémère');
  assert.equal(normalizeOnlineEntry({fr: 'éphémère', sections: [{}]}, 'éphémère'), null);
  assert.equal(normalizeOnlineEntry(onlineData('autre'), 'éphémère'), null);
  const now = Date.UTC(2026, 10, 25);
  rememberOnlineWord([], saved, disk, now);
  const loaded = readOnlineCache(disk, now + 1000);
  assert.equal(cachedOnlineWord(loaded, ' ÉPHÉMÈRE ', 'en', now + 1000).sections[0].definitions[0], 'Short-lived.');
  assert.deepEqual(readOnlineCache(disk, now + 7 * 24 * 60 * 60 * 1000), []);
  disk.setItem('franlumi:dictionary-online:v1', JSON.stringify([{entry: {fr: 'autre'}, at: now}]));
  assert.deepEqual(readOnlineCache(disk, now), []);
});

const site = 'https://franlumi.pages.dev';
const androidOrigin = 'https://franmotest.netlify.app';
const mediaWikiDirectory = lang => Response.json({parse: {revid: 42, tocdata: {sections: [
  {hLevel: 2, index: '1', line: 'English'},
  {hLevel: 2, index: '17', line: `<span>${lang}</span>`},
]}}});

test('extended Chinese senses keep later and nested definitions without widening French or English previews', async () => {
  const makeRequest = source => new Request(`${site}/api/dictionary?q=prendre&source=${source}`);
  const senses = Array.from({length: 13}, (_, i) => `义项 ${i + 1}`);
  const list = senses.map((sense, i) => `<li>${sense}${i === 3 ? '<ol><li>细分义项<ul><li>不要读取例句</li></ul></li></ol>' : ''}</li>`).join('');
  const fetcher = async url => {
    const {hostname: host, searchParams: params} = new URL(url);
    if (host === 'en.wiktionary.org') return Response.json({fr: [{partOfSpeech: 'Verb', definitions: senses.map(definition => ({definition}))}]});
    const [lang, pos] = host === 'zh.wiktionary.org' ? ['法语', '动词'] : ['Français', 'Verbe'];
    if (params.get('prop') === 'tocdata|revid') return mediaWikiDirectory(lang);
    assert.equal(params.get('section'), '17');
    return Response.json({parse: {title: 'prendre', text: `<h2>${lang}</h2><h3>${pos}</h3><ol>${list}<li>义项 1</li></ol>`}});
  };
  for (const [source, count] of [['zh', 14], ['fr', 5], ['en', 5]]) {
    const response = await handleApi(makeRequest(source), {}, fetcher);
    assert.equal(response.status, 200);
    const {entry} = await response.json();
    assert.equal(entry.sections[0].definitions.length, count);
    assert.equal(hasCurrentDefinitions(entry), true);
    if (source !== 'zh') continue;
    assert.equal(entry.senseVersion, CHINESE_SENSE_VERSION);
    assert.deepEqual(entry.sections[0].definitions, [...senses.slice(0, 4), '细分义项', ...senses.slice(4)]);
    const disk = storage();
    const old = {...entry, senseVersion: undefined, sections: [{pos: '动词', definitions: senses.slice(0, 5)}]};
    rememberOnlineWord([], old, disk);
    assert.equal(hasCurrentDefinitions(readOnlineCache(disk)[0].entry), false);
    rememberOnlineWord(readOnlineCache(disk), entry, disk);
    const fresh = readOnlineCache(disk);
    assert.equal(fresh.length, 1);
    assert.equal(hasCurrentDefinitions(fresh[0].entry), true);
    assert.deepEqual(cachedOnlineWord(fresh, 'prendre', 'zh').sections, entry.sections);
  }
});

test('MediaWiki entries use only French sections and exclude examples, citations and other lists', async () => {
  const pages = {
    zh: `<div class="mw-parser-output">
      <h2>英语</h2><h3>名词</h3><p><span class="IPA">/other/</span></p><ol><li>其他语言</li></ol>
      <div class="mw-heading mw-heading2"><h2 id="法語">法语</h2></div>
      <h3>发音</h3><ul><li><span class="IPA nowrap">/mɛ.zɔ̃/</span></li></ul>
      <div class="mw-heading mw-heading3"><h3>名词</h3></div>
      <ol><li><a>房屋</a>&nbsp;（泛指）<dl><dd>例句</dd></dl><sup class="reference">[1]</sup></li></ol>
      <h4>同义词</h4><ol><li>这里是同义词列表</li></ol>
      <h2>中古法语</h2><h3>名词</h3><ol><li>另一个语言节</li></ol>
    </div>`,
    fr: `<div class="mw-parser-output"><h2><span id="Français">Français</span></h2>
      <h3>Étymologie</h3><ol><li>Origine du mot.</li></ol>
      <h3>Nom commun</h3><p><span class="API">/me.zɔ̃/</span></p><ol><li>Lieu d&rsquo;habitation.<ul><li>Exemple.</li></ul></li></ol>
      <h3>Adjectif</h3><ol><li>Fait sur place.</li></ol>
      <h2>Occitan</h2><h3>Nom commun</h3><ol><li>Autre langue.</li></ol>
    </div>`,
  };
  for (const source of ['zh', 'fr']) {
    const calls = [];
    const response = await handleApi(new Request(`${site}/api/dictionary?q=maison&source=${source}`), {}, async (url, options) => {
      const upstream = new URL(url);
      assert.equal(upstream.origin, `https://${source}.wiktionary.org`);
      assert.equal(upstream.pathname, '/w/api.php');
      assert.equal(upstream.searchParams.get('action'), 'parse');
      assert.equal(upstream.searchParams.get('variant'), source === 'zh' ? 'zh-hans' : null);
      assert.equal(options.credentials, 'omit');
      const prop = upstream.searchParams.get('prop');
      calls.push(prop);
      if (prop === 'tocdata|revid') {
        assert.equal(upstream.searchParams.get('page'), 'maison');
        assert.equal(upstream.searchParams.get('section'), null);
        return mediaWikiDirectory(source === 'zh' ? '法语' : 'Français');
      }
      assert.equal(prop, 'text');
      assert.equal(upstream.searchParams.get('oldid'), '42');
      assert.equal(upstream.searchParams.get('section'), '17');
      return Response.json({parse: {title: 'maison', text: pages[source]}});
    });
    assert.equal(response.status, 200);
    assert.deepEqual(calls, ['tocdata|revid', 'text']);
    const {entry} = await response.json();
    assert.equal(entry.source, source);
    assert.equal(entry.defLang, source);
    assert.equal(entry.ipa, source === 'zh' ? '/mɛ.zɔ̃/' : '/me.zɔ̃/');
    assert.equal(new URL(entry.sourceUrl).hostname, `${source}.wiktionary.org`);
    assert.equal(decodeURIComponent(new URL(entry.sourceUrl).hash), source === 'zh' ? '#法語' : '#Français');
    assert.deepEqual(entry.sections, source === 'zh' ? [{pos: '名词', definitions: ['房屋 （泛指）']}] : [
      {pos: 'Nom commun', definitions: ['Lieu d’habitation.']}, {pos: 'Adjectif', definitions: ['Fait sur place.']},
    ]);
  }
  const badSource = new Request(`${site}/api/dictionary?q=maison&source=toString`);
  assert.equal((await handleApi(badSource, {}, () => assert.fail('Invalid sources must not reach Wikimedia'))).status, 400);
  for (const [code, expected] of [['missingtitle', 404], ['ratelimited', 429], ['internal_api_error', 503]]) {
    const response = await handleApi(new Request(`${site}/api/dictionary?q=maison&source=zh`), {},
      async () => Response.json({error: {code}}));
    assert.equal(response.status, expected);
  }
});

test('Wiktionary skips missing sections and bounds a language fragment before parsing', async () => {
  const request = () => new Request(`${site}/api/dictionary?q=a&source=fr`);
  let calls = 0;
  const absent = await handleApi(request(), {}, async () => {
    calls++;
    return Response.json({parse: {tocdata: {sections: [{hLevel: 3, line: 'Français', index: '7'}]}}});
  });
  assert.equal(absent.status, 404);
  assert.equal(calls, 1);

  const tooLarge = await handleApi(request(), {}, async url => {
    if (new URL(url).searchParams.get('prop') === 'tocdata|revid') return mediaWikiDirectory('Français');
    return new Response(new Uint8Array(4_000_001));
  });
  assert.equal(tooLarge.status, 503);
});

test('online cache retains each edition while lookup shares one entry and old bookmarks retain their identities', () => {
  const now = Date.UTC(2026, 10, 26);
  const disk = storage();
  const key = 'franlumi:dictionary-online:v1';
  const french = {fr: 'éphémère', source: 'fr', sections: [{pos: 'Adjectif', definitions: ['De courte durée.']}]};
  const chinese = {fr: 'éphémère', source: 'zh', sections: [{pos: '形容词', definitions: ['短暂的。']}]};
  const oldEnglish = onlineData();
  disk.setItem(key, JSON.stringify([{at: now, entry: oldEnglish}]));
  const cache = rememberOnlineWord(readOnlineCache(disk, now), normalizeOnlineEntry(french), disk, now);
  rememberOnlineWord(cache, normalizeOnlineEntry(chinese), disk, now);
  const loaded = readOnlineCache(disk, now);
  assert.equal(loaded.length, 3);
  const words = ['zh', 'fr', 'en'].map(source => dictionary.materializeOnlineEntry(cachedOnlineWord(loaded, 'éphémère', source, now)));
  assert.deepEqual(words.map(word => word.key), ['online:éphémère', 'online:éphémère', 'online:éphémère']);
  assert.deepEqual(words.map(word => word.onlineData.sections[0].definitions[0]), ['短暂的。', 'De courte durée.', 'Short-lived.']);
  assert.equal(normalizeOnlineEntry(oldEnglish, 'éphémère', 'fr'), null);
  const oldKeys = ['online:zh:éphémère', 'online:fr:éphémère', 'online:éphémère'];
  const notebook = readNotebookImport(file(words.map((word, index) => ({...word, key: oldKeys[index], folder: '旅行', note: '原有笔记',
    onlineData: word.onlineData.source === 'en' ? oldEnglish : word.onlineData}))));
  assert.deepEqual(notebook.saved.map(word => word.onlineData.source), ['zh', 'fr', 'en']);
  assert.deepEqual(notebook.saved.map(word => word.key), oldKeys);
  const restored = restoreMulti(JSON.parse(JSON.stringify({...freshMulti(), dictionary: notebook})));
  assert.deepEqual(restored.dictionary, notebook);
  const prefsKey = dictionaryPreferencesKey('example');
  const initial = readDictionaryPreferences(prefsKey, disk);
  assert.equal(initial.onlineSource, 'zh');
  writeDictionaryPreferences(prefsKey, {...initial, onlineSource: 'fr'}, disk);
  assert.equal(readDictionaryPreferences(prefsKey, disk).onlineSource, 'fr');
});

test('online editions augment local headwords and never collapse distinct local homographs', () => {
  const data = word => normalizeOnlineEntry({fr: word, source: 'fr', sections: [{pos: 'Nom', definitions: ['Exemple.']}]});
  const now = Date.now();
  const cache = ['maison', 'poste', 'calembredaine'].map(word => ({entry: data(word), at: now}));
  assert.equal(onlineResultFor(dictionary, cache, 'maison', 'fr'), null);
  assert.equal(onlineResultFor(dictionary, cache, 'poste', 'fr'), null);
  assert.deepEqual(dictionary.localEntriesForTerm('maison').map(item => item.fr), ['la maison']);
  assert.deepEqual(dictionary.localEntriesForTerm('poste').map(item => item.fr).sort(), ['la poste', 'le poste']);
  assert.notEqual(first('la poste').entry.key, first('le poste').entry.key);
  assert.equal(onlineResultFor(dictionary, cache, 'calembredaine', 'en')?.entry.key, 'online:calembredaine');
});

test('the Worker caches success and absence per term and edition, recomputes CORS, and leaves errors retryable', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const cache = new Map();
  Object.defineProperty(globalThis, 'caches', {configurable: true, value: {default: {
    async match(key) { return cache.get(key.url)?.clone(); },
    async put(key, response) { cache.set(key.url, response); },
  }}});
  const env = {ALLOWED_ORIGINS: androidOrigin};
  let upstreamCalls = 0;
  let upstreamStatus = 200;
  const upstream = async url => {
    upstreamCalls++;
    if (upstreamStatus === 200 && url.startsWith('https://fr.wiktionary.org/')) {
      if (new URL(url).searchParams.get('prop') === 'tocdata|revid') return mediaWikiDirectory('Français');
      return Response.json({parse: {title: 'éphémère', text: '<h2>Français</h2><h3>Adjectif</h3><ol><li>Passager.</li></ol>'}});
    }
    return upstreamStatus === 200
      ? Response.json({fr: [{partOfSpeech: 'adjective', definitions: [{definition: 'Short-lived.'}]}]})
      : new Response(null, {status: upstreamStatus});
  };
  async function query(word, origin, source, retry = false) {
    const pending = [];
    const params = new URLSearchParams({q: word, ...(source ? {source} : {}), ...(retry ? {retry: '1'} : {})});
    const result = await handleApi(new Request(site + '/api/dictionary?' + params,
      {headers: {Origin: origin}}), env, upstream, {waitUntil: work => pending.push(work)});
    await Promise.all(pending);
    assert.equal(result.headers.get('access-control-allow-origin'), origin);
    return result;
  }
  try {
    assert.equal((await query('éphémère', site)).status, 200);
    const cached = await query('ÉPHÉMÈRE', androidOrigin);
    assert.equal((await cached.json()).entry.fr, 'éphémère');
    assert.equal(upstreamCalls, 1);
    const french = await query('éphémère', site, 'fr');
    assert.equal((await french.json()).entry.sections[0].definitions[0], 'Passager.');
    assert.equal((await (await query('ÉPHÉMÈRE', androidOrigin, 'fr')).json()).entry.source, 'fr');
    assert.equal((await (await query('éphémère', site, 'en')).json()).entry.source, 'en');
    assert.equal(upstreamCalls, 3);
    for (const [status, calls] of [[404, 1], [429, 2], [503, 2]]) {
      upstreamStatus = status;
      const term = {404: 'absent', 429: 'limite', 503: 'indisponible'}[status];
      const before = upstreamCalls;
      for (const origin of [site, androidOrigin]) assert.equal((await query(term, origin)).status, status);
      assert.equal(upstreamCalls - before, calls);
    }
    upstreamStatus = 200;
    assert.equal((await query('absent', site)).status, 404);
    assert.equal((await query('absent', site, 'en', true)).status, 200);
    assert.equal(cache.size, 3);
    assert.ok([...cache.values()].every(response => !response.headers.has('access-control-allow-origin')));
  } finally {
    if (original) Object.defineProperty(globalThis, 'caches', original);
    else delete globalThis.caches;
  }
});

const savedWord = {key: 'verb:suivre', fr: 'suivre', zhList: ['跟随'], note: '我的笔记', folder: '旅行', mastered: true};
const file = (words, folders = ['旅行']) => ({type: 'franlumi-notebook', version: 1, folders, words});

test('notebook JSON merges by key, preserves local notes, and rejects invalid records atomically', () => {
  const current = readNotebookImport(file([savedWord]));
  const round = readNotebookImport(JSON.parse(JSON.stringify(file(current.saved, current.folders))));
  assert.deepEqual(current, round);
  const other = readNotebookImport(file([{...savedWord, note: '另一台设备的笔记'},
    {...savedWord, key: 'word:bonjour', fr: 'bonjour', zhList: ['你好'], mastered: false}]));
  const merged = mergeNotebooks(current, other);
  assert.equal(merged.saved.length, 2);
  assert.equal(merged.saved[0].note, '我的笔记');
  assert.throws(() => readNotebookImport(file([savedWord, {...savedWord, zhList: [42]}])));
});

test('legacy notebook stays within its scope and survives compact storage and full backup', async () => {
  const disk = storage();
  const key = dictionaryPreferencesKey('account-a');
  disk.setItem(key, JSON.stringify({saved: [savedWord], folders: ['旅行'], history: [{query: 'suis'}], online: false}));
  assert.equal(prepareNotebookMigration('account-b', emptyNotebook(), disk), null);
  const migration = prepareNotebookMigration('account-a', emptyNotebook(), disk);
  assert.equal(JSON.parse(disk.getItem(key)).saved.length, 1);
  const source = {...freshMulti(), dictionary: migration.dictionary};
  const compact = rehydrateBundleSync(JSON.stringify(dehydrateBundleForLocal(source)));
  assert.deepEqual(compact.dictionary, migration.dictionary);
  migration.complete();
  assert.deepEqual(JSON.parse(disk.getItem(key)), {history: [{query: 'suis'}], online: false});
  const full = restoreMulti(await hydrateBundleForWire(compact));
  assert.deepEqual(full.dictionary, migration.dictionary);
});

test('an old cloud writer preserves the notebook and an explicit current snapshot can clear it', async () => {
  const previous = {...freshMulti(), dictionary: readNotebookImport(file([savedWord]))};
  let saved;
  let reads = 0;
  const fetcher = async (url, init) => {
    if (url.includes('/auth/v1/user')) return Response.json({id: 'account-a'});
    if (url.includes('/rest/v1/learning_records')) {
      reads++;
      return Response.json([{data: previous, etag: 'etag-1'}]);
    }
    if (url.includes('/rpc/save_learning_record')) {
      saved = JSON.parse(init.body);
      return Response.json({modified: true, etag: 'etag-2'});
    }
    throw Error('Unexpected backend URL');
  };
  const put = data => handleApi(new Request(site + '/api/multi-progress', {
    method: 'PUT', headers: {Authorization: 'Bearer test', 'Content-Type': 'application/json'},
    body: JSON.stringify({data, etag: 'etag-1'}),
  }), {SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'test'}, fetcher);
  const {dictionary: omitted, ...old} = previous;
  assert.equal((await put(old)).status, 200);
  assert.deepEqual(saved.p_data.dictionary, previous.dictionary);
  assert.equal(saved.p_expected_etag, 'etag-1');
  assert.equal(reads, 1);
  assert.equal((await put({...previous, dictionary: emptyNotebook()})).status, 200);
  assert.deepEqual(saved.p_data.dictionary.saved, []);
  assert.equal(reads, 1);
  saved = null;
  assert.equal((await put({...previous, dictionary: {saved: [{key: 'bad'}], folders: []}})).status, 400);
  assert.equal(saved, null);
});
