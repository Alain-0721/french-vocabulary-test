import React, {useDeferredValue, useEffect, useId, useMemo, useRef, useState} from 'react';
import {ArrowRight, Bookmark, Globe, Search, Volume2, X} from 'lucide-react';
import {ACCENTS, entryGloss, quickVerbs} from './dictionary-content.js';
import {useDictionarySpeech} from './dictionary-speech.js';
import {hasCurrentDefinitions, lookupTermForEntry, normalizeOnlineTerm, ONLINE_DICTIONARIES, onlineEntryKey} from './online.js';
import {cachedOnlineWord, onlineResultFor} from './dictionary-online-cache.js';
import {DictionarySourcePicker} from './dictionary-source-picker.jsx';

export function QuickLookup({
  dictionary, failed, onRetry, isSaved, onSave, onOnline, onlineCache, onlineSource, onSourceChange,
  initialQuery, onQueryChange, onClose, onExpand,
}) {
  const dialog = useRef(null);
  const field = useRef(null);
  const request = useRef(null);
  const composing = useRef(false);
  const listId = useId();
  const [draft, setDraft] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [activeKey, setActiveKey] = useState(null);
  const [edition, setEdition] = useState(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const speak = useDictionarySpeech(true, setMessage);
  const deferredQuery = useDeferredValue(query);
  const result = useMemo(() => deferredQuery.trim() ? dictionary?.search(deferredQuery, 10) : null, [dictionary, deferredQuery]);
  const onlineResult = dictionary && onlineResultFor(dictionary, onlineCache, deferredQuery, onlineSource);
  const items = [...(result?.items || []), ...(onlineResult ? [onlineResult] : [])];
  const strongMatch = result?.items[0]?.score >= 1000;
  const preferredIndex = !strongMatch && onlineResult ? items.length - 1 : 0;
  const pickedIndex = items.findIndex(item => item.entry.key === activeKey);
  const active = pickedIndex >= 0 ? pickedIndex : preferredIndex;
  const entry = items[active]?.entry;
  const model = dictionary?.resolveConjModel(entry);
  const term = normalizeOnlineTerm(query);
  const source = entry?.sources.find(item => item.mnem);
  const detailTerm = entry && lookupTermForEntry(entry);
  const onlineEntry = entry?.sourceOrigin === 'online-live' ? entry.onlineData : null;
  const definitionSource = edition || onlineEntry?.source || 'zh';
  const remote = cachedOnlineWord(onlineCache, detailTerm, definitionSource) ||
    (onlineEntry?.source === definitionSource ? onlineEntry : null);
  const gloss = entry && (remote
    ? {text: remote.frDef[0], lang: ONLINE_DICTIONARIES[definitionSource].lang}
    : definitionSource === 'fr' && entry.onlineData?.frDef?.length && !onlineEntry
      ? {text: entry.onlineData.frDef[0], lang: 'fr'}
      : definitionSource === 'zh' && !onlineEntry ? entryGloss(entry, true) : null);
  const offerOnline = onOnline && term && deferredQuery === query && !onlineResult && !strongMatch && pickedIndex < 0;
  const canLookupOnline = Boolean(onOnline);

  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    if (typeof node.showModal === 'function') node.showModal();
    else node.setAttribute('open', '');
    field.current?.focus({preventScroll: true});
    field.current?.select();
    return () => {
      request.current?.abort();
      node.close?.();
      if (previous?.isConnected) previous.focus?.({preventScroll: true});
    };
  }, []);

  function cancelOnline() {
    request.current?.abort();
    request.current = null;
    setPending(false);
  }

  useEffect(() => {
    if (!canLookupOnline) cancelOnline();
  }, [canLookupOnline]);

  function changeQuery(value) {
    cancelOnline();
    setDraft(value);
    setQuery(value);
    onQueryChange(value);
    setActiveKey(null);
    setEdition(null);
    setMessage('');
  }

  async function searchOnline(word, source, forEntry = false) {
    if (!onOnline || !word || composing.current) return;
    cancelOnline();
    const current = new AbortController();
    request.current = current;
    setPending(true);
    setMessage('');
    try {
      const found = await onOnline(word, source, current.signal, {retry: Boolean(message)});
      if (!current.signal.aborted && !forEntry) {
        setActiveKey(onlineEntryKey(found.fr));
        setEdition(source);
      }
    } catch (error) {
      if (!current.signal.aborted) setMessage(error.message);
    } finally {
      if (request.current === current) {
        request.current = null;
        setPending(false);
      }
    }
  }

  function selectResult(key) {
    cancelOnline();
    setMessage('');
    setActiveKey(key);
    setEdition(null);
  }

  function selectDefinition(value) {
    if (value === definitionSource && pending) return;
    cancelOnline();
    setMessage('');
    setEdition(value);
    const stored = cachedOnlineWord(onlineCache, detailTerm, value) || (onlineEntry?.source === value ? onlineEntry : null);
    if (!hasCurrentDefinitions(stored)) {
      void searchOnline(detailTerm, value, true);
    }
  }

  function insertAccent(char) {
    const input = field.current;
    if (composing.current) return;
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? start;
    if (draft.length - (end - start) >= input.maxLength) return;
    changeQuery(draft.slice(0, start) + char + draft.slice(end));
    requestAnimationFrame(() => {
      if (!input.isConnected) return;
      input.focus({preventScroll: true});
      input.setSelectionRange(start + char.length, start + char.length);
    });
  }

  function expand() {
    if (deferredQuery === query && offerOnline && !pending) {
      void searchOnline(term, onlineSource);
    } else if (deferredQuery === query && entry) {
      onExpand(query, entry, edition);
    } else if (deferredQuery !== query) {
      const latestOnline = onlineResultFor(dictionary, onlineCache, query, onlineSource);
      const latest = dictionary?.search(query, 1).items[0]?.entry || latestOnline?.entry;
      if (latest) onExpand(query, latest);
      else if (!pending) void searchOnline(term, onlineSource);
    } else if (!pending) {
      void searchOnline(term, onlineSource);
    }
  }

  return (
    <dialog ref={dialog} className="fl-lookup fl-dict-quick-dialog" aria-modal="true" aria-label="全局快捷查词"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => {
        if (event.isComposing || event.keyCode === 229 || composing.current) return;
        if (event.key === 'Escape' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
          event.preventDefault();
          onClose();
        }
      }}>
      <div className="fl-dict-quick-inner">
        <form className="fl-lookup-search" onSubmit={event => {
          event.preventDefault();
          if (!composing.current) expand();
        }}>
          <Search size={17} aria-hidden="true" />
          <input ref={field} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
            maxLength={120} value={draft} aria-label="快捷查法语或中文" placeholder="输入法语、中文、变位或词形…"
            role="combobox" aria-autocomplete="list" aria-expanded={items.length > 0}
            aria-controls={items.length ? listId : undefined} aria-activedescendant={entry ? `${listId}-${active}` : undefined}
            onChange={event => {
              const value = event.target.value;
              if (composing.current || event.nativeEvent.isComposing) setDraft(value);
              else changeQuery(value);
            }}
            onCompositionStart={() => { composing.current = true; cancelOnline(); }}
            onCompositionEnd={event => { composing.current = false; changeQuery(event.currentTarget.value); }}
            onKeyDown={event => {
              if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229 ||
                  deferredQuery !== query || !items.length || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
              event.preventDefault();
              const next = (active + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
              selectResult(items[next].entry.key);
              document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({block: 'nearest'});
            }} />
          <button type="button" className="fl-lookup-icon" aria-label="关闭快捷查词" onClick={onClose}><X size={18} /></button>
        </form>
        <div className="fl-lookup-accents" aria-label="插入法语重音字符">
          {ACCENTS.map(char => <button key={char} type="button" aria-label={'插入 ' + char}
            onPointerDown={event => event.preventDefault()} onClick={() => insertAccent(char)}>{char}</button>)}
        </div>
        {offerOnline && <div className="fl-dict-search-tools">
          <DictionarySourcePicker value={onlineSource} onChange={value => {
            if (value === onlineSource) return;
            cancelOnline();
            setMessage('');
            onSourceChange(value);
          }} />
          <button type="button" className="fl-dict-button" disabled={pending} onClick={() => void searchOnline(term, onlineSource)}>
            <Globe size={14} /> {pending ? '查询中…' : '查在线词条'}
          </button>
        </div>}
        {!dictionary && (failed ? <p role="status">词库暂时无法载入。 <button type="button" className="fl-dict-button" onClick={onRetry}>重试</button></p>
          : <p className="fl-lookup-muted" role="status">正在载入离线词库…</p>)}
        {message && <p className="fl-lookup-muted" role="status">{message}</p>}
        {dictionary && !query.trim() && <div className="fl-dict-actions fl-dict-spaced" aria-label="常查动词">
          {quickVerbs.slice(0, 6).map(verb => <button key={verb} type="button" lang="fr" className="fl-dict-button"
            onClick={() => { changeQuery(verb); field.current?.focus(); }}>{verb}</button>)}
        </div>}
        {entry && <div className="fl-dict-quick-split">
          <ul id={listId} className="fl-lookup-results" role="listbox" aria-label="快捷查词结果">
            {items.map(({entry: item, matchReason}, index) => {
              const meaning = entryGloss(item);
              return <li key={item.key} role="presentation">
                <button type="button" role="option" id={`${listId}-${index}`} aria-selected={item.key === entry.key}
                  onClick={() => selectResult(item.key)}>
                  <span><strong className="fl-dict-serif" lang="fr">{item.fr}</strong><small lang={meaning.lang}>{meaning.text}</small></span>
                  <span className="fl-lookup-result-meta">{matchReason}</span>
                </button>
              </li>;
            })}
          </ul>
          <section className="fl-dict-quick-preview" aria-label="词条预览">
            <div className="fl-dict-toolbar">
              <h2 className="fl-dict-serif" lang="fr">{entry.fr}</h2>
              <button type="button" className="fl-lookup-icon" aria-label="朗读词条" onClick={() => speak(entry.fr)}><Volume2 size={17} /></button>
            </div>
            <div className="fl-dict-actions">
              {entry.pos && <small className="fl-dict-tag">{entry.pos}</small>}
              {(entry.ipa || remote?.ipa) && <small className="fl-dict-ipa">{entry.ipa || remote.ipa}</small>}
            </div>
            {detailTerm && !offerOnline && <div className="fl-dict-actions fl-dict-spaced">
              <DictionarySourcePicker value={definitionSource} onChange={selectDefinition} label="词条释义来源" />
            </div>}
            {gloss && <p lang={gloss.lang}>{gloss.text}</p>}
            {pending && !offerOnline && <p className="fl-lookup-muted" role="status">正在查询…</p>}
            {!pending && !gloss && !message && <p className="fl-lookup-muted">暂无{ONLINE_DICTIONARIES[definitionSource].definition}。</p>}
            {remote && <p className="fl-dict-attribution">
              <a href={remote.sourceUrl} target="_blank" rel="noreferrer">{ONLINE_DICTIONARIES[remote.source].name} 原词条</a>{' · '}
              <a href={remote.licenseUrl} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            </p>}
            {source && <p className="fl-lookup-muted">{source.bookName} 助记 · {source.mnem.split('\n')[0]}</p>}
            {model && <p className="fl-lookup-muted">助动词 <span lang="fr">{model.aux}</span> · 过去分词 <span lang="fr">{model.pp}</span></p>}
            <div className="fl-dict-actions">
              <button type="button" className="fl-dict-button primary" onClick={() => onExpand(query, entry, edition)}>
                在完整词典中展开 <ArrowRight size={14} />
              </button>
              <button type="button" className="fl-dict-button" aria-pressed={isSaved(entry)}
                onClick={() => onSave(entry)}><Bookmark size={14} /> 生词本</button>
            </div>
          </section>
        </div>}
        {result && deferredQuery === query && query.trim() && !entry && <>
          <p className="fl-lookup-muted" role="status">本地词库未找到该词。</p>
          {result.suggestions.length > 0 && <div className="fl-dict-actions">
            {result.suggestions.map(({entry: suggestion}) => <button key={suggestion.key} type="button" lang="fr"
              className="fl-dict-button" onClick={() => { changeQuery(suggestion.fr); field.current?.focus(); }}>{suggestion.fr}</button>)}
          </div>}
        </>}
      </div>
    </dialog>
  );
}
