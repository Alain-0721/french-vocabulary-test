import React, {startTransition, useDeferredValue, useEffect, useId, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Bookmark, BookOpen, ChevronRight, Clock, FileText, Globe, Search, Sparkles, X} from 'lucide-react';
import {ensureAllBuiltinBooksLoaded} from '../data/book-loader.js';
import {mnemonicForLoaded} from '../data/mnemonics-runtime.js';
import {apiUrl} from '../api-fetch.js';
import bank from '../grammar-preview/conjugation-bank.json' with {type: 'json'};
import lexicon from './lexicon.json' with {type: 'json'};
import {createDictionary} from './engine.js';
import {hasCurrentDefinitions, lookupTermForEntry, normalizeOnlineEntry, normalizeOnlineTerm, onlineEntryKey, onlineSourceLabel} from './online.js';
import {DictionaryDiscovery, EntryDetails} from './dictionary-entry.jsx';
import {VerbLab} from './dictionary-conjugation.jsx';
import {ContextPeek, ReadingView} from './dictionary-reading.jsx';
import {HistoryView, NotebookView} from './dictionary-notebook.jsx';
import {ACCENTS, entryGloss, loadReferenceContent, phraseInText, sourceLabel} from './dictionary-content.js';
import {dictionaryPreferencesKey, readDictionaryPreferences, recordDictionaryVisit, writeDictionaryPreferences} from './dictionary-preferences.js';
import {DEFAULT_FOLDER, mergeNotebooks, readNotebook, readNotebookImport, snapshotEntry} from './dictionary-notebook-data.js';
import {cachedOnlineWord, onlineResultFor, readOnlineCache, rememberOnlineWord} from './dictionary-online-cache.js';
import {useDictionarySpeech} from './dictionary-speech.js';
import {QuickLookup} from './dictionary-quick-lookup.jsx';
import {DictionarySourcePicker} from './dictionary-source-picker.jsx';

const PAGE_SIZE = 40;
const ONLINE_MISS_TTL = 10 * 60 * 1000;
const hasLocalChinese = entry => entry.sourceOrigin !== 'online-live' && (entry.zhList?.length || entry.senseGroups?.length);
const navItems = [
  ['dictionary', '完整词典', '词典', BookOpen],
  ['verbs', '动词变位专查', '变位', Sparkles],
  ['reading', '语法阅读 · 点词', '点词', FileText],
  ['notebook', '生词本', '生词本', Bookmark],
  ['history', '查词历史', '历史', Clock],
];

function fromBook(book) {
  return book.bank?.map(entry => ({
    fr: entry.fr, zh: entry.zh, ipa: entry.ipa, pos: entry.pos, lemma: entry.lemma_in_book,
    entryId: entry.id, bookId: book.id, bookName: book.name,
    part: `U${entry.unite} · P${entry.partie}`, page: entry.book_page, group: entry.group,
    mnem: mnemonicForLoaded(book, entry),
  })) || [];
}

