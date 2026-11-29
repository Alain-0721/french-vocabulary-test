import React, {lazy, Suspense, useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Sun,
  Moon,
  BookOpen,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Bookmark,
  Search,
  House,
  ChartNoAxesCombined,
  Settings2,
  CalendarDays,
  PenLine,
  Layers,
  X,
  CheckCircle2,
  Lightbulb,
  GraduationCap,
  Clock,
  ArrowUpRight,
  NotebookPen,
} from 'lucide-react';
import {startNativeApp} from '../native-app.js';
import {ChoiceMenu} from '../choice-menu.jsx';
import {FranLumiLogo} from '../franlumi-logo.jsx';
import {grammarMeta} from './grammar-meta.js';
import {STORAGE_KEY, loadState, summary, topicCategory, recordAnswer} from './state.js';
import {freshTense, tenseSummary} from './tense-state.js';
import {SharedSettings, GrammarGuide, GrammarRestoreDialog} from './settings.jsx';
import {useMultiLearning, useLearningSlice} from '../useMultiLearning.js';
import {hydrateBundleForWire, touchCompactMulti} from '../storage/compact-bundle.js';
import {ensureAllBuiltinBooksLoaded, ensureBookLoaded} from '../data/book-loader.js';
import {AccountMenu, AccountAvatar} from '../account-menu.jsx';
import {AccountModal} from '../account-modal.jsx';
import {LearningNotice} from '../learning-notice.jsx';
import {PwaStatus} from '../pwa-ui.jsx';
import {AppDownload, AppDownloadShortcut} from '../app-download.jsx';
import {NativeUpdateBanner, NativeUpdateSettings} from '../native-update-ui.jsx';
import {useLocalLearning} from './local-learning.js';
import {LiquidSpaceTransition} from '../space-transition.jsx';
import {playSpaceTransitionAudio, stopSpaceTransitionAudio} from '../space-transition-audio.js';
import {FrenchLookupText, LookupContext, LookupSpace} from '../dictionary/lookup-space.jsx';
import {mergeNotebooks} from '../dictionary/dictionary-notebook-data.js';
import {SPACE_NAMES} from '../space-transition.js';
import {toggleManualMistake} from '../mistake-review.js';
import './grammar.css';
import '../franlumi-optimizations.css';

const loadWordApp = () => import('../textbooks-preview.jsx');
const WordApp = lazy(() => loadWordApp().then(module => ({default: module.App})));

const loadTenseModule = () => import('./tense-ui.jsx');
const TenseCatalogLazy = lazy(() => loadTenseModule().then(m => ({default: m.TenseCatalog})));
const TenseReaderLazy = lazy(() => loadTenseModule().then(m => ({default: m.TenseReader})));
const TensePracticeLazy = lazy(() => loadTenseModule().then(m => ({default: m.TensePractice})));
const TenseRecordsLazy = lazy(() => loadTenseModule().then(m => ({default: m.TenseRecords})));

let cachedGrammarBank = null;
let cachedGrammarExercises = null;
let cachedTenseBank = null;

const loadGrammarBank = () =>
  cachedGrammarBank
    ? Promise.resolve(cachedGrammarBank)
    : import('./bank.json').then(m => (cachedGrammarBank = m.default || m));

const loadGrammarExercises = () =>
  cachedGrammarExercises
    ? Promise.resolve(cachedGrammarExercises)
    : import('./exercises.js').then(m => (cachedGrammarExercises = m.exercises));

const loadTenseBank = () =>
  cachedTenseBank
    ? Promise.resolve(cachedTenseBank)
    : import('./tense-bank.json').then(m => (cachedTenseBank = m.default || m));

const nav = [
  ['home', '首页', House],
  ['catalog', '课本语法', BookOpen],
  ['tenses', '时态专题', Clock],
  ['practice', '练习复习', PenLine],
  ['records', '学习记录', ChartNoAxesCombined],
];
const wordNav = [
  ['home', '首页', House],
  ['study', '课本过关', BookOpen],
  ['daily', '每日检测', CalendarDays],
  ['mistakes', '易错复习', NotebookPen],
  ['library', '学习记录', ChartNoAxesCombined],
];
const spaceIcons = {lookup: Search, words: Moon, grammar: Sun};
const sectionNames = {original: '课本原文', summary: '知识总结', supplement: '补充复习'};

const practiceTopics = grammarMeta.topics.filter(t => t.questionCount > 0);
const practiceUnits = grammarMeta.units.filter(u => practiceTopics.some(t => t.unit === u.number));
const countQuestionsInUnit = u =>
  u ? practiceTopics.filter(t => t.unit === u).reduce((n, t) => n + t.questionCount, 0) : grammarMeta.totalQuestions;

const unitOptions = [
  {
    value: '0',
    label: '全部单元',
    description: `${practiceUnits.length} 个单元 · ${grammarMeta.totalQuestions} 道练习题`,
  },
  ...practiceUnits.map(u => ({
    value: String(u.number),
    label: `U${u.number} · ${u.zh}`,
    description: `${practiceTopics.filter(t => t.unit === u.number).length} 个专题 · ${countQuestionsInUnit(u.number)} 题`,
  })),
];
const levels = [
  ['review', '需要复习'],
  ['understood', '基本理解'],
  ['confident', '熟练'],
];

const routeScrollMemory = new Map();

function parseRoute() {
  const h = location.hash.slice(2).split('/');
  if (h[0] === 'settings' || h[1] === 'settings') return {page: 'settings'};
  if (h[0] === 'lookup') return {space: 'lookup', page: 'home'};
  if (['grammar', 'words'].includes(h[0])) return {space: h[0], page: h[1] || 'home', id: h[2]};
  if (
    [
      'home',
      'study',
      'textbook',
      'daily',
      'mistakes',
      'library',
      'settings',
      'books',
      'dictionary',
      'records',
      'growth',
      'guide',
      'about',
    ].includes(h[0])
  ) {
    return {space: 'words', page: h[0] === 'textbook' ? 'study' : h[0]};
  }
  return null;
}

function routeHash(space, page, id) {
  if (page === 'settings') return '#/settings';
  if (space === 'lookup') return '#/lookup';
  return `#/${space}/${page}${id ? '/' + id : ''}`;
}

