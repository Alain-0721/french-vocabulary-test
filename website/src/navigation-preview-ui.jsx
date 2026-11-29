import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  CalendarDays,
  Library,
  ChartNoAxesCombined,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  Info,
  Download,
  Upload,
  Cloud,
  Sun,
  Moon,
  Monitor,
  RotateCcw,
  Search,
  Plus,
  NotebookPen,
  CheckCircle2,
} from 'lucide-react';
import {ChoiceMenu} from './choice-menu.jsx';
import * as Study from './preview-study.js';
import {day, eligible, reviewGroups} from './preview-review.js';
import {KeyboardStudyBar, Settings, Records, WordRow} from './study-preview-ui.jsx';
import {AppDownload as PwaInstall, AppDownloadShortcut} from './app-download.jsx';
import {NativeUpdateBanner, NativeUpdateSettings} from './native-update-ui.jsx';
import './data/preload-b1-mnemonics.js';
import {mnemonicForLoaded, useBookMnemonics} from './data/mnemonics-runtime.js';
import {filterTextbookWords} from './dictionary/search-text.js';
import {LookupButton} from './dictionary/lookup-space.jsx';
import {getBookIndex} from './data/book-index.js';
import {Mnemonic} from './mnemonic-ui.jsx';
import {WordTestPanel} from './word-test-ui.jsx';
import {GrowthJourney, WordTestRecords} from './learning-growth-ui.jsx';
import {useFollowQuizWords} from './quiz-scroll.js';
import {useStudyKeyboard} from './useStudyKeyboard.js';

export const PRODUCTION =
  import.meta.env?.VITE_SITE_URL?.replace(/\/$/, '') || 'https://franlumi.pages.dev';

const short = p => p?.replace(/^U(\d+)P(\d+)$/, 'U$1 · P$2') || '';

const savedLibraryFilters = new Map();

export function Home({books = [], book, state, secondary, go, titleFor, production = false}) {
  const a = state && Study.active(state);
  const passed = state ? Study.masteredCount(state) : 0;
  const total = state?.order.length || book.partOrder?.length || 0;
  const stats = Object.values(state?.stats || {});
  const ratings = stats.reduce((n, c) => n + c.good + c.bad, 0);
  const first = book.bank?.[0] || book.firstWord;
  const readyBooks = books.filter(b => b.bank || b.status === 'ready' || b.status === 'demo');

  return (
    <div className="np-home">
      <NativeUpdateBanner />
      <AppDownloadShortcut />
      <section className="np-hero">
        <div>
          <span className="dp-eyebrow">
            {book.name.toUpperCase()} · {book.edition}
          </span>
          <h1>
            Bonjour,
            <br />
            <em>à votre rythme.</em>
          </h1>
          <p>从一个词开始，慢慢读懂一个世界。</p>
          <div className="vi-actions">
            <button className="dp-button primary" onClick={() => go('study')}>
              继续课本过关
              <ArrowRight size={16} />
            </button>
            <button className="dp-text-button" onClick={() => go('library')}>
              浏览完整词库
              <ArrowUpRight size={15} />
            </button>
          </div>
        </div>
        <div className="np-hero-art" aria-hidden="true">
          <span>UN MOT À LA FOIS</span>
          <div className="np-art-back">
            <small>LE FRANÇAIS</small>
            <strong>
              une nouvelle
              <br />
              perspective.
            </strong>
            <span>
              {book.name} · {book.level}
            </span>
          </div>
          <div className="np-art-front">
            <small>LES MOTS DU QUOTIDIEN</small>
            <strong lang="fr">{first?.fr || 'ensemble'}</strong>
            <i>{first?.ipa || '/ɑ̃sɑ̃bl/'}</i>
            <span>{first?.zh || '一起，共同'}</span>
          </div>
        </div>
      </section>

      <div className="np-section-heading">
        <h2>今天，学一点法语</h2>
        <button className="dp-text-button" onClick={() => go('books')}>
          <Library size={15} />
          我的课本
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="np-modes np-modes-three">
        <button onClick={() => go('study')}>
          <span className="np-mode-icon">
            <BookOpen size={24} />
          </span>
          <small>APPRENDRE · 主进度</small>
          <h2>课本过关</h2>
          <p>按主题翻词自测，任选 Part，已过关也可重测。</p>
          <div>
            <span>{a ? `${short(a.part)} · ${a.ids.length} 词` : book.name}</span>
            <ArrowRight size={19} />
          </div>
        </button>
        <button onClick={() => go('daily')}>
          <span className="np-mode-icon">
            <CalendarDays size={24} />
          </span>
          <small>RÉVISER · 副进度</small>
          <h2>每日检测</h2>
          <p>只从本书已过关的主题抽题，不推进课本进度。</p>
          <div>
            <span>{passed >= 4 ? '5 组 · 各 10 词，按主题词数生成' : '过关 4 个 Part 后开启'}</span>
            <ArrowRight size={19} />
          </div>
        </button>
        <button onClick={() => go('mistakes')}>
          <span className="np-mode-icon">
            <NotebookPen size={24} />
          </span>
          <small>CHOISIR · 副进度</small>
          <h2>易错复习</h2>
          <p>把想重点复习的词加入错题本，按 Part 集中再测。</p>
          <div>
            <span>
              {secondary?.manualMistakes?.length
                ? `${secondary.manualMistakes.length} 词已加入`
                : '从课本过关或每日检测加入'}
            </span>
            <ArrowRight size={19} />
          </div>
        </button>
      </div>

      <section className="np-progress">
        <span className="np-level">{book.level}</span>
        <div>
          <div>
            <strong>我的课本进度</strong>
            <span>
              {passed}
              <small> / {total} Part</small>
            </span>
          </div>
          <div className="dp-track">
            <span style={{width: total ? (passed / total) * 100 + '%' : '0%'}} />
          </div>
          <p>
            {a
              ? `${short(a.part)} · ${titleFor(book, a.part)?.zh || titleFor(book, a.part)?.fr}`
              : '导入词库后开始学习'}
            {state?.completed ? ' · 全书已过关，可继续重测巩固' : ''}
          </p>
        </div>
        <button className="dp-text-button" onClick={() => go('records')}>
          查看记录
          <ChevronRight size={15} />
        </button>
      </section>

      <div className="np-activity">
        <span>
          <strong>{stats.length}</strong>
          <small>已自评词汇</small>
        </span>
        <span>
          <strong>{ratings}</strong>
          <small>累计判定</small>
        </span>
      </div>

      <button className="np-books-entry" aria-label="打开我的课本" onClick={() => go('books')}>
        <span className="np-books-entry-copy">
          <span className="dp-eyebrow">
            <Library size={15} />
            MA BIBLIOTHÈQUE
          </span>
          <strong>我的课本</strong>
          <span>
            选择课本，继续你的词汇旅程。
            <br />
            添加自己的课本，让每一本都有独立进度。
          </span>
          <span className="np-books-entry-meta">
            <span>{books.length} 本课本</span>
            <i />
            <span>{readyBooks.length} 本可检测</span>
            <span className="np-books-entry-action">
              进入我的课本
              <ArrowRight size={16} />
            </span>
          </span>
        </span>
        <span className="np-books-entry-art" aria-hidden="true">
          {readyBooks.slice(0, 3).map((b, i) => (
            <span key={b.id} className={`np-mini-cover cover-${i}`}>
              <span>{b.series || b.name}</span>
              <strong>{b.level}</strong>
              <small>VOCABULAIRE</small>
            </span>
          ))}
        </span>
        <ArrowUpRight className="np-books-entry-arrow" size={23} />
      </button>

      <PwaInstall id="home-app-download" />

      <section className="np-tutorial-entry">
        <Info size={23} />
        <div>
          <h2>第一次使用 FranLumi？</h2>
          <p>了解检测、重测与统计，或把自己的课本 PDF 整理成词库。</p>
        </div>
        <div>
          <button className="dp-button" onClick={() => go('about')}>
            网站介绍与使用教程
            <ArrowRight size={14} />
          </button>
          <button className="dp-text-button" onClick={() => go('guide')}>
            词库生成与导入教程
            <ArrowUpRight size={14} />
          </button>
        </div>
      </section>
      <footer className="dp-footer">
        <span>Petit à petit, on va loin.</span>
        <span>一点一点，走得更远。</span>
      </footer>
    </div>
  );
}

