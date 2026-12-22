import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {legacySite, primarySite, legacyVisit} from '../src/site-migration.js';
import {handleApi} from '../cloudflare/worker.js';

function browser(url, keys = [], onLine = true) {
  return {location: new URL(url), navigator: {onLine}, localStorage: {length: keys.length, key: i => keys[i]}};
}

test('only production Pages visitors move, including bookmarks with hash routes', () => {
  const path = '/?from=guide#/grammar/about';
  assert.deepEqual(legacyVisit(browser(legacySite + path)), {backup: false, href: primarySite + path});
  for (const origin of [primarySite, 'https://franmotest.netlify.app', 'https://alpha.franlumi.pages.dev']) {
    assert.equal(legacyVisit(browser(origin + path)), null);
  }
  assert.equal(new URL(legacyVisit(browser(legacySite + '//external.test')).href).origin, primarySite);
});

test('legacy backups, offline sessions and login callbacks remain readable in place', () => {
  for (const key of ['franmo-atelier:v2:guest', 'edito-atelier:v1:guest', 'franmo-atelier:v2:user:test',
    'franlumi:dictionary:v1:guest', 'atelier:design-imports:v1', 'franmotest:supabase-session:v1']) {
    assert.equal(legacyVisit(browser(legacySite, [key])).backup, true);
    assert.equal(legacyVisit(browser(legacySite + '/?backup=1#/settings', [key])), null);
  }
  const blocked = browser(legacySite);
  Object.defineProperty(blocked, 'localStorage', {get() { throw Error('Storage is blocked'); }});
  assert.equal(legacyVisit(blocked).backup, true);
  assert.equal(legacyVisit(browser(legacySite, [], false)), null);
  for (const suffix of ['/#access_token=test&refresh_token=test', '/#error=test', '/?code=test', '/?token_hash=test']) {
    assert.equal(legacyVisit(browser(legacySite + suffix)), null);
  }
});

test('production and old Android builds can reach the API without granting access to other domains', async () => {
  const {vars} = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
  for (const host of [primarySite, legacySite]) {
    for (const origin of [primarySite, legacySite, 'https://franmotest.netlify.app', 'https://other.loc.cc']) {
      const r = await handleApi(new Request(host + '/api/multi-progress', {method: 'OPTIONS', headers: {Origin: origin}}), vars);
      const allowed = origin !== 'https://other.loc.cc';
      assert.equal(r.status, allowed ? 204 : 403);
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), allowed ? origin : null);
    }
  }
});