function saveFile(name, content) {
  if (globalThis.FranmotestNative?.saveText) {
    globalThis.FranmotestNative.saveText(name, content, 'application/json');
    return;
  }
  const url = URL.createObjectURL(new Blob([content], {type: 'application/json'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function TenseHomeCardMeta({state, open, go}) {
  const t = grammarMeta.tenseTopics.find(x => x.id === state.current) || grammarMeta.tenseTopics[0];
  const s = tenseSummary(state);
  return (
    <section className="tl-home-card">
      <div>
        <div className="gl-eyebrow">
          <Clock size={15} />
          LES TEMPS
        </div>
        <h2>把时间，说清楚。</h2>
        <p>从 A1 到 B1，把时态串成完整的表达体系。</p>
        <small>
          {state.topics[t.id]?.started ? '上次学习：' + t.zh : '22 个专题 · 时态辨析 · 变位速查'} · 已阅读 {s.read}
        </small>
        <div className="gl-setting-actions">
          <button className="gl-primary" onClick={() => open(t)}>
            {state.topics[t.id]?.started ? '继续学习' : '从基础开始'}
            <ArrowRight size={16} />
          </button>
          <button className="gl-secondary" onClick={() => go('tenses')}>
            查看专题
            <Layers size={16} />
          </button>
        </div>
      </div>
      <div className="tl-home-art" aria-hidden="true">
        <span>HIER</span>
        <i />
        <strong>AUJOURD’HUI</strong>
        <i />
        <span>DEMAIN</span>
      </div>
    </section>
  );
}

export function App({production = false}) {
  const accountLearning = useMultiLearning(production);
  const previewLearning = useLocalLearning(!production);
  const learning = production ? accountLearning : previewLearning;
  const lookupScope = production ? (learning.user || learning.offlineAccount)?.id || 'guest' : 'preview';
  const backupOwner = useRef(lookupScope);
  backupOwner.current = lookupScope;

  const [state, setState] = useLearningSlice(learning, 'grammar', () => loadState(localStorage), true);
  const [notebook, setNotebook] = useLearningSlice(learning, 'dictionary', () => null, true);
  const [auth, setAuth] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [route, setRoute] = useState(() => parseRoute());
  const [toast, setToast] = useState('');
  const [bookOpen, setBookOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const lookupSpaceKey = 'franlumi:last-lookup:' + (production ? 'app' : 'preview');
  const [preferLookup, setPreferLookup] = useState(() => {
    try {
      return localStorage.getItem(lookupSpaceKey) === 'true';
    } catch {
      return false;
    }
  });
  const [lookupVisited, setLookupVisited] = useState(false);
  const [lookupRequest, setLookupRequest] = useState(null);
  const [lookupOrigin, setLookupOrigin] = useState(null);
  const [quickLookup, setQuickLookup] = useState(false);
  const handleLookupRequest = useCallback(request => {
    setLookupRequest(current => current === request ? null : current);
  }, []);

  const backupInput = useRef(null);
  const scrollArea = useRef(null);
  const headerRef = useRef(null);
  const shellRef = useRef(null);

  const [storageSaved, setStorageSaved] = useState(true);
  const [backupPreview, setBackupPreview] = useState(null);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [spaceTransition, setSpaceTransition] = useState(null);
  const transitionRef = useRef(null);
  const transitionId = useRef(0);
  const committedTransition = useRef(null);

  const [section, setSection] = useState('original');
  const [query, setQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState(0);
  const [category, setCategory] = useState('全部');
  const [bookmarkOnly, setBookmarkOnly] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [practiceTopic, setPracticeTopic] = useState(() =>
    practiceTopics.some(t => t.id === state.practiceTopic) ? state.practiceTopic : null,
  );
  const [practiceUnit, setPracticeUnit] = useState(() =>
    practiceUnits.some(u => u.number === state.practiceUnit)
      ? state.practiceUnit
      : practiceTopics.find(t => t.id === state.practiceTopic)?.unit || 0,
  );

  // Lazy-loaded heavy data states for Grammar Reader, Exercises, and Tense Reader
  const [grammarBankData, setGrammarBankData] = useState(() => cachedGrammarBank);
  const [exercisesData, setExercisesData] = useState(() => cachedGrammarExercises);
  const [tenseBankData, setTenseBankData] = useState(() => cachedTenseBank);
  const [wordReady, setWordReady] = useState(false);

  const space = route?.space || (preferLookup ? 'lookup' : state.space) || (route?.page === 'settings' ? 'grammar' : null);
  const page = route?.page || (state.last[space] === 'settings' ? 'home' : state.last[space]) || 'home';
  const lookupVisible = space === 'lookup' && page !== 'settings';
  const go = useCallback((next, id, chosen = space || 'grammar') => {
    if (scrollArea.current && space) {
      routeScrollMemory.set(`${space}:${page}`, scrollArea.current.scrollTop);
    }
    setBookOpen(false);
    setAccountOpen(false);
    if (chosen === 'lookup' && !location.hash && space) {
      history.replaceState(history.state, '', routeHash(space, page, route?.id));
    }
    const hash = routeHash(chosen, next, id);
    location.hash = hash;
    setRoute(next === 'settings' ? {page: next} : {space: chosen, page: next, id});
    requestAnimationFrame(() => {
      if (location.hash !== hash) return;
      const restoreKey = `${chosen}:${next}`;
      const savedTop = (chosen === 'lookup' && next !== 'settings') || ['catalog', 'tenses', 'library'].includes(next)
        ? routeScrollMemory.get(restoreKey) || 0
        : 0;
      scrollArea.current?.scrollTo?.({top: savedTop, behavior: 'instant'});
    });
  }, [space, page, route?.id]);

  const openLookup = useCallback((word = '', entry, edition) => {
    setLookupRequest({word, entry, edition});
    if (lookupVisible) return;
    if (space) {
      setLookupOrigin({
        hash: location.hash || routeHash(space, page, route?.id),
        label: page === 'settings' ? '设置' : SPACE_NAMES[space],
        top: scrollArea.current?.scrollTop || 0,
      });
    }
    routeScrollMemory.delete('lookup:home');
    go('home', undefined, 'lookup');
  }, [go, lookupVisible, space, page, route?.id]);

  const openQuickLookup = useCallback(() => {
    setBookOpen(false);
    setAccountOpen(false);
    setLookupVisited(true);
    setQuickLookup(true);
  }, []);
  const stats = summary(state);
  const currentNav = space === 'words' ? wordNav : nav;
  const resolvedTheme = state.theme === 'system' ? (systemDark ? 'dark' : 'light') : state.theme;

  const topicMeta =
    grammarMeta.topics.find(t => t.id === route?.id) ||
    grammarMeta.topics.find(t => t.id === state.current) ||
    grammarMeta.topics[0];
  const fullTopic = grammarBankData?.topics.find(t => t.id === topicMeta.id) || null;
  const record = state.topics[topicMeta.id] || {};

  // Trigger on-demand data loading only for the active Grammar view
  useEffect(() => {
    if (space !== 'grammar') return;
    if (page === 'topic' && !grammarBankData) {
      void loadGrammarBank().then(setGrammarBankData);
    }
    if (page === 'practice' && state.practiceMode !== 'tense' && !exercisesData) {
      void loadGrammarExercises().then(setExercisesData);
    }
    if (page === 'tense-topic') {
      if (!tenseBankData) void loadTenseBank().then(setTenseBankData);
      if (!grammarBankData) void loadGrammarBank().then(setGrammarBankData);
    }
  }, [space, page, state.practiceMode, grammarBankData, exercisesData, tenseBankData]);

  const questions = exercisesData
    ? exercisesData.filter(
        q =>
          (!practiceUnit || grammarMeta.topics.find(t => t.id === q.topic)?.unit === practiceUnit) &&
          (!practiceTopic || q.topic === practiceTopic),
      )
    : [];
  const question = questions[questionIndex] || questions[0];
  const answer = question && state.answers[question.id];

  const practiceOptions = [
    {
      value: 'all',
      label: `全部语法 · ${countQuestionsInUnit(practiceUnit)} 题`,
      description: practiceUnit ? `单元 ${practiceUnit} 综合练习` : '全书综合练习',
    },
    ...practiceTopics
      .filter(t => !practiceUnit || t.unit === practiceUnit)
      .map(t => ({
        value: t.id,
        label: `${t.zh} · ${t.questionCount} 题`,
        description: `U${t.unit} · Part ${t.part} · ${t.fr}`,
      })),
  ];

  useEffect(() => {
    if (production) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageSaved(true);
    } catch {
      setStorageSaved(false);
      setToast('本机暂时无法保存，请导出预览备份。');
    }
  }, [state, production]);

  useEffect(() => () => stopSpaceTransitionAudio(), []);

  useEffect(() => {
    const fn = () => {
      const next = parseRoute();
      setRoute(next);
      setQuickLookup(false);
      if (next?.space === 'lookup') return;
      if (lookupOrigin?.hash === location.hash) {
        requestAnimationFrame(() => {
          if (location.hash === lookupOrigin.hash) {
            scrollArea.current?.scrollTo?.({top: lookupOrigin.top, behavior: 'instant'});
          }
        });
      }
      setLookupOrigin(null);
      setLookupRequest(null);
    };
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, [lookupOrigin]);

  useEffect(() => {
    if (!route?.space) return;
    // Keep the last lookup view local so older clients can still read the shared learning bundle.
    const selected = route.space === 'lookup';
    setPreferLookup(selected);
    try {
      localStorage.setItem(lookupSpaceKey, String(selected));
    } catch {}
  }, [route?.space, lookupSpaceKey]);

  useEffect(() => {
    if (lookupVisible) setLookupVisited(true);
  }, [lookupVisible]);

  useEffect(() => {
    if (route?.space && route.space !== 'lookup' && (!production || !['loading', 'checking'].includes(learning.sync))) {
      setState(s => {
        const allowed =
          route.space === 'grammar'
            ? [
                'home',
                'catalog',
                'tenses',
                'tense-topic',
                'practice',
                'records',
                'settings',
                'books',
                'study',
                'daily',
                'mistakes',
                'library',
                'dictionary',
                'guide',
                'about',
              ]
            : [
                'home',
                'study',
                'daily',
                'mistakes',
                'library',
                'books',
                'dictionary',
                'records',
                'growth',
                'guide',
                'about',
                'settings',
              ];
        const nextP = allowed.includes(route.page) ? route.page : s.last[route.space];
        return s.space === route.space && s.last[route.space] === nextP
          ? s
          : {...s, space: route.space, last: {...s.last, [route.space]: nextP}};
      });
    }
  }, [route?.space, route?.page, production, ['loading', 'checking'].includes(learning.sync)]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.documentElement.dataset.franlumi = 'true';
    startNativeApp();
    const back = window.franmotestBack;
    window.franmotestBack = () => {
      const close = document.querySelector('.gl-menu-dismiss');
      if (close) {
        close.click();
        return true;
      }
      return back?.() || false;
    };
    return () => {
      delete document.documentElement.dataset.franlumi;
      window.franmotestBack = back;
    };
  }, []);

  useEffect(() => {
    const key = e => {
      if (e.key === 'Escape') {
        setBookOpen(false);
        setAccountOpen(false);
      }
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || transitionRef.current ||
          document.querySelector('[aria-modal="true"]')) return;
      const editable = e.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
      const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (shortcut || (!editable && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        if (space) openQuickLookup();
        else openLookup();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [openLookup, openQuickLookup, space]);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(media.matches);
    change();
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!space) return;
    document.documentElement.dataset.previewTheme = resolvedTheme;
    if (space !== 'grammar') return;
    document.documentElement.dataset.franlumiTheme = resolvedTheme;
    document.documentElement.dataset.previewTheme = resolvedTheme;
    return () => {
      delete document.documentElement.dataset.franlumiTheme;
    };
  }, [space, resolvedTheme]);

  async function prepareGrammarImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const owner = backupOwner.current;
    try {
      if (file.size > 16_000_000) throw Error('备份文件超过 16 MB。');
      const raw = JSON.parse(await file.text());
      const [{readGrammarBackup}, {restoreMulti}, {readBackup}, fullBuiltins] = await Promise.all([
        import('./backup.js'),
        import('../multi-learning.js'),
        import('../preview-backup.js'),
        ensureAllBuiltinBooksLoaded(),
      ]);
      if (owner !== backupOwner.current) return;
      if (['multi-atelier', 'multi-atelier-preview', 'multi-atelier-main', 'atelier'].includes(raw.mode)) {
        const full = raw.mode === 'multi-atelier' ? restoreMulti(raw) : null;
        if (raw.mode === 'multi-atelier' && !full) throw Error('完整备份校验失败，当前记录未修改。');
        const existingBooks = [
          ...fullBuiltins,
          ...learning.bundle.books.filter(b => !fullBuiltins.some(fb => fb.id === b.id)),
        ];
        const restored = full || {
          ...learning.bundle,
          ...readBackup(raw, existingBooks, learning.bundle.progress),
        };
        if (!Object.hasOwn(raw, 'dictionary')) restored.dictionary = learning.bundle.dictionary;
        const parsed = readGrammarBackup(restored.grammar || state);
        setBackupPreview({...parsed, scope: 'system', bundle: restored, filename: file.name, owner,
          preserveNotebook: !Object.hasOwn(raw, 'dictionary')});
      } else {
        const parsed = readGrammarBackup(raw);
        setBackupPreview({...parsed, filename: file.name, owner});
      }
    } catch (error) {
      setToast('导入未完成：' + error.message);
    }
  }

  async function exportGrammar() {
    try {
      const hydrated = await hydrateBundleForWire(learning.bundle);
      saveFile('FranLumi-完整备份.json', JSON.stringify(hydrated, null, 2));
      setToast('已打开备份保存窗口。');
    } catch (error) {
      setToast('导出未完成：' + error.message);
    }
  }

  async function exportCurrentWordBookMain() {
    try {
      const activeBook = learning.bundle.books.find(b => b.id === learning.bundle.bookId);
      if (!activeBook) return;
      const [hydratedBook, {mainBackup}] = await Promise.all([
        ensureBookLoaded(activeBook.id),
        import('../preview-backup.js'),
      ]);
      const mainState = learning.bundle.progress[activeBook.id];
      saveFile(
        `${activeBook.id}-main-progress.json`,
        JSON.stringify(mainBackup(hydratedBook || activeBook, mainState), null, 2),
      );
      setToast('已打开本书主进度保存窗口。');
    } catch (error) {
      setToast('导出未完成：' + error.message);
    }
  }

  async function prepareGuestImport() {
    const owner = backupOwner.current;
    try {
      const guest = learning.guest?.();
      if (!guest) {
        setToast('没有有效游客记录。');
        return;
      }
      const [{readGrammarBackup}, {readBackup}, fullBuiltins] = await Promise.all([
        import('./backup.js'),
        import('../preview-backup.js'),
        ensureAllBuiltinBooksLoaded(),
      ]);
      if (owner !== backupOwner.current) return;
      const restored = {
        ...learning.bundle,
        ...readBackup(guest, fullBuiltins, learning.bundle.progress),
        dictionary: mergeNotebooks(learning.bundle.dictionary, guest.dictionary),
      };
      const parsed = readGrammarBackup(restored.grammar || state);
      setBackupPreview({...parsed, scope: 'system', bundle: restored, filename: '本机游客记录', owner});
    } catch (error) {
      setToast('导入未完成：' + error.message);
    }
  }

  async function restoreGrammar() {
    if (!backupPreview || backupPreview.owner !== backupOwner.current) {
      setBackupPreview(null);
      return;
    }
    if (backupPreview.scope === 'system') {
      const bundle = backupPreview.preserveNotebook
        ? {...backupPreview.bundle, dictionary: learning.bundle.dictionary}
        : backupPreview.bundle;
      learning.adopt(touchCompactMulti(bundle));
      setBackupPreview(null);
      setQuestionIndex(0);
      setToast('已恢复学习记录和生词本。');
      return;
    }
    const {restoreGrammarBackup} = await import('./backup.js');
    if (backupPreview.owner !== backupOwner.current) return;
    const next = restoreGrammarBackup(state, backupPreview);
    learning.adopt(touchCompactMulti({...learning.bundle, grammar: next}));
    setPracticeUnit(next.practiceUnit);
    setPracticeTopic(next.practiceTopic);
    setQuestionIndex(0);
    setBackupPreview(null);
    setToast('已恢复语法学习记录。');
  }

  function setSharedSettings(update) {
    learning.update(old => {
      const next = typeof update === 'function' ? update(old.grammar) : update;
      return touchCompactMulti({...old, theme: next.theme, grammar: next});
    });
  }

  function setWordPreferences(patch) {
    learning.update(old =>
      touchCompactMulti({
        ...old,
        settings: {...old.settings, ...patch},
      }),
    );
  }

  function openAccount(switching = false) {
    if (navigator.onLine === false) {
      setToast('登录与修改账号资料需要联网，学习记录保存在本机。');
      return;
    }
    setSwitchingAccount(switching);
    setAuth(true);
  }

  useEffect(() => {
    if (production && ['recovery', 'invite'].includes(learning.authCallback?.type)) setAuth(true);
  }, [production, learning.authCallback]);

  function commitSpaceSwitch(chosen, sessionId) {
    if (sessionId != null && committedTransition.current === sessionId) return;
    if (sessionId != null) committedTransition.current = sessionId;
    go(state.last[chosen] === 'settings' ? 'home' : state.last[chosen] || 'home', undefined, chosen);
    if (chosen !== 'lookup') setState(s => ({...s, space: chosen}));
  }

  function requestSpaceSwitch(chosen) {
    if (!chosen) return;
    const active = transitionRef.current;
    const current = active?.to || space;
    if (current === chosen && !active && page !== 'settings') return;
    const id = ++transitionId.current;
    const reduced = matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (chosen === 'words') void loadWordApp().catch(() => {});
    if (reduced || state.spaceMotion === false || current === chosen) {
      stopSpaceTransitionAudio();
      transitionRef.current = null;
      setSpaceTransition(null);
      commitSpaceSwitch(chosen, id);
      return;
    }
    const session = {
      id,
      from: active?.to || space || (chosen === 'words' ? 'grammar' : 'words'),
      to: chosen,
      theme: resolvedTheme,
    };
    transitionRef.current = session;
    setBookOpen(false);
    setAccountOpen(false);
    if (state.spaceAudio?.enabled) playSpaceTransitionAudio(state.spaceAudio.volume, chosen);
    setSpaceTransition(session);
  }

  function finishSpaceTransition(id) {
    if (transitionRef.current?.id !== id) return;
    transitionRef.current = null;
    setSpaceTransition(null);
  }

  function toggleHeader() {
    setBookOpen(false);
    setAccountOpen(false);
    setState(s => ({...s, headerCollapsed: !s.headerCollapsed}));
  }

  function updateTopic(patch, id = topicMeta.id) {
    setState(s => ({...s, topics: {...s.topics, [id]: {...s.topics[id], ...patch}}}));
  }

  function openTopic(t) {
    void loadGrammarBank().then(setGrammarBankData);
    setSection('original');
    setState(s => ({
      ...s,
      current: t.id,
      topics: {...s.topics, [t.id]: {...s.topics[t.id], started: true, lastOpened: new Date().toISOString()}},
    }));
    go('topic', t.id);
  }

  function selectPractice(t = null, unit = practiceUnit) {
    const u = t ? practiceTopics.find(item => item.id === t)?.unit || 0 : unit;
    setPracticeUnit(u);
    setPracticeTopic(t);
    setQuestionIndex(0);
    setState(s => ({...s, practiceUnit: u, practiceTopic: t}));
  }

  function selectPracticeUnit(u) {
    const t = practiceTopics.find(item => item.id === practiceTopic);
    const selected = t && (!u || t.unit === u) ? practiceTopic : null;
    setPracticeUnit(u);
    setPracticeTopic(selected);
    setQuestionIndex(0);
    setState(s => ({...s, practiceUnit: u, practiceTopic: selected}));
  }

  function practice(t = null) {
    void loadGrammarExercises().then(setExercisesData);
    setState(s => ({...s, practiceMode: 'book'}));
    selectPractice(t, 0);
    go('practice');
  }

  useEffect(() => {
    if (production) {
      setPracticeUnit(state.practiceUnit);
      setPracticeTopic(state.practiceTopic);
      setQuestionIndex(0);
    }
  }, [production, state.practiceUnit, state.practiceTopic, learning.user?.id, learning.offlineAccount?.id]);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () =>
      shellRef.current?.style.setProperty('--gl-topbar-height', header.getBoundingClientRect().height + 'px');
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [space, state.headerCollapsed, production && learning.sync === 'loading']);

  const badge = t => {
    const r = state.topics[t.id] || {};
    return r.level === 'review' ? '待复习' : r.read ? '已阅读' : r.started ? '学习中' : '未开始';
  };

  const filtered = grammarMeta.topics.filter(
    t =>
      (!unitFilter || t.unit === unitFilter) &&
      (category === '全部' || topicCategory(t) === category) &&
      (!bookmarkOnly || state.topics[t.id]?.bookmarked) &&
      `${t.fr} ${t.zh}`.toLowerCase().includes(query.toLowerCase()),
  );

  const tense = state.tense || freshTense();
  const setTense = fn => setState(s => ({...s, tense: typeof fn === 'function' ? fn(s.tense || freshTense()) : fn}));

  const openTense = t => {
    if (!t) return;
    void loadTenseBank().then(setTenseBankData);
    setTense(s => ({
      ...s,
      current: t.id,
      topics: {...s.topics, [t.id]: {...s.topics[t.id], started: true, lastOpened: new Date().toISOString()}},
    }));
    go('tense-topic', t.id);
  };

  const practiceTense = id => {
    const t = grammarMeta.tenseTopics.find(item => item.id === id);
    setState(s => ({
      ...s,
      practiceMode: 'tense',
      recordsMode: 'tense',
      tense: {...(s.tense || freshTense()), practiceGroup: t?.group || 'all', practiceTopic: id || 'all'},
    }));
    go('practice');
  };

  const accuracy = stats.good + stats.bad ? Math.round((stats.good / (stats.good + stats.bad)) * 100) + '%' : '—';
  const activeWordBook = learning.bundle.books.find(b => b.id === learning.bundle.bookId);

  function toggleLookupMistake(source, bank) {
    learning.update(current => {
      const {bookId, entryId} = source;
      const book = current.books.find(item => item.id === bookId);
      const main = current.progress[bookId];
      const entries = book?.bank || bank;
      if (!book || !main || !entries?.some(entry => entry.id === entryId)) return current;
      const updated = toggleManualMistake(current.secondary[bookId] || {}, main, entries, entryId);
      return touchCompactMulti({...current, secondary: {...current.secondary, [bookId]: updated}});
    });
  }

  const transitionOverlay = spaceTransition ? (
    <LiquidSpaceTransition
      transition={spaceTransition}
      onSwitch={chosen => commitSpaceSwitch(chosen, spaceTransition.id)}
      onComplete={finishSpaceTransition}
    />
  ) : null;

  if (!space) {
    return (
      <>
        <div className="gl-root gl-welcome">
          <div className="gl-welcome-brand">
            <FranLumiLogo size={30} aria-hidden="true" />
            <span>
              FranLumi <small>法语之光</small>
            </span>
            {!production && <em>LOCAL PREVIEW</em>}
          </div>
          <main>
            <div className="gl-eyebrow">UN PEU DE LUMIÈRE, CHAQUE JOUR</div>
            <h1>
              让法语，
              <br />
              <i>一点一点亮起来。</i>
            </h1>
            <p>
              从一个词，到一句话。
              <br />
              选择今天的学习空间，下次从这里继续。
            </p>
            <div className="gl-space-cards">
              <button className="gl-space-find" onClick={() => requestSpaceSwitch('lookup')}>
                <Search size={26} aria-hidden="true" />
                <small>DICTIONNAIRE</small>
                <h2>{SPACE_NAMES.lookup}</h2>
                <p>查词 · 动词变位 · 生词本</p>
                <span>
                  打开词典
                  <ArrowRight size={19} />
                </span>
              </button>
              <button
                className="gl-space-word"
                onPointerEnter={() => void loadWordApp().catch(() => {})}
                onFocus={() => void loadWordApp().catch(() => {})}
                onClick={() => requestSpaceSwitch('words')}
              >
                <Moon size={26} aria-hidden="true" />
                <small>VOCABULAIRE</small>
                <h2>{SPACE_NAMES.words}</h2>
                <p>词汇积累 · 课本过关 · 每日检测</p>
                <span>
                  进入单词学习
                  <ArrowRight size={19} />
                </span>
              </button>
              <button className="gl-space-grammar" onClick={() => requestSpaceSwitch('grammar')}>
                <Sun size={26} />
                <small>GRAMMAIRE</small>
                <h2>{SPACE_NAMES.grammar}</h2>
                <p>理解规则 · 双语阅读 · 练习复习</p>
                <span>
                  进入语法学习
                  <ArrowRight size={19} />
                </span>
              </button>
            </div>
            <small className="gl-local-note">
              {production ? '选择会被记住 · 登录后同步单词和语法学习记录' : '本地设计预览 · 学习记录保存在此设备'}
            </small>
          </main>
        </div>
        {transitionOverlay}
      </>
    );
  }

  const syncLabel = {
    loading: '正在恢复记录',
    checking: '本机已打开，后台核对云端',
    local: '已保存到本机',
    memory: '保存受限，请导出备份',
    pending: '等待云端同步',
    saving: '正在同步',
    cloud: '已同步到云端',
    offline: '本机保存，等待同步',
    'offline-account': '离线账号记录 · 未验证登录',
    conflict: '同步冲突，请到设置处理',
  }[learning.sync];

  const shell = (
    <div
      ref={shellRef}
      className={`gl-root gl-app-shell${production ? ' gl-production' : ''} gl-space-${space} gl-font-${state.font || 'normal'}${space === 'grammar' ? ' gl-theme-' + resolvedTheme : ''}${state.headerCollapsed ? ' gl-top-collapsed' : ''}`}
    >
      <header ref={headerRef} className="gl-header">
        <div className="gl-brand">
          <FranLumiLogo size={28} aria-hidden="true" />
          <span>
            FranLumi
            <small>{state.headerCollapsed ? SPACE_NAMES[space] : '法语之光'}</small>
          </span>
        </div>
        <div className="gl-header-end">
          {!production && <span className="gl-preview-tag">本地预览</span>}
          <button type="button" className="gl-quick-lookup" aria-label="快捷查词"
            aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K /" title="快捷查词（/ 或 Ctrl+K）"
            onClick={openQuickLookup}>
            <Search size={18} aria-hidden="true" />
          </button>
          {production ? (
            <AccountMenu
              user={learning.user || learning.offlineAccount}
              offline={!!learning.offlineAccount}
              loading={learning.sync === 'loading'}
              onLogin={() => openAccount()}
              onSwitch={() => openAccount(true)}
              onSettings={() => go('settings')}
              onLogout={async () => {
                if (learning.offlineAccount) learning.returnToGuest();
                else {
                  const {logout} = await import('../supabase-identity.js');
                  await logout();
                }
              }}
            />
          ) : (
            <button
              className="gl-avatar"
              aria-label="本地预览资料"
              aria-expanded={accountOpen}
              onClick={() => {
                setAccountOpen(!accountOpen);
                setBookOpen(false);
              }}
            >
              A
            </button>
          )}
          <button
            className="gl-header-toggle"
            aria-label={state.headerCollapsed ? '展开顶部栏' : '收起顶部栏'}
            title={state.headerCollapsed ? '展开顶部栏' : '收起顶部栏'}
            aria-expanded={!state.headerCollapsed}
            aria-controls="gl-space-controls gl-book-controls"
            onClick={toggleHeader}
          >
            <ChevronDown size={19} />
          </button>
        </div>

        <nav id="gl-space-controls" className="gl-space-switch" aria-label="切换学习空间" hidden={state.headerCollapsed}>
          {Object.entries(SPACE_NAMES).map(([id, label]) => {
            const Icon = spaceIcons[id];
            return (
              <button type="button" key={id} data-space={id} aria-pressed={space === id} onClick={() => requestSpaceSwitch(id)}>
                <Icon size={15} aria-hidden="true" />{label}
              </button>
            );
          })}
        </nav>

        <div id="gl-book-controls" className="gl-book-wrap" hidden={state.headerCollapsed || space === 'lookup'}>
          <button
            className={space === 'words' ? 'gl-book-trigger dp-switch' : 'gl-book-trigger'}
            aria-label="切换当前课本"
            aria-expanded={bookOpen}
            onClick={() => {
              setBookOpen(!bookOpen);
              setAccountOpen(false);
            }}
          >
            <BookOpen size={15} />
            <span>{space === 'grammar' ? 'Édito B1' : activeWordBook?.name}</span>
            <ChevronDown size={14} />
          </button>
          {bookOpen && space === 'words' && (
            <div className="gl-book-menu dp-switch-menu">
              <p>切换学习课本</p>
              {learning.bundle.books.map(b => (
                <button
                  key={b.id}
                  onClick={() => {
                    void ensureBookLoaded(b.id).catch(() => {});
                    learning.update(old => touchCompactMulti({...old, bookId: b.id}));
                    setBookOpen(false);
                  }}
                >
                  <span>
                    {b.name}
                    <small>{b.bank || b.status === 'ready' || b.status === 'demo' ? '词库已就绪' : '待添加词库'}</small>
                  </span>
                  {b.id === learning.bundle.bookId && <Check size={17} />}
                </button>
              ))}
              <button onClick={() => go('books')}>
                管理我的课本
                <ArrowRight size={16} />
              </button>
            </div>
          )}
          {bookOpen && space === 'grammar' && (
            <div className="gl-book-menu">
              <p>语法课本</p>
              <button
                onClick={() => {
                  setBookOpen(false);
                  go('catalog');
                }}
              >
                <span>
                  Édito B1 <small>12 单元 · 36 专题</small>
                </span>
                <Check size={17} />
              </button>
              {['Édito A1', 'Édito A2', 'Inspire A1'].map(name => (
                <div key={name}>
                  <span>{name}</span>
                  <small>语法待接入</small>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {(bookOpen || accountOpen) && (
        <button
          className="gl-menu-dismiss"
          aria-label="关闭顶部菜单"
          onClick={() => {
            setBookOpen(false);
            setAccountOpen(false);
          }}
        />
      )}
      {accountOpen && (
        <div className="gl-profile-menu">
          <strong>本地体验空间</strong>
          <p>本轮预览不连接正式账号。学习记录只保存到当前设备。</p>
          <button onClick={() => go('settings')}>
            设置
            <Settings2 size={16} />
          </button>
        </div>
      )}

      {space !== 'lookup' && <aside className="gl-sidebar">
        <div className="gl-eyebrow">{space === 'grammar' ? 'GRAMMAIRE' : 'VOCABULAIRE'}</div>
        <h2>{SPACE_NAMES[space]}</h2>
        {currentNav.map(([id, label, Icon]) => {
          const active =
            page === id ||
            (page === 'topic' && id === 'catalog') ||
            (page === 'tense-topic' && id === 'tenses') ||
            (space === 'words' && ['records', 'dictionary', 'growth'].includes(page) && id === 'library');
          return (
            <button key={id} className={active ? 'active' : ''} onClick={() => go(id)}>
              <Icon size={18} />
              {label}
              {active && <span />}
            </button>
          );
        })}
        {space === 'grammar' ? (
          <div className="gl-side-progress">
            <Sun size={21} />
            <strong>
              每理解一点，
              <br />
              就多一点光。
            </strong>
            <span>{stats.read} / 36 专题已阅读</span>
            <div className="gl-track">
              <i style={{width: (stats.read / 36) * 100 + '%'}} />
            </div>
          </div>
        ) : (
          <>
            {activeWordBook && (
              <div className="gl-side-course-card">
                <small>
                  当前学习课本
                  <Bookmark size={13} />
                </small>
                <strong>{activeWordBook.name}</strong>
                <span>
                  {activeWordBook.bank || activeWordBook.status === 'ready' || activeWordBook.status === 'demo'
                    ? `${activeWordBook.bank?.length ?? activeWordBook.wordCount ?? 0} 词 · 独立学习进度`
                    : '词库尚未添加'}
                </span>
                <button onClick={() => go('books')}>
                  查看我的课本
                  <ArrowUpRight size={14} />
                </button>
              </div>
            )}
            <div className={wordReady ? 'dp-user gl-side-user' : 'gl-side-user'}>
              {production && (learning.user || learning.offlineAccount) ? (
                <AccountAvatar user={learning.user || learning.offlineAccount} />
              ) : (
                <span>
                  <GraduationCap size={19} />
                </span>
              )}
              <div>
                <strong>
                  {production ? learning.user?.name || learning.offlineAccount?.name || '游客学习' : '本地体验'}
                </strong>
                <small>{production ? syncLabel : '词汇与语法独立保存'}</small>
              </div>
            </div>
          </>
        )}
      </aside>}

      <div ref={scrollArea} className="gl-scroll-area" role="region" aria-label={lookupVisible ? '查找内容' : '学习内容'}>
        {(lookupVisited || lookupVisible) && (
          <LookupSpace
            visible={lookupVisible}
            active={lookupVisible && !spaceTransition}
            books={learning.bundle.books}
            activeBook={learning.bundle.bookId}
            secondary={learning.bundle.secondary}
            notebook={notebook}
            onNotebookChange={setNotebook}
            notebookReady={!['loading', 'checking'].includes(learning.sync)}
            onToggleMistake={toggleLookupMistake}
            saveFile={saveFile}
            scope={lookupScope}
            request={lookupRequest}
            onRequestHandled={handleLookupRequest}
            quick={quickLookup ? {
              host: shellRef.current,
              close: () => setQuickLookup(false),
              expand: (word, entry, edition) => {
                setQuickLookup(false);
                openLookup(word, entry, edition);
              },
            } : null}
            returnLabel={lookupOrigin?.label}
            onReturn={() => history.back()}
            scrollArea={scrollArea}
          />
        )}
        {page === 'settings' ? (
          <main className="gl-main gl-shared-settings">
            <PageIntro eyebrow="MES PRÉFÉRENCES" title="设置与备份" />
            {production && (
              <>
                <NativeUpdateSettings />
                <AppDownload />
              </>
            )}
            <SharedSettings
              production={production}
              learning={learning}
              onAccount={openAccount}
              onGuest={production ? prepareGuestImport : undefined}
              state={state}
              setState={setSharedSettings}
              wordSettings={learning.bundle.settings}
              onWordSettings={setWordPreferences}
              currentBook={activeWordBook}
              saved={learning.sync !== 'memory'}
              onExport={exportGrammar}
              onExportBookMain={production ? exportCurrentWordBookMain : undefined}
              onImport={() => backupInput.current.click()}
              onToast={setToast}
              go={go}
            />
          </main>
        ) : space === 'lookup' ? null : space === 'words' ? (
          <div className={`gl-word-host${page === 'home' ? ' gl-word-home' : ''}`}>
            {page === 'home' && (
              <div className="gl-word-title">
                <span>VOCABULAIRE</span>
                <h1>今天，多记住一个词。</h1>
                <p>从一个词开始，积累表达的力量。</p>
              </div>
            )}
            <Suspense
              fallback={
                <div className="gl-space-loading" role="status">
                  正在打开单词空间…
                </div>
              }
            >
              <WordApp
                embedded
                production={production}
                learning={learning}
                commonTheme={state.theme}
                previewPage={page}
                onReady={() => setWordReady(true)}
                onPreviewNavigate={next => go(next, undefined, 'words')}
              />
            </Suspense>
          </div>
        ) : (
          <main className="gl-main">
            {production && <PwaStatus />}

            {page === 'home' && (
              <>
                {production && (
                  <>
                    <NativeUpdateBanner />
                    <AppDownloadShortcut />
                  </>
                )}
                <div className="gl-page-intro">
                  <div>
                    <div className="gl-eyebrow">BONJOUR, ON CONTINUE ?</div>
                    <h1>今天，读懂一点法语。</h1>
                    <p>规则不是终点。把它放进一句话里，理解就有了形状。</p>
                  </div>
                  <span className="gl-date">Édito B1 · 2023</span>
                </div>
                <section className="gl-hero">
                  <div>
                    <div className="gl-eyebrow">
                      <span className="gl-dot" />{' '}
                      {state.topics[state.current]?.started ? '继续上次学习' : '从第一个专题开始'}
                    </div>
                    <h2>
                      理解语言的规律，
                      <br />
                      <i>让表达更自由。</i>
                    </h2>
                    <p>{topicMeta.zh}</p>
                    <div className="gl-hero-meta">
                      U{topicMeta.unit} · Part {topicMeta.part}
                      <span>课本第 {topicMeta.page} 页</span>
                      <span>{topicCategory(topicMeta)}</span>
                    </div>
                    <button className="gl-primary" onClick={() => openTopic(topicMeta)}>
                      开始阅读
                      <ArrowRight size={18} />
                    </button>
                  </div>
                  <div className="gl-hero-art" aria-hidden="true">
                    <span className="gl-sun-orbit" />
                    <div className="gl-paper">
                      <small>UN MOT, UNE PHRASE</small>
                      <strong>
                        Je lisais
                        <br />
                        <em>quand</em>
                        <br />
                        tu es arrivé.
                      </strong>
                      <span>我正在读书时，你来了。</span>
                    </div>
                    <div className="gl-paper-tag">背景 + 事件</div>
                  </div>
                </section>

                <TenseHomeCardMeta state={tense} open={openTense} go={go} />

                <div className="gl-metrics">
                  {[
                    ['已阅读专题', stats.read, '/ 36'],
                    ['收藏专题', stats.bookmarks, ''],
                    ['待复习', stats.review, ''],
                    ['练习正确率', accuracy, ''],
                  ].map(([label, value, suffix]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>
                        {value}
                        <small>{suffix}</small>
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="gl-section-title">
                  <h2>找到适合今天的学习方式</h2>
                  <button onClick={() => go('catalog')}>
                    查看全部专题
                    <ArrowUpRight size={16} />
                  </button>
                </div>
                <div className="gl-action-grid">
                  <button className="gl-action-card" onClick={() => go('catalog')}>
                    <BookOpen size={23} />
                    <small>APPRENDRE</small>
                    <h3>按课本学习</h3>
                    <p>按单元与 Part 阅读规则、例句和补充知识。</p>
                    <span>
                      12 单元 · 36 专题
                      <ArrowRight size={17} />
                    </span>
                  </button>
                  <button className="gl-action-card pale" onClick={() => practice()}>
                    <PenLine size={23} />
                    <small>PRATIQUER</small>
                    <h3>在句子里练一练</h3>
                    <p>选择、判断与解析，把理解变成运用。</p>
                    <span>
                      12 单元 · 216 道自编练习题
                      <ArrowRight size={17} />
                    </span>
                  </button>
                </div>

                <div className="gl-section-title">
                  <h2>从这里，亮起第一束光</h2>
                  <span>UN PEU, MAIS CHAQUE JOUR</span>
                </div>
                <div className="gl-topic-list">
                  {grammarMeta.topics.slice(0, 3).map((t, i) => (
                    <TopicRow
                      key={t.id}
                      topic={t}
                      index={i}
                      badge={badge(t)}
                      bookmarked={state.topics[t.id]?.bookmarked}
                      open={() => openTopic(t)}
                    />
                  ))}
                </div>

                <div className="gl-note">
                  <Lightbulb size={20} />
                  <p>
                    <strong>阅读、理解与练习分别记录。</strong>
                    <br />
                    已阅读不代表已经掌握；你可以给专题标记“需要复习”，也可以反复练习。
                  </p>
                </div>
                {production && <AppDownload id="home-app-download" />}
                <div className="gl-note gl-guide-entry">
                  <Lightbulb size={20} />
                  <p>
                    <strong>第一次使用语法空间？</strong>
                    <br />
                    了解阅读、练习与备份迁移。
                  </p>
                  <button className="gl-secondary" onClick={() => go('about')}>
                    使用教程
                    <ArrowRight size={16} />
                  </button>
                </div>
              </>
            )}

            {page === 'catalog' && (
              <>
                <PageIntro
                  eyebrow="MA GRAMMAIRE"
                  title="课本语法"
                  description="按教材走，也可以从想弄懂的知识点开始。"
                />
                <div className="gl-catalog-book">
                  <div className="gl-mini-cover">
                    Édito<strong>B1</strong>
                    <span>GRAMMAIRE</span>
                  </div>
                  <div>
                    <h2>
                      Édito B1 <small>2023 版</small>
                    </h2>
                    <p>12 个单元 · 24 个 Part · 36 个专题</p>
                    <small>法语原文 / 中文翻译 / 知识总结 / 补充复习</small>
                  </div>
                  <GraduationCap size={30} />
                </div>
                <label className="gl-search">
                  <Search size={19} />
                  <input
                    aria-label="搜索语法专题"
                    placeholder="搜索语法名称或知识点…"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                  />
                  {query && (
                    <button aria-label="清空搜索" onClick={() => setQuery('')}>
                      <X size={16} />
                    </button>
                  )}
                </label>
                <div className="gl-filter-bar">
                  <div className="gl-unit-filter">
                    <span>单元</span>
                    <ChoiceMenu
                      presentation="dropdown"
                      label="筛选语法单元"
                      value={unitFilter}
                      onChange={setUnitFilter}
                      options={[
                        {value: 0, label: '全部单元'},
                        ...grammarMeta.units.map(u => ({value: u.number, label: `U${u.number} · ${u.zh}`})),
                      ]}
                    />
                  </div>
                  <button
                    className={bookmarkOnly ? 'selected' : ''}
                    aria-pressed={bookmarkOnly}
                    onClick={() => setBookmarkOnly(!bookmarkOnly)}
                  >
                    <Bookmark size={15} />
                    只看收藏
                  </button>
                </div>
                <div className="gl-chips">
                  {['全部', '时态与动词', '代词与限定词', '连接与表达', '句式与结构'].map(c => (
                    <button key={c} className={category === c ? 'active' : ''} onClick={() => setCategory(c)}>
                      {c}
                    </button>
                  ))}
                </div>
                <div className="gl-result-count">共 {filtered.length} 个专题</div>
                {grammarMeta.units
                  .filter(u => filtered.some(t => t.unit === u.number))
                  .map(u => (
                    <section className="gl-unit" key={u.number}>
                      <div className="gl-unit-title">
                        <b>{String(u.number).padStart(2, '0')}</b>
                        <div>
                          <h2>{u.zh}</h2>
                          <p lang="fr">{u.fr}</p>
                        </div>
                      </div>
                      {[1, 2]
                        .filter(p => filtered.some(t => t.unit === u.number && t.part === p))
                        .map(p => (
                          <div className="gl-part" key={p}>
                            <div className="gl-part-title">
                              <span>PART {p}</span>
                              <small>{filtered.filter(t => t.unit === u.number && t.part === p).length} 个专题</small>
                            </div>
                            {filtered
                              .filter(t => t.unit === u.number && t.part === p)
                              .map(t => (
                                <TopicRow
                                  key={t.id}
                                  topic={t}
                                  badge={badge(t)}
                                  bookmarked={state.topics[t.id]?.bookmarked}
                                  open={() => openTopic(t)}
                                />
                              ))}
                          </div>
                        ))}
                    </section>
                  ))}
                {!filtered.length && (
                  <div className="gl-empty">
                    <Search size={27} />
                    <h3>没有匹配的专题</h3>
                    <p>换一个关键词或取消筛选。</p>
                    <button
                      className="gl-secondary"
                      onClick={() => {
                        setQuery('');
                        setUnitFilter(0);
                        setCategory('全部');
                        setBookmarkOnly(false);
                      }}
                    >
                      重置筛选
                    </button>
                  </div>
                )}
              </>
            )}

            {page === 'topic' && (
              <>
                <button className="gl-back" onClick={() => go('catalog')}>
                  <ArrowLeft size={16} />
                  课本语法 <span>/ U{topicMeta.unit} · Part {topicMeta.part}</span>
                </button>
                <div className="gl-topic-heading">
                  <div>
                    <div className="gl-eyebrow">ÉDITO B1 · P. {topicMeta.page}</div>
                    <h1>{topicMeta.zh}</h1>
                    <p lang="fr">{topicMeta.fr}</p>
                  </div>
                  <button
                    className={`gl-bookmark ${record.bookmarked ? 'active' : ''}`}
                    aria-label={record.bookmarked ? '取消收藏专题' : '收藏专题'}
                    aria-pressed={!!record.bookmarked}
                    onClick={() => updateTopic({bookmarked: !record.bookmarked})}
                  >
                    <Bookmark size={20} />
                  </button>
                </div>
                <div className="gl-reading-meta">
                  <span>
                    <Clock size={14} />
                    按自己的节奏阅读
                  </span>
                  <button onClick={() => setState(s => ({...s, translation: !s.translation}))}>
                    {state.translation ? '隐藏中文' : '显示中文'}
                  </button>
                  <button
                    onClick={() => setState(s => ({...s, font: s.font === 'large' ? 'normal' : 'large'}))}
                  >
                    Aa {state.font === 'large' ? '标准字号' : '放大字号'}
                  </button>
                </div>
                <div className="gl-section-tabs" role="tablist" aria-label="语法内容区域">
                  {Object.entries(sectionNames).map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={section === id}
                      className={section === id ? 'active' : ''}
                      onClick={() => setSection(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <article className="gl-reader" role="tabpanel">
                  <div className="gl-reader-label">
                    <Layers size={15} />
                    {section === 'original'
                      ? '教材规则与知识框例句'
                      : section === 'summary'
                        ? '整理者总结 · 帮你抓住主线'
                        : '整理者补充 · 回顾基础与易混点'}
                  </div>
                  {fullTopic ? (
                    <Content
                      blocks={fullTopic.blocks.filter(b => b.section === section)}
                      translation={state.translation}
                    />
                  ) : (
                    <p className="gl-zh" role="status">
                      正在打开语法内容…
                    </p>
                  )}
                </article>
                <div className="gl-source-note">
                  来源：{grammarMeta.source} · 课本印刷页码 {topicMeta.page}。此处沿用整理文档内容，补充内容不作为教材原文。
                </div>
                <section className="gl-self-review">
                  <h3>现在，你对这个专题的感觉是？</h3>
                  <div>
                    {levels.map(([id, label]) => (
                      <button
                        key={id}
                        className={record.level === id ? 'selected' : ''}
                        aria-pressed={record.level === id}
                        onClick={() => updateTopic({level: id})}
                      >
                        {record.level === id && <Check size={14} />} {label}
                      </button>
                    ))}
                  </div>
                  <button
                    className="gl-read-check"
                    aria-pressed={!!record.read}
                    onClick={() => updateTopic({read: !record.read})}
                  >
                    <CheckCircle2 size={18} />
                    {record.read ? '已标记阅读完成' : '标记阅读完成'}
                    <small>不自动记为掌握</small>
                  </button>
                </section>
                {topicMeta.questionCount > 0 ? (
                  <button className="gl-practice-link" onClick={() => practice(topicMeta.id)}>
                    <PenLine size={20} />
                    <span>
                      <strong>用几道题，检查一下理解</strong>
                      <small>自编练习 · 作答后显示解析</small>
                    </span>
                    <ArrowRight size={19} />
                  </button>
                ) : (
                  <div className="gl-note">
                    <PenLine size={19} />
                    <p>此专题练习尚在设计中，当前可以阅读、收藏和标记复习。</p>
                  </div>
                )}
                <div className="gl-topic-pagination">
                  <button
                    className="gl-secondary"
                    disabled={grammarMeta.topics.indexOf(topicMeta) === 0}
                    onClick={() => openTopic(grammarMeta.topics[grammarMeta.topics.indexOf(topicMeta) - 1])}
                  >
                    <ArrowLeft size={16} />
                    上一个专题
                  </button>
                  <button
                    className="gl-primary"
                    disabled={grammarMeta.topics.indexOf(topicMeta) === 35}
                    onClick={() => openTopic(grammarMeta.topics[grammarMeta.topics.indexOf(topicMeta) + 1])}
                  >
                    下一个专题
                    <ArrowRight size={16} />
                  </button>
                </div>
              </>
            )}

            {page === 'tenses' && (
              <Suspense
                fallback={
                  <div className="gl-space-loading" role="status">
                    正在打开时态专题…
                  </div>
                }
              >
                <TenseCatalogLazy state={tense} open={openTense} />
              </Suspense>
            )}

            {page === 'tense-topic' && (
              <Suspense
                fallback={
                  <div className="gl-space-loading" role="status">
                    正在打开时态专题…
                  </div>
                }
              >
                {tenseBankData ? (
                  <TenseReaderLazy
                    key={route?.id || tense.current}
                    topic={
                      tenseBankData.topics.find(t => t.id === (route?.id || tense.current)) ||
                      tenseBankData.topics[0]
                    }
                    state={tense}
                    update={patch =>
                      setTense(s => {
                        const id = tenseBankData.topics.some(t => t.id === route?.id)
                          ? route.id
                          : s.current;
                        return {...s, topics: {...s.topics, [id]: {...s.topics[id], ...patch}}};
                      })
                    }
                    open={openTense}
                    go={go}
                    practice={practiceTense}
                    bookBank={grammarBankData || grammarMeta}
                    openBook={openTopic}
                  />
                ) : (
                  <div className="gl-space-loading" role="status">
                    正在加载时态内容…
                  </div>
                )}
              </Suspense>
            )}

            {page === 'practice' && (
              <div className="tl-mode-tabs" aria-label="练习类型">
                {[
                  ['book', '课本练习'],
                  ['tense', '时态练习'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={(state.practiceMode || 'book') === id}
                    onClick={() => {
                      if (id === 'book' && !exercisesData) void loadGrammarExercises().then(setExercisesData);
                      setState(s => ({...s, practiceMode: id, recordsMode: id}));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {page === 'practice' && state.practiceMode === 'tense' && (
              <Suspense
                fallback={
                  <div className="gl-space-loading" role="status">
                    正在打开时态练习…
                  </div>
                }
              >
                <TensePracticeLazy state={tense} setState={setTense} open={openTense} go={go} />
              </Suspense>
            )}

            {page === 'practice' && state.practiceMode !== 'tense' && (
              <>
                <PageIntro
                  eyebrow="PRATIQUER, COMPRENDRE"
                  title="在句子里练一练"
                  description="先想一想，再看解析。答错也是理解的一部分。"
                />
                <section className="gl-practice-selector" aria-label="选择练习内容">
                  <div>
                    <PenLine size={18} />
                    <strong>选择要练习的语法</strong>
                    <small>36 个专题 · 216 道题</small>
                  </div>
                  <div className="gl-practice-filters">
                    <div>
                      <span>单元</span>
                      <ChoiceMenu
                        presentation="dropdown"
                        label="选择练习单元"
                        value={String(practiceUnit)}
                        options={unitOptions}
                        onChange={value => selectPracticeUnit(Number(value))}
                      />
                    </div>
                    <div>
                      <span>语法</span>
                      <ChoiceMenu
                        presentation="dropdown"
                        label="选择练习语法"
                        value={practiceTopic || 'all'}
                        options={practiceOptions}
                        onChange={value => selectPractice(value === 'all' ? null : value)}
                      />
                    </div>
                  </div>
                  <p>选一个专题专练，也可以选择综合练习。切换保留已答记录。</p>
                </section>
                {question ? (
                  <>
                    <div className="gl-practice-info">
                      <PenLine size={20} />
                      <span>
                        {grammarMeta.topics.find(t => t.id === question.topic)?.zh}
                        <small>
                          U{grammarMeta.topics.find(t => t.id === question.topic)?.unit} · Part{' '}
                          {grammarMeta.topics.find(t => t.id === question.topic)?.part} · 自编预览题
                        </small>
                      </span>
                      {practiceTopic && <button onClick={() => selectPractice(null)}>综合练习</button>}
                    </div>
                    <div className="gl-exercise">
                      <div className="gl-exercise-meta">
                        <span>QUESTION {String(questionIndex + 1).padStart(2, '0')}</span>
                        <span>
                          {questionIndex + 1} / {questions.length}
                        </span>
                      </div>
                      <QuestionPrompt key={question.id} question={question} />
                      <div className="gl-answer-options">
                        {question.options.map((o, i) => (
                          <button
                            key={i}
                            className={
                              answer === i
                                ? i === question.correct
                                  ? 'correct'
                                  : 'incorrect'
                                : answer !== undefined && i === question.correct
                                  ? 'answer'
                                  : ''
                            }
                            aria-pressed={answer === i}
                            onClick={() => setState(s => recordAnswer(s, question, i))}
                          >
                            <b>{String.fromCharCode(65 + i)}</b>
                            <span>{o}</span>
                            {answer === i && (i === question.correct ? <Check size={18} /> : <X size={18} />)}
                          </button>
                        ))}
                      </div>
                      {answer !== undefined && (
                        <div
                          className={`gl-explanation ${answer === question.correct ? 'correct' : 'incorrect'}`}
                          role="status"
                        >
                          <strong>{answer === question.correct ? '理解正确' : '再看一下这条规则'}</strong>
                          <p>{question.explanation}</p>
                          <button
                            onClick={() =>
                              openTopic(grammarMeta.topics.find(t => t.id === question.topic))
                            }
                          >
                            回看对应语法
                            <ArrowUpRight size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="gl-topic-pagination">
                      <button
                        className="gl-secondary"
                        disabled={questionIndex === 0}
                        onClick={() => setQuestionIndex(i => i - 1)}
                      >
                        <ArrowLeft size={16} />
                        上一题
                      </button>
                      {questionIndex < questions.length - 1 ? (
                        <button className="gl-primary" onClick={() => setQuestionIndex(i => i + 1)}>
                          下一题
                          <ArrowRight size={16} />
                        </button>
                      ) : (
                        <button
                          className="gl-primary"
                          onClick={() => {
                            setToast('本轮练习已保存，可以在学习记录查看。');
                            go('records');
                          }}
                        >
                          查看练习记录
                          <CheckCircle2 size={16} />
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="gl-space-loading" role="status">
                    正在打开练习题库…
                  </div>
                )}
                <p className="gl-source-note">
                  每题记录最后一次选择；修改答案不会重复累加次数。题目为自编学习练习，作答后显示解析。
                </p>
              </>
            )}

            {page === 'records' && (
              <div className="tl-mode-tabs" aria-label="记录类型">
                {[
                  ['book', '课本记录'],
                  ['tense', '时态记录'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={(state.recordsMode || 'book') === id}
                    onClick={() => setState(s => ({...s, recordsMode: id}))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {page === 'records' && state.recordsMode === 'tense' && (
              <Suspense
                fallback={
                  <div className="gl-space-loading" role="status">
                    正在打开时态记录…
                  </div>
                }
              >
                <TenseRecordsLazy state={tense} open={openTense} go={go} />
              </Suspense>
            )}

            {page === 'records' && state.recordsMode !== 'tense' && (
              <>
                <PageIntro
                  eyebrow="MES PROGRÈS"
                  title="每一点理解，都有记录。"
                  description="阅读进度、自评状态与练习表现分别记录。"
                />
                <div className="gl-metrics">
                  {[
                    ['已阅读', stats.read, '/ 36'],
                    ['练习正确', stats.good, ''],
                    ['练习错误', stats.bad, ''],
                    ['正确率', accuracy, ''],
                  ].map(([label, value, suffix]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>
                        {value}
                        <small>{suffix}</small>
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="gl-section-title">
                  <h2>专题学习记录</h2>
                  <span>{production ? '阅读与练习分别记录' : '仅本机预览'}</span>
                </div>
                {grammarMeta.topics.filter(t => state.topics[t.id]).length ? (
                  <div className="gl-record-list">
                    {grammarMeta.topics
                      .filter(t => state.topics[t.id])
                      .map(t => {
                        const r = state.topics[t.id];
                        return (
                          <button key={t.id} onClick={() => openTopic(t)}>
                            <div>
                              <small>
                                U{t.unit} · P{t.part}
                              </small>
                              <h3>{t.zh}</h3>
                              <span>
                                {badge(t)} · {levels.find(([id]) => id === r.level)?.[1] || '尚未自评'}
                              </span>
                            </div>
                            <div>
                              <span className="gl-good">✔ {r.good || 0}</span>
                              <span className="gl-bad">✘ {r.bad || 0}</span>
                              <ChevronRight size={16} />
                            </div>
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  <div className="gl-empty">
                    <BookOpen size={26} />
                    <h3>从一个专题开始</h3>
                    <p>阅读或作答后，记录会出现在这里。</p>
                    <button className="gl-primary" onClick={() => go('catalog')}>
                      浏览课本语法
                      <ArrowRight size={16} />
                    </button>
                  </div>
                )}
              </>
            )}

            {page === 'about' && <GrammarGuide go={go} />}
          </main>
        )}
      </div>

      {space !== 'lookup' && <nav className="gl-bottom-nav" aria-label={space === 'grammar' ? '语法导航' : '单词导航'}>
        {currentNav.map(([id, label, Icon]) => {
          const active =
            page === id ||
            (page === 'topic' && id === 'catalog') ||
            (page === 'tense-topic' && id === 'tenses') ||
            (space === 'words' && ['records', 'dictionary', 'growth'].includes(page) && id === 'library');
          return (
            <button key={id} className={active ? 'active' : ''} onClick={() => go(id)}>
              <Icon size={21} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>}

      <input
        ref={backupInput}
        type="file"
        accept=".json,application/json"
        aria-label="导入学习备份文件"
        hidden
        onChange={prepareGrammarImport}
      />
      {backupPreview && (
        <GrammarRestoreDialog
          backup={backupPreview}
          close={() => setBackupPreview(null)}
          restore={restoreGrammar}
        />
      )}
      {production && auth && (
        <AccountModal
          learning={learning}
          switching={switchingAccount}
          close={() => {
            setAuth(false);
            setSwitchingAccount(false);
          }}
        />
      )}
      {toast && (
        <div className="gl-toast" role="status">
          <CheckCircle2 size={17} />
          {toast}
          <button aria-label="关闭提示" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {production && !toast && (
        <LearningNotice
          message={learning.message}
          setMessage={learning.setMessage}
          className="gl-toast"
          duration={learning.sync === 'conflict' ? 6000 : 4000}
        />
      )}
      {transitionOverlay}
    </div>
  );
  return <LookupContext.Provider value={openLookup}>{shell}</LookupContext.Provider>;
}

function QuestionPrompt({question}) {
  const [revealed, setRevealed] = useState(false);
  const translationId = `translation-${question.id}`;
  return (
    <div className="gl-question" data-question-id={question.id}>
      <h2>
        <button
          type="button"
          aria-expanded={revealed}
          aria-controls={translationId}
          onClick={() => setRevealed(v => !v)}
        >
          <span lang="fr">{question.prompt}</span>
          <ChevronDown size={18} />
        </button>
      </h2>
      <p id={translationId} className="gl-question-translation" hidden={!revealed}>
        {question.zh}
      </p>
    </div>
  );
}

function PageIntro({eyebrow, title, description}) {
  return (
    <div className="gl-page-intro">
      <div>
        <div className="gl-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}

function TopicRow({topic, index, badge, bookmarked, open}) {
  return (
    <button className="gl-topic-row" onClick={open}>
      <span className="gl-topic-icon">
        {index !== undefined ? String(index + 1).padStart(2, '0') : <BookOpen size={19} />}
      </span>
      <span>
        <strong>
          {topic.zh}
          {bookmarked && <Bookmark size={13} />}
        </strong>
        <small lang="fr">{topic.fr}</small>
        <em>
          U{topic.unit} · P{topic.part} · 第 {topic.page} 页
        </em>
      </span>
      <span className={`gl-status ${badge === '已阅读' ? 'read' : ''}`}>{badge}</span>
      <ChevronRight size={17} />
    </button>
  );
}

function Content({blocks, translation}) {
  return blocks.map((block, i) =>
    block.type === 'table' ? (
      <div key={i} className="gl-table-scroll" tabIndex={0} role="region" aria-label="语法知识表格，可横向滚动">
        <table>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => {
                  const Tag = r === 0 ? 'th' : 'td';
                  return (
                    <Tag key={c}>
                      {cell
                        .filter(text => translation || block.section !== 'original' || !/[\u4e00-\u9fff]/.test(text))
                        .map((text, n) => (
                          <p key={n} className={/[\u4e00-\u9fff]/.test(text) ? 'gl-zh' : 'gl-fr'}>
                            {/[\u4e00-\u9fff]/.test(text) ? text : <FrenchLookupText text={text} />}
                          </p>
                        ))}
                    </Tag>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <span className="gl-table-hint">宽表格可左右滑动</span>
      </div>
    ) : block.type === 'heading' ? (
      <h3 key={i}>{block.text}</h3>
    ) : !translation && /[\u4e00-\u9fff]/.test(block.text) && block.section === 'original' ? null : (
      <p key={i} className={/[\u4e00-\u9fff]/.test(block.text) ? 'gl-zh' : 'gl-fr'}>
        {/[\u4e00-\u9fff]/.test(block.text) ? block.text : <FrenchLookupText text={block.text} />}
      </p>
    ),
  );
}

const previewRoot = document.getElementById('franlumi-root');
if (previewRoot) createRoot(previewRoot).render(<App />);
