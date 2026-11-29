import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, Download, RotateCcw, Search, Trash2, Upload, Volume2} from 'lucide-react';
import {ChoiceMenu} from '../choice-menu.jsx';
import {entryGloss, sourceLabel} from './dictionary-content.js';
import {canonical} from './search-text.js';

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

function formatTime(at) {
  const parsed = Date.parse(at);
  return Number.isFinite(parsed) ? timeFormat.format(parsed) : '';
}

const masteryOptions = [['all', '全部'], ['pending', '待巩固'], ['mastered', '已掌握']];

export function NotebookView({saved, folders, speak, onChange, onRemove, onOpen, onExport, onImport, active, ready, flashRequest}) {
  const [folder, setFolder] = useState('');
  const [query, setQuery] = useState('');
  const [mastery, setMastery] = useState('all');
  const [deck, setDeck] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const importFile = useRef(null);
  const folderOptions = folders.map(name => ({value: name, label: name}));
  const q = canonical(query);
  const filtered = useMemo(() => saved.filter(item =>
    (!folder || item.folder === folder) &&
    (mastery === 'all' || item.mastered === (mastery === 'mastered')) &&
    (!q || canonical([item.fr, ...item.zhList, ...(item.onlineData?.frDef || []), item.note].join(' ')).includes(q)),
  ), [saved, folder, mastery, q]);
  const card = deck && saved.find(item => item.key === deck.queue.find(key => saved.some(word => word.key === key)));
  const cardGloss = card && entryGloss(card, true);

  function openDeck(items) {
    setDeck({queue: items.map(item => item.key), done: 0, total: items.length});
    setFlipped(false);
  }

  useEffect(() => {
    if (flashRequest) openDeck(saved.filter(item => !item.mastered));
  }, [flashRequest]);

  function next(mastered) {
    if (!card || (mastered && !ready)) return;
    const rest = deck.queue.filter(key => key !== card.key);
    if (mastered) onChange(card.key, {mastered: true});
    setDeck({...deck, queue: mastered ? rest : [...rest, card.key], done: deck.done + Number(mastered)});
    setFlipped(false);
  }

  useEffect(() => {
    if (!active || !card) return;
    const shortcuts = {
      ' ': () => setFlipped(value => !value),
      1: () => next(false),
      2: () => next(true),
      r: () => speak(card.fr),
    };
    function onKey(event) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          document.querySelector('dialog[open],[aria-modal="true"]') ||
          event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      if (event.key === ' ' && event.target.closest?.('button,a,[role="button"]')) return;
      const action = shortcuts[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      action();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, card, deck, ready, onChange, speak]);

  if (deck) {
    return (
      <section className="fl-dict-card fl-dict-flash">
        <div className="fl-dict-toolbar">
          <h2>闪卡速测</h2>
          <button type="button" className="fl-dict-button" onClick={() => setDeck(null)}><ArrowLeft size={15} /> 返回生词本</button>
        </div>
        {card ? (
          <>
            <p className="fl-lookup-muted">已记住 {deck.done} / {deck.total} 词</p>
            <button type="button" className="fl-dict-flip" aria-pressed={flipped} onClick={() => setFlipped(value => !value)}>
              <strong className="fl-dict-serif" lang="fr">{card.fr}</strong>
              <small>{card.ipa}</small>
              <span lang={flipped ? cardGloss.lang : undefined}>{flipped ? cardGloss.text : '点击翻看释义'}</span>
              {flipped && card.note && <small>{card.note}</small>}
            </button>
            <div className="fl-dict-actions">
              <button type="button" className="fl-dict-button" onClick={() => speak(card.fr)}><Volume2 size={15} /> 朗读</button>
              <button type="button" className="fl-dict-button" onClick={() => next(false)}><RotateCcw size={15} /> 再记一次</button>
              <button type="button" className="fl-dict-button primary" disabled={!ready} onClick={() => next(true)}>已记住 <ArrowRight size={15} /></button>
            </div>
          </>
        ) : <p className="fl-lookup-muted">{deck.total ? '本轮闪卡已完成。' : '目前没有待巩固的生词。'}</p>}
      </section>
    );
  }
  return (
    <>
      <section className="fl-dict-card">
        <div className="fl-dict-toolbar">
          <h2>生词本</h2>
          <div className="fl-dict-actions">
            <button type="button" className="fl-dict-button primary" disabled={!filtered.length}
              onClick={() => openDeck(filtered)}>闪卡速测</button>
            <button type="button" className="fl-dict-button" disabled={!saved.length} onClick={onExport}>
              <Download size={15} /> 导出 JSON
            </button>
            <button type="button" className="fl-dict-button" disabled={!ready} onClick={() => importFile.current?.click()}>
              <Upload size={15} /> 导入 JSON
            </button>
            <input type="file" ref={importFile} accept=".json,application/json" hidden onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void onImport(file);
            }} />
          </div>
        </div>
        <div className="fl-dict-filter-row">
          <label className="fl-lookup-search">
            <Search size={17} />
            <input aria-label="搜索生词本" placeholder="搜索单词、释义或笔记" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <ChoiceMenu presentation="dropdown" popupClassName="fl-dict-choice-popup" label="生词本分组" value={folder} onChange={setFolder}
            searchable={folders.length > 8} options={[{value: '', label: '全部分组'}, ...folderOptions]} />
        </div>
        <div className="fl-dict-actions fl-dict-spaced" role="group" aria-label="掌握状态">
          {masteryOptions.map(([id, label]) => <button key={id} type="button" className="fl-dict-button"
            aria-pressed={mastery === id} onClick={() => setMastery(id)}>{label}</button>)}
        </div>
        <p className="fl-lookup-muted">共 {filtered.length} 词 · 已掌握 {filtered.filter(item => item.mastered).length} 词</p>
      </section>
      {filtered.length ? (
        <div className="fl-dict-notebook-list">
          {filtered.map(item => {
            const gloss = entryGloss(item, true);
            return <article className="fl-dict-card fl-dict-notebook-entry" key={item.key}>
              <div className="fl-dict-toolbar">
                <button className="fl-dict-word-button fl-dict-serif" type="button" lang="fr" onClick={() => onOpen(item)}>{item.fr}</button>
                <div className="fl-dict-actions">
                  {item.sourceOrigin === 'online-live' && <span className="fl-dict-tag">{sourceLabel(item)}</span>}
                  <span className="fl-dict-tag">{item.folder}</span>
                </div>
              </div>
              {item.ipa && <small className="fl-lookup-muted">{item.ipa}</small>}
              <p lang={gloss.lang}>{gloss.text}</p>
              <label className="fl-dict-field">笔记
                <textarea rows={2} value={item.note} disabled={!ready} placeholder="添加自己的助记"
                  onChange={event => onChange(item.key, {note: event.target.value})} />
              </label>
              <div className="fl-dict-actions">
                <button className="fl-dict-button" type="button" onClick={() => speak(item.fr)} aria-label={'朗读 ' + item.fr}><Volume2 size={15} /></button>
                <button className="fl-dict-button" type="button" aria-pressed={item.mastered} disabled={!ready}
                  onClick={() => onChange(item.key, {mastered: !item.mastered})}>
                  {item.mastered ? '已掌握' : '标为掌握'}
                </button>
                <ChoiceMenu presentation="dropdown" className="fl-dict-move-folder" popupClassName="fl-dict-choice-popup" label={`移动分组 · ${item.fr}`}
                  value={item.folder} disabled={!ready} searchable={folders.length > 8} options={folderOptions}
                  onChange={folder => onChange(item.key, {folder})} />
                <button type="button" className="fl-dict-button danger" disabled={!ready} onClick={() => onRemove(item.key)} aria-label={'移出生词本 ' + item.fr}>
                  <Trash2 size={15} />
                </button>
              </div>
            </article>;
          })}
        </div>
      ) : <p className="fl-dict-card fl-lookup-muted">{saved.length ? '暂无符合条件的生词。' : '生词本为空。'}</p>}
    </>
  );
}

export function HistoryView({history, onOpen, onClear}) {
  return (
    <section className="fl-dict-card">
      <div className="fl-dict-toolbar">
        <h2>查词历史 <span className="fl-dict-tag">{history.length}</span></h2>
        {history.length > 0 && (
          <button type="button" className="fl-dict-button danger" onClick={onClear}><Trash2 size={15} /> 清空历史</button>
        )}
      </div>
      {history.length ? <ul className="fl-lookup-results">
        {history.map(item => (
          <li key={item.key + ':' + item.query}>
            <button type="button" onClick={() => onOpen(item)}>
              <span>
                <strong lang="fr">{item.fr}</strong>
                <small>{item.query !== item.fr ? `查找 ${item.query} · ` : ''}<span lang={item.lang}>{item.zh}</span></small>
              </span>
              <span className="fl-lookup-result-meta">{item.origin} · {formatTime(item.at)}<ArrowRight size={15} /></span>
            </button>
          </li>
        ))}
      </ul> : <p className="fl-lookup-muted">暂无查词记录。</p>}
    </section>
  );
}
