import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, Bookmark, ChevronDown, Copy, Globe, NotebookPen, RotateCw, Volume2} from 'lucide-react';
import {ConjugationView, matchLabel} from './dictionary-conjugation.jsx';
import {ContextFrench, ExampleLines} from './dictionary-reading.jsx';
import {dailySentence, exampleForms, examplesFor, quickVerbs, relatedPhrases, sourceLabel} from './dictionary-content.js';
import {hasCurrentDefinitions, ONLINE_DICTIONARIES, onlineSourceLabel, wiktionaryLink} from './online.js';
import {MAX_FOLDER_NAME} from './dictionary-notebook-data.js';
import {DictionarySourcePicker} from './dictionary-source-picker.jsx';

function SourceCards({sources}) {
  return (
    <div className="fl-dict-sources">
      {sources.map(source => (
        <article className="fl-lookup-source" key={source.bookId + ':' + source.entryId}>
          <div className="fl-dict-toolbar">
            <strong>{[source.bookName, source.part, source.page && 'p. ' + source.page].filter(Boolean).join(' · ')}</strong>
            <small>{source.entryId}</small>
          </div>
          {source.group && <small>{source.group}</small>}
          <p>{source.zh}</p>
          {source.mnem && <div className="fl-dict-mnemonic">
            {source.mnem.split('\n').filter(line => line.trim()).map((line, index) => {
              const tagged = line.trim().match(/^([^：:]{1,6})[：:]\s*(.+)$/);
              return tagged
                ? <p key={index}><b className="fl-dict-tag">{tagged[1]}</b> {tagged[2]}</p>
                : <p key={index}>{line}</p>;
            })}
          </div>}
        </article>
      ))}
    </div>
  );
}

function BookmarkControls({entry, saved, folders, onSave}) {
  const details = useRef(null);
  const menu = useRef(null);
  const [folderName, setFolderName] = useState('');

  function placeMenu() {
    const control = details.current;
    const popup = menu.current;
    if (!control?.open || !popup) return;
    const anchor = control.getBoundingClientRect();
    const bounds = control.closest('.gl-scroll-area')?.getBoundingClientRect();
    const above = anchor.top - Math.max(bounds?.top || 0, 0) - 10;
    const below = Math.min(bounds?.bottom || window.innerHeight, window.innerHeight) - anchor.bottom - 10;
    const width = popup.getBoundingClientRect().width;
    const aboveAnchor = Math.min(popup.scrollHeight, 310) > below && above > below;
    const left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8));
    popup.style.left = left - anchor.left + 'px';
    popup.style.maxHeight = Math.max(0, Math.min(310, aboveAnchor ? above : below)) + 'px';
    popup.dataset.placement = aboveAnchor ? 'above' : 'below';
  }

  useEffect(() => {
    function outside(event) {
      const control = details.current;
      if (control?.open && !control.contains(event.target)) control.open = false;
    }
    function escape(event) {
      const control = details.current;
      if (event.key !== 'Escape' || event.defaultPrevented || !control?.open ||
          document.querySelector('dialog[open]')) return;
      event.preventDefault();
      control.open = false;
      control.querySelector('summary')?.focus({preventScroll: true});
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', placeMenu);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', placeMenu);
    };
  }, []);

  function select(folder) {
    onSave(entry, folder);
    setFolderName('');
    if (details.current) details.current.open = false;
  }
  return (
    <div className="fl-dict-bookmark">
      <button type="button" className="fl-dict-button" aria-pressed={Boolean(saved)} onClick={() => onSave(entry)}>
        <Bookmark size={15} /> {saved ? '移出生词本' : '加入生词本'}
      </button>
      <details ref={details} onToggle={placeMenu}>
        <summary className="fl-dict-button" aria-label="选择生词分组"><ChevronDown size={15} /></summary>
        <div className="fl-dict-folder-popover" ref={menu}>
          {folders.map(folder => (
            <button className="fl-dict-row" type="button" key={folder} aria-pressed={saved?.folder === folder}
              onClick={() => select(folder)}>{folder}</button>
          ))}
          <form onSubmit={event => {
            event.preventDefault();
            if (folderName.trim()) select(folderName.trim());
          }}>
            <label className="fl-dict-field">新建分组
              <input value={folderName} maxLength={MAX_FOLDER_NAME} onChange={event => setFolderName(event.target.value)} />
            </label>
            <button type="submit" className="fl-dict-button primary" disabled={!folderName.trim()}>新建并收藏</button>
          </form>
        </div>
      </details>
    </div>
  );
}

