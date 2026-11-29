import {useCallback, useEffect, useRef, useState} from 'react';
import {
  dehydrateBundleForLocal,
  freshCompactMulti,
  hydrateBundleForWire,
  rehydrateBundleSync,
  touchCompactMulti,
} from './storage/compact-bundle.js';
import {
  ensureBookLoaded,
  mergeWithHydratedBooks,
  subscribeBookHydration,
} from './data/book-loader.js';
import {restoreAuthSession} from './auth-session.js';
import {rememberLocalAccount, readLocalAccount} from './offline-account.js';
import {apiFetch} from './api-fetch.js';
import {prepareNotebookMigration} from './dictionary/dictionary-preferences.js';

const prefix = 'franmo-atelier:v2:';

const loadIdentity = () => import('./supabase-identity.js');
const loadBackendConfig = () => import('./supabase-client.js');
const loadValidator = () => import('./multi-learning.js');

function hasLegacyV1(key) {
  try {
    return Boolean(localStorage.getItem(key.replace(prefix, 'edito-atelier:v1:')));
  } catch {
    return false;
  }
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      if (hasLegacyV1(key)) return {needsLegacyMigration: true};
      return null;
    }
    const data = JSON.parse(raw);
    const bundle = rehydrateBundleSync(data.bundle);
    return {...data, bundle, corrupt: !bundle};
  } catch {
    return {corrupt: true};
  }
}

function localStart(enabled) {
  const account = enabled ? readLocalAccount() : null;
  const scope = prefix + (account ? 'user:' + account.id : 'guest');
  const local = enabled ? readCache(scope) : null;
  return {
    account,
    scope,
    needsLegacyMigration: !!local?.needsLegacyMigration,
    bundle: local?.bundle || freshCompactMulti(),
    dirty: !!local?.dirty,
    etag: local?.etag || null,
    corrupt: !!local?.corrupt,
  };
}

