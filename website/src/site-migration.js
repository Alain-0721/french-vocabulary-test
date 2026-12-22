export const primarySite = 'https://franlumi.loc.cc';
export const legacySite = 'https://franlumi.pages.dev';

// The old origin still serves the native API, offline installs and local exports.
// Decide before mounting React so a blank guest record cannot affect this check.
export function legacyVisit(browser) {
  const {location, navigator} = browser;
  if (location.origin !== legacySite || navigator.onLine === false) return null;
  const query = new URLSearchParams(location.search);
  if (query.get('backup') === '1' || query.has('code') || query.has('token_hash')) return null;
  if (location.hash && !location.hash.startsWith('#/')) return null;

  const target = new URL(primarySite);
  target.pathname = location.pathname;
  target.search = location.search;
  target.hash = location.hash;
  try {
    const storage = browser.localStorage;
    for (let i = 0; i < storage.length; i++) {
      if (/^(franmo-atelier:|edito-atelier:|franlumi:|franmotest:|atelier:design-imports:)/.test(storage.key(i))) {
        return {backup: true, href: target.href};
      }
    }
  } catch {
    return {backup: true, href: target.href};
  }
  return {backup: false, href: target.href};
}
