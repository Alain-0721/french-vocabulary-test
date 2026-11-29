import {BOOK_CATALOG, BUILTIN_BOOK_IDS} from './book-catalog.js';
import {ensureMnemonicShard, registerMnemonicShard} from './mnemonics-runtime.js';
import {makeImportedBook, vocabularySummary} from '../vocabulary-import.js';

const hydratedCache = new Map();
const inFlight = new Map();
const listeners = new Set();

for (const b of BOOK_CATALOG) {
  if (b.bank) hydratedCache.set(b.id, b);
}

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeBookHydration(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const LOADERS = {
  'edito-b1': async () => {
    const [bankMod, partTitlesMod, themeTitlesMod, mnemMod] = await Promise.all([
      import('../../../assets/textbook-bank.json'),
      import('../../../assets/part-titles.json'),
      import('../../../assets/theme-titles.json'),
      import('./mnemonics/edito-b1.json'),
    ]);
    const bank = bankMod.default || bankMod;
    const titles = partTitlesMod.default || partTitlesMod;
    const themeTitles = themeTitlesMod.default || themeTitlesMod;
    registerMnemonicShard('edito-b1', mnemMod.default || mnemMod);
    const meta = BOOK_CATALOG.find(b => b.id === 'edito-b1');
    return {...meta, bank, titles, themeTitles};
  },
  'inspire-a1': async () => {
    const [bankMod, titlesMod, mnemMod] = await Promise.all([
      import('../../../assets/inspire-a1-bank.json'),
      import('../../../assets/inspire-a1-titles.json'),
      import('./mnemonics/inspire-a1.json'),
    ]);
    const rawBank = bankMod.default || bankMod;
    const inspireTitles = titlesMod.default || titlesMod;
    registerMnemonicShard('inspire-a1', mnemMod.default || mnemMod);
    const entries = rawBank.map(entry => ({
      ...entry,
      partie_title_zh: inspireTitles.parts[`U${entry.unite}P${entry.partie}`],
      group_zh: inspireTitles.themes[entry.group],
    }));
    const meta = BOOK_CATALOG.find(b => b.id === 'inspire-a1');
    return {
      ...makeImportedBook(
        {entries, summary: vocabularySummary(entries), filename: 'Inspire_A1_标准词库.csv'},
        {name: 'Inspire A1', level: 'A1', edition: '版本未标注'},
        'inspire-a1',
      ),
      series: 'Inspire',
      supplied: true,
      builtin: true,
      remember: false,
      wordCount: entries.length,
      unitCount: meta.unitCount,
      partOrder: meta.partOrder,
      subtitle: meta.subtitle,
      notice: meta.notice,
    };
  },
  'edito-a2-2022': async () => {
    const [bankMod, titlesMod, mnemMod] = await Promise.all([
      import('../../../assets/edito-a2-2022-bank.json'),
      import('../../../assets/edito-a2-2022-titles.json'),
      import('./mnemonics/edito-a2-2022.json'),
    ]);
    const rawBank = bankMod.default || bankMod;
    const a2Titles = titlesMod.default || titlesMod;
    registerMnemonicShard('edito-a2-2022', mnemMod.default || mnemMod);
    const entries = rawBank.map(entry => {
      const part = `U${entry.unite}P${entry.partie}`;
      return {
        ...entry,
        partie_title_zh: a2Titles.parts[part],
        group_zh: a2Titles.themesByPart[`${part}::${entry.group}`] || a2Titles.themes[entry.group],
      };
    });
    const meta = BOOK_CATALOG.find(b => b.id === 'edito-a2-2022');
    return {
      ...makeImportedBook(
        {entries, summary: vocabularySummary(entries), filename: 'Édito_A2_2022_标准词库.csv'},
        {name: 'Édito A2', level: 'A2', edition: '2022 · 第 2 版'},
        'edito-a2-2022',
      ),
      series: 'Édito',
      supplied: true,
      builtin: true,
      remember: false,
      wordCount: entries.length,
      unitCount: meta.unitCount,
      partOrder: meta.partOrder,
      subtitle: meta.subtitle,
      notice: meta.notice,
    };
  },
  'edito-a1-2022': async () => {
    const [bankMod, titlesMod, mnemMod] = await Promise.all([
      import('../../../assets/edito-a1-2022-bank.json'),
      import('../../../assets/edito-a1-2022-titles.json'),
      import('./mnemonics/edito-a1-2022.json'),
    ]);
    const rawBank = bankMod.default || bankMod;
    const a1Titles = titlesMod.default || titlesMod;
    registerMnemonicShard('edito-a1-2022', mnemMod.default || mnemMod);
    const entries = rawBank.map(entry => {
      const part = `U${entry.unite}P${entry.partie}`;
      return {
        ...entry,
        partie_title_zh: a1Titles.parts[part],
        group_zh: a1Titles.themesByPart[`${part}::${entry.group}`] || a1Titles.themes[entry.group],
      };
    });
    const meta = BOOK_CATALOG.find(b => b.id === 'edito-a1-2022');
    return {
      ...makeImportedBook(
        {entries, summary: vocabularySummary(entries), filename: 'Édito_A1_2022_标准词库.csv'},
        {name: 'Édito A1', level: 'A1', edition: '2022 · 第 2 版'},
        'edito-a1-2022',
      ),
      series: 'Édito',
      supplied: true,
      builtin: true,
      remember: false,
      wordCount: entries.length,
      unitCount: meta.unitCount,
      partOrder: meta.partOrder,
      subtitle: meta.subtitle,
      notice: meta.notice,
    };
  },
};

export function getHydratedBookSync(bookId) {
  return hydratedCache.get(bookId) || null;
}

export async function ensureBookLoaded(bookId) {
  if (hydratedCache.has(bookId)) {
    void ensureMnemonicShard(bookId);
    return hydratedCache.get(bookId);
  }
  const loader = LOADERS[bookId];
  if (!loader) return BOOK_CATALOG.find(b => b.id === bookId) || null;
  if (!inFlight.has(bookId)) {
    const promise = loader()
      .then(hydrated => {
        hydratedCache.set(bookId, hydrated);
        inFlight.delete(bookId);
        notify();
        return hydrated;
      })
      .catch(err => {
        inFlight.delete(bookId);
        throw err;
      });
    inFlight.set(bookId, promise);
  }
  return inFlight.get(bookId);
}

export async function ensureAllBuiltinBooksLoaded() {
  await Promise.all(Object.keys(LOADERS).map(id => ensureBookLoaded(id)));
  return BOOK_CATALOG.map(b => hydratedCache.get(b.id) || b);
}

export function getLoadedBuiltinCount() {
  return Object.keys(LOADERS).filter(id => hydratedCache.has(id)).length;
}

export function mergeWithHydratedBooks(books) {
  let changed = false;
  const next = books.map(b => {
    if (!BUILTIN_BOOK_IDS.has(b.id)) return b;
    const hydrated = hydratedCache.get(b.id);
    if (hydrated && !b.bank && hydrated.bank) {
      changed = true;
      return hydrated;
    }
    if (!b.name) {
      const meta = BOOK_CATALOG.find(x => x.id === b.id);
      if (meta) {
        changed = true;
        return hydrated || meta;
      }
    }
    return b;
  });
  return changed ? next : books;
}

function shuffleIds(ids, rng = Math.random) {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createCatalogProgress(book, options = {}) {
  const order = book.partOrder || [];
  if (!order.length) throw new Error('无法检测空词库。');
  const groups = book.firstPartGroups || (book.bank ? (() => {
    const map = new Map();
    for (const e of book.bank) {
      if (`U${e.unite}P${e.partie}` === order[0]) {
        if (!map.has(e.group)) map.set(e.group, []);
        map.get(e.group).push(e.id);
      }
    }
    return [...map.values()];
  })() : []);
  const ids = groups.flatMap(g => (options.shuffle ? shuffleIds(g, options.rng) : g));
  return {
    version: 2,
    mode: 'preview-study',
    level: book.level || 'B1',
    order: [...order],
    current: 0,
    completed: false,
    view: 0,
    round: 1,
    mastered: {},
    stats: {},
    attempts: [{
      id: crypto.randomUUID(),
      part: order[0],
      round: 1,
      group: 0,
      ids,
      opened: {},
      votes: {},
      votesAt: {},
      judgments: {},
      passReason: null,
      shuffled: !!options.shuffle,
    }],
  };
}
