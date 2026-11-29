import {accentKey, stripArticle, stripGrammarTags, trimSentencePunctuation} from './search-text.js';

const licenseUrl = 'https://creativecommons.org/licenses/by-sa/4.0/';
const TERM = /^[a-zà-öø-ÿœæ]+(?:[' -][a-zà-öø-ÿœæ]+)*$/u;
export const MAX_CHINESE_DEFINITIONS = 160;
const MAX_CHINESE_SECTIONS = 24;
export const CHINESE_SENSE_VERSION = 2;

export const ONLINE_DICTIONARIES = {
  zh: {short: '法汉', name: '维基词典', definition: '中文释义', lang: 'zh-Hans'},
  fr: {short: '法法', name: 'Wiktionnaire', definition: '法语释义', lang: 'fr'},
  en: {short: '法英', name: 'Wiktionary', definition: '英文释义', lang: 'en'},
};

export const isOnlineSource = source => typeof source === 'string' && Object.hasOwn(ONLINE_DICTIONARIES, source);
export const onlineSourceLabel = source => {
  const {short, name} = ONLINE_DICTIONARIES[isOnlineSource(source) ? source : 'en'];
  return `${short} · ${name}`;
};
export const hasCurrentDefinitions = entry => Boolean(entry &&
  (entry.source !== 'zh' || entry.senseVersion === CHINESE_SENSE_VERSION));

export function normalizeOnlineTerm(raw) {
  const term = trimSentencePunctuation(accentKey(raw));
  return term.length <= 75 && term.split(' ').length <= 6 && TERM.test(term) ? term : '';
}

export function lookupTermForEntry(entry) {
  if (entry.sourceOrigin === 'online-live') return normalizeOnlineTerm(entry.fr);
  const head = stripGrammarTags(entry.fr);
  const noun = entry.key.startsWith('noun:') || /^(?:n\.|nom\b|noun\b|名词)/iu.test(entry.pos);
  return normalizeOnlineTerm(entry.onlineData?.lookup || (noun ? stripArticle(head) : head));
}

export function wiktionaryLink(term, source = 'en', anchor) {
  const headword = encodeURIComponent(term.replaceAll(' ', '_'));
  if (source === 'zh') return 'https://zh.wiktionary.org/wiki/' + headword + (anchor ? '#' + encodeURIComponent(anchor) : '');
  if (source === 'fr') return 'https://fr.wiktionary.org/wiki/' + headword + '#Fran%C3%A7ais';
  return 'https://en.wiktionary.org/wiki/' + headword + '#French';
}

export function onlineEntryKey(term, source = 'en') {
  // Keep the original English keys used by saved words and history.
  return 'online:' + (source === 'en' ? '' : source + ':') + accentKey(term);
}

export function normalizeOnlineEntry(raw, expectedTerm, expectedSource) {
  const fr = typeof raw?.fr === 'string' && normalizeOnlineTerm(raw.fr);
  const source = raw?.source ?? 'en';
  if (!fr || (expectedTerm && fr !== expectedTerm) || !Array.isArray(raw.sections) ||
      !isOnlineSource(source) || (expectedSource && source !== expectedSource) ||
      (raw.defLang !== undefined && raw.defLang !== source)) return null;
  const sections = [];
  let remaining = MAX_CHINESE_DEFINITIONS;
  for (const section of raw.sections.slice(0, source === 'zh' ? MAX_CHINESE_SECTIONS : 18)) {
    if (!Array.isArray(section?.definitions)) continue;
    const limit = source === 'zh' ? remaining : 5;
    const definitions = new Set();
    for (const value of section.definitions.slice(0, MAX_CHINESE_DEFINITIONS * 2)) {
      const definition = textField(value, 1000);
      if (definition) definitions.add(definition);
      if (definitions.size >= limit) break;
    }
    if (!definitions.size) continue;
    sections.push({pos: textField(section.pos, 80) || 'entry', definitions: [...definitions]});
    remaining -= definitions.size;
    if (!remaining) break;
  }
  if (!sections.length) return null;
  const definitions = sections.flatMap(section => section.definitions);
  const page = typeof raw.page === 'string' && normalizeOnlineTerm(raw.page) ? raw.page.trim() : fr;
  const anchor = source === 'zh' && ['法語', '法语'].includes(raw.anchor) ? raw.anchor : undefined;
  return {
    fr, source, page, anchor, sections, ipa: textField(raw.ipa, 120),
    ...(source === 'zh' && raw.senseVersion === CHINESE_SENSE_VERSION ? {senseVersion: CHINESE_SENSE_VERSION} : {}),
    zh: source === 'zh' ? definitions[0].slice(0, 500) : textField(raw.zh, 500) || '暂无中文释义',
    pos: textField(raw.pos, 200) || sections.map(section => section.pos).join(' / '),
    frDef: definitions,
    defLang: source, defSource: ONLINE_DICTIONARIES[source].name + ' · CC BY-SA 4.0',
    sourceUrl: wiktionaryLink(page, source, anchor), licenseUrl,
  };
}

function textField(value, length) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}

const entities = {
  amp: '&', nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', middot: '·',
};
function plainText(html) {
  return String(html ?? '')
    .replace(/<\/?(?:br|p|li)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (whole, entity) => {
      if (entity[0] !== '#') return Object.hasOwn(entities, entity) ? entities[entity] : whole;
      const hex = entity[1].toLowerCase() === 'x';
      const value = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return value > 0 && value <= 0x10ffff && (value < 0xd800 || value > 0xdfff)
        ? String.fromCodePoint(value)
        : '';
    })
    .replace(/\s+/gu, ' ').trim().slice(0, 1000);
}

export function parseWiktionaryDefinitions(json) {
  const sections = Array.isArray(json?.fr) ? json.fr : [];
  const byPos = new Map();
  for (const section of sections.slice(0, 18)) {
    const pos = plainText(section?.partOfSpeech).toLowerCase() || 'entry';
    const definitions = Array.isArray(section?.definitions) ? section.definitions : [];
    const senses = byPos.get(pos) || new Set();
    for (const item of definitions.slice(0, 10)) {
      const definition = plainText(item?.definition);
      if (definition) senses.add(definition);
    }
    if (senses.size) byPos.set(pos, senses);
  }
  return [...byPos].map(([pos, senses]) => ({pos, definitions: [...senses].slice(0, 5)}));
}

async function readBoundedJson(response, maxBytes) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return JSON.parse(body + decoder.decode());
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => {});
      throw Error('在线词典响应过大。');
    }
    body += decoder.decode(value, {stream: true});
  }
}

// A single deadline covers both the response and its body.
export async function fetchDictionaryJson(url, {fetcher = fetch, signal, timeout = 4500, headers, maxBytes} = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, {once: true});
  const timer = setTimeout(() => controller.abort(new Error('在线查询超时。')), timeout);
  const cancelled = new Promise((_, reject) => {
    if (controller.signal.aborted) reject(controller.signal.reason);
    else controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {once: true});
  });
  try {
    return await Promise.race([cancelled, (async () => {
      controller.signal.throwIfAborted();
      const response = await fetcher(url, {
        signal: controller.signal, credentials: 'omit', headers: {Accept: 'application/json', ...headers},
      });
      if (response.status === 404) return {status: 404};
      if (response.status === 429) return {status: 429};
      if (!response.ok) return {status: 503};
      const data = await (maxBytes && response.body ? readBoundedJson(response, maxBytes) : response.json());
      return {status: 200, data};
    })()]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function fetchWiktionary(term, options) {
  const url = 'https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(term);
  const result = await fetchDictionaryJson(url, options);
  if (result.status !== 200) return result;
  const entry = normalizeOnlineEntry({fr: term, sections: parseWiktionaryDefinitions(result.data)});
  return entry ? {status: 200, entry} : {status: 404};
}
