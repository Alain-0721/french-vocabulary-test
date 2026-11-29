import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import vm from 'node:vm';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {restoreMulti} from '../src/multi-learning.js';
import {rememberLocalAccount} from '../src/offline-account.js';
import {freshCompactMulti} from '../src/storage/compact-bundle.js';

test('cold-boot index.html preloads zero heavy data banks or auth SDKs and stays within JS budget', () => {
  const html = readFileSync('dist-cloudflare/index.html', 'utf8');
  const jsAssets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(m => m[1]);
  assert.ok(jsAssets.length >= 2, 'Expected entry and runtime JS assets');

  for (const forbidden of [
    'word-edito-b1',
    'word-inspire-a1',
    'word-edito-a2',
    'word-edito-a1',
    'conjugation-data',
    'grammar-data',
    'tense-data',
    'supabase-',
  ]) {
    assert.ok(
      !jsAssets.some(p => p.includes(forbidden)),
      `Heavy chunk ${forbidden} must not be preloaded on cold boot: ${jsAssets.join(', ')}`,
    );
  }

  const totalRawBytes = jsAssets.reduce(
    (sum, rel) => sum + statSync('dist-cloudflare' + rel).size,
    0,
  );
  assert.ok(
    totalRawBytes < 450 * 1024,
    `Initial preloaded JS (${Math.round(totalRawBytes / 1024)} KB) exceeded 450 KB budget`,
  );
});

test('service worker install reuses immutable hashed chunks from previous franmo-app cache without refetching', async () => {
  const handlers = new Map();
  const reusedAsset = '/assets/word-edito-b1-AbCdEf12.js';
  const freshAsset = '/assets/index-NewHash99.js';
  const oldMap = new Map([[reusedAsset, new Response('cached-b1-bank')]]);
  const newMap = new Map();
  const stores = new Map([
    ['franmo-app-previous', oldMap],
    ['franmo-app-next', newMap],
  ]);
  const addedViaNetwork = [];

  const openCache = async key => ({
    match: async path => stores.get(key)?.get(path)?.clone() || null,
    put: async (path, res) => stores.get(key).set(path, res),
    addAll: async requests => {
      for (const req of requests) {
        const pathname = new URL(req.url).pathname;
        addedViaNetwork.push(pathname);
        stores.get(key).set(pathname, new Response('network:' + pathname));
      }
    },
  });

  const script = readFileSync('src/service-worker.js', 'utf8')
    .replace('__CACHE_VERSION__', 'next')
    .replace('__PRECACHE_FILES__', JSON.stringify(['/index.html', reusedAsset, freshAsset]));

  const WrappedRequest = class extends Request {
    constructor(url, options) {
      super(new URL(url, 'https://franlumi.test'), options);
    }
  };

  vm.runInNewContext(script, {
    self: {
      location: {origin: 'https://franlumi.test'},
      addEventListener: (name, fn) => handlers.set(name, fn),
      skipWaiting: () => {},
      clients: {claim: async () => {}},
    },
    caches: {
      open: openCache,
      keys: async () => [...stores.keys()],
      delete: async key => stores.delete(key),
    },
    Request: WrappedRequest,
    Response,
    URL,
    fetch: async () => {
      throw new Error('Unexpected raw fetch');
    },
  });

  let installDone;
  handlers.get('install')({waitUntil: p => (installDone = p)});
  await installDone;

  assert.ok(!addedViaNetwork.includes(reusedAsset), 'Unchanged hashed chunk should be copied from old cache');
  assert.deepEqual(addedViaNetwork.sort(), ['/index.html', freshAsset].sort());
  assert.equal(await newMap.get(reusedAsset).text(), 'cached-b1-bank');
});

test('dictionary reference content is split from the entry module and stays available offline', () => {
  const assets = readdirSync('dist-cloudflare/assets');
  const reference = assets.find(name => /^reference-content-.+\.js$/.test(name));
  const panel = assets.find(name => /^dictionary-panel-.+\.js$/.test(name));
  assert.ok(reference && panel);
  const html = readFileSync('dist-cloudflare/index.html', 'utf8');
  assert.ok(!html.includes(reference));
  assert.ok(readFileSync('dist-cloudflare/assets/' + panel, 'utf8').includes(reference));
  assert.ok(readFileSync('dist-cloudflare/sw.js', 'utf8').includes('/assets/' + reference));
});

const mockIdentity = `
  export const getUser = async () => window.testUser;
  export const refreshSession = async () => window.testUser;
  export const getSettings = async () => ({disableSignup: false});
  export const handleAuthCallback = async () => null;
  export const onAuthChange = () => () => {};
  export const login = async () => window.testUser;
  export const logout = async () => {};
  export const signup = async () => ({});
  export const requestPasswordRecovery = async () => {};
  export const updateUser = async () => {};
  export const acceptInvite = async () => {};
  export const verifyPasswordRecovery = async () => ({});
  export const resetRecoveredPassword = async () => ({unchanged: false});
`;