export default function DictionaryPanel({
  books, scope, enabled, request, onRequestHandled, quick, scrollArea, activeBook, secondary, onToggleMistake, saveFile,
  notebook, onNotebookChange, notebookReady,
}) {
  const key = dictionaryPreferencesKey(scope);
  const {saved, folders} = notebook;
  const notebookRef = useRef(notebook);
  notebookRef.current = notebook;
  const notebookReadyRef = useRef(notebookReady);
  notebookReadyRef.current = notebookReady;
  const [preferences, setPreferences] = useState(() => readDictionaryPreferences(key));
  const {onlineSource} = preferences;
  const prefRef = useRef(preferences);
  const [builtins, setBuiltins] = useState(() => (books || []).filter(book => book.builtin && book.bank));
  const [fullBank, setFullBank] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState('dictionary');
  const [visited, setVisited] = useState(new Set(['dictionary']));
  const [reference, setReference] = useState(null);
  const [referenceError, setReferenceError] = useState(false);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [flashRequest, setFlashRequest] = useState(0);
  const [peek, setPeek] = useState(null);
  const [onlineCache, setOnlineCache] = useState(readOnlineCache);
  const onlineRef = useRef(onlineCache);
  const missingOnline = useRef(new Map());
  const [pending, setPending] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [connected, setConnected] = useState(() => navigator.onLine !== false);
  const [feedback, setFeedback] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [active, setActive] = useState(-1);
  const input = useRef(null);
  const controller = useRef(null);
  const composing = useRef(false);
  const quickQuery = useRef('');
  const paneOffsets = useRef({});
  const listId = useId();
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const mounted = useRef(false);
  const speak = useDictionarySpeech(enabled, setFeedback);

  function scrollTop(top = 0) {
    scrollArea.current?.scrollTo?.({top, behavior: 'instant'});
  }

  function cancelOnline() {
    controller.current?.abort();
    controller.current = null;
    setPending(false);
    setOnlineError('');
  }

  useEffect(() => {
    let current = true;
    ensureAllBuiltinBooksLoaded().then(
      data => {
        if (!current) return;
        startTransition(() => {
          setBuiltins(data);
          setFullBank(true);
        });
      },
      () => { if (current) setLoadError(true); },
    );
    return () => { current = false; };
  }, [retry]);

  useEffect(() => {
    mounted.current = true;
    const online = () => setConnected(true);
    const offline = () => { setConnected(false); cancelOnline(); };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      mounted.current = false;
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      cancelOnline();
      setPeek(null);
      composing.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || reference || !['dictionary', 'reading'].includes(view)) return;
    let current = true;
    setReferenceError(false);
    loadReferenceContent().then(
      data => { if (current) startTransition(() => setReference(data)); },
      () => { if (current) setReferenceError(true); },
    );
    return () => { current = false; };
  }, [enabled, view, reference]);

  const custom = useMemo(() => (books || []).filter(book => !book.builtin && book.bank), [books]);
  const searchBooks = useMemo(() => [
    ...builtins,
    ...custom.filter(book => !builtins.some(b => b.id === book.id)),
  ], [builtins, custom]);
  const dictionary = useMemo(() => createDictionary(searchBooks.flatMap(fromBook), bank.models, lexicon), [searchBooks]);
  const deferredQuery = useDeferredValue(query);
  const result = useMemo(() => dictionary.search(deferredQuery, limit), [dictionary, deferredQuery, limit]);
  const onlineResult = onlineResultFor(dictionary, onlineCache, deferredQuery, onlineSource);
  const items = onlineResult ? [...result.items, onlineResult] : result.items;
  const term = normalizeOnlineTerm(query);
  const onlineEnabled = preferences.online && connected;

  function updatePreferences(change) {
    const next = change(prefRef.current);
    prefRef.current = next;
    setPreferences(next);
    try {
      writeDictionaryPreferences(key, next);
    } catch {
      setFeedback('此设备暂时无法保存词典记录。');
    }
  }

  function changeOnlineSource(source) {
    if (source === prefRef.current.onlineSource) return;
    cancelOnline();
    setFeedback('');
    setActive(-1);
    updatePreferences(previous => ({...previous, onlineSource: source}));
  }

  function switchView(next, restore = true) {
    if (next === view) return;
    paneOffsets.current[view] = scrollArea.current?.scrollTop || 0;
    cancelOnline();
    setPeek(null);
    setFeedback('');
    setVisited(previous => previous.has(next) ? previous : new Set([...previous, next]));
    setView(next);
    requestAnimationFrame(() => scrollTop(restore ? paneOffsets.current[next] || 0 : 0));
  }

  function preferLocalEntry(entry) {
    if (entry.sourceOrigin !== 'online-live') return dictionary.getEntryByKey(entry.key) || entry;
    const candidates = dictionary.localEntriesForTerm(entry.fr);
    return candidates.length === 1 ? candidates[0] : entry;
  }

  function openEntry(candidate, matches, searched = query, from, {tab: initialTab, edition, bookmarkKey} = {}) {
    cancelOnline();
    setPeek(null);
    setFeedback('');
    const onlineSnapshot = candidate.sourceOrigin === 'online-live' ? candidate.onlineData : null;
    const entry = preferLocalEntry(candidate);
    const definitionSource = edition || onlineSnapshot?.source || 'zh';
    const allHits = matches?.reverseHits || [];
    const {text, lang} = entryGloss(entry);
    setSelected({
      entry, query: searched, from, initialTab, allHits, onlineSnapshot, bookmarkKey,
      edition: definitionSource,
      phraseHit: matches?.phraseHit?.entryKey === entry.key ? matches.phraseHit : null,
      hits: allHits.filter(hit => hit.entryKey === entry.key),
      lemmas: (matches?.lemmaHits || []).filter(hit => hit.entryKey === entry.key),
    });
    updatePreferences(previous => ({
      ...previous,
      history: recordDictionaryVisit(previous.history, {
        key: entry.key, query: searched || entry.fr, fr: entry.fr, zh: text, lang, origin: sourceLabel(entry),
        at: new Date().toISOString(), snapshot: onlineSnapshot ? snapshotEntry(candidate) : undefined,
      }),
    }));
    scrollTop();
    if (definitionSource === 'zh' && onlineEnabled && !hasLocalChinese(entry)) {
      const word = lookupTermForEntry(entry);
      const hasSnapshot = onlineSnapshot?.source === 'zh' && onlineSnapshot.fr === word;
      if (word && !hasSnapshot && !onlineMiss(onlineEntryKey(word, 'zh')) &&
          !hasCurrentDefinitions(cachedOnlineWord(onlineRef.current, word, 'zh'))) {
        void lookupOnline(word, {augment: true, source: 'zh'});
      }
    }
  }

  function commitQuery(value) {
    cancelOnline();
    setQuery(value);
    setSelected(null);
    setLimit(PAGE_SIZE);
    setActive(-1);
    setFeedback('');
    scrollTop();
  }

  function enterQuery(value, entry, initialTab, options) {
    const from = view === 'dictionary' ? selected?.from : view;
    switchView('dictionary', false);
    setDraft(value);
    commitQuery(value);
    const found = dictionary.search(value, 1);
    const online = onlineResultFor(dictionary, onlineRef.current, value, prefRef.current.onlineSource);
    const best = entry || (found.items[0]?.score >= 1000 ? found.items[0].entry : null) ||
      online?.entry;
    if (best) openEntry(best, found, value, from, {tab: initialTab, ...options});
  }

  useEffect(() => {
    if (!enabled || !request) return;
    if (request.word && !request.entry && !fullBank && !loadError &&
        !(dictionary.search(request.word, 1).items[0]?.score >= 1000) &&
        !onlineResultFor(dictionary, onlineRef.current, request.word, prefRef.current.onlineSource)) return;
    if (request.word) {
      const {entry, edition} = request;
      enterQuery(request.word, entry, edition ? 'meaning' : undefined, {edition});
      if (entry && edition && edition !== 'zh') {
        const sourceTerm = lookupTermForEntry(entry);
        const hasSnapshot = entry.sourceOrigin === 'online-live' && entry.onlineData?.source === edition;
        if (!hasSnapshot && !hasCurrentDefinitions(cachedOnlineWord(onlineRef.current, sourceTerm, edition))) {
          void lookupOnline(sourceTerm, {augment: true, source: edition});
        }
      }
    } else {
      switchView('dictionary', false);
      requestAnimationFrame(() => {
        if (!enabledRef.current) return;
        scrollTop();
        input.current?.focus({preventScroll: true});
      });
    }
    onRequestHandled(request);
  }, [enabled, request, dictionary, fullBank, loadError, onRequestHandled]);

  function updateNotebook(change) {
    if (!notebookReadyRef.current) {
      setFeedback('正在核对账号记录，请稍后修改生词本。');
      return false;
    }
    const previous = notebookRef.current;
    const next = change(previous);
    if (next !== previous) {
      notebookRef.current = next;
      onNotebookChange(next);
    }
    return true;
  }

  function bookmarkFor(records, entry, key = entry.key) {
    const exact = records.find(item => item.key === key) || (key !== entry.key && records.find(item => item.key === entry.key));
    if (exact) return exact;
    const term = lookupTermForEntry(entry);
    if (!term || (entry.sourceOrigin !== 'online-live' && dictionary.localEntriesForTerm(term).length !== 1)) return null;
    return records.find(item => item.sourceOrigin === 'online-live' && item.fr === term);
  }

  function toggleSave(entry, folder, key) {
    try {
      updateNotebook(previous => {
        const existing = bookmarkFor(previous.saved, entry, key);
        if (existing && !folder) return {...previous, saved: previous.saved.filter(item => item.key !== existing.key)};
        const group = folder || DEFAULT_FOLDER;
        const chinese = entry.sourceOrigin === 'online-live' && cachedOnlineWord(onlineRef.current, entry.fr, 'zh');
        const snapshot = chinese ? {...entry, onlineData: chinese, zhList: [chinese.zh], ipa: entry.ipa || chinese.ipa} : entry;
        const words = existing
          ? previous.saved.map(item => item.key === existing.key ? {...item, folder: group} : item)
          : [snapshotEntry(snapshot, group), ...previous.saved];
        return readNotebook({saved: words, folders: previous.folders});
      });
    } catch (error) {
      setFeedback(error.message);
    }
  }

  function updateSaved(key, change) {
    updateNotebook(previous => ({...previous, saved: previous.saved.map(item => item.key === key ? {...item, ...change} : item)}));
  }

  function removeSaved(key) {
    updateNotebook(previous => ({...previous, saved: previous.saved.filter(item => item.key !== key)}));
  }

  function recall(item) {
    const snapshot = normalizeOnlineEntry(item.snapshot?.onlineData);
    const local = !item.key.startsWith('online:') && dictionary.getEntryByKey(item.key);
    enterQuery(item.query, local || (snapshot && dictionary.materializeOnlineEntry(snapshot)), undefined,
      {edition: snapshot?.source});
  }

  function openSaved(item) {
    const entry = item.sourceOrigin === 'online-live' ? item : dictionary.getEntryByKey(item.key) || item;
    enterQuery(item.fr, entry, undefined, {bookmarkKey: item.key});
  }

  function beginFlashcards() {
    switchView('notebook', false);
    setFlashRequest(value => value + 1);
  }

  function exportNotebook() {
    try {
      const file = {version: 1, type: 'franlumi-notebook', folders, words: saved};
      saveFile('FranLumi-生词本.json', JSON.stringify(file, null, 2));
      setFeedback('已打开生词本保存窗口。');
    } catch {
      setFeedback('生词本导出失败，请稍后重试。');
    }
  }

  async function importNotebook(file) {
    try {
      if (file.size > 16_000_000) throw Error('生词本文件超过 16 MB。');
      const incoming = readNotebookImport(JSON.parse(await file.text()));
      if (!mounted.current || !enabledRef.current) return;
      let count = 0;
      const applied = updateNotebook(previous => {
        const next = mergeNotebooks(previous, incoming);
        count = next.saved.length - previous.saved.length;
        return next;
      });
      if (applied) setFeedback('已导入 ' + count + ' 条生词，跳过 ' + (incoming.saved.length - count) + ' 条已收藏生词。');
    } catch (error) {
      if (mounted.current && enabledRef.current) setFeedback('生词本导入未完成：' + error.message);
    }
  }

  async function copyEntry(entry, remote) {
    const senses = entry.senseGroups?.map(({pos, senses}) => [pos, ...senses.map(({zh, pattern}) => `${zh} · ${pattern}`)].join('\n'));
    const definition = remote ? remote.frDef.join('\n') : senses?.join('\n\n') || entryGloss(entry, true).text;
    const text = [entry.fr, entry.ipa || remote?.ipa, definition, remote?.defSource, remote?.sourceUrl, remote?.licenseUrl]
      .filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('已复制词条。');
    } catch {
      setFeedback('未能访问剪贴板。可以选中文字后复制。');
    }
  }

  function insertAccent(char) {
    const field = input.current;
    if (!field || composing.current) return;
    const start = field.selectionStart ?? draft.length;
    const end = field.selectionEnd ?? start;
    if (draft.length - (end - start) >= field.maxLength) return;
    const value = draft.slice(0, start) + char + draft.slice(end);
    setDraft(value);
    commitQuery(value);
    requestAnimationFrame(() => {
      field.focus({preventScroll: true});
      field.setSelectionRange(start + char.length, start + char.length);
    });
  }

  function peekWord(word, context = {}) {
    const hit = dictionary.search(word, 2);
    const first = hit.items[0];
    const entry = first?.score >= 1000 ? first.entry : null;
    setPeek({
      anchor: context.anchor,
      phrase: context.words ? phraseInText(dictionary, context.words, context.index) : null,
      single: {
        word, entry,
        hit: hit.reverseHits.find(match => match.entryKey === entry?.key),
        lemma: hit.lemmaHits.find(match => match.entryKey === entry?.key),
      },
    });
  }

  function cachedEntry(word) {
    return onlineResultFor(dictionary, onlineCache, word, onlineSource)?.entry;
  }

  function onlineMiss(key) {
    const record = missingOnline.current.get(key);
    if (!record) return null;
    if (record.until > Date.now()) return record.message;
    missingOnline.current.delete(key);
    return null;
  }

  async function fetchOnlineEntry(word, source, signal, {retry = false} = {}) {
    if (signal.aborted) throw signal.reason;
    const cached = cachedOnlineWord(onlineRef.current, word, source);
    if (hasCurrentDefinitions(cached)) return cached;
    const key = onlineEntryKey(word, source);
    if (retry) missingOnline.current.delete(key);
    const miss = onlineMiss(key);
    if (miss) throw Error(miss);
    const transport = new AbortController();
    const cancel = () => transport.abort(signal.reason);
    signal.addEventListener('abort', cancel, {once: true});
    const timeout = setTimeout(() => transport.abort(Error('在线查询超时，请稍后再试。')), 6500);
    try {
      const path = '/api/dictionary?' + new URLSearchParams({q: word, source, ...(retry ? {retry: '1'} : {})});
      const response = await fetch(apiUrl(path), {
        signal: transport.signal, credentials: 'omit', cache: retry ? 'no-store' : 'default', headers: {Accept: 'application/json'},
      });
      const data = await response.json();
      if (transport.signal.aborted) throw transport.signal.reason;
      const entry = response.ok ? normalizeOnlineEntry(data?.entry, word, source) : null;
      if (!entry) {
        const message = typeof data?.error === 'string' ? data.error : '在线词典响应无效，请稍后再试。';
        if (response.status === 404) {
          const misses = missingOnline.current;
          if (misses.size >= 100) misses.delete(misses.keys().next().value);
          misses.set(key, {message, until: Date.now() + ONLINE_MISS_TTL});
        }
        throw Error(message);
      }
      missingOnline.current.delete(key);
      onlineRef.current = rememberOnlineWord(onlineRef.current, entry);
      setOnlineCache(onlineRef.current);
      return entry;
    } catch (error) {
      if (transport.signal.aborted) throw transport.signal.reason ?? error;
      if (error instanceof SyntaxError || error instanceof TypeError) throw Error('在线词典暂时不可用。');
      throw error;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  }

  async function lookupOnline(rawTerm, {augment = false, from, source = onlineSource, retry = false} = {}) {
    const word = normalizeOnlineTerm(rawTerm);
    if (!word || !onlineEnabled || !enabled) return;
    cancelOnline();
    const pendingRequest = new AbortController();
    controller.current = pendingRequest;
    setPending(true);
    setFeedback('');
    const current = () => controller.current === pendingRequest && enabledRef.current && !pendingRequest.signal.aborted;
    try {
      const data = await fetchOnlineEntry(word, source, pendingRequest.signal, {retry});
      if (current() && !augment) {
        const matches = dictionary.search(word, 1);
        openEntry(dictionary.materializeOnlineEntry(data), matches, word, from, {edition: source});
      }
    } catch (error) {
      if (current()) {
        setOnlineError(error.message);
      }
    } finally {
      if (controller.current === pendingRequest) {
        controller.current = null;
        setPending(false);
      }
    }
  }

  function showResult(index, entryKey) {
    const latest = deferredQuery === query ? result : dictionary.search(query, limit);
    const online = deferredQuery === query ? onlineResult : onlineResultFor(dictionary, onlineRef.current, query, onlineSource);
    const matches = online ? [...latest.items, online] : latest.items;
    const first = matches[0];
    const explicit = entryKey ? matches.find(item => item.entry.key === entryKey) : matches[index];
    const option = explicit || (first?.score >= 1000 ? first : online) || (!term || !onlineEnabled ? first : null);
    if (option) {
      if (!selected) paneOffsets.current.dictionaryResults = scrollArea.current?.scrollTop || 0;
      openEntry(option.entry, latest);
    } else if (!entryKey && term && onlineEnabled && !pending) {
      void lookupOnline(term);
    }
  }

  function backFromEntry() {
    cancelOnline();
    setFeedback('');
    if (selected?.from) {
      switchView(selected.from);
    } else {
      requestAnimationFrame(() => scrollTop(paneOffsets.current.dictionaryResults || 0));
    }
    setSelected(null);
  }

  function onInputKey(event) {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' && selected) {
      event.preventDefault();
      backFromEntry();
      return;
    }
    if (selected || deferredQuery !== query || !items.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const next = active < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
      : (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    setActive(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({block: 'nearest'});
  }

  const detail = selected && preferLocalEntry(selected.entry);
  const source = detail?.sources.find(item => item.bookId === activeBook) || detail?.sources[0];
  const mistakeBook = source && searchBooks.find(book => book.id === source.bookId);
  const mistake = mistakeBook && {
    ...source,
    marked: (secondary?.[source.bookId]?.manualMistakes || []).includes(source.entryId),
  };
  const detailTerm = detail && lookupTermForEntry(detail);
  const ambiguous = detailTerm && dictionary.localEntriesForTerm(detailTerm).length > 1;
  const bookmark = detail && bookmarkFor(saved, detail, selected.bookmarkKey);
  const knownDefinitions = edition => cachedOnlineWord(onlineCache, detailTerm, edition) ||
    [selected?.onlineSnapshot, bookmark?.onlineData].find(item => item?.fr === detailTerm && item?.source === edition);
  const extension = detailTerm && knownDefinitions(selected.edition);
  const fallbackIpa = detailTerm && !ambiguous &&
    (knownDefinitions('zh')?.ipa || knownDefinitions('fr')?.ipa || knownDefinitions('en')?.ipa);
  const canSearchOnline = term && onlineEnabled && !onlineResult && !(result.items[0]?.score >= 1000);
  const infinitiveHint = deferredQuery === query && !onlineResult && result.infinitiveHint;

  function chooseDefinitionSource(source) {
    if (selected.edition === source && (pending || hasCurrentDefinitions(extension))) return;
    cancelOnline();
    setSelected(previous => ({...previous, edition: source}));
    if (!(source === 'zh' && hasLocalChinese(detail)) && !hasCurrentDefinitions(knownDefinitions(source))) {
      void lookupOnline(detailTerm, {augment: true, source});
    }
  }

  return (
    <div className="fl-dict-layout">
      <nav className="fl-dict-nav" aria-label="查找导航">
        {navItems.map(([id, label, short, Icon]) => {
          const count = {dictionary: dictionary.entries.length, notebook: saved.length, history: preferences.history.length}[id];
          return (
            <button key={id} type="button" data-view={id} aria-label={label} aria-pressed={view === id} onClick={() => switchView(id)}>
              <Icon size={18} aria-hidden="true" /><span className="fl-dict-nav-label">{label}</span>
              <span className="fl-dict-nav-short">{short}</span>{count !== undefined && <small>{count}</small>}
            </button>
          );
        })}
      </nav>

      <div className="fl-dict-workspace">
        {feedback && <p className="fl-dict-card fl-dict-status" role="status">{feedback}</p>}
        <div hidden={view !== 'dictionary'}>
          <form className="fl-dict-card fl-lookup-form" onSubmit={event => {
            event.preventDefault();
            if (!composing.current) showResult(active);
          }}>
            <div className="fl-lookup-search">
              <Search size={18} />
              <input ref={input} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
                aria-label="查法语或中文" placeholder="输入法语、中文、变位或词形…" maxLength={120} value={draft}
                role="combobox" aria-autocomplete="list" aria-expanded={!selected && Boolean(query.trim()) && items.length > 0}
                aria-controls={!selected && query.trim() ? listId : undefined}
                aria-activedescendant={!selected && items[active] ? `${listId}-${active}` : undefined}
                onKeyDown={onInputKey}
                onChange={event => {
                  const value = event.target.value;
                  if (request?.word) onRequestHandled(request);
                  setDraft(value);
                  if (!composing.current && !event.nativeEvent.isComposing) commitQuery(value);
                }}
                onCompositionStart={() => {
                  if (request?.word) onRequestHandled(request);
                  composing.current = true;
                  cancelOnline();
                }}
                onCompositionEnd={event => {
                  composing.current = false;
                  setDraft(event.currentTarget.value);
                  commitQuery(event.currentTarget.value);
                }}
              />
              {draft && <button type="button" className="fl-lookup-icon" aria-label="清空查词" onClick={() => {
                setDraft(''); commitQuery(''); input.current?.focus({preventScroll: true});
              }}><X size={16} /></button>}
              <button type="submit" className="fl-dict-button primary">查词</button>
            </div>
            <div className="fl-dict-search-tools">
              <button type="button" className="fl-dict-button" aria-expanded={preferences.accents}
                onClick={() => updatePreferences(previous => ({...previous, accents: !previous.accents}))}>重音键</button>
              <button type="button" className="fl-dict-button" aria-pressed={preferences.online} onClick={() => {
                cancelOnline();
                setFeedback('');
                updatePreferences(previous => ({...previous, online: !previous.online}));
              }}><Globe size={14} /> {preferences.online ? '允许联网' : '仅离线'}</button>
            </div>
            {preferences.accents && <div className="fl-lookup-accents" aria-label="插入法语重音字符">
              {ACCENTS.map(char => <button type="button" key={char} onPointerDown={event => event.preventDefault()}
                aria-label={'插入 ' + char} onClick={() => insertAccent(char)}>{char}</button>)}
            </div>}
          </form>
          {!query.trim() && !detail && (
            <DictionaryDiscovery dictionary={dictionary} preferences={preferences} onOpen={enterQuery}
              saved={saved} onRecall={recall} onPeek={peekWord} onFlash={beginFlashcards} speak={speak}
              reference={reference} referenceError={referenceError} />
          )}
          {(query.trim() || detail) && (
            <div className={`fl-dict-split fl-dict-results-split${detail ? ' has-detail' : ''}`}>
              <section className="fl-dict-card fl-dict-result-rail" aria-label="查词结果" aria-busy={deferredQuery !== query}>
                {(result.total > 0 || !onlineResult) && <p className="fl-lookup-status" role="status">
                  {result.total ? `命中 ${result.total} 条本地词汇 · 已显示 ${result.items.length} 条` : '本地词库未找到该词。'}
                </p>}
                <ul id={listId} className="fl-lookup-results" role="listbox" aria-label="匹配词条">
                  {items.map(({entry, matchReason}, index) => {
                    const gloss = entryGloss(entry);
                    return <li key={entry.key} role="presentation">
                      <button id={`${listId}-${index}`} type="button" role="option" aria-selected={active === index || detail?.key === entry.key}
                        onClick={() => showResult(index, entry.key)}>
                        <span><strong lang="fr" className="fl-dict-serif">{entry.fr}</strong><small lang={gloss.lang}>{gloss.text}</small></span>
                        <span className="fl-lookup-result-meta">{matchReason}<ChevronRight size={14} /></span>
                      </button>
                    </li>;
                  })}
                </ul>
                {result.total > limit && <button className="fl-dict-button fl-dict-spaced" type="button"
                  onClick={() => setLimit(value => value + PAGE_SIZE)}>加载更多</button>}
                {result.suggestions.length > 0 && <div className="fl-dict-actions fl-dict-spaced">
                  <span>拼写建议</span>
                  {result.suggestions.map(({entry}) => <button key={entry.key} lang="fr" type="button" className="fl-dict-button"
                    onClick={() => enterQuery(entry.fr, entry)}>{entry.fr}</button>)}
                </div>}
                {!detail && infinitiveHint && <div className="fl-dict-actions fl-dict-spaced">
                  <span>可能是 <b lang="fr">{infinitiveHint}</b> 的变位</span>
                  {onlineEnabled && <button className="fl-dict-button" type="button" disabled={pending}
                    onClick={() => void lookupOnline(infinitiveHint, {retry: Boolean(onlineError)})}>联网查原形</button>}
                </div>}
                {!detail && canSearchOnline && <div className="fl-dict-actions fl-dict-spaced">
                  <DictionarySourcePicker value={onlineSource} onChange={changeOnlineSource} />
                  <button className="fl-dict-button" type="button" disabled={pending}
                    onClick={() => void lookupOnline(term, {retry: Boolean(onlineError)})}>
                    <Globe size={15} /> {onlineError ? '重试' : '查在线词条'}
                  </button>
                </div>}
                {!detail && (pending || onlineError) && <p className="fl-lookup-status" role="status">
                  {pending ? `正在查询 ${onlineSourceLabel(onlineSource)}…` : onlineError}
                </p>}
                {!detail && !onlineResult && !result.total && !canSearchOnline && <p className="fl-lookup-status">
                      {!term ? '可输入法语单词或短语联网查询。' : connected ? '已设为仅离线。' : '当前设备处于离线状态。'}
                </p>}
              </section>
              {detail && (
                <EntryDetails
                  key={detail.key + ':' + selected.query + ':' + (selected.initialTab || '')}
                  entry={detail} dictionary={dictionary} selection={selected} saved={bookmark}
                  folders={folders} speak={speak}
                  onBack={backFromEntry} onSave={(entry, folder) => toggleSave(entry, folder, bookmark?.key)}
                  onOpen={enterQuery} onPeek={peekWord} onCopy={copyEntry}
                  mistake={onToggleMistake ? mistake : null}
                  onToggleMistake={item => {
                    onToggleMistake(item, mistakeBook.bank);
                    setFeedback(item.marked ? `已从 ${item.bookName} 错题本移出。` : `已加入 ${item.bookName} 错题本。`);
                  }}
                  online={extension} onlineTerm={detailTerm} ipa={detail.ipa || fallbackIpa}
                  ambiguous={ambiguous}
                  reference={reference} referenceError={referenceError}
                  onSourceChange={chooseDefinitionSource} onlineEnabled={onlineEnabled} pending={pending} onlineError={onlineError}
                  onOnline={() => void lookupOnline(detailTerm, {augment: true, source: selected.edition, retry: Boolean(onlineError)})}
                />
              )}
            </div>
          )}
        </div>
        {visited.has('verbs') && <div hidden={view !== 'verbs'}><VerbLab dictionary={dictionary} speak={speak} onLookup={enterQuery} /></div>}
        {visited.has('reading') && <div hidden={view !== 'reading'}>
          {reference ? <ReadingView passages={reference.passages} onLookup={peekWord} speak={speak} /> :
            <p className="fl-dict-card fl-lookup-muted" role="status">{referenceError ? '双语阅读暂时无法载入。' : '正在加载双语阅读…'}</p>}
        </div>}
        {visited.has('notebook') && <div hidden={view !== 'notebook'}>
          <NotebookView saved={saved} folders={folders} speak={speak} flashRequest={flashRequest}
            active={enabled && view === 'notebook' && !quick} ready={notebookReady}
            onChange={updateSaved} onRemove={removeSaved} onOpen={openSaved} onExport={exportNotebook} onImport={importNotebook} />
        </div>}
        {visited.has('history') && <div hidden={view !== 'history'}>
          <HistoryView history={preferences.history} onOpen={recall} onClear={() => updatePreferences(previous => ({...previous, history: []}))} />
        </div>}
        {!fullBank && enabled && view === 'dictionary' && (loadError
          ? <p className="fl-dict-card" role="status">部分教材词库暂未载入。 <button type="button" className="fl-dict-button"
            onClick={() => { setLoadError(false); setRetry(value => value + 1); }}>重试</button></p>
          : <p className="fl-dict-card fl-lookup-muted" role="status">正在后台补全教材词库…</p>)}
      </div>
      {peek && enabled && (
        <ContextPeek key={peek.single.word + ':' + (peek.phrase?.word || '')} context={peek} speak={speak}
          isSaved={entry => Boolean(bookmarkFor(saved, entry))}
          onlineSource={onlineSource} onSourceChange={changeOnlineSource} cachedEntry={cachedEntry}
          onClose={() => setPeek(null)} onOpen={({word, entry}) => { setPeek(null); enterQuery(word, entry); }}
          onOnline={onlineEnabled ? word => {
            const from = view === 'dictionary' ? selected?.from : view;
            setPeek(null);
            enterQuery(word);
            void lookupOnline(word, {from});
          } : undefined}
          onSave={entry => toggleSave(entry, bookmarkFor(saved, entry) ? undefined : '阅读摘录')} />
      )}
      {quick?.host && createPortal(
        <QuickLookup dictionary={dictionary} failed={loadError} onRetry={() => { setLoadError(false); setRetry(value => value + 1); }}
          isSaved={entry => Boolean(bookmarkFor(saved, entry))} onSave={toggleSave}
          onOnline={onlineEnabled ? fetchOnlineEntry : undefined} onlineCache={onlineCache}
          onlineSource={onlineSource} onSourceChange={changeOnlineSource}
          initialQuery={quickQuery.current} onQueryChange={value => { quickQuery.current = value; }}
          onClose={quick.close} onExpand={quick.expand} />,
        quick.host,
      )}
    </div>
  );
}
