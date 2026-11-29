import {normalizeOnlineEntry} from './online.js';

export const DEFAULT_FOLDER = '默认生词本';
export const MAX_FOLDER_NAME = 2000;
const INITIAL_FOLDERS = [DEFAULT_FOLDER, '重点动词', '阅读摘录', 'DELF 备考'];
const MAX_FOLDERS = 500;
const MAX_WORDS = 10000;

export function emptyNotebook() {
  return {saved: [], folders: [...INITIAL_FOLDERS]};
}

function text(value, max, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw Error('生词本中的文字字段无效。');
  }
  return value;
}

function readWord(item) {
  if (!item || typeof item !== 'object' || !Array.isArray(item.zhList) || item.zhList.length > 100 ||
      (item.mastered !== undefined && typeof item.mastered !== 'boolean')) throw Error('生词记录格式无效。');
  const key = text(item.key, 2100, true);
  const fr = text(item.fr, 2000, true);
  const onlineData = item.sourceOrigin === 'online-live' ? normalizeOnlineEntry(item.onlineData) : null;
  return {
    key, fr, ipa: text(item.ipa, 2000), pos: text(item.pos, 2000),
    zhList: item.zhList.map(value => text(value, 4000, true)),
    sourceOrigin: ['online-live', 'local', 'offline-pack', 'conjugation'].includes(item.sourceOrigin)
      ? item.sourceOrigin : 'local',
    sources: [], onlineData,
    folder: text(item.folder, MAX_FOLDER_NAME).trim() || DEFAULT_FOLDER,
    note: text(item.note, 16_000_000),
    mastered: item.mastered === true,
    addedAt: Number.isFinite(Date.parse(item.addedAt)) ? item.addedAt : '',
  };
}

export function readNotebook(value, legacy = false) {
  if (value === undefined) return emptyNotebook();
  if (!value || !Array.isArray(value.saved) || !Array.isArray(value.folders) ||
      value.saved.length > MAX_WORDS || value.folders.length > MAX_FOLDERS) throw Error('生词本格式或条数无效。');
  const folders = new Set(INITIAL_FOLDERS);
  for (const name of value.folders) folders.add(text(name, MAX_FOLDER_NAME, true).trim());
  const words = new Map();
  for (const item of value.saved) {
    try {
      const word = readWord(item);
      if (!words.has(word.key)) words.set(word.key, word);
      folders.add(word.folder);
    } catch (error) {
      if (!legacy) throw error;
    }
  }
  if (folders.size > MAX_FOLDERS) throw Error('生词本分组过多。');
  return {folders: [...folders], saved: [...words.values()]};
}

export function readNotebookImport(value) {
  if (value?.type !== 'franlumi-notebook' || value.version !== 1) throw Error('请选择 FranLumi 导出的生词本 JSON。');
  return readNotebook({folders: value.folders, saved: value.words});
}

export function mergeNotebooks(current, incoming) {
  const knownKeys = new Set(current.saved.map(word => word.key));
  const additions = incoming.saved.filter(word => !knownKeys.has(word.key));
  const folders = [...new Set([...current.folders, ...incoming.folders])];
  if (folders.length > MAX_FOLDERS || current.saved.length + additions.length > MAX_WORDS) {
    throw Error('合并后的生词本超过容量。');
  }
  if (!additions.length && folders.length === current.folders.length) return current;
  return {saved: [...current.saved, ...additions], folders};
}

export function snapshotEntry(entry, folder = DEFAULT_FOLDER) {
  const {key, fr, ipa, pos, zhList, sourceOrigin, onlineData} = entry;
  return {
    key, fr, ipa, pos, zhList, sourceOrigin, sources: [], folder,
    onlineData: sourceOrigin === 'online-live' ? onlineData : null,
    note: entry.sources?.find(source => source.mnem)?.mnem.split('\n')[0] || '',
    mastered: false, addedAt: new Date().toISOString(),
  };
}