const appBundle = await build({
  entryPoints: ['src/site.jsx'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  loader: {'.css': 'empty'},
  define: {'import.meta.env.PROD': 'false'},
  logLevel: 'silent',
  plugins: [
    {
      name: 'opt-fixtures',
      setup(b) {
        b.onResolve({filter: /(^|\/)supabase-identity\.js$/}, () => ({path: 'id', namespace: 'opt'}));
        b.onResolve({filter: /(^|\/)api-fetch\.js$/}, () => ({path: 'api', namespace: 'opt'}));
        b.onResolve({filter: /(^|\/)supabase-client\.js$/}, () => ({path: 'cfg', namespace: 'opt'}));
        b.onLoad({filter: /.*/, namespace: 'opt'}, a => ({
          contents:
            a.path === 'id'
              ? mockIdentity
              : a.path === 'api'
                ? 'export const apiFetch = (u, o) => fetch(u, o), apiUrl = p => p;'
                : 'export const backendConfigured = true;',
          loader: 'js',
        }));
      },
    },
  ],
});

const pause = (ms = 60) => new Promise(r => setTimeout(r, ms));
async function waitFor(doc, selector) {
  for (let i = 0; i < 40; i++) {
    const el = doc.querySelector(selector);
    if (el) return el;
    await pause(30);
  }
  assert.fail(`Missing element: ${selector}`);
}

test('single unified shell eliminates duplicate nav chrome, keeps compact localStorage, skips PUT on card flips, and supports keyboard study + unified settings', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://franlumi.test/#/words/study',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const doc = w.document;
  w.structuredClone = structuredClone;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({matches: false, addEventListener() {}, removeEventListener() {}});

  const user = {id: 'opt-user', name: 'Alain', email: 'alain@example.test'};
  w.testUser = user;
  const puts = [];
  const seeded = freshCompactMulti();
  seeded.grammar.space = 'words';
  seeded.grammar.last.words = 'study';
  rememberLocalAccount(user, w.localStorage);
  w.localStorage.setItem(
    'franmo-atelier:v2:user:opt-user',
    JSON.stringify({compactBooks: 1, bundle: seeded, dirty: false, etag: 'etag-1'}),
  );

  w.fetch = async (url, options = {}) => {
    if (options.method === 'PUT') {
      puts.push(JSON.parse(options.body));
      return {ok: true, status: 200, json: async () => ({etag: 'etag-2'})};
    }
    return {ok: true, status: 200, json: async () => ({data: null, etag: null})};
  };

  try {
    w.eval(appBundle.outputFiles[0].text);
    await waitFor(doc, '.study-word-row');
    await pause(120);
    // Initial empty cloud sets pending -> let initial sync settle if any, then reset counter
    await pause(750);
    puts.length = 0;

    // 1. Single Unified Shell: no duplicate .dp-sidebar, .dp-topbar, or .dp-mobile-nav
    assert.equal(doc.querySelectorAll('aside.gl-sidebar').length, 1);
    assert.equal(doc.querySelector('aside.dp-sidebar'), null);
    assert.equal(doc.querySelector('header.dp-topbar'), null);
    assert.equal(doc.querySelector('nav.dp-mobile-nav'), null);

    // 2. Flipping a word via keyboard Space updates localStorage (< 80KB) WITHOUT firing cloud PUT
    w.dispatchEvent(new w.KeyboardEvent('keydown', {key: ' ', bubbles: true, cancelable: true}));
    await pause(80);
    const firstRow = doc.querySelector('.study-word-row');
    assert.equal(firstRow.classList.contains('opened'), true);
    assert.equal(firstRow.getAttribute('data-kbd-focus'), 'true');

    const rawAfterFlip = w.localStorage.getItem('franmo-atelier:v2:user:opt-user');
    assert.ok(
      rawAfterFlip.length < 80 * 1024,
      `Compact localStorage should be < 80KB, got ${Math.round(rawAfterFlip.length / 1024)} KB`,
    );
    assert.ok(restoreMulti(JSON.parse(rawAfterFlip).bundle), 'Compact bundle remains valid for restoreMulti');
    await pause(750);
    assert.equal(puts.length, 0, 'Ephemeral card flip must not trigger cloud PUT');

    // 3. Keyboard '1' votes good, advances focus to 2nd word, and triggers hydrated cloud PUT
    w.dispatchEvent(new w.KeyboardEvent('keydown', {key: '1', bubbles: true, cancelable: true}));
    await pause(80);
    const rows = doc.querySelectorAll('.study-word-row');
    assert.equal(rows[1].getAttribute('data-kbd-focus'), 'true');
    await pause(750);
    assert.equal(puts.length, 1, 'Domain vote must trigger cloud PUT');
    assert.equal(puts[0].data.books.find(b => b.id === 'edito-b1').bank.length, 1110);

    // 4. Unified Settings exposes restored word controls & global 3-tier font options
    w.location.hash = '/settings';
    await waitFor(doc, '.gl-shared-settings');
    const settingsText = doc.querySelector('.gl-shared-settings').textContent;
    for (const expected of [
      '检测卡片默认布局',
      '主题内默认乱序',
      '全局阅读字号',
      '导出本书主进度',
      '导入本机游客进度',
      '词库生成与导入教程',
    ]) {
      assert.ok(settingsText.includes(expected), `Unified settings missing: ${expected}`);
    }
  } finally {
    w.close();
  }
});
