import {useEffect, useState} from 'react';
import demoMnemonics from './mnemonics/my-notebook.json' with {type: 'json'};

const shardRegistry = new Map();
const loadingShards = new Map();
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn();
}

export function registerMnemonicShard(bookId, rows) {
  if (!Array.isArray(rows)) return;
  shardRegistry.set(
    bookId,
    new Map(rows.map(([id, fr, zh, mnemonic]) => [id, {fr, zh, mnemonic}])),
  );
  notify();
}

registerMnemonicShard('my-notebook', demoMnemonics);

const SHARD_LOADERS = {
  'edito-b1': () => import('./mnemonics/edito-b1.json'),
  'inspire-a1': () => import('./mnemonics/inspire-a1.json'),
  'edito-a2-2022': () => import('./mnemonics/edito-a2-2022.json'),
  'edito-a1-2022': () => import('./mnemonics/edito-a1-2022.json'),
};

export function hasMnemonicShard(bookId) {
  return shardRegistry.has(bookId);
}

export function ensureMnemonicShard(bookId) {
  if (shardRegistry.has(bookId)) return Promise.resolve(true);
  const loader = SHARD_LOADERS[bookId];
  if (!loader) return Promise.resolve(false);
  if (!loadingShards.has(bookId)) {
    const p = loader()
      .then(mod => {
        registerMnemonicShard(bookId, mod.default || mod);
        loadingShards.delete(bookId);
        return true;
      })
      .catch(() => {
        loadingShards.delete(bookId);
        return false;
      });
    loadingShards.set(bookId, p);
  }
  return loadingShards.get(bookId);
}

export function mnemonicForLoaded(book, entry) {
  if (!book || !entry) return '';
  const reviewed = shardRegistry.get(book.id)?.get(entry.id);
  return reviewed && reviewed.fr === entry.fr && reviewed.zh === entry.zh ? reviewed.mnemonic : '';
}

export function useBookMnemonics(bookId) {
  const readyNow = Boolean(bookId && shardRegistry.has(bookId));
  const [, setTick] = useState(0);

  if (bookId && !readyNow && SHARD_LOADERS[bookId]) {
    void ensureMnemonicShard(bookId);
  }

  useEffect(() => {
    if (!bookId || !SHARD_LOADERS[bookId]) return;
    if (shardRegistry.has(bookId)) {
      if (!readyNow) setTick(n => n + 1);
      return;
    }
    const onUpdate = () => setTick(n => n + 1);
    listeners.add(onUpdate);
    void ensureMnemonicShard(bookId);
    return () => listeners.delete(onUpdate);
  }, [bookId, readyNow]);

  return readyNow;
}
