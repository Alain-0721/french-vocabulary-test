import React, {useLayoutEffect, useRef, useState} from 'react';
import {ArrowRight, Bookmark, Volume2, X} from 'lucide-react';
import {ChoiceMenu} from '../choice-menu.jsx';
import {entryGloss, frenchTokens, sourceLabel} from './dictionary-content.js';
import {TENSE_LABELS} from './conjugation.js';
import {normalizeOnlineTerm, ONLINE_DICTIONARIES} from './online.js';
import {canonical} from './search-text.js';
import {DictionarySourcePicker} from './dictionary-source-picker.jsx';

function highlightedWords(words, highlights) {
  const selected = new Set();
  if (!highlights?.length) return selected;
  const folded = words.map(canonical);
  for (const form of highlights) {
    const phrase = form.split(frenchTokens).filter((_, i) => i % 2).map(canonical);
    if (!phrase.length) continue;
    for (let i = 0; i + phrase.length <= words.length; i++) {
      if (phrase.every((part, j) => {
        const word = folded[i + j];
        return word === part || word.replace(/^(?:[ldjmtcsn]|qu)'/u, '') === part;
      })) for (let j = 0; j < phrase.length; j++) selected.add(i + j);
    }
  }
  return selected;
}

export function ContextFrench({text, onLookup, highlights}) {
  const selectedText = useRef(false);
  const parts = text.split(frenchTokens);
  const words = parts.filter((_, i) => i % 2);
  const highlighted = highlightedWords(words, highlights);
  if (!onLookup) return <span lang="fr">{text}</span>;

  function open(node, i) {
    onLookup(words[i], {words, index: i, anchor: node});
  }

  return (
    <span
      lang="fr" className="fl-dict-context"
      onPointerDown={() => { selectedText.current = false; }}
      onPointerUp={event => {
        const selection = window.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        if (!event.currentTarget.contains(range.commonAncestorContainer)) return;
        const word = selection.toString().trim();
        if (!word || word.length > 120) return;
        selectedText.current = true;
        onLookup(word, {anchor: range.cloneRange()});
        selection.removeAllRanges();
        event.preventDefault();
      }}
    >
      {parts.map((part, i) => i % 2 ? (
        <span
          className={highlighted.has((i - 1) / 2) ? 'fl-dict-token highlighted' : 'fl-dict-token'}
          key={i} role="button" aria-haspopup="dialog" tabIndex={i === 1 ? 0 : -1}
          onClick={event => {
            if (!selectedText.current && !event.defaultPrevented) open(event.currentTarget, (i - 1) / 2);
          }}
          onKeyDown={event => {
            if ([' ', 'Enter'].includes(event.key)) {
              event.preventDefault();
              open(event.currentTarget, (i - 1) / 2);
            } else if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
              const nodes = [...event.currentTarget.parentElement.querySelectorAll('.fl-dict-token')];
              const next = nodes[(i - 1) / 2 + (event.key === 'ArrowLeft' ? -1 : 1)];
              if (!next) return;
              event.preventDefault();
              event.currentTarget.tabIndex = -1;
              next.tabIndex = 0;
              next.focus();
            }
          }}
        >{part}</span>
      ) : part)}
    </span>
  );
}

export function ExampleLines({examples, onLookup, speak, highlights}) {
  return (
    <div className="fl-dict-examples">
      {examples.map(({fr, zh, source}, index) => (
        <article className="fl-dict-example" key={index}>
          <div className="fl-dict-example-fr"><ContextFrench text={fr} onLookup={onLookup} highlights={highlights} /></div>
          {zh && <p>{zh}</p>}
          <div className="fl-dict-example-meta">
            <small>{source}</small>
            <button type="button" className="fl-dict-button" onClick={() => speak(fr)}><Volume2 size={14} /> 朗读</button>
            <button type="button" className="fl-dict-button" onClick={() => speak(fr, 'slow')}>慢速</button>
          </div>
        </article>
      ))}
    </div>
  );
}

