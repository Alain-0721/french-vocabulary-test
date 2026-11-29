import {normalizeOnlineEntry, normalizeOnlineTerm, onlineEntryKey, onlineSourceLabel} from './online.js';

const CACHE_KEY = 'franlumi:dictionary-online:v1';
const MAX_ENTRIES = 100;
const TTL = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_CHARS = 400_000;

export function readOnlineCache(storage, now = Date.now()) {
  try {
    const raw = JSON.parse((storage ?? globalThis.localStorage).getItem(CACHE_KEY));
    if (!Array.isArray(raw)) return [];
    const entries = [];
    const seen = new Set();
    for (const record of raw.slice(0, MAX_ENTRIES)) {
      if (!Number.isFinite(record?.at) || record.at > now || now - record.at >= TTL) continue;
      const entry = normalizeOnlineEntry(record.entry);
      if (!entry) continue;
      const key = onlineEntryKey(entry.fr, entry.source);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({entry, at: record.at});
    }
    return entries;
  } catch {
    return [];
  }
}

export function cachedOnlineWord(cache, term, source = 'en', now = Date.now()) {
  const word = normalizeOnlineTerm(term);
  return cache.find(({entry, at}) => entry.fr === word && entry.source === source && at <= now && now - at < TTL)?.entry;
}

export function onlineResultFor(dictionary, cache, term, source) {
  const word = normalizeOnlineTerm(term);
  if (!dictionary || !word) return null;
  const data = cachedOnlineWord(cache, word, 'zh') || cachedOnlineWord(cache, word, source) ||
    cachedOnlineWord(cache, word, 'fr') || cachedOnlineWord(cache, word, 'en');
  if (!data || dictionary.localEntriesForTerm(word).length) return null;
  return {entry: dictionary.materializeOnlineEntry(data), matchReason: onlineSourceLabel(data.source)};
}

export function rememberOnlineWord(cache, entry, storage, now = Date.now()) {
  const next = [{entry, at: now}, ...cache.filter(record => now - record.at < TTL &&
    (record.entry.fr !== entry.fr || record.entry.source !== entry.source))]
    .slice(0, MAX_ENTRIES);
  try {
    const serialized = [];
    let length = 2;
    for (const {at, entry: {fr, source, page, anchor, sections, ipa, zh, pos, senseVersion}} of next) {
      const record = JSON.stringify({at, entry: {fr, source, page, anchor, sections, ipa, zh, pos, senseVersion}});
      length += record.length + 1;
      if (length > MAX_CACHE_CHARS) break;
      serialized.push(record);
    }
    (storage ?? globalThis.localStorage).setItem(CACHE_KEY, '[' + serialized.join(',') + ']');
  } catch {}
  return next;
}
