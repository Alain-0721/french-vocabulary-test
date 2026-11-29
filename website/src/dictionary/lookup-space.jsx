import React, {createContext, lazy, Suspense, useContext} from 'react';
import {ArrowLeft, Search} from 'lucide-react';
import {SPACE_NAMES} from '../space-transition.js';
import './lookup.css';

export const LookupContext = createContext(null);
const DictionaryPanel = lazy(() => import('./dictionary-panel.jsx'));

export function LookupSpace({
  visible, active, books, scope, request, onRequestHandled, quick, returnLabel, onReturn, scrollArea,
  activeBook, secondary, notebook, onNotebookChange, notebookReady, onToggleMistake, saveFile,
}) {
  return (
    <main className="fl-lookup-page" aria-labelledby="fl-lookup-title" hidden={!visible}>
      <header className="fl-lookup-heading">
        <h1 id="fl-lookup-title">{SPACE_NAMES.lookup}</h1>
        {returnLabel && (
          <button type="button" className="gl-secondary" onClick={onReturn}>
            <ArrowLeft size={15} /> 返回{returnLabel}
          </button>
        )}
      </header>
      <section className="fl-lookup" aria-label="查词工具">
        <Suspense fallback={<p className="fl-lookup-status" role="status">正在打开词典…</p>}>
          <DictionaryPanel
            key={scope}
            books={books}
            scope={scope}
            enabled={active}
            request={request}
            onRequestHandled={onRequestHandled}
            quick={quick}
            scrollArea={scrollArea}
            activeBook={activeBook}
            secondary={secondary}
            notebook={notebook}
            onNotebookChange={onNotebookChange}
            notebookReady={notebookReady}
            onToggleMistake={onToggleMistake}
            saveFile={saveFile}
          />
        </Suspense>
      </section>
    </main>
  );
}

const frenchWord = /([\p{Script=Latin}][\p{Script=Latin}\p{M}]*(?:[-'’][\p{Script=Latin}][\p{Script=Latin}\p{M}]*)*)/gu;

export function FrenchLookupText({text, onLookup}) {
  const lookup = useContext(LookupContext);
  const open = onLookup || lookup;
  if (!open || typeof text !== 'string') return text;
  function onKeyDown(event) {
    const current = event.target.closest('.fl-lookup-word');
    if (!current || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll('.fl-lookup-word')];
    const next = buttons[buttons.indexOf(current) + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (!next) return;
    event.preventDefault();
    current.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }
  return (
    <span lang="fr" onKeyDown={onKeyDown}>
      {text.split(frenchWord).map((token, i) => i % 2 ? (
        <button
          type="button" className="fl-lookup-word" key={i}
          title={'查词 · ' + token}
          tabIndex={i === 1 ? 0 : -1}
          onClick={() => open(token)}
        >{token}</button>
      ) : token)}
    </span>
  );
}

export function LookupButton({word, compact = false}) {
  const open = useContext(LookupContext);
  return open && <button className={compact ? 'fl-lookup-from-library compact' : 'fl-lookup-from-library'} type="button"
    aria-label={compact ? `查词：${word}` : undefined} title={compact ? '查此词' : undefined}
    onClick={event => { event.stopPropagation(); open(word); }}>
    <Search size={compact ? 14 : 15} />{!compact && ' 查此词'}
  </button>;
}