export function ReadingView({passages, onLookup, speak}) {
  const [selected, setSelected] = useState(passages[0].id);
  const [clickLookup, setClickLookup] = useState(true);
  const passage = passages.find(item => item.id === selected) || passages[0];
  return (
    <>
      <section className="fl-dict-card" aria-label="选择阅读篇章">
        <div className="fl-dict-toolbar">
          <h2>语法阅读 · 点词</h2>
          <button type="button" className="fl-dict-button" aria-pressed={clickLookup} onClick={() => setClickLookup(value => !value)}>
            点词快查
          </button>
        </div>
        <div className="fl-dict-field">
          <span>阅读篇章</span>
          <ChoiceMenu presentation="dropdown" popupClassName="fl-dict-choice-popup" label="选择阅读篇章" value={selected} onChange={setSelected}
            options={passages.map(item => ({value: item.id, label: item.titleFr, description: item.titleZh, lang: 'fr'}))} />
        </div>
        <h3 className="fl-dict-serif" lang="fr">{passage.titleFr}</h3>
        <p className="fl-lookup-muted">{passage.titleZh} · {passage.unitLabel}</p>
        {clickLookup && <p className="fl-lookup-muted">点按单词或选中文字，查看词义和语境词组。</p>}
      </section>
      <section className="fl-dict-card" aria-label="双语正文">
        <ExampleLines examples={passage.pairs} onLookup={clickLookup ? onLookup : undefined} speak={speak} />
      </section>
    </>
  );
}

export function ContextPeek({context, onClose, onOpen, onOnline, onlineSource, onSourceChange, cachedEntry, speak, isSaved, onSave}) {
  const ref = useRef(null);
  const [byPhrase, setByPhrase] = useState(Boolean(context.phrase));
  const picked = byPhrase ? context.phrase : context.single;
  const {word, hit, lemma} = picked;
  const entry = picked.entry || cachedEntry(word);
  const gloss = entry && entryGloss(entry, true);

  useLayoutEffect(() => {
    const dialog = ref.current;
    const prior = document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      dialog.close?.();
      if (prior?.isConnected) prior.focus?.({preventScroll: true});
    };
  }, []);

  function place() {
    const dialog = ref.current;
    const anchor = context.anchor?.getBoundingClientRect?.();
    const {width, height} = dialog.getBoundingClientRect();
    const gap = 7;
    const below = window.innerHeight - (anchor?.bottom ?? 10) - gap - 10;
    const above = (anchor?.top ?? 10) - gap - 10;
    const edge = below < height && above > below
      ? (anchor?.top ?? 10) - gap - height
      : (anchor?.bottom ?? 10) + gap;
    dialog.style.left = Math.max(10, Math.min(anchor?.left ?? 10, window.innerWidth - width - 10)) + 'px';
    dialog.style.top = Math.max(10, Math.min(edge, window.innerHeight - height - 10)) + 'px';
  }

  useLayoutEffect(place);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(dialog);
    window.addEventListener('resize', place);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [context.anchor]);

  return (
    <dialog
      ref={ref}
      className="fl-dict-peek"
      aria-modal="true" aria-label="语境点词"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="fl-dict-peek-inner">
        <div className="fl-dict-toolbar">
          <strong lang="fr" className="fl-dict-serif">{entry?.fr || word}</strong>
          <button type="button" className="fl-lookup-icon" aria-label="关闭点词" onClick={onClose}><X size={18} /></button>
        </div>
        {context.phrase && <div className="fl-dict-actions">
          <button type="button" className="fl-dict-button" aria-pressed={byPhrase} onClick={() => setByPhrase(true)}>语境词组</button>
          <button type="button" className="fl-dict-button" aria-pressed={!byPhrase} onClick={() => setByPhrase(false)}>当前单词</button>
        </div>}
        {entry ? (
          <>
            <p className="fl-lookup-muted">{[entry.ipa, entry.pos, sourceLabel(entry)].filter(Boolean).join(' · ')}</p>
            <p lang={gloss.lang}>{gloss.text}</p>
            {hit && <p className="fl-lookup-match"><b lang="fr">{word} → {hit.modelId}</b>{' · '}
              {hit.kind === 'participle' ? '过去分词' : TENSE_LABELS[hit.tense]}</p>}
            {lemma && <p className="fl-lookup-match">词形还原 · {lemma.note}</p>}
          </>
        ) : <p className="fl-lookup-muted">本地词库未找到该词。</p>}
        {!picked.entry && normalizeOnlineTerm(word) && <div className="fl-dict-actions fl-dict-online-tools">
          <DictionarySourcePicker value={onlineSource} onChange={onSourceChange} />
          {!entry && onOnline && <button type="button" className="fl-dict-button" onClick={() => onOnline(word)}>
            查{ONLINE_DICTIONARIES[onlineSource].short}释义
          </button>}
        </div>}
        <div className="fl-dict-actions">
          <button type="button" className="fl-dict-button" onClick={() => speak(entry?.fr || word)} aria-label="朗读点词"><Volume2 size={15} /></button>
          {entry && <button type="button" className="fl-dict-button" aria-pressed={isSaved(entry)}
            onClick={() => onSave(entry)}><Bookmark size={14} /> 生词本</button>}
          <button type="button" className="fl-dict-button primary" onClick={() => onOpen({word, entry})}>
            {entry ? '展开完整词条' : '去词典查找'} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