function ChineseSenseGroups({heading, groups, renderSense, previewLimit = Infinity}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const count = groups.reduce((sum, group) => sum + group.definitions.length, 0);
  const hasMore = groups.some(group => group.definitions.length > previewLimit);
  return (
    <>
      <div className="fl-dict-toolbar">
        <h4>{heading}</h4>
        <div className="fl-dict-actions fl-dict-sense-count">
          <span>{count} 个义项</span>
          {hasMore && <button type="button" className="fl-dict-button" aria-expanded={expanded} aria-controls={id}
            aria-label={expanded ? '收起在线中文义项' : `展开全部 ${count} 个在线中文义项`}
            onClick={() => setExpanded(value => !value)}>{expanded ? '收起' : '展开全部'}</button>}
        </div>
      </div>
      <div id={id} className="fl-dict-sense-groups">
        {groups.map(({pos, definitions}, index) => (
          <div key={index} className="fl-dict-sense-group">
            <h5>{pos}</h5>
            <ol>{(expanded ? definitions : definitions.slice(0, previewLimit)).map((definition, n) => (
              <li key={n}>{renderSense(definition)}</li>
            ))}</ol>
          </div>
        ))}
      </div>
    </>
  );
}

function EntryDefinitions({entry, online, term, edition, ambiguous, onSourceChange, onlineEnabled, pending, onlineError,
  onOnline, onPeek, onOpen}) {
  const data = entry.sourceOrigin === 'online-live' ? null : entry.onlineData;
  const localChinese = edition === 'zh' && entry.sourceOrigin !== 'online-live' ? entry.zhList : [];
  const chineseGroups = edition === 'zh' ? entry.senseGroups : null;
  const localFrench = edition === 'fr' && data?.defLang !== 'en' ? data?.frDef : null;
  const source = ONLINE_DICTIONARIES[edition];
  return (
    <section className="fl-dict-meaning">
      {term && <div className="fl-dict-actions fl-dict-online-tools">
        <DictionarySourcePicker value={edition} onChange={onSourceChange} label="词条释义来源" />
        {edition === 'zh' && onlineEnabled && !pending && !hasCurrentDefinitions(online) && (
          <button type="button" className="fl-dict-button" onClick={onOnline}>
            <Globe size={15} /> {onlineError ? '重试' : online ? '更新在线法汉' : '查在线法汉'}
          </button>
        )}
      </div>}
      {edition === 'zh' && (pending || onlineError) && <p className="fl-lookup-muted" role="status">
        {pending ? '正在查询在线法汉释义…' : onlineError}
      </p>}
      {online && (
        <section className="fl-dict-online-definitions">
          {ambiguous && <p className="fl-lookup-muted">在线词头 <b lang="fr">{term}</b> 可能包含不同词性或阴阳性的释义。</p>}
          {edition === 'zh' ? (
            <ChineseSenseGroups key={online.fr} heading={`${source.definition} · ${source.name}`} groups={online.sections}
              previewLimit={6} renderSense={definition => definition} />
          ) : <>
            <h4>{source.definition} · {source.name}</h4>
            {online.sections.map((section, index) => (
              <div key={index} lang={source.lang}>
                <strong>{section.pos}</strong>
                <ol>{section.definitions.map((definition, n) => <li key={n}>
                  {edition === 'fr' ? <ContextFrench text={definition} onLookup={onPeek} /> : definition}
                </li>)}</ol>
              </div>
            ))}
          </>}
          <div className="fl-dict-actions fl-dict-attribution">
            <a href={online.sourceUrl} target="_blank" rel="noreferrer">{source.name} 原词条</a>
            <a href={online.licenseUrl} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            <span>释义节选</span>
          </div>
        </section>
      )}
      {(localChinese.length > 0 || chineseGroups?.length > 0) && <section className="fl-dict-local-chinese">
        {chineseGroups?.length ? (
          <ChineseSenseGroups heading="中文释义" groups={chineseGroups.map(({pos, senses}) => ({pos, definitions: senses}))}
            renderSense={({zh, pattern, example}) => <>
              <strong>{zh}</strong> <span className="fl-dict-sense-pattern" lang="fr">{pattern}</span>
              <small className="fl-dict-sense-example"><ContextFrench text={example.fr} onLookup={onPeek} /></small>
              <small className="fl-dict-sense-example">{example.zh}</small>
            </>} />
        ) : <>
          <h4>中文释义</h4>
          <ol>{localChinese.map(meaning => <li key={meaning}>{meaning}</li>)}</ol>
        </>}
        {data?.usage && <p><strong>用法</strong> {data.usage}</p>}
      </section>}
      {edition !== 'zh' && (pending || onlineError) && <p className="fl-lookup-muted" role="status">
        {pending ? `正在查询 ${onlineSourceLabel(edition)}…` : onlineError}
      </p>}
      {localFrench?.length > 0 && (
        <section>
          <h4>法语释义 · 内置</h4>
          <ol>{localFrench.map((description, index) => <li key={index}><ContextFrench text={description} onLookup={onPeek} /></li>)}</ol>
        </section>
      )}
      {edition === 'fr' && [['同义词', data?.synonyms], ['反义词', data?.antonyms]].map(([label, words]) => words?.length > 0 && (
        <section key={label}>
          <h4>{label}</h4>
          <div className="fl-dict-actions">
            {words.map(word => <button type="button" key={word} lang="fr" className="fl-dict-button"
              onClick={() => onOpen(word)}>{word}</button>)}
          </div>
        </section>
      ))}
      {!online && !pending && !onlineError && !localChinese.length && !localFrench?.length && !onlineEnabled && (
        <p className="fl-lookup-muted">暂无离线{source.definition}。</p>
      )}
      {term && edition !== 'zh' && !online && !pending && onlineEnabled && (
        <button type="button" className="fl-dict-button fl-lookup-online" onClick={onOnline}>
          <Globe size={15} /> {onlineError ? '重试' : `查在线${source.short}`}
        </button>
      )}
      {term && edition !== 'zh' && (
        <div className="fl-dict-actions fl-dict-spaced">
          {!online && <a className="fl-dict-button" href={wiktionaryLink(term, edition)} target="_blank" rel="noreferrer">
            {source.name} ↗
          </a>}
          {edition === 'fr'
            ? <a className="fl-dict-button" href={'https://www.cnrtl.fr/definition/' + encodeURIComponent(term)} target="_blank" rel="noreferrer">CNRTL ↗</a>
            : <a className="fl-dict-button" href={'https://www.wordreference.com/fren/' + encodeURIComponent(term)} target="_blank" rel="noreferrer">WordReference ↗</a>}
        </div>
      )}
    </section>
  );
}

