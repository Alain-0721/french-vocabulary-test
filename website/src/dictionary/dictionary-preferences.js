import {accentKey} from './search-text.js';
import {emptyNotebook, mergeNotebooks, readNotebook} from './dictionary-notebook-data.js';
import {isOnlineSource} from './online.js';

export {DEFAULT_FOLDER, snapshotEntry} from './dictionary-notebook-data.js';

export const dictionaryPreferencesKey = scope => 'franlumi:dictionary:v1:' + scope;

function readStored(key, storage) {
  try {
    const stored = JSON.parse((storage ?? globalThis.localStorage).getItem(key));
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

function legacyNotebook(stored) {
  if (!Array.isArray(stored.saved) && !Array.isArray(stored.folders)) return null;
  return readNotebook({
    saved: Array.isArray(stored.saved) ? stored.saved : [],
    folders: Array.isArray(stored.folders) ? stored.folders.filter(name => typeof name === 'string' && name.trim()) : [],
  }, true);
}

export function readDictionaryPreferences(key, storage) {
  const stored = readStored(key, storage);
  let notebook;
  try { notebook = legacyNotebook(stored); } catch {}
  const history = Array.isArray(stored?.history) ? stored.history.filter(item => item && typeof item.key === 'string' &&
    typeof item.query === 'string' && typeof item.fr === 'string').slice(0, 50) : [];
  return {...(notebook || emptyNotebook()), history, online: stored.online !== false, accents: stored.accents !== false,
    onlineSource: isOnlineSource(stored.onlineSource) ? stored.onlineSource : 'zh'};
}

export function writeDictionaryPreferences(key, {history, online, accents, onlineSource}, storage) {
  (storage ?? globalThis.localStorage).setItem(key, JSON.stringify({...readStored(key, storage), history, online, accents, onlineSource}));
}

export function prepareNotebookMigration(scope, notebook, storage) {
  const key = dictionaryPreferencesKey(scope);
  const stored = readStored(key, storage);
  try {
    const legacy = legacyNotebook(stored);
    if (!legacy) return null;
    const dictionary = mergeNotebooks(notebook, legacy);
    const completeRecords = !Array.isArray(stored.saved) ||
      legacy.saved.length === new Set(stored.saved.map(item => item?.key)).size;
    const fingerprint = JSON.stringify([stored.saved, stored.folders]);
    return {dictionary, complete() {
      if (!completeRecords) return;
      const latest = readStored(key, storage);
      if (JSON.stringify([latest.saved, latest.folders]) !== fingerprint) return;
      const {saved, folders, ...preferences} = latest;
      try { (storage ?? globalThis.localStorage).setItem(key, JSON.stringify(preferences)); } catch {}
    }};
  } catch {
    return null;
  }
}

export function recordDictionaryVisit(history, item) {
  const matches = previous => previous.key === item.key && accentKey(previous.query) === accentKey(item.query);
  return [item, ...history.filter(previous => !matches(previous))].slice(0, 50);
}
