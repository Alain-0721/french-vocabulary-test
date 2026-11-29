import React, {useId, useMemo, useRef, useState} from 'react';
import {ArrowRight, Search, Volume2} from 'lucide-react';
import bank from '../grammar-preview/conjugation-bank.json' with {type: 'json'};
import {ChoiceMenu} from '../choice-menu.jsx';
import {conjugationPrefix, formatConjugation, TENSE_LABELS} from './conjugation.js';
import {accentKey, canonical} from './search-text.js';
import {quickVerbs} from './dictionary-content.js';

const tenseGroups = [
  ['直陈式', 'Indicatif', ['present', 'compound-past', 'imperfect', 'pluperfect', 'future', 'future-perfect', 'simple-past']],
  ['条件式', 'Conditionnel', ['conditional', 'conditional-past']],
  ['虚拟式', 'Subjonctif', ['subjunctive', 'subjunctive-past']],
  ['命令式', 'Impératif', ['imperative']],
  ['常用时态结构', '', ['near-future', 'recent-past', 'ongoing']],
];

function subjectLabel(model, person) {
  return model?.fam === 'impersonal' && person === 2 ? 'il' : bank.persons[person];
}

export function matchLabel(hit, model) {
  if (hit.kind === 'participle') return '过去分词';
  return [TENSE_LABELS[hit.tense], subjectLabel(model, hit.personIdx)].filter(Boolean).join(' · ');
}

