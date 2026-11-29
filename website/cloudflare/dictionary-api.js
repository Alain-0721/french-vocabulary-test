import {fetchWiktionary, isOnlineSource, normalizeOnlineTerm, onlineSourceLabel} from '../src/dictionary/online.js';
import {fetchWiktionaryPage} from './wiktionary-page.js';

export async function handleDictionary(request, cors = {}, fetcher = fetch, context) {
  const json = (data, status, cacheControl = 'no-store') =>
    Response.json(data, {status, headers: {'Cache-Control': cacheControl}});
  function withCors(response) {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);
    headers.set('Vary', 'Origin');
    return new Response(response.body, {status: response.status, headers});
  }
  if (request.method !== 'GET') return withCors(json({error: '查词接口仅支持 GET。'}, 405));
  const params = new URL(request.url).searchParams;
  const term = normalizeOnlineTerm(params.get('q') || '');
  const source = params.get('source') ?? 'en';
  const retry = params.get('retry') === '1';
  if (!term) return withCors(json({error: '请输入法语单词或短语。'}, 400));
  if (!isOnlineSource(source)) return withCors(json({error: '请选择有效的联网词典。'}, 400));
  const cache = globalThis.caches?.default;
  const cacheUrl = new URL('/.franlumi-cache/dictionary/' + (source === 'zh' ? 'v4' : 'v3'), request.url);
  cacheUrl.searchParams.set('q', term);
  cacheUrl.searchParams.set('source', source);
  const cacheKey = new Request(cacheUrl);
  try {
    const stored = await cache?.match(cacheKey);
    if (stored?.status === 200 || (stored?.status === 404 && !retry)) return withCors(stored);
  } catch {}

  try {
    const options = {
      fetcher,
      signal: request.signal,
      headers: {'User-Agent': 'FranLumiDictionary/1.0 (https://franlumi.pages.dev/)'},
    };
    const result = source === 'en' ? await fetchWiktionary(term, options) : await fetchWiktionaryPage(term, source, options);
    if (result.status === 429) return withCors(json({error: '在线查词暂时限流，请稍后再试。'}, 429));
    if (![200, 404].includes(result.status)) return withCors(json({error: '在线词典暂时不可用。'}, 503));
    const response = result.status === 200
      ? json({entry: result.entry}, 200, 'public, max-age=3600')
      : json({error: `${onlineSourceLabel(source)} 未收录该词。`}, 404, 'public, max-age=300');
    if (cache) {
      const copy = response.clone();
      const write = Promise.resolve().then(() => cache.put(cacheKey, copy)).catch(() => {});
      if (context?.waitUntil) context.waitUntil(write);
      else await write;
    }
    return withCors(response);
  } catch {
    return withCors(json({error: '在线词典暂时不可用。'}, 503));
  }
}
