import {
  IMPORT_LIBRARY_KEY,
  loadImportedLibrary,
  saveImportedLibrary,
  makeImportedBook,
  validateEntries,
  vocabularySummary,
} from '../vocabulary-import.js';
import {BUILTIN_BOOK_IDS} from '../data/book-catalog.js';

const DB_NAME = 'franlumi_library_v1';
const STORE_NAME = 'imported_books';
const MAX_IDB_BOOKS = 35;

function hasIndexedDB() {
  try {
    return typeof globalThis.indexedDB?.open === 'function';
  } catch {
    return false;
  }
}

function openLibraryDB() {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {keyPath: 'id'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 无法打开'));
  });
}

function restoreStoredRecord(record) {
  if (!record?.imported || typeof record.id !== 'string' || !record.id || BUILTIN_BOOK_IDS.has(record.id)) {
    throw new Error('invalid idb book');
  }
  const entries = validateEntries(record.bank);
  const restored = makeImportedBook(
    {entries, summary: vocabularySummary(entries), filename: String(record.sourceFilename || '')},
    record,
    record.id,
  );
  restored.remember = true;
  restored.idbStored = true;
  return restored;
}

export async function loadPersistedCustomBooks(storage = globalThis.localStorage) {
  if (!hasIndexedDB()) {
    try {
      return loadImportedLibrary(storage);
    } catch {
      return {books: [], error: '浏览器无法保存词库，可取消记住词库临时使用。'};
    }
  }

  try {
    const db = await openLibraryDB();
    // Migrate legacy localStorage imported books once if present
    let legacyBooks = [];
    let hadLegacyRaw = false;
    try {
      const raw = storage?.getItem?.(IMPORT_LIBRARY_KEY);
      if (raw) {
        hadLegacyRaw = true;
        const parsed = loadImportedLibrary(storage);
        if (!parsed.error && parsed.books.length) legacyBooks = parsed.books;
      }
    } catch {}

    if (legacyBooks.length) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const b of legacyBooks) {
          store.put({...b, imported: true, remember: true});
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (hadLegacyRaw) {
        try { storage.removeItem(IMPORT_LIBRARY_KEY); } catch {}
      }
    }

    const rawRecords = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const books = [];
    for (const r of rawRecords.slice(0, MAX_IDB_BOOKS)) {
      try {
        books.push(restoreStoredRecord(r));
      } catch {}
    }
    return {books, error: null, backend: 'idb'};
  } catch {
    try {
      return loadImportedLibrary(storage);
    } catch {
      return {books: [], error: '浏览器暂时无法读取本机导入词库，可在单次会话中临时导入使用。'};
    }
  }
}

export async function savePersistedCustomBooks(books, storage = globalThis.localStorage) {
  const saved = books.filter(b => b.imported && b.remember && b.bank);
  if (saved.length > MAX_IDB_BOOKS) {
    throw new Error(`本机最多保存 ${MAX_IDB_BOOKS} 本导入课本。`);
  }
  if (!hasIndexedDB()) {
    saveImportedLibrary(storage, saved.slice(0, 30));
    return 'localStorage';
  }
  const db = await openLibraryDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const b of saved) {
        store.put({...b, imported: true, remember: true, idbStored: true});
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB 写入失败'));
    });
    return 'idb';
  } finally {
    db.close();
  }
}