export function EntryDetails({
  entry, dictionary, selection, saved, folders, speak, onBack, onSave, onOpen, onPeek, onCopy,
  mistake, onToggleMistake, online, onlineTerm, ipa, ambiguous, onSourceChange, onlineEnabled, pending, onlineError, onOnline,
  reference, referenceError,
}) {
  const {hits, allHits, lemmas, query, from, initialTab, phraseHit, edition} = selection;
  const model = dictionary.resolveConjModel(entry);
  const topHit = hits[0];
  const [tab, setTab] = useState(initialTab || (topHit?.tense ? 'conj' : 'meaning'));
  const id = useId();
  const details = useRef(null);
  const examples = useMemo(() => examplesFor(entry, model, hits, reference?.examples), [entry, model, hits, reference]);
  const highlights = useMemo(() => exampleForms(entry, model, hits), [entry, model, hits]);
  const related = useMemo(() => relatedPhrases(dictionary, entry), [dictionary, entry]);
  const alternatives = [...new Map(allHits.map(match => [match.entryKey, dictionary.getEntryByKey(match.entryKey)])).values()]
    .filter(candidate => candidate && candidate.key !== entry.key).slice(0, 6);
  const tabs = [
    ['meaning', '基本释义与助记'],
    ...(model ? [['conj', '动词变位']] : []),
    ['examples', reference ? `双语例句 (${examples.length})` : '双语例句'],
  ];
  const sources = [...new Set(entry.sources.map(source => source.bookName))];
  const backLabel = {verbs: '变位', reading: '点词', notebook: '生词本', history: '历史'}[from] || '列表';

  function locateConjugation() {
    setTab('conj');
    requestAnimationFrame(() => {
      const view = details.current?.querySelector('.fl-dict-conjugation');
      const selector = topHit.kind === 'participle'
        ? '.fl-dict-conj-participle.matched'
        : `[data-tense="${topHit.tense}"] [data-person="${topHit.personIdx}"].matched`;
      const target = view?.querySelector(selector) || view?.querySelector('.fl-dict-conj-meta');
      target?.scrollIntoView?.({block: 'center', behavior: 'instant'});
    });
  }

  return (
    <section className="fl-lookup-entry">
      <div className={from ? 'fl-dict-back' : 'fl-dict-back mobile-only'}>
        <button type="button" className="fl-dict-button" onClick={onBack}><ArrowLeft size={15} /> 返回{backLabel}</button>
      </div>
      {(topHit || phraseHit || lemmas.length > 0) && (
        <div className="fl-dict-card fl-lookup-match">
          {topHit && (
            <>
              <strong>变位反查</strong>
              <p><b lang="fr">{query || topHit.surface} → {topHit.modelId}</b>{' · '}{matchLabel(topHit, model)}
                {!topHit.accentOk && ' · 忽略重音'}</p>
              {hits.length > 1 && <details>
                <summary>其他匹配的时态或人称</summary>
                <ul>{hits.slice(1).map((hit, index) => (
                  <li key={index}><span lang="fr">{hit.surface}</span> · {matchLabel(hit, model)}</li>
                ))}</ul>
              </details>}
              {alternatives.length > 0 && <div className="fl-dict-actions fl-dict-spaced">
                <span>一形多词</span>
                {alternatives.map(candidate => <button key={candidate.key} className="fl-dict-button" lang="fr"
                  type="button" onClick={() => onOpen(query, candidate)}>{candidate.fr}</button>)}
              </div>}
              {model && <button type="button" className="fl-dict-button primary fl-dict-spaced"
                onClick={locateConjugation}>在变位表中定位 <ArrowRight size={14} /></button>}
            </>
          )}
          {phraseHit && <p>词组变位还原 · <b lang="fr">{query || phraseHit.surface} → {entry.fr}</b></p>}
          {lemmas.map((lemma, index) => <p key={index}>词形还原 · {lemma.note}</p>)}
        </div>
      )}
      <div className="fl-dict-card fl-dict-headword">
        <h3 lang="fr" className="fl-dict-serif">{entry.fr}</h3>
        <div className="fl-dict-actions">
          {entry.pos && <span className="fl-dict-tag green">{entry.pos}</span>}
          {ipa && <span className="fl-dict-ipa">{ipa}</span>}
          <button type="button" className="fl-dict-button" onClick={() => speak(entry.fr)}><Volume2 size={15} /> 标准</button>
          <button type="button" className="fl-dict-button" onClick={() => speak(entry.fr, 'slow')}>慢速</button>
          <button type="button" className="fl-dict-button" onClick={() => speak(entry.fr, 'repeat')}>跟读×2</button>
        </div>
        <div className="fl-dict-actions fl-dict-spaced">
          {(sources.length ? sources : [sourceLabel(entry)]).map(source => <span className="fl-dict-tag" key={source}>{source}</span>)}
        </div>
        <div className="fl-dict-actions fl-dict-entry-tools">
          <BookmarkControls entry={entry} saved={saved} folders={folders} onSave={onSave} />
          {mistake && <button type="button" className="fl-dict-button" aria-pressed={mistake.marked}
            title={mistake.bookName} onClick={() => onToggleMistake(mistake)}>
            <NotebookPen size={15} /> {mistake.marked ? '移出错题本' : '加入错题本'}
          </button>}
          <button type="button" className="fl-dict-button" aria-label="复制词条"
            onClick={() => onCopy(entry, edition !== 'zh' || entry.sourceOrigin === 'online-live' ? online : null)}><Copy size={15} /></button>
        </div>
      </div>
      <div ref={details} className="fl-dict-card fl-dict-details">
        <div role="tablist" aria-label="词条详情" className="fl-dict-detail-tabs">
          {tabs.map(([value, label]) => <button key={value} type="button" role="tab" id={id + '-' + value}
            aria-selected={value === tab} aria-controls={id + '-panel'} onClick={() => setTab(value)}>{label}</button>)}
        </div>
        <div id={id + '-panel'} role="tabpanel" aria-labelledby={id + '-' + tab}>
          {tab === 'meaning' && (
            <>
              <EntryDefinitions entry={entry} online={online} term={onlineTerm} edition={edition} ambiguous={ambiguous}
                onSourceChange={onSourceChange} onlineEnabled={onlineEnabled} pending={pending} onlineError={onlineError}
                onOnline={onOnline} onPeek={onPeek} onOpen={onOpen} />
              {entry.sources.length > 0 && (
                <section><h4>教材出处与助记</h4><SourceCards sources={entry.sources} /></section>
              )}
              {related.length > 0 && (
                <section>
                  <h4>教材关联词组</h4>
                  <div className="fl-dict-related">
                    {related.map(candidate => <button type="button" className="fl-dict-row" key={candidate.key}
                      onClick={() => onOpen(candidate.fr, candidate)}>
                      <strong lang="fr">{candidate.fr}</strong><small>{candidate.zhList[0]}</small>
                    </button>)}
                  </div>
                </section>
              )}
              {examples.length > 0 && !(edition === 'zh' && entry.senseGroups?.length) && (
                <section>
                  <div className="fl-dict-toolbar"><h4>例句速览</h4>
                    <button type="button" className="fl-dict-button" onClick={() => setTab('examples')}>全部 {examples.length} 条</button>
                  </div>
                  <ExampleLines examples={examples.slice(0, 2)} onLookup={onPeek} speak={speak} highlights={highlights} />
                </section>
              )}
            </>
          )}
          {tab === 'conj' && model && <ConjugationView model={model} hits={hits} speak={speak} onLookup={onOpen} />}
          {tab === 'examples' && <>
            {examples.length > 0 && <ExampleLines examples={examples} onLookup={onPeek} speak={speak} highlights={highlights} />}
            {!reference && <p className="fl-lookup-muted" role="status">
              {referenceError ? '双语例句库暂时无法载入。' : '正在加载双语例句…'}
            </p>}
            {reference && !examples.length && <p className="fl-lookup-muted">本地暂未收录该词的双语例句。</p>}
          </>}
        </div>
      </div>
    </section>
  );
}

