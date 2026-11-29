import {useCallback, useEffect, useRef, useState} from 'react';
import {
  dehydrateBundleForLocal,
  freshCompactMulti,
  rehydrateBundleSync,
} from '../storage/compact-bundle.js';
import {mergeWithHydratedBooks, subscribeBookHydration} from '../data/book-loader.js';
import {loadState} from './state.js';
import {prepareNotebookMigration} from '../dictionary/dictionary-preferences.js';

export const LOCAL_SYSTEM_KEY = 'franlumi:local-system:v1';

export function useLocalLearning(enabled) {
  const [initial] = useState(() => {
    let bundle;
    if (enabled) {
      try {
        bundle = rehydrateBundleSync(localStorage.getItem(LOCAL_SYSTEM_KEY));
      } catch {}
    }
    if (!bundle) {
      bundle = freshCompactMulti();
      if (enabled) bundle.grammar = loadState(localStorage);
    }
    const migration = enabled ? prepareNotebookMigration('preview', bundle.dictionary) : null;
    return {bundle: migration ? {...bundle, dictionary: migration.dictionary} : bundle, migration};
  });
  const [bundle, setBundle] = useState(initial.bundle);
  const migration = useRef(initial.migration);
  const [sync, setSync] = useState('local');
  const [message, setMessage] = useState('');

  useEffect(() => {
    return subscribeBookHydration(() => {
      setBundle(old => {
        const merged = mergeWithHydratedBooks(old.books);
        return merged !== old.books ? {...old, books: merged} : old;
      });
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    try {
      localStorage.setItem(LOCAL_SYSTEM_KEY, JSON.stringify(dehydrateBundleForLocal(bundle)));
      migration.current?.complete();
      migration.current = null;
      setSync('local');
    } catch {
      setSync('memory');
    }
  }, [bundle, enabled]);

  const update = useCallback(fn => setBundle(fn), []);
  const adopt = useCallback(data => setBundle(data), []);
  return {
    localPreview: true,
    bundle,
    update,
    adopt,
    sync,
    message,
    setMessage,
    user: null,
    offlineAccount: null,
    settings: false,
    authCallback: null,
  };
}
