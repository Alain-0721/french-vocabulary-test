import {defineConfig, loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
import {pwaBuild} from './scripts/pwa-build.mjs';
import {cloudflareBuild} from './scripts/cloudflare-build.mjs';
import {releaseFilesGuard} from './scripts/release-files.mjs';
import {fileURLToPath} from 'node:url';
import {handleDictionary} from './cloudflare/dictionary-api.js';

function localDictionaryApi() {
  const install = server => {
    server.middlewares.use('/api/dictionary', (req, res) => {
      const control = new AbortController();
      res.once('close', () => control.abort());
      const url = new URL(req.originalUrl || '/api/dictionary', 'http://localhost');
      void handleDictionary(new Request(url, {method: req.method, signal: control.signal})).then(async response => {
        const body = await response.text();
        if (control.signal.aborted) return;
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(body);
      });
    });
  };
  return {name: 'franlumi-local-dictionary', configureServer: install, configurePreviewServer: install};
}

const manualChunks = id => {
  const path = id.replaceAll('\\', '/');
  if (/\/node_modules\/(?:react|react-dom|scheduler)(?:\/|$)/.test(path)) return 'react';
  if (path.includes('/node_modules/lucide-react/')) return 'icons';
  if (path.includes('/node_modules/@supabase/')) return 'supabase';
  if (path.endsWith('/grammar-preview/conjugation-bank.json')) return 'conjugation-data';
  if (path.endsWith('/grammar-preview/bank.json')) return 'grammar-data';
  if (path.endsWith('/grammar-preview/tense-bank.json')) return 'tense-data';
  if (
    path.endsWith('/assets/textbook-bank.json') ||
    path.endsWith('/assets/part-titles.json') ||
    path.endsWith('/assets/theme-titles.json') ||
    path.endsWith('/data/mnemonics/edito-b1.json')
  ) {
    return 'word-edito-b1';
  }
  if (
    path.endsWith('/assets/inspire-a1-bank.json') ||
    path.endsWith('/assets/inspire-a1-titles.json') ||
    path.endsWith('/data/mnemonics/inspire-a1.json')
  ) {
    return 'word-inspire-a1';
  }
  if (
    path.endsWith('/assets/edito-a2-2022-bank.json') ||
    path.endsWith('/assets/edito-a2-2022-titles.json') ||
    path.endsWith('/data/mnemonics/edito-a2-2022.json')
  ) {
    return 'word-edito-a2';
  }
  if (
    path.endsWith('/assets/edito-a1-2022-bank.json') ||
    path.endsWith('/assets/edito-a1-2022-titles.json') ||
    path.endsWith('/data/mnemonics/edito-a1-2022.json')
  ) {
    return 'word-edito-a1';
  }
  return undefined;
};

export default defineConfig(({mode, command}) => {
  const env = {...loadEnv(mode, process.cwd(), ''), ...process.env};
  const grammarPreview = mode === 'franlumi-android';
  const cloudflare = !grammarPreview && mode !== 'android';
  if (!grammarPreview && command === 'build' && env.FRANMOTEST_ALLOW_UNCONFIGURED !== 'true') {
    for (const name of ['VITE_SITE_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
      if (!env[name]) throw Error('Missing backend configuration: ' + name);
    }
    for (const name of ['VITE_SITE_URL', 'VITE_SUPABASE_URL']) {
      if (new URL(env[name]).protocol !== 'https:') throw Error('Backend URLs must use HTTPS.');
    }
    const key = env.VITE_SUPABASE_ANON_KEY;
    if (!key.startsWith('sb_publishable_')) {
      let role;
      try {
        role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role;
      } catch {}
      if (role !== 'anon') throw Error('Only a public Supabase anon/publishable key may enter the browser build.');
    }
  }
  return {
    define: {
      'import.meta.env.VITE_NATIVE_APP': JSON.stringify(mode === 'android' || grammarPreview ? 'true' : 'false'),
    },
    plugins: [react(), localDictionaryApi(), ...(cloudflare ? [pwaBuild(), cloudflareBuild(env.VITE_SITE_URL)] : []), releaseFilesGuard()],
    build: {
      chunkSizeWarningLimit: 900,
      ...(grammarPreview
        ? {
            rollupOptions: {
              input: fileURLToPath(new URL('./franlumi-preview.html', import.meta.url)),
              output: {manualChunks},
            },
          }
        : {rollupOptions: {output: {manualChunks}}}),
      outDir: grammarPreview
        ? 'dist-franlumi-preview'
        : mode === 'android'
          ? 'dist-android'
          : 'dist-cloudflare',
    },
    server: {host: '127.0.0.1', port: 5173},
  };
});