export function DictionaryDiscovery({dictionary, preferences, saved, onOpen, onRecall, onPeek, onFlash, speak, reference, referenceError}) {
  const [offset, setOffset] = useState(0);
  const now = new Date();
  const index = now.getFullYear() * 372 + now.getMonth() * 31 + now.getDate();
  const words = useMemo(() => {
    const available = dictionary.entries.filter(entry => entry.fr.length <= 36 && entry.zhList.length);
    const textbook = available.filter(entry => entry.sources.some(source => source.mnem));
    return textbook.length ? textbook : available;
  }, [dictionary]);
  const entry = words[(index + offset) % words.length] || dictionary.entries[0];
  const daily = dailySentence(index + offset, reference?.examples);
  const source = entry?.sources.find(item => item.mnem);
  const remaining = saved.filter(item => !item.mastered).length;
  return (
    <div className="fl-dict-discovery">
      {entry && <section className="fl-dict-card">
        <div className="fl-dict-toolbar">
          <h2>今日一词</h2>
          <button type="button" className="fl-dict-button" onClick={() => setOffset(value => value + 1)}>
            <RotateCw size={14} /> 换一词
          </button>
        </div>
        <div className="fl-dict-actions">
          <h3 lang="fr" className="fl-dict-serif">{entry.fr}</h3>
          {entry.ipa && <span className="fl-dict-ipa">{entry.ipa}</span>}
        </div>
        <p>{entry.zhList[0]}</p>
        {source?.mnem && <p className="fl-dict-mnemonic">{source.mnem.split('\n')[0]}</p>}
        <div className="fl-dict-actions">
          <button type="button" className="fl-dict-button" onClick={() => speak(entry.fr)}><Volume2 size={15} /> 朗读</button>
          <button type="button" className="fl-dict-button primary" onClick={() => onOpen(entry.fr, entry)}>查看完整词条 <ArrowRight size={15} /></button>
        </div>
      </section>}
      <section className="fl-dict-card">
        <div className="fl-dict-toolbar"><h2>每日双语例句</h2></div>
        {daily ? <ExampleLines examples={[daily]} onLookup={onPeek} speak={speak} /> :
          <p className="fl-lookup-muted" role="status">{referenceError ? '每日例句暂时无法载入。' : '正在加载每日例句…'}</p>}
      </section>
      <section className="fl-dict-card">
        <h2>高频动词速查</h2>
        <div className="fl-dict-actions fl-dict-spaced">
          {quickVerbs.map(word => <button className="fl-dict-button" type="button" lang="fr" key={word}
            onClick={() => onOpen(word, undefined, 'conj')}>{word}</button>)}
        </div>
      </section>
      <section className="fl-dict-card">
        <div className="fl-dict-toolbar"><h2>生词本复习</h2><span className="fl-dict-tag">{remaining} 词待巩固</span></div>
        <div className="fl-dict-actions fl-dict-spaced">
          <button className="fl-dict-button primary" type="button" onClick={onFlash}>闪卡速测</button>
          {preferences.history.slice(0, 3).map(item => <button className="fl-dict-button" type="button" lang="fr"
            key={item.key + ':' + item.query} onClick={() => onRecall(item)}>{item.fr}</button>)}
        </div>
      </section>
    </div>
  );
}
