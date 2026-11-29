import {BOOK_CATALOG, BUILTIN_BOOK_IDS} from '../data/book-catalog.js';
import {
  createCatalogProgress,
  ensureAllBuiltinBooksLoaded,
  getHydratedBookSync,
} from '../data/book-loader.js';
import {DEFAULT_SETTINGS} from '../preview-study.js';
import {freshState as freshGrammar} from '../grammar-preview/state.js';
import {emptyNotebook, readNotebook} from '../dictionary/dictionary-notebook-data.js';

export function freshCompactMulti() {
  const books = BOOK_CATALOG.map(b => getHydratedBookSync(b.id) || b);
  const progress = Object.fromEntries(
    BOOK_CATALOG.filter(b => b.partOrder?.length).map(b => [b.id, createCatalogProgress(b)]),
  );
  return {
    version: 2,
    mode: 'multi-atelier',
    books,
    progress,
    secondary: {},
    bookId: 'edito-b1',
    settings: {...DEFAULT_SETTINGS},
    theme: 'light',
    grammar: freshGrammar(),
    dictionary: emptyNotebook(),
    generation: crypto.randomUUID(),
    updatedAt: new Date().toISOString(),
  };
}

export function touchCompactMulti(s) {
  return {...s, generation: crypto.randomUUID(), updatedAt: new Date().toISOString()};
}

export function dehydrateBundleForLocal(bundle) {
  if (!bundle || typeof bundle !== 'object') return bundle;
  const compactBooks = (bundle.books || []).map(b => {
    if (BUILTIN_BOOK_IDS.has(b.id)) {
      const meta = BOOK_CATALOG.find(x => x.id === b.id) || b;
      return {
        id: b.id,
        name: meta.name,
        series: meta.series,
        level: meta.level,
        edition: meta.edition,
        color: meta.color,
        status: meta.status,
        subtitle: meta.subtitle,
        builtin: true,
        ...(meta.supplied ? {supplied: true} : {}),
      };
    }
    return b;
  });
  return {...bundle, books: compactBooks};
}

export function rehydrateBundleSync(rawBundle) {
  try {
    const s = typeof rawBundle === 'string' ? JSON.parse(rawBundle) : rawBundle;
    if (
      s?.version !== 2 ||
      s.mode !== 'multi-atelier' ||
      typeof s.generation !== 'string' ||
      !s.generation ||
      !Number.isFinite(Date.parse(s.updatedAt)) ||
      !Array.isArray(s.books) ||
      !s.books.length ||
      !s.progress ||
      typeof s.progress !== 'object'
    ) {
      return null;
    }

    const seen = new Set();
    const restoredBooks = [];
    for (const b of s.books) {
      if (!b?.id || seen.has(b.id)) return null;
      seen.add(b.id);
      if (BUILTIN_BOOK_IDS.has(b.id)) {
        const hydrated = getHydratedBookSync(b.id);
        const meta = BOOK_CATALOG.find(x => x.id === b.id);
        restoredBooks.push(hydrated || meta);
      } else {
        restoredBooks.push(b);
      }
    }
    for (const meta of BOOK_CATALOG) {
      if (!seen.has(meta.id)) {
        restoredBooks.push(getHydratedBookSync(meta.id) || meta);
      }
    }
    if (!restoredBooks.some(b => b.id === s.bookId)) return null;

    const progress = {...s.progress};
    for (const meta of BOOK_CATALOG) {
      if (meta.partOrder?.length && !progress[meta.id]) {
        progress[meta.id] = createCatalogProgress(meta);
      }
    }

    return {
      version: 2,
      mode: 'multi-atelier',
      books: restoredBooks,
      progress,
      secondary: s.secondary && typeof s.secondary === 'object' ? s.secondary : {},
      bookId: s.bookId,
      settings: {
        layout: s.settings?.layout === 'right' ? 'right' : 'classic',
        shuffle: s.settings?.shuffle === true,
      },
      theme: ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'light',
      grammar: s.grammar && typeof s.grammar === 'object' ? {...freshGrammar(), ...s.grammar} : freshGrammar(),
      dictionary: readNotebook(s.dictionary),
      generation: s.generation,
      updatedAt: s.updatedAt,
    };
  } catch {
    return null;
  }
}

export async function hydrateBundleForWire(bundle) {
  await ensureAllBuiltinBooksLoaded();
  const books = (bundle.books || []).map(b => {
    if (BUILTIN_BOOK_IDS.has(b.id)) {
      return getHydratedBookSync(b.id) || b;
    }
    return b;
  });
  return {...bundle, books};
}