function ConjugationRows({model, tense, hits, speak}) {
  const forms = model.f[tense];
  const matched = new Set(hits.filter(hit => hit.tense === tense).map(hit => hit.personIdx));
  return (
    <ul className="fl-dict-conj-rows">
      {forms.map((form, person) => {
        if (!form) return null;
        const variants = form.split(/\s+\/\s+/);
        const subject = subjectLabel(model, person);
        return (
          <li key={person} data-person={person} className={matched.has(person) ? 'matched' : undefined}>
            <span lang="fr">
              {variants.map((part, index) => {
                const prefix = conjugationPrefix(subject, part, tense);
                return (
                  <React.Fragment key={index}>
                    {index > 0 && ' / '}
                    {prefix && <span className="fl-dict-conj-subject">{prefix}</span>}
                    <strong className="fl-dict-conj-form">{part}</strong>
                  </React.Fragment>
                );
              })}
            </span>
            <button type="button" className="fl-lookup-icon" aria-label={`朗读${TENSE_LABELS[tense]} · ${subject}`}
              onClick={() => speak(formatConjugation(subject.split(' / ')[0], variants[0], tense))}>
              <Volume2 size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ConjugationView({model, hits, speak, onLookup}) {
  const participleMatch = hits.some(hit => hit.kind === 'participle');
  const headingIds = useId();
  const headings = useRef([]);
  const groups = tenseGroups.map(([group, french, ids]) => ({
    group, french, tenses: ids.filter(id => model.f[id]?.some(Boolean)),
  })).filter(({tenses}) => tenses.length);
  return (
    <section className="fl-dict-conjugation" aria-label="动词变位">
      <div className="fl-dict-actions fl-dict-conj-meta">
        {model.aux && <span className="fl-dict-tag">助动词 <b lang="fr">{model.aux}</b></span>}
        {model.pp && <span className={'fl-dict-tag fl-dict-conj-participle' + (participleMatch ? ' matched' : '')}>
          过去分词 <b lang="fr">{model.pp}</b>
        </span>}
        {model.fs && <span className="fl-dict-tag">将来词干 <b lang="fr">{model.fs}-</b></span>}
      </div>
      {groups.length > 1 && <nav className="fl-dict-actions fl-dict-conj-jump" aria-label="变位语式跳转">
        {groups.map(({group}, index) => (
          <button key={group} type="button" className="fl-dict-button" aria-controls={headingIds + '-' + index}
            onClick={() => headings.current[index]?.scrollIntoView?.({block: 'start', behavior: 'instant'})}>{group}</button>
        ))}
      </nav>}
      {groups.map(({group, french, tenses}, index) => (
        <section className="fl-dict-tense-group" key={group}>
          <h4 id={headingIds + '-' + index} ref={node => { headings.current[index] = node; }}>
            {group}{french && <small lang="fr">{french}</small>}
          </h4>
          <div className="fl-dict-tense-grid">
            {tenses.map(tense => (
              <div key={tense} className="fl-dict-tense-card" data-tense={tense}>
                <h5>{tense === 'imperative' ? '现在时' : TENSE_LABELS[tense]}</h5>
                <ConjugationRows model={model} tense={tense} hits={hits} speak={speak} />
              </div>
            ))}
          </div>
        </section>
      ))}
      {model.note && <p className="fl-lookup-muted">{model.note}</p>}
      {model.fw?.some(word => accentKey(word) !== accentKey(model.id)) && (
        <div className="fl-dict-actions">
          <b>同族动词</b>
          {[...new Set(model.fw)].filter(word => accentKey(word) !== accentKey(model.id)).map(word => (
            <button key={word} type="button" className="fl-dict-button" lang="fr" onClick={() => onLookup(word)}>{word}</button>
          ))}
        </div>
      )}
    </section>
  );
}

const categories = [
  ['all', '全部'], ['irregular', '不规则'], ['regular', '规则动词'], ['spelling', '拼写变化'], ['defective', '缺损与特殊'],
];

function categoryOf(model) {
  if (model.fam === 'impersonal') return 'defective';
  if (model.fam === 'spelling') return 'spelling';
  if (model.generated || model.fam?.startsWith('regular')) return 'regular';
  return 'irregular';
}

export function VerbLab({dictionary, speak, onLookup}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [picked, setPicked] = useState('verb:prendre');
  const [limit, setLimit] = useState(36);
  const search = useMemo(() => dictionary.search(query, 150), [dictionary, query]);
  const models = useMemo(() => {
    const main = new Set(bank.models.map(model => 'verb:' + accentKey(model.id)));
    const entries = dictionary.entries.filter(entry => entry.conjModelId);
    return [
      ...[...main].map(key => dictionary.getEntryByKey(key)).filter(Boolean),
      ...entries.filter(entry => !main.has(entry.key)),
    ].map(entry => ({entry, model: dictionary.resolveConjModel(entry)})).filter(item => item.model);
  }, [dictionary]);
  const q = canonical(query);
  const scores = new Map(search.items.map(item => [item.entry.key, item.score]));
  const filtered = models.filter(({entry, model}) =>
    (kind === 'all' || kind === categoryOf(model)) && (!q || scores.has(entry.key) ||
      canonical(model.fam).includes(q) || model.fw?.some(word => canonical(word).includes(q))),
  ).sort((a, b) => (scores.get(b.entry.key) || 0) - (scores.get(a.entry.key) || 0));
  const selected = filtered.find(({entry}) => entry.key === picked) || filtered[0];
  const hits = search.reverseHits.filter(hit => hit.entryKey === selected?.entry.key);
  const reference = kind === 'all' || kind === 'defective'
    ? bank.defective.filter(([word, forms, note]) => !q || canonical([word, forms, note].join(' ')).includes(q))
    : [];
  return (
    <>
      <section className="fl-dict-card">
        <div className="fl-dict-toolbar"><h2>动词变位专查</h2><span className="fl-dict-tag">{models.length} 个模型</span></div>
        <label className="fl-lookup-search">
          <Search size={17} />
          <input aria-label="搜索变位模型" placeholder="动词原形、变位、同族词或中文" value={query}
            onChange={event => { setQuery(event.target.value); setPicked(null); setLimit(36); }} />
        </label>
        <div className="fl-dict-actions fl-dict-spaced" aria-label="变位类型">
          {categories.map(([id, label]) => <button key={id} type="button" className="fl-dict-button"
            aria-pressed={kind === id} onClick={() => { setKind(id); setLimit(36); }}>{label}</button>)}
        </div>
        {kind === 'all' && !query && <div className="fl-dict-actions fl-dict-spaced">
          {quickVerbs.map(word => (
            <button key={word} type="button" className="fl-dict-button" lang="fr"
              onClick={() => setPicked('verb:' + accentKey(word))}>{word}</button>
          ))}
        </div>}
      </section>
      {selected ? (
        <div className="fl-dict-split fl-dict-verb-split">
          <section className="fl-dict-card fl-dict-verb-rail" aria-label="变位模型列表">
            <div className="fl-dict-field fl-dict-verb-select">
              <span>变位模型（{filtered.length}）</span>
              <ChoiceMenu presentation="dropdown" popupClassName="fl-dict-choice-popup" label="选择变位模型" value={selected.entry.key}
                searchable={filtered.length > 8} searchPlaceholder="搜索动词或中文释义…" onChange={setPicked}
                options={filtered.map(({entry}) => ({value: entry.key, label: entry.fr, description: entry.zhList[0], lang: 'fr'}))} />
            </div>
            <div className="fl-dict-verb-buttons">
              <p className="fl-lookup-muted">命中 {filtered.length} 个模型</p>
              {filtered.slice(0, limit).map(({entry}) => (
                <button type="button" className="fl-dict-row" key={entry.key} aria-pressed={entry.key === selected.entry.key}
                  onClick={() => setPicked(entry.key)}>
                  <strong lang="fr">{entry.fr}</strong><small>{entry.zhList[0]}</small>
                </button>
              ))}
              {filtered.length > limit && <button type="button" className="fl-dict-button fl-dict-spaced"
                onClick={() => setLimit(value => value + 36)}>加载更多</button>}
            </div>
          </section>
          <section className="fl-dict-card">
            <div className="fl-dict-toolbar">
              <h3 lang="fr" className="fl-dict-serif">{selected.model.id}</h3>
              <button type="button" className="fl-dict-button" onClick={() => onLookup(selected.entry.fr, selected.entry)}>
                查看词条 <ArrowRight size={15} />
              </button>
            </div>
            <p className="fl-lookup-muted">{[selected.entry.ipa, selected.entry.zhList[0]].filter(Boolean).join(' · ')}</p>
            <ConjugationView model={selected.model} hits={hits} speak={speak} onLookup={onLookup} />
          </section>
        </div>
      ) : <p className="fl-dict-card">未找到匹配的变位模型。</p>}
      {reference.length > 0 && (
        <section className="fl-dict-card">
          <details open={kind === 'defective' || undefined}>
            <summary>缺损、罕用与古旧动词参考（{reference.length}）</summary>
            {reference.map(([name, forms, note]) => (
              <div className="fl-lookup-source" key={name}>
                <strong lang="fr">{name}</strong><p lang="fr">{forms}</p><p className="fl-lookup-muted">{note}</p>
              </div>
            ))}
          </details>
        </section>
      )}
    </>
  );
}