export function SettingsAndBackup({
  book,
  settings,
  onChange,
  theme,
  onTheme,
  onFullBackup,
  onMainBackup,
  onImport,
  go,
  production = false,
  learning,
  onAccount,
  onGuest,
}) {
  const wordCount = book.bank?.length ?? book.wordCount ?? 0;
  return (
    <div className="np-settings">
      <NativeUpdateSettings />
      {production && <PwaInstall />}
      <section className="vi-panel">
        <h2>
          <Cloud size={20} />
          账号与保存
        </h2>
        {production ? (
          <>
            <div className="np-setting-row">
              <div>
                <strong>{learning.user?.name || learning.offlineAccount?.name || '游客模式'}</strong>
                <p>
                  {learning.user
                    ? learning.user.email
                    : learning.offlineAccount
                      ? '正在使用原账号的本机记录；联网验证登录后再同步。'
                      : '学习记录保存在当前浏览器，登录后可同步到其他设备。'}
                </p>
              </div>
              <button className="dp-button" onClick={onAccount}>
                {learning.user ? '账号设置' : learning.offlineAccount ? '联网登录' : '登录 / 注册'}
              </button>
            </div>
            <p role="status">
              {
                {
                  loading: '正在恢复记录',
                  local: '已保存到本机',
                  memory: '浏览器保存受限，请及时导出备份',
                  pending: '等待同步',
                  saving: '正在同步',
                  cloud: '已同步到云端',
                  offline: '云端暂不可用，记录保存在本机',
                  'offline-account': '本机账号记录，联网后验证登录并同步',
                  conflict: '另一台设备已更新，请先导出本机备份，再读取云端',
                }[learning.sync]
              }
            </p>
            {learning.user && (
              <div className="vi-actions">
                <button className="dp-button" onClick={learning.saveCloud}>
                  重试同步
                </button>
                <button
                  className="dp-button"
                  onClick={async () => {
                    if (!confirm('读取云端记录将替换当前本机记录。建议先导出完整备份，是否继续？')) return;
                    try {
                      await learning.pull();
                    } catch (e) {
                      learning.setMessage(e.message);
                    }
                  }}
                >
                  读取云端记录
                </button>
                <button className="dp-button" onClick={onGuest}>
                  导入本机游客进度
                </button>
              </div>
            )}
            <p className="vi-muted">
              游客和各账号分别保存。同步冲突时请先备份；更换网址后，旧网址的游客记录需要通过备份迁移。
            </p>
          </>
        ) : (
          <>
            <div className="np-setting-row">
              <div>
                <strong>本地预览模式</strong>
                <p>当前检测进度暂存在本次页面中，刷新前可导出备份。正式站保留游客本机保存、登录及云端同步。</p>
              </div>
              <a className="dp-button" href={PRODUCTION + '/#/settings'} target="_blank" rel="noreferrer">
                正式站账号与同步
                <ArrowUpRight size={15} />
              </a>
            </div>
            <p className="vi-muted">预览导入与设置只在本地生效。</p>
          </>
        )}
      </section>

      <section className="vi-panel">
        <h2>
          <Download size={20} />
          进度备份与迁移
        </h2>
        <p>
          完整备份包含课本、检测轮次、累计对错、语法和练习进度，以及显示设置。也可导入原 Édito B1 网站备份或插件主进度，继续课本检测。
        </p>
        <div className="vi-actions">
          <button className="dp-button primary" onClick={onFullBackup}>
            <Download size={16} />
            完整备份
          </button>
          <button className="dp-button" onClick={onMainBackup} disabled={!book.bank && !book.partOrder?.length}>
            导出本书主进度
          </button>
          <button className="dp-button" onClick={onImport}>
            <Upload size={16} />
            导入进度
          </button>
        </div>
        <p className="vi-muted">
          {production
            ? '备份包含各本课本的进度和词库；原网站完整备份可迁移 Édito B1 主进度和每日检测。恢复前检查并显示导入范围。'
            : '备份可迁移本次预览记录；原网站文件只迁移 Édito B1 主进度。恢复前会先检查并显示导入范围。'}
        </p>
      </section>

      <section className="vi-panel">
        <h2>
          <Sun size={20} />
          界面外观
        </h2>
        <div className="np-theme-options">
          {[
            ['light', '浅色', Sun],
            ['dark', '深色', Moon],
            ['system', '跟随系统', Monitor],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              className={`dp-button ${theme === id ? 'selected' : ''}`}
              aria-pressed={theme === id}
              onClick={() => onTheme(id)}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
      </section>

      <Settings production={production} settings={settings} onChange={onChange} />

      <section className="vi-panel">
        <h2>
          <Info size={20} />
          网站介绍与使用教程
        </h2>
        <p>从选择课本、翻词自评，到重测统计、每日复习与备份迁移。</p>
        <div className="vi-actions">
          <button className="dp-button" onClick={() => go('about')}>
            网站介绍与使用教程
            <ArrowRight size={15} />
          </button>
          <button className="dp-button" onClick={() => go('guide')}>
            词库生成与导入教程
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      <section className="vi-panel">
        <h2>
          <BookOpen size={20} />
          关于词库
        </h2>
        <p>
          {book.name} · {book.edition} · {wordCount} 条词汇。保留原书主题、教材页码与音标校核状态；中文释义和音标供学习辅助。
        </p>
        <div className="vi-actions">
          <button className="dp-text-button" onClick={() => go('books')}>
            管理我的课本
            <ArrowRight size={15} />
          </button>
          <a
            className="dp-text-button"
            href="https://github.com/Alain-0721/french-vocabulary-test"
            target="_blank"
            rel="noreferrer"
          >
            GitHub 开源代码
            <ArrowUpRight size={15} />
          </a>
        </div>
      </section>
    </div>
  );
}

export function LibraryStatistics({
  book,
  state,
  view,
  go,
  titleFor,
  themeFor,
  secondary,
  production = false,
}) {
  useBookMnemonics(book.id);
  const remembered = savedLibraryFilters.get(book.id);
  const [query, setQuery] = useState(remembered?.query || '');
  const [part, setPart] = useState(remembered?.part || 'all');
  const [theme, setTheme] = useState(remembered?.theme || 'all');
  const [limit, setLimit] = useState(remembered?.limit || 40);

  useEffect(() => {
    savedLibraryFilters.set(book.id, {query, part, theme, limit});
  }, [book.id, query, part, theme, limit]);

  const bookIndex = getBookIndex(book);
  const themes = useMemo(
    () => (part === 'all' ? bookIndex.allThemes : bookIndex.partByKey.get(part)?.themes || []),
    [bookIndex, part],
  );
  const partOptions = useMemo(
    () =>
      bookIndex.parts.map(p => ({
        value: p.key,
        label: short(p.key) + ' · ' + (titleFor(book, p.key)?.zh || titleFor(book, p.key)?.fr || ''),
        description: titleFor(book, p.key)?.fr,
      })),
    [bookIndex.parts, book, titleFor],
  );

  const partIndex = partOptions.findIndex(p => p.value === part);
  const themeIndex = themes.indexOf(theme);

  function selectPart(value) {
    setPart(value);
    setTheme('all');
    setLimit(40);
  }
  function movePart(delta) {
    const next = partOptions[partIndex + delta];
    if (next) selectPart(next.value);
  }
  function moveTheme(delta) {
    const next = themes[themeIndex + delta];
    if (next) {
      setTheme(next);
      setLimit(40);
    }
  }

  const found = useMemo(() => {
    const source = part === 'all' ? book.bank || [] : bookIndex.partByKey.get(part)?.entries || [];
    return filterTextbookWords(source, query).filter(e => theme === 'all' || e.group === theme);
  }, [book.bank, bookIndex, part, theme, query]);

  const themeOptions = useMemo(() => {
    const groups =
      part === 'all'
        ? bookIndex.parts.flatMap(p => p.groups)
        : bookIndex.partByKey.get(part)?.groups || [];
    const seen = new Set();
    const list = [];
    for (const g of groups) {
      if (seen.has(g.label)) continue;
      seen.add(g.label);
      list.push({
        value: g.label,
        label: g.label,
        description: themeFor(book, g.firstEntry),
      });
    }
    return [{value: 'all', label: '全部主题'}, ...list];
  }, [bookIndex, part, book, themeFor]);

  return (
    <>
      <div className="np-library-tabs" role="tablist" aria-label="学习记录">
        <button role="tab" aria-selected={!['records', 'growth'].includes(view)} onClick={() => go('library')}>
          <Library size={16} />
          完整词库
        </button>
        <button role="tab" aria-selected={view === 'records'} onClick={() => go('records')}>
          <ChartNoAxesCombined size={16} />
          检测记录
        </button>
        <button role="tab" aria-selected={view === 'growth'} onClick={() => go('growth')}>
          成长之路
        </button>
      </div>
      {view === 'growth' ? (
        <GrowthJourney key={book.id} book={book} secondary={secondary} main={state} go={go} />
      ) : view === 'records' ? (
        <>
          <Records production={production} book={book} state={state} titleFor={titleFor} />
          <ReviewRecords book={book} secondary={secondary} />
          <WordTestRecords secondary={secondary} />
        </>
      ) : (
        <>
          <div className="np-library-controls">
            <label className="dp-search">
              <Search size={17} />
              <input
                aria-label="搜索法语或中文"
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setLimit(40);
                }}
                placeholder="搜索法语或中文…"
              />
            </label>
            <ChoiceMenu
              label="筛选 Part"
              searchable={false}
              value={part}
              onChange={selectPart}
              options={[{value: 'all', label: `全部 ${state.order.length} 个 Part`}, ...partOptions]}
            />
            <ChoiceMenu
              label="筛选主题"
              focusSearchOnOpen={false}
              value={theme}
              onChange={v => {
                setTheme(v);
                setLimit(40);
              }}
              options={themeOptions}
            />
          </div>
          <div className="np-library-summary">
            <span>
              找到 <b>{found.length}</b> 条词汇
            </span>
            <span>点击单词查看助记与词条详情</span>
          </div>
          <div className="np-dictionary">
            {found.slice(0, limit).map(e => {
              const mnem = mnemonicForLoaded(book, e);
              return (
                <details key={`${book.id}:${e.id}`}>
                  <summary>
                    <div>
                      <strong lang="fr">{e.fr}</strong>
                      <span>{e.ipa || '未提供音标'}</span>
                    </div>
                    <div>
                      <span>{e.zh}</span>
                      <small>
                        {short(Study.key(e))} · p.{e.book_page || '未标注'}
                      </small>
                    </div>
                    <ChevronRight size={16} />
                  </summary>
                  <div className="np-dictionary-details">
                    <LookupButton word={e.fr} />
                    {mnem && <Mnemonic text={mnem} />}
                    <p>
                      <b>主题</b>
                      {e.group} · {themeFor(book, e)}
                    </p>
                    <p>
                      <b>词条 ID</b>
                      {e.id}
                    </p>
                    <p>
                      <b>音标状态</b>
                      {e.ipa_status === 'manually_reviewed'
                        ? '来源标记为已校对'
                        : e.ipa_status
                          ? '待校核 · ' + e.ipa_status
                          : '未提供校核状态'}
                    </p>
                    <p>
                      <b>原书来源</b>
                      {e.original || e.lemma_in_book || e.fr}
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
          {!found.length && (
            <section className="dp-empty compact">
              <Search size={24} />
              <h2>没有找到匹配词条</h2>
              <p>尝试其他关键词，或调整 Part 与主题。</p>
            </section>
          )}
          {found.length > limit && (
            <div className="np-load-more">
              <button className="dp-button" onClick={() => setLimit(n => n + 40)}>
                加载更多
                <Plus size={15} />
              </button>
              <span>
                已显示 {Math.min(limit, found.length)} / {found.length}
              </span>
            </div>
          )}
          {(part !== 'all' || theme !== 'all') && (
            <nav className="np-library-pager" aria-label="词库章节切换">
              {part !== 'all' && (
                <section>
                  <small>
                    {short(part)} · {partIndex + 1} / {partOptions.length}
                  </small>
                  <div>
                    <button className="dp-button" disabled={partIndex <= 0} onClick={() => movePart(-1)}>
                      <ChevronLeft size={16} />
                      上一个 Part
                    </button>
                    <button
                      className="dp-button"
                      disabled={partIndex >= partOptions.length - 1}
                      onClick={() => movePart(1)}
                    >
                      下一个 Part
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </section>
              )}
              {theme !== 'all' && (
                <section>
                  <small>
                    {theme} · {themeIndex + 1} / {themes.length}
                  </small>
                  <div>
                    <button className="dp-button" disabled={themeIndex <= 0} onClick={() => moveTheme(-1)}>
                      <ChevronLeft size={16} />
                      上一个主题
                    </button>
                    <button
                      className="dp-button"
                      disabled={themeIndex >= themes.length - 1}
                      onClick={() => moveTheme(1)}
                    >
                      下一个主题
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </section>
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}

export function ReviewQuiz({
  book,
  quiz,
  settings,
  changeSettings,
  act,
  themeFor,
  manualMistakes = [],
  onToggleManual,
  tests,
  onStartTest,
  onAnswerTest,
  onNextTest,
  mode = 'translation',
}) {
  useBookMnemonics(book.id);
  const groups = reviewGroups(quiz);
  const group = groups[quiz.group];
  const dictionary = getBookIndex(book).byId;
  const attemptId = quiz.launchId;
  const first = dictionary.get(group.ids[0]);
  const scopeKey = `${attemptId}:${quiz.group}:${quiz.shuffled ? 'random' : 'textbook'}:${mode}`;
  useFollowQuizWords(scopeKey);

  const manualSet = useMemo(() => new Set(manualMistakes), [manualMistakes]);
  const onFlipId = useCallback(id => act('toggle', id, null, attemptId), [act, attemptId]);
  const onVoteId = useCallback((id, kind) => act('vote', id, kind, attemptId), [act, attemptId]);
  const onPrevGroup = useCallback(() => {
    if (quiz.group > 0) act('group', quiz.group - 1, null, attemptId);
  }, [act, quiz.group, attemptId]);
  const onNextGroup = useCallback(() => {
    if (quiz.group < groups.length - 1) act('group', quiz.group + 1, null, attemptId);
  }, [act, quiz.group, groups.length, attemptId]);

  const [focusedIndex] = useStudyKeyboard({
    enabled: mode === 'translation',
    ids: group.ids,
    opened: quiz.opened,
    votes: quiz.votes,
    onFlip: onFlipId,
    onVote: onVoteId,
    onPrevGroup,
    onNextGroup,
    onToggleManual,
    scopeKey,
  });

  const done = Object.keys(quiz.votes).length;
  const good = Object.values(quiz.votes).filter(v => v === 'good').length;
  const bad = done - good;
  const testRequest = {
    source: 'daily',
    scope: short(group.part) + ' · 第 ' + (quiz.group + 1) + ' 组',
    ids: group.ids,
  };

  return (
    <section className={`dp-quiz study-quiz layout-${settings.layout}`}>
      <header className="quiz-heading">
        <div>
          <div className="quiz-meta">
            <span>{book.name}</span>
            <span>每日检测 · {quiz.day}</span>
            <span>第 {quiz.round} 轮</span>
          </div>
          <h2>Aujourd’hui, on révise.</h2>
          <p>只取已过关部分，每组来自同一主题。</p>
        </div>
        <span className="quiz-word-count">5 组 · 50 词</span>
      </header>
      <div className="study-tools">
        <ChoiceMenu
          presentation="dropdown"
          label="切换词汇顺序"
          value={quiz.shuffled ? 'random' : 'textbook'}
          options={[
            {value: 'textbook', label: '按教材顺序', description: '保留课本中的词汇顺序'},
            {value: 'random', label: '按混乱排序', description: '只打乱当前组内的词汇，保留已判记录'},
          ]}
          onChange={value => act('order', value === 'random', null, attemptId)}
        />
        <ChoiceMenu
          presentation="dropdown"
          label="切换卡片布局"
          value={settings.layout}
          options={[
            {value: 'classic', label: '对错在左 · 翻译在右'},
            {value: 'right', label: '翻译在左 · 对错在右'},
          ]}
          onChange={layout => changeSettings({layout})}
        />
      </div>
      <div className="quiz-completion">
        <span>
          本轮已判 <b>{done}</b> / 50 词
        </span>
        <span className="study-live-score" role="status" aria-live="polite" aria-label="本轮对错与正确率">
          <span className="score-good">✔ {good}</span>
          <span className="score-bad">✘ {bad}</span>
          <span>
            正确率 <b>{done ? Math.round((good / done) * 100) + '%' : '—'}</b>
          </span>
        </span>
        <div className="dp-track">
          <span style={{width: (done / 50) * 100 + '%'}} />
        </div>
      </div>
      <div className="dp-group-tabs" role="tablist" aria-label="主题分组">
        {groups.map((g, i) => (
          <button
            key={i}
            role="tab"
            aria-selected={quiz.group === i}
            className={quiz.group === i ? 'active' : ''}
            onClick={() => act('group', i, null, attemptId)}
          >
            第 {i + 1} 组
          </button>
        ))}
      </div>
      {mode === 'translation' && <KeyboardStudyBar />}
      <div className="dp-theme">
        <span>{String(quiz.group + 1).padStart(2, '0')}</span>
        <div>
          <h3 lang="fr">{group.label}</h3>
          <p>
            {short(group.part)} · {themeFor(book, first)}
          </p>
        </div>
        <small>10 词</small>
      </div>
      {mode === 'translation' ? (
        <>
          <div className="dp-word-list">
            {group.ids.map((id, i) => {
              const entry = dictionary.get(id);
              const st = quiz.stats[id];
              return (
                <WordRow
                  key={id}
                  entry={entry}
                  index={i}
                  attemptId={attemptId}
                  isOpen={!!quiz.opened[id]}
                  vote={quiz.votes[id]}
                  goodCount={st?.good || 0}
                  badCount={st?.bad || 0}
                  act={act}
                  manual={manualSet.has(id)}
                  focused={focusedIndex === i}
                  onToggleManual={onToggleManual}
                  mnemonic={mnemonicForLoaded(book, entry)}
                />
              );
            })}
          </div>
          <div className="dp-quiz-footer">
            <span>副进度独立 · 点击整行翻词</span>
            <span>{quiz.group + 1} / 5 组</span>
          </div>
          <div className="dp-quiz-actions">
            <button className="dp-button" onClick={() => act('repeat', null, null, attemptId)}>
              <RotateCcw size={15} />
              重新测评本轮
            </button>
          </div>
        </>
      ) : (
        <WordTestPanel
          request={testRequest}
          tests={tests}
          onStart={onStartTest}
          onAnswer={onAnswerTest}
          onNext={onNextTest}
        />
      )}
    </section>
  );
}

export function DailyIntro({book, state, onGenerate}) {
  return (
    <div className="np-daily-notice">
      <CalendarDays size={18} />
      <span>
        北京时间 {day()}
        <b>
          {book.name} · 已过关 {eligible(state).length} 个 Part
        </b>
      </span>
      <button className="dp-text-button" onClick={onGenerate}>
        <RotateCcw size={15} />
        更新今日词汇
      </button>
    </div>
  );
}

export function MistakeReview({
  book,
  state,
  secondary,
  mistakeReview,
  settings,
  changeSettings,
  titleFor,
  onToggleManual,
  tests,
  onStartTest,
  onAnswerTest,
  onNextTest,
  mode = 'translation',
  go,
}) {
  useBookMnemonics(book.id);
  const [view, setView] = useState('manual');
  const manualIds = secondary?.manualMistakes || [];
  const manualCount = manualIds.length;
  const manualSet = useMemo(() => new Set(manualIds), [manualIds]);
  const quiz = secondary?.manualQuiz;
  const dictionary = getBookIndex(book).byId;
  const consolidated = useMemo(
    () =>
      (secondary?.consolidatedMistakes || [])
        .map(id => ({entry: dictionary.get(id), id}))
        .filter(row => row.entry),
    [secondary?.consolidatedMistakes, dictionary],
  );

  const act = useCallback((...args) => mistakeReview(...args, 'manual'), [mistakeReview]);
  const attemptId = quiz?.launchId;
  const scopeKey = `${attemptId || 'none'}:${quiz?.group ?? -1}:${quiz?.shuffled ? 'random' : 'textbook'}:${mode}`;
  useFollowQuizWords(scopeKey);

  const group = quiz?.parts?.[quiz.group] || null;
  const groupIds = group?.ids || [];

  const onFlipId = useCallback(id => act('toggle', id, null, attemptId), [act, attemptId]);
  const onVoteId = useCallback((id, kind) => act('vote', id, kind, attemptId), [act, attemptId]);
  const onPrevGroup = useCallback(() => {
    if (quiz && quiz.group > 0) act('group', quiz.group - 1, null, attemptId);
  }, [act, quiz, attemptId]);
  const onNextGroup = useCallback(() => {
    if (quiz && quiz.group < quiz.parts.length - 1) act('group', quiz.group + 1, null, attemptId);
  }, [act, quiz, attemptId]);

  const [focusedIndex] = useStudyKeyboard({
    enabled: view === 'manual' && mode === 'translation' && !!group,
    ids: groupIds,
    opened: quiz?.opened,
    votes: quiz?.votes,
    onFlip: onFlipId,
    onVote: onVoteId,
    onPrevGroup,
    onNextGroup,
    onToggleManual,
    scopeKey,
  });

  const groupTitle = part => {
    const t = titleFor?.(book, part);
    return t ? t.zh || t.fr : short(part);
  };
  const goodInGroup = groupIds.filter(id => quiz?.votes[id] === 'good').length;
  const badInGroup = groupIds.filter(id => quiz?.votes[id] === 'bad').length;
  const judgedInGroup = goodInGroup + badInGroup;
  const testRequest = group ? {source: 'mistakes', scope: short(group.part) + ' · 错题本', ids: groupIds} : null;

  return (
    <section className="np-mistake-review np-manual-review">
      <div className="np-mistake-tabs np-manual-tabs" role="tablist" aria-label="错题本视图">
        <button
          role="tab"
          aria-selected={view === 'manual'}
          className={view === 'manual' ? 'active' : ''}
          onClick={() => setView('manual')}
        >
          错题本{manualCount ? <span className="np-mistake-count">{manualCount}</span> : null}
        </button>
        <button
          role="tab"
          aria-selected={view === 'consolidated'}
          className={view === 'consolidated' ? 'active' : ''}
          onClick={() => setView('consolidated')}
        >
          已巩固{consolidated.length ? <span className="np-mistake-count">{consolidated.length}</span> : null}
        </button>
        {view === 'manual' && quiz && (
          <button
            type="button"
            className="dp-button icon-only np-mistake-refresh"
            aria-label="刷新错题本"
            title="刷新错题本"
            onClick={() => act('refresh', null, null, attemptId)}
          >
            <RotateCcw size={15} />
          </button>
        )}
      </div>

      {view === 'consolidated' ? (
        consolidated.length ? (
          <div className="np-mistake-consolidated">
            <p>在错题本中按下按钮移出，或在课本过关、每日检测里取消该词的错题标记后，会显示在这里。</p>
            {consolidated.map(({entry, id}) => (
              <div key={id} className="np-mistake-word">
                <CheckCircle2 size={17} />
                <strong lang="fr">{entry.fr}</strong>
                <span>{entry.zh}</span>
                <small>主动移出</small>
                <button className="dp-text-button" onClick={() => onToggleManual(id)}>
                  重新加入错题
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="dp-empty compact">
            <CheckCircle2 size={28} />
            <h2>还没有已巩固的错题</h2>
            <p>从错题本中取消错题标记后，单词会显示在这里。</p>
          </div>
        )
      ) : !manualCount ? (
        <div className="dp-empty compact np-manual-empty">
          <NotebookPen size={30} />
          <h2>错题本还是空的</h2>
          <p>在课本过关或每日检测中，点击单词序号旁的错题本按钮加入。你也可以随时从本页移出。</p>
          {go && (
            <div className="vi-actions">
              <button className="dp-button primary" onClick={() => go('study')}>
                去课本过关
                <ArrowRight size={15} />
              </button>
              <button className="dp-button" onClick={() => go('daily')}>
                去每日检测
              </button>
            </div>
          )}
        </div>
      ) : !quiz || !group ? (
        <div className="dp-empty compact">
          <NotebookPen size={28} />
          <h2>正在整理错题本</h2>
          <p>页面会自动按 Part 归组。</p>
        </div>
      ) : (
        <div className={`dp-quiz study-quiz layout-${settings.layout}`}>
          <header className="quiz-heading">
            <div>
              <div className="quiz-meta">
                <span>{book.name}</span>
                <span>错题本 · 第 {quiz.round} 轮</span>
              </div>
              <h2>Mes mots à revoir.</h2>
              <p>这些词由你主动加入，按 Part 集中复习；移出后会立即更新。</p>
            </div>
            <span className="quiz-word-count">
              {quiz.ids.length} 词 · {quiz.parts.length} 个 Part
            </span>
          </header>
          <div className="study-tools">
            <ChoiceMenu
              presentation="dropdown"
              label="切换词汇顺序"
              value={quiz.shuffled ? 'random' : 'textbook'}
              options={[
                {value: 'textbook', label: '按教材顺序', description: '保留课本中的词汇顺序'},
                {value: 'random', label: '按混乱排序', description: '只打乱当前 Part 内的词汇，保留已判记录'},
              ]}
              onChange={value => act('order', value === 'random', null, attemptId)}
            />
            <ChoiceMenu
              presentation="dropdown"
              label="切换卡片布局"
              value={settings.layout}
              options={[
                {value: 'classic', label: '对错在左 · 翻译在右'},
                {value: 'right', label: '翻译在左 · 对错在右'},
              ]}
              onChange={layout => changeSettings({layout})}
            />
          </div>
          <div className="quiz-completion">
            <span>
              本组已判 <b>{judgedInGroup}</b> / {groupIds.length} 词
            </span>
            <span className="study-live-score" role="status" aria-live="polite" aria-label="本组对错与正确率">
              <span className="score-good">✔ {goodInGroup}</span>
              <span className="score-bad">✘ {badInGroup}</span>
              <span>
                正确率 <b>{judgedInGroup ? Math.round((goodInGroup / judgedInGroup) * 100) + '%' : '—'}</b>
              </span>
            </span>
            <div className="dp-track">
              <span style={{width: groupIds.length ? (judgedInGroup / groupIds.length) * 100 + '%' : '0%'}} />
            </div>
          </div>
          <div className="dp-group-tabs compact" role="tablist" aria-label="错题本 Part 分组">
            {quiz.parts.map((p, i) => (
              <button
                key={p.part}
                role="tab"
                aria-selected={quiz.group === i}
                className={quiz.group === i ? 'active' : ''}
                onClick={() => act('group', i, null, attemptId)}
              >
                {short(p.part)}
                <small>{p.ids.length} 词</small>
              </button>
            ))}
          </div>
          {mode === 'translation' && <KeyboardStudyBar />}
          <div className="dp-theme">
            <span>{String(quiz.group + 1).padStart(2, '0')}</span>
            <div>
              <h3>{groupTitle(group.part)}</h3>
              <p lang="fr">{titleFor?.(book, group.part)?.fr}</p>
            </div>
            <small>{groupIds.length} 词</small>
          </div>
          {mode === 'translation' ? (
            <>
              <div className="dp-word-list">
                {groupIds.map((id, i) => {
                  const entry = dictionary.get(id);
                  const st = state?.stats?.[id];
                  return (
                    <WordRow
                      key={id}
                      entry={entry}
                      index={i}
                      attemptId={attemptId}
                      isOpen={!!quiz.opened[id]}
                      vote={quiz.votes[id]}
                      goodCount={st?.good || 0}
                      badCount={st?.bad || 0}
                      act={act}
                      manual={manualSet.has(id)}
                      focused={focusedIndex === i}
                      onToggleManual={onToggleManual}
                      mnemonic={mnemonicForLoaded(book, entry)}
                    />
                  );
                })}
              </div>
              <div className="dp-quiz-footer">
                <span>仅复习主动加入的单词 · 点击错题本可移出</span>
                <span>
                  {quiz.group + 1} / {quiz.parts.length} 组
                </span>
              </div>
              <div className="dp-quiz-actions">
                <button className="dp-button" onClick={() => act('repeat', null, null, attemptId)}>
                  <RotateCcw size={15} />
                  再测本组
                </button>
                <button
                  className="dp-button"
                  disabled={quiz.parts.length < 2}
                  onClick={() => act('next', null, null, attemptId)}
                >
                  <ArrowRight size={15} />
                  下一 Part
                </button>
              </div>
            </>
          ) : (
            <WordTestPanel
              request={testRequest}
              tests={tests}
              onStart={onStartTest}
              onAnswer={onAnswerTest}
              onNext={onNextTest}
            />
          )}
        </div>
      )}
    </section>
  );
}

export function ReviewRecords({book, secondary}) {
  const current = secondary?.daily || null;
  const history = secondary?.dailyHistory || [];
  const bankMap = getBookIndex(book).byId;
  const roundRows = q => {
    if (!q) return null;
    const votes = q.votes || {};
    const done = Object.keys(votes).length;
    const good = Object.values(votes).filter(v => v === 'good').length;
    const bad = done - good;
    const groups = reviewGroups(q);
    return (
      <div className="np-round-report">
        <div className="np-round-score">
          <span className="np-round-progress">
            <span>
              本轮已判 <b>{done}</b> / 50 词
            </span>
            <div className="dp-track">
              <span style={{width: (done / 50) * 100 + '%'}} />
            </div>
          </span>
          <span className="study-live-score">
            <span className="score-good">✔ {good}</span>
            <span className="score-bad">✘ {bad}</span>
            <span>
              正确率 <b>{done ? Math.round((good / done) * 100) + '%' : '—'}</b>
            </span>
          </span>
        </div>
        <div className="np-round-groups">
          {groups.map((g, i) => {
            const gd = g.ids.filter(id => votes[id] === 'good').length;
            const bd = g.ids.filter(id => votes[id] === 'bad').length;
            const nd = g.ids.length - gd - bd;
            return (
              <div key={i}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <strong>{g.label}</strong>
                  <small>{g.part ? short(g.part) : '综合词汇'}</small>
                </div>
                <small>
                  {gd} ✔ · {bd} ✘{nd ? <i> · {nd} 未判</i> : null}
                </small>
              </div>
            );
          })}
        </div>
        <div className="np-round-words">
          {q.ids.map(id => (
            <p key={id}>
              <strong>{bankMap.get(id)?.fr}</strong>
              <span>{bankMap.get(id)?.zh}</span>
              <small>{votes[id] === 'good' ? '✔' : votes[id] === 'bad' ? '✘' : '未判'}</small>
            </p>
          ))}
        </div>
      </div>
    );
  };
  return (
    <section className="np-review-records">
      <h2>每日检测记录</h2>
      <div className="np-review-summary">
        <div>
          <CalendarDays size={22} />
          <strong>每日检测</strong>
          <p>
            本轮已判 {Object.keys(current?.votes || {}).length} / {current ? 50 : 0} 词
          </p>
          <small>
            累计 {Object.values(current?.stats || {}).reduce((n, c) => n + c.good + c.bad, 0)} 次 · 历史 {history.length} 轮
          </small>
        </div>
      </div>
      {current && (
        <details className="np-round-details current" open>
          <summary>
            <span className="np-round-tag">当前</span>
            <span className="np-round-title">第 {current.round} 轮 · 进行中</span>
            <span className="np-round-brief">{Object.keys(current.votes || {}).length}/50 已判</span>
            <ChevronRight size={15} />
          </summary>
          {roundRows(current)}
        </details>
      )}
      {history.map((h, i) => {
        const q = h.round;
        const done = Object.keys(q.votes || {}).length;
        const good = Object.values(q.votes || {}).filter(v => v === 'good').length;
        const bad = done - good;
        return (
          <details key={i} className="np-round-details">
            <summary>
              <span className="np-round-tag">历史</span>
              <span className="np-round-title">
                第 {q.round} 轮{q.day ? ` · ${q.day}` : ''}
              </span>
              <span className="np-round-brief">
                {done}/50 已判{done ? ` · ✔ ${good} · ✘ ${bad} · ${Math.round((good / done) * 100)}%` : ''}
              </span>
              <ChevronRight size={15} />
            </summary>
            {roundRows(q)}
          </details>
        );
      })}
    </section>
  );
}
