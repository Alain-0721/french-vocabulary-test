import {parseFragment} from 'parse5';
import {CHINESE_SENSE_VERSION, fetchDictionaryJson, MAX_CHINESE_DEFINITIONS, normalizeOnlineEntry} from '../src/dictionary/online.js';

const frenchHeadings = {fr: /^Français$/iu, zh: /^法[语語]$/u};
const partsOfSpeech = {
  fr: /^(?:(?:forme d(?:e |[’']))?(?:nom|verbe|adjectif|adverbe|pronom|déterminant|article|préposition|postposition|conjonction|interjection|particule|numéral|locution|préfixe|suffixe|infixe|affixe|onomatopée|symbole|sigle|abréviation|gentilé|proverbe)\b|locution-)/iu,
  zh: /^(?:[专專]有名[词詞]|(?:常用)?名[词詞]|代[词詞]|[动動][词詞]|形容[词詞]|副[词詞]|介[词詞]|[后後]置[词詞]|[连連][词詞]|感[叹嘆歎][词詞]|[数數][词詞]|冠[词詞]|限定[词詞]|助[词詞]|分[词詞]|短[语語]|成[语語]|[谚諺][语語]|[缩縮][写寫]|[前后後中][缀綴]|[拟擬][声聲][词詞]|符[号號])(?:$|\s|[（(：:])/u,
};
const omitTags = new Set(['ol', 'ul', 'dl', 'table', 'figure', 'blockquote', 'q', 'script', 'style', 'template']);
const omitClasses = /\b(?:example|citation-whole|reference|mw-editsection|mw-references-wrap)\b/u;
const headingTag = /^h[2-6]$/u;
const phoneticTag = /\b(?:API|IPA)\b/u;
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;

function textContent(node) {
  if (node.nodeName === '#text') return node.value;
  if (omitTags.has(node.tagName) || omitClasses.test(attr(node, 'class') || '') || attr(node, 'hidden') !== undefined) return '';
  if (node.tagName === 'br') return ' ';
  return (node.childNodes || []).map(textContent).join('');
}

function plainText(node) {
  return textContent(node).replace(/\s+/gu, ' ').trim();
}

function collectDefinitions(list, senses, includeSubSenses) {
  if (omitClasses.test(attr(list, 'class') || '') || attr(list, 'hidden') !== undefined) return;
  const limit = includeSubSenses ? MAX_CHINESE_DEFINITIONS : 5;
  for (const item of list.childNodes) {
    if (senses.size >= limit) break;
    if (item.tagName !== 'li' || omitClasses.test(attr(item, 'class') || '') || attr(item, 'hidden') !== undefined) continue;
    const sense = plainText(item).slice(0, 1000);
    if (sense) senses.add(sense);
    if (includeSubSenses) {
      for (const child of item.childNodes) if (child.tagName === 'ol') collectDefinitions(child, senses, true);
    }
  }
}

function phonetic(node) {
  if (phoneticTag.test(attr(node, 'class') || '')) {
    const text = plainText(node);
    if (text.startsWith('\\') && text.endsWith('\\')) return '/' + text.slice(1, -1) + '/';
    if (/^(?:\/[^/]+\/|\[[^\]]+\])$/u.test(text)) return text;
  }
  for (const child of node.childNodes || []) {
    const text = phonetic(child);
    if (text) return text;
  }
  return '';
}

function keepDefinitionMarkup(html, source) {
  if (typeof globalThis.HTMLRewriter !== 'function') return html;
  // Drop tables, translations and examples before building a tree in the Worker.
  const filter = new HTMLRewriter().on('.mw-parser-output > *', {element(node) {
    if (['ol', 'p', 'ul'].includes(node.tagName) || headingTag.test(node.tagName) ||
        /\bmw-heading\b/u.test(node.getAttribute('class') || '')) return;
    node.remove();
  }});
  for (const tag of source === 'zh' ? ['ul', 'dl', 'table'] : ['ul', 'dl', 'ol', 'table']) {
    filter.on('.mw-parser-output > ol ' + tag, {element(node) { node.remove(); }});
  }
  return filter.transform(new Response(html, {headers: {'Content-Type': 'text/html; charset=utf-8'}})).text();
}

export function parseFrenchDefinitions(html, source) {
  const fragment = parseFragment(html);
  const content = fragment.childNodes.find(node => /\bmw-parser-output\b/u.test(attr(node, 'class') || '')) || fragment;
  const byPos = new Map();
  let inFrench = false;
  let pos = '';
  let isPronunciation = false;
  let ipa = '';
  let anchor;
  for (const node of content.childNodes) {
    const heading = headingTag.test(node.tagName) ? node : /\bmw-heading\b/u.test(attr(node, 'class') || '')
      ? node.childNodes?.find(child => headingTag.test(child.tagName)) : null;
    if (heading) {
      const label = plainText(heading);
      if (heading.tagName === 'h2') {
        if (inFrench) break;
        inFrench = frenchHeadings[source].test(label);
        if (inFrench) anchor = attr(heading, 'id') || heading.childNodes.map(child => attr(child, 'id')).find(Boolean);
      }
      pos = heading.tagName !== 'h2' && inFrench && partsOfSpeech[source].test(label) ? label : '';
      isPronunciation = inFrench && /^(?:Prononciation|[发發]音)$/iu.test(label);
      continue;
    }
    if (!ipa && ((isPronunciation && node.tagName === 'ul') || (pos && node.tagName === 'p'))) ipa = phonetic(node);
    if (!pos || node.tagName !== 'ol') continue;
    const senses = byPos.get(pos) || new Set();
    collectDefinitions(node, senses, source === 'zh');
    if (senses.size) byPos.set(pos, senses);
  }
  return {anchor, ipa, sections: [...byPos].map(([pos, senses]) => ({pos, definitions: [...senses]}))};
}

export async function fetchWiktionaryPage(term, source, options) {
  const url = new URL('/w/api.php', `https://${source}.wiktionary.org`);
  const deadline = Date.now() + (options?.timeout ?? 4500);
  async function request(params, maxBytes) {
    const timeout = deadline - Date.now();
    if (timeout <= 0) return {status: 503};
    url.search = new URLSearchParams({
      action: 'parse', format: 'json', formatversion: '2', redirects: '1', disableeditsection: '1',
      disabletoc: '1', disablelimitreport: '1', ...(source === 'zh' ? {variant: 'zh-hans'} : {}), ...params,
    });
    const result = await fetchDictionaryJson(url.href, {...options, timeout, maxBytes});
    if (result.status !== 200) return result;
    const {parse, error} = result.data || {};
    if (error?.code === 'missingtitle') return {status: 404};
    if (error?.code === 'ratelimited') return {status: 429};
    return parse ? {status: 200, parse} : {status: 503};
  }

  // Current MediaWiki supplies tocdata; older installations still supply sections.
  let directory = await request({page: term, prop: 'tocdata|revid'}, 1_000_000);
  if (directory.status !== 200) return directory;
  let sections = directory.parse.tocdata?.sections || directory.parse.sections;
  if (!Array.isArray(sections)) {
    directory = await request({page: term, prop: 'sections|revid'}, 1_000_000);
    if (directory.status !== 200) return directory;
    sections = directory.parse.sections;
    if (!Array.isArray(sections)) return {status: 503};
  }
  const section = sections.find(item => Number(item?.hLevel ?? item?.level) === 2 && (
    frenchHeadings[source].test(item.anchor || '') ||
    frenchHeadings[source].test(plainText(parseFragment(typeof item.line === 'string' ? item.line : '')))));
  if (!section) return {status: 404};
  if (!/^(?:T-)?[1-9]\d*$/u.test(section.index)) return {status: 503};

  // Section numbers are revision-specific.
  const {revid} = directory.parse;
  const page = Number.isSafeInteger(revid) && revid > 0 ? {oldid: String(revid)} : {page: term};
  const result = await request({...page, prop: 'text', section: section.index}, 4_000_000);
  if (result.status !== 200) return result;
  const {parse} = result;
  if (typeof parse.text !== 'string' || parse.text.length > 2_000_000) return {status: 503};
  const html = await keepDefinitionMarkup(parse.text, source);
  const entry = normalizeOnlineEntry({fr: term, source, page: parse.title, senseVersion: CHINESE_SENSE_VERSION,
    ...parseFrenchDefinitions(html, source)});
  return entry ? {status: 200, entry} : {status: 404};
}
