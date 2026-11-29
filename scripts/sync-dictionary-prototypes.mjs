import {readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const esbuild = createRequire(new URL('../website/package.json', import.meta.url))('esbuild');
const folder = new URL('../website/src/dictionary/', import.meta.url);
const bank = JSON.parse(await readFile(new URL('../grammar-preview/conjugation-bank.json', folder), 'utf8'));
const {modelIpa} = JSON.parse(await readFile(new URL('lexicon.json', folder), 'utf8'));
const models = bank.models.map(model => ({
  id: model.id, zh: model.zh, fam: model.family, pp: model.participle, aux: model.auxiliary,
  fs: model.futureStem, f: model.forms, fw: model.familyWords, note: model.note, ipa: modelIpa[model.id] || '',
}));
const conjugationData = {persons: bank.persons, defective: bank.defective, models};
const base = 'export * from "./search-text.js";';
const scripts = {
  'franlumi-dictionary-prototype.html': base + [
    'export * from "./engine.js";', 'export * from "./conjugation.js";',
    'export * from "./online.js";', 'export {default as lexicon} from "./lexicon.json";',
  ].join(''),
  'franlumi-v2.2-prototype.html': base,
};

for (const [filename, contents] of Object.entries(scripts)) {
  const url = new URL('../' + filename, import.meta.url);
  const original = await readFile(url, 'utf8');
  const {outputFiles} = await esbuild.build({
    stdin: {contents, resolveDir: fileURLToPath(folder)},
    write: false, bundle: true, format: 'iife', globalName: 'FranLumiDictionary',
    charset: 'utf8', minify: true, legalComments: 'none', target: 'es2022',
  });
  const start = '<!-- dictionary-engine:start -->';
  const end = '<!-- dictionary-engine:end -->';
  const begin = original.indexOf(start);
  const finish = original.indexOf(end, begin);
  if (begin < 0 || finish < 0) throw Error(filename + ' is missing its dictionary script markers.');
  const inline = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  let next = original.slice(0, begin) + start + '\n  <script>' + inline + '</script>\n  ' + original.slice(finish);
  if (filename === 'franlumi-dictionary-prototype.html') {
    next = next.replace(/^    const CONJ_DATA = .+;$/m, () =>
      '    const CONJ_DATA = ' + JSON.stringify(conjugationData).replace(/<\//g, '<\\/') + ';');
  }
  if (next === original) continue;
  if (process.argv.includes('--check')) throw Error(filename + ' needs node scripts/sync-dictionary-prototypes.mjs.');
  await writeFile(url, next);
}