export function useMultiLearning(enabled = true) {
  const [start] = useState(() => localStart(enabled));
  const [bundle, setBundle] = useState(start.bundle);
  const [user, setUser] = useState(null);
  const [offlineAccount, setOfflineAccount] = useState(start.account);
  const [settings, setSettings] = useState(null);
  const [sync, setSync] = useState(
    start.corrupt ? 'memory' : start.account ? 'offline-account' : 'local',
  );
  const [message, setMessage] = useState(
    start.corrupt ? '原本机记录无法读取，已保留原文件。请导入有效备份；当前记录仅暂存。' : '',
  );
  const [authCallback, setAuthCallback] = useState(null);

  const scope = useRef(start.scope);
  const ready = useRef(false);
  const etag = useRef(start.etag);
  const clean = useRef(start.dirty ? null : start.bundle.generation);
  const current = useRef(bundle);
  const uid = useRef(null);
  const writing = useRef(false);
  const blocked = useRef(false);
  const generation = useRef(0);
  const storageBroken = useRef(start.corrupt);
  const migratingLegacy = useRef(start.needsLegacyMigration);
  const hydratedSnapshot = useRef(null);

  const pullRequest = useRef(null);
  const pullSerial = useRef(0);
  const cancelPull = useCallback(() => {
    pullSerial.current++;
    pullRequest.current?.abort();
    pullRequest.current = null;
  }, []);

  const localOwner = useRef(start.account);
  const currentUser = useRef(null);
  localOwner.current = offlineAccount;
  currentUser.current = user;

  // Keep active book hydrated on demand without blocking cold boot
  useEffect(() => {
    const activeBookId = bundle?.bookId;
    if (activeBookId) {
      void ensureBookLoaded(activeBookId).catch(() => {});
    }
  }, [bundle?.bookId]);

  useEffect(() => {
    const applyHydration = () => {
      const merged = mergeWithHydratedBooks(current.current.books);
      if (merged !== current.current.books) {
        const next = {...current.current, books: merged};
        current.current = next;
        hydratedSnapshot.current = next;
        setBundle(next);
      }
    };
    applyHydration();
    return subscribeBookHydration(applyHydration);
  }, []);

  const cache = useCallback((data, dirty) => {
    if (storageBroken.current || migratingLegacy.current) return false;
    try {
      const compact = dehydrateBundleForLocal(data);
      localStorage.setItem(
        scope.current,
        JSON.stringify({compactBooks: 1, bundle: compact, dirty, etag: etag.current}),
      );
      return true;
    } catch {
      setSync('memory');
      return false;
    }
  }, []);

  const migrateLegacyScopeIfNeeded = useCallback(async targetScope => {
    try {
      const legacyRaw = localStorage.getItem(targetScope.replace(prefix, 'edito-atelier:v1:'));
      if (!legacyRaw) return null;
      const legacy = JSON.parse(legacyRaw);
      if (!legacy) return null;
      const {migrateClassic} = await loadValidator();
      const migrated = migrateClassic(legacy.bundle);
      const theme = localStorage.getItem('edito-theme');
      if (migrated && ['light', 'dark', 'system'].includes(theme)) migrated.theme = theme;
      return migrated ? {bundle: migrated, dirty: true, etag: null} : {corrupt: true};
    } catch {
      return {corrupt: true};
    }
  }, []);

  const load = useCallback(
    async (nextUser, localAccount = null) => {
      cache(current.current, clean.current !== current.current.generation);
      cancelPull();
      const nextScope =
        prefix + (nextUser || localAccount ? 'user:' + (nextUser || localAccount).id : 'guest');
      const sameScope = nextScope === scope.current && !migratingLegacy.current;
      let local = sameScope
        ? {
            bundle: current.current,
            dirty: clean.current !== current.current.generation,
            etag: etag.current,
            corrupt: storageBroken.current,
          }
        : readCache(nextScope);

      const turn = ++generation.current;
      if (local?.needsLegacyMigration) {
        migratingLegacy.current = true;
        local = await migrateLegacyScopeIfNeeded(nextScope);
        if (turn !== generation.current) return;
        migratingLegacy.current = false;
      } else {
        migratingLegacy.current = false;
      }

      ready.current = false;
      blocked.current = false;
      uid.current = nextUser?.id || null;
      setUser(nextUser);
      setOfflineAccount(localAccount);
      localOwner.current = localAccount;
      currentUser.current = nextUser;
      if (!localAccount) rememberLocalAccount(nextUser);
      scope.current = nextScope;
      storageBroken.current = !!local?.corrupt;

      let data = local?.bundle || freshCompactMulti();
      const mergedBooks = mergeWithHydratedBooks(data.books);
      if (mergedBooks !== data.books) data = {...data, books: mergedBooks};

      etag.current = local?.etag || null;
      clean.current = local?.dirty ? null : data.generation;
      current.current = data;
      setBundle(data);
      if (local?.dirty && !local?.corrupt) {
        cache(data, true);
      }
      setSync(nextUser ? 'checking' : localAccount ? 'offline-account' : 'local');
      if (local?.corrupt) {
        setMessage('原本机记录无法读取，已保留原文件。请导入有效备份；当前记录仅暂存。');
      }

      if (nextUser) {
        try {
          const response = await apiFetch('/api/multi-progress', {credentials: 'same-origin'});
          if (!response.ok) throw Error('暂时无法读取云端记录');
          const [cloud, {restoreMulti}] = await Promise.all([response.json(), loadValidator()]);
          if (turn !== generation.current) return;
          data = current.current;
          const dirty = clean.current !== data.generation;
          if (cloud.data) {
            const restored = restoreMulti(cloud.data);
            if (!restored) throw Error('云端记录校验失败');
            if (dirty && etag.current !== cloud.etag) {
              blocked.current = true;
              setSync('conflict');
              setMessage('另一台设备已更新。请先导出本机备份，再读取云端记录。');
            } else if (dirty) {
              etag.current = cloud.etag;
              setSync('pending');
            } else {
              data = Object.hasOwn(cloud.data, 'dictionary') ? restored : {...restored, dictionary: data.dictionary};
              etag.current = cloud.etag;
              clean.current = data.generation;
              storageBroken.current = false;
              cache(data, false);
              setSync('cloud');
            }
          } else {
            etag.current = null;
            clean.current = null;
            setSync('pending');
          }
        } catch {
          if (turn !== generation.current) return;
          data = current.current;
          setSync('offline');
          setMessage('云端暂时不可用，继续使用本机记录。');
        }
      }
      if (turn !== generation.current) return;
      const notebookMigration = prepareNotebookMigration((nextUser || localAccount)?.id || 'guest', data.dictionary);
      if (notebookMigration) {
        if (notebookMigration.dictionary !== data.dictionary) {
          data = touchCompactMulti({...data, dictionary: notebookMigration.dictionary});
          if (nextUser) setSync(value => value === 'cloud' ? 'pending' : value);
        }
        if (cache(data, clean.current !== data.generation)) notebookMigration.complete();
      }
      const hydratedBooks = mergeWithHydratedBooks(data.books);
      if (hydratedBooks !== data.books) data = {...data, books: hydratedBooks};
      current.current = data;
      ready.current = true;
      setBundle(data);
    },
    [cache, cancelPull, migrateLegacyScopeIfNeeded],
  );

  const saveCloud = useCallback(async () => {
    if (
      !ready.current ||
      !uid.current ||
      blocked.current ||
      writing.current ||
      pullRequest.current ||
      clean.current === current.current.generation
    ) {
      return;
    }
    if (navigator.onLine === false) {
      setSync('offline');
      return;
    }
    writing.current = true;
    const owner = uid.current;
    const data = current.current;
    const base = etag.current;
    const turn = generation.current;
    setSync('saving');
    try {
      const wireData = await hydrateBundleForWire(data);
      if (owner !== uid.current || turn !== generation.current) return;
      const response = await apiFetch('/api/multi-progress', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({data: wireData, etag: base}),
      });
      if (owner !== uid.current || turn !== generation.current) return;
      if (response.status === 409) {
        blocked.current = true;
        setSync('conflict');
        setMessage('另一台设备已更新。请导出本机备份，再读取云端记录。');
        return;
      }
      if (!response.ok) throw Error('同步未完成');
      const result = await response.json();
      if (owner !== uid.current || turn !== generation.current) return;
      etag.current = result.etag;
      clean.current = data.generation;
      cache(current.current, clean.current !== current.current.generation);
      setSync('cloud');
    } catch {
      if (owner === uid.current && turn === generation.current) {
        setSync('offline');
        setMessage('暂时无法同步，记录保存在本机；可稍后重试。');
      }
    } finally {
      writing.current = false;
      if (owner !== uid.current && uid.current) setTimeout(saveCloud, 0);
    }
  }, [cache]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let unsubscribe = () => {};

    (async () => {
      if (navigator.onLine === false) {
        const last = readLocalAccount();
        if (alive) {
          await load(null, last);
          setSettings(false);
        }
        return;
      }

      let identity;
      let isBackendConfigured = false;
      try {
        const [idMod, cfgMod] = await Promise.all([loadIdentity(), loadBackendConfig()]);
        identity = idMod;
        isBackendConfigured = !!cfgMod.backendConfigured;
      } catch {
        if (alive) {
          await load(null, readLocalAccount());
          setSettings(false);
        }
        return;
      }
      if (!alive) return;

      unsubscribe = identity.onAuthChange((_event, next) => {
        if (next) rememberLocalAccount(next);
        if (alive) {
          if ((next?.id || null) !== uid.current || (next && localOwner.current)) load(next);
          else if (next) setUser(next);
          else if (/logout/i.test(_event)) {
            rememberLocalAccount(null);
            load(null);
          }
        }
      });

      try {
        const result =
          /(access_token|confirmation_token|recovery_token|invite_token|email_change_token)=/.test(
            location.hash,
          )
            ? await identity.handleAuthCallback()
            : null;
        if (result && alive) setAuthCallback(result);
      } catch {
        if (alive) setMessage('账号验证链接未生效，请重新获取验证邮件。');
      }

      const authTurn = generation.current;
      try {
        const restored = await restoreAuthSession({
          getUser: identity.getUser,
          refreshSession: identity.refreshSession,
        });
        if (alive && authTurn === generation.current) {
          await load(restored, !restored && isBackendConfigured ? readLocalAccount() : null);
        }
      } catch {
        if (alive && authTurn === generation.current) {
          await load(null, readLocalAccount());
          setMessage('账号服务暂不可用，先使用本机记录；联网后可重新登录。');
        }
      }
      try {
        const config = await identity.getSettings();
        if (alive) setSettings(config);
      } catch {
        if (alive) setSettings(false);
      }
    })();

    const reconnect = async () => {
      if (!alive) return;
      let identity;
      let isBackendConfigured = false;
      try {
        const [idMod, cfgMod] = await Promise.all([loadIdentity(), loadBackendConfig()]);
        identity = idMod;
        isBackendConfigured = !!cfgMod.backendConfigured;
      } catch {
        return;
      }
      if (!localOwner.current && !uid.current) {
        try {
          const config = await identity.getSettings();
          if (alive) setSettings(config);
        } catch {}
        return;
      }
      cache(current.current, clean.current !== current.current.generation);
      const authTurn = generation.current;
      try {
        const next = await restoreAuthSession({
          getUser: identity.getUser,
          refreshSession: identity.refreshSession,
        });
        if (!alive || authTurn !== generation.current) return;
        await load(next, !next && isBackendConfigured ? readLocalAccount() : null);
        if (!next) {
          setMessage('登录已失效。原账号的离线记录仍保存在本机，请重新登录原账号后同步。');
        }
        const config = await identity.getSettings();
        if (alive) setSettings(config);
      } catch {
        if (alive && authTurn === generation.current) {
          setMessage('暂时无法恢复账号连接，本机记录保留，请稍后重试。');
        }
      }
    };
    window.addEventListener('online', reconnect);
    return () => {
      alive = false;
      generation.current++;
      cancelPull();
      unsubscribe();
      window.removeEventListener('online', reconnect);
    };
  }, [load, enabled, cancelPull, cache]);

  useEffect(() => {
    if (!enabled || bundle !== current.current || migratingLegacy.current) return;
    if (bundle === hydratedSnapshot.current) {
      hydratedSnapshot.current = null;
      return;
    }
    const dirty = clean.current !== bundle.generation;
    const saved = cache(bundle, dirty);
    if (!user) setSync(saved ? (offlineAccount ? 'offline-account' : 'local') : 'memory');
    if (user && dirty && ready.current && !blocked.current) {
      const timer = setTimeout(saveCloud, 650);
      return () => clearTimeout(timer);
    }
  }, [bundle, user, offlineAccount, cache, saveCloud, enabled]);

  useEffect(() => {
    if (
      enabled &&
      ready.current &&
      ['cloud', 'pending'].includes(sync) &&
      !blocked.current &&
      clean.current !== current.current.generation
    ) {
      const timer = setTimeout(saveCloud, 100);
      return () => clearTimeout(timer);
    }
  }, [sync, bundle, saveCloud, enabled]);

  const update = useCallback(fn => {
    const data = fn(current.current);
    current.current = data;
    setBundle(data);
  }, []);

  const adopt = useCallback(data => {
    storageBroken.current = false;
    blocked.current = false;
    clean.current = null;
    current.current = data;
    setBundle(data);
  }, []);

  const pull = useCallback(async () => {
    if (!user || user.id !== uid.current) return false;
    if (!ready.current || writing.current) {
      throw Error('正在核对或同步记录，请稍后再读取云端。');
    }
    cancelPull();
    const controller = new AbortController();
    const serial = pullSerial.current;
    const owner = uid.current;
    const targetScope = scope.current;
    const turn = generation.current;
    const snapshot = current.current;
    const isCurrent = () =>
      serial === pullSerial.current &&
      owner === uid.current &&
      targetScope === scope.current &&
      turn === generation.current;

    pullRequest.current = controller;
    let applied = false;
    let timedOut = false;
    let abortListener;
    const aborted = new Promise((_, reject) => {
      abortListener = () => reject(new Error('读取已取消'));
      controller.signal.addEventListener('abort', abortListener, {once: true});
    });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);

    try {
      const response = await Promise.race([
        apiFetch('/api/multi-progress', {credentials: 'same-origin', signal: controller.signal}),
        aborted,
      ]);
      if (!isCurrent()) return false;
      if (!response.ok) throw Error('读取云端失败');
      const [cloud, {restoreMulti}] = await Promise.all([
        Promise.race([response.json(), aborted]),
        loadValidator(),
      ]);
      if (!isCurrent()) return false;
      if (timedOut) throw Error('读取云端超时，本机记录已保留，请重试。');
      if (current.current !== snapshot) {
        throw Error('读取期间产生了新的本机记录，已保留这些修改；请导出备份后重新读取。');
      }
      const restored = restoreMulti(cloud.data);
      if (!restored) throw Error('云端尚无有效记录');
      const data = Object.hasOwn(cloud.data, 'dictionary') ? restored : {...restored, dictionary: snapshot.dictionary};
      etag.current = cloud.etag;
      clean.current = data.generation;
      blocked.current = false;
      storageBroken.current = false;
      current.current = data;
      const persisted = cache(data, false);
      setBundle(data);
      setSync(persisted ? 'cloud' : 'memory');
      setMessage(
        persisted
          ? '已读取最新云端记录。'
          : '已读取云端记录，但本机保存受限，请及时导出备份。',
      );
      applied = true;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (timedOut) throw Error('读取云端超时，本机记录已保留，请重试。');
      throw error;
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', abortListener);
      if (pullRequest.current === controller) pullRequest.current = null;
      if (isCurrent() && !applied && clean.current !== current.current.generation) {
        setSync(blocked.current ? 'conflict' : 'pending');
      }
    }
  }, [user, cache, cancelPull]);

  return {
    bundle,
    update,
    adopt,
    user,
    offlineAccount,
    settings,
    sync,
    message,
    setMessage,
    saveCloud,
    pull,
    authCallback,
    setAuthCallback,
    returnToGuest: () => {
      rememberLocalAccount(null);
      load(null);
    },
    guest: () => {
      const data = readCache(prefix + 'guest')?.bundle;
      const migration = prepareNotebookMigration('guest', (data || freshCompactMulti()).dictionary);
      return migration ? {...(data || freshCompactMulti()), dictionary: migration.dictionary} : data;
    },
  };
}

export function useLearningSlice(learning, key, initialize, enabled) {
  const [local, setLocal] = useState(initialize);
  const set = useCallback(
    (value, options) => {
      if (!enabled) {
        setLocal(value);
        return;
      }
      const ephemeral = options?.ephemeral === true;
      learning.update(old => {
        const next = typeof value === 'function' ? value(old[key]) : value;
        if (next === old[key]) return old;
        return ephemeral ? {...old, [key]: next} : touchCompactMulti({...old, [key]: next});
      });
    },
    [enabled, learning.update, key],
  );
  return [enabled ? learning.bundle[key] : local, set];
}
