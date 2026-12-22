import React, {useEffect, useRef, useState} from 'react';
import {
  Sun,
  Moon,
  Monitor,
  Download,
  Upload,
  BookOpen,
  ArrowRight,
  ArrowUpRight,
  Info,
  Cloud,
  X,
  CheckCircle2,
  Volume2,
  VolumeX,
  Waves,
  Settings2,
  Shuffle,
  Type,
  HardDriveDownload,
} from 'lucide-react';
import {DEFAULT_SPACE_AUDIO, normalizeSpaceAudioSettings} from '../space-transition.js';
import {playSpaceTransitionAudio} from '../space-transition-audio.js';
import {ensureAllBuiltinBooksLoaded, getLoadedBuiltinCount} from '../data/book-loader.js';
import {legacySite, primarySite} from '../site-migration.js';

export function SharedSettings({
  state,
  setState,
  saved,
  onExport,
  onExportBookMain,
  onImport,
  onGuest,
  wordSettings,
  onWordSettings,
  currentBook,
  go,
  production = false,
  learning,
  onAccount,
  onToast,
}) {
  const spaceAudio = normalizeSpaceAudioSettings(state.spaceAudio || DEFAULT_SPACE_AUDIO);
  const spaceMotion = state.spaceMotion !== false;
  const setSpaceAudio = patch =>
    setState(current => ({
      ...current,
      spaceAudio: normalizeSpaceAudioSettings({...normalizeSpaceAudioSettings(current.spaceAudio), ...patch}),
    }));

  const [cachedCount, setCachedCount] = useState(() => getLoadedBuiltinCount());
  const [cachingAll, setCachingAll] = useState(false);

  async function cacheAllOffline() {
    setCachingAll(true);
    try {
      await ensureAllBuiltinBooksLoaded();
      setCachedCount(getLoadedBuiltinCount());
      onToast?.('四本内置教材词库与助记均已加载至本机缓存。');
    } catch {
      onToast?.('部分词库缓存未完成，请检查网络后重试。');
    } finally {
      setCachingAll(false);
    }
  }

  return (
    <>
      <section className="gl-settings-panel">
        <h2>
          <Cloud size={19} />
          账号与保存
        </h2>
        <div>
          <span>
            {production
              ? learning.user?.name || learning.offlineAccount?.name || '游客模式'
              : '本地预览模式'}
            <small>
              {production
                ? learning.user?.email || '学习记录保存在此设备，登录后可跨设备同步。'
                : '单词与语法的学习记录自动保存到此设备。'}
            </small>
          </span>
          {production ? (
            <button className="gl-secondary" onClick={() => onAccount()}>
              {learning.user ? '账号设置' : '登录 / 注册'}
            </button>
          ) : (
            <span className="gl-save-status" role="status">
              {saved ? '本机已保存' : '保存受限'}
            </span>
          )}
        </div>
        <p role="status">
          {production
            ? {
                loading: '读取学习记录中',
                checking: '本机记录已打开，正在后台核对云端',
                local: '已保存到本机',
                cloud: '已同步到云端',
                saving: '正在同步',
                pending: '等待云端同步',
                offline: '本机已保存，云端同步待重试',
                'offline-account': '原账号的本机记录，联网登录后同步',
                memory: '保存受限，请及时导出备份',
                conflict: '另一台设备已更新，请先导出备份，再读取云端记录',
              }[learning.sync]
            : saved
              ? '刷新后可以继续上次学习；换设备时可通过备份迁移。'
              : '本机存储暂不可用，请及时导出备份。'}
        </p>
        {production && learning.user && (
          <div className="gl-setting-actions">
            <button className="gl-secondary" onClick={learning.saveCloud}>
              重试同步
            </button>
            <button
              className="gl-secondary"
              onClick={async () => {
                if (!confirm('读取云端记录将替换本机学习记录和生词本。建议先导出完整备份，是否继续？'))
                  return;
                try {
                  await learning.pull();
                } catch (error) {
                  learning.setMessage(error.message);
                }
              }}
            >
              读取云端记录
            </button>
            {onGuest && (
              <button className="gl-secondary" onClick={onGuest}>
                导入本机游客进度
              </button>
            )}
          </div>
        )}
        <small>
          {production
            ? '账号同步单词、语法和生词本。游客与各账号的记录分别保留。'
            : '当前预览尚未接入正式账号和云端同步。'}
        </small>
      </section>

      <section className="gl-settings-panel">
        <h2>
          <Download size={19} />
          学习记录备份
        </h2>
        <p>完整备份包含课本、学习记录、练习答案、设置和生词本。</p>
        <div className="gl-setting-actions">
          <button className="gl-primary" onClick={() => onExport('full')}>
            <Download size={16} />
            导出完整备份
          </button>
          {production && onExportBookMain && currentBook && (
            <button
              className="gl-secondary"
              disabled={!currentBook.bank && !currentBook.partOrder?.length}
              onClick={onExportBookMain}
            >
              导出本书主进度（{currentBook.name}）
            </button>
          )}
          <button className="gl-secondary" onClick={onImport}>
            <Upload size={16} />
            导入学习记录
          </button>
        </div>
        <small>导入前先核对范围，再确认恢复。兼容原词汇备份与语法预览备份。</small>
        {production && location.origin === primarySite && (
          <small>旧站的游客记录保存在原浏览器中。<a href={legacySite + '/?backup=1#/settings'} target="_blank" rel="noopener noreferrer">打开旧站导出完整备份</a></small>
        )}
        {production && location.origin === legacySite && (
          <small>保存完整备份后，<a href={primarySite + '/#/settings'}>前往新站导入学习记录</a>。已同步的记录可直接登录原账号读取。</small>
        )}
      </section>

      <section className="gl-settings-panel">
        <h2>
          <Sun size={19} />
          界面外观
        </h2>
        <div className="gl-theme-options" aria-label="界面外观">
          {[
            ['light', '浅色', Sun],
            ['dark', '深色', Moon],
            ['system', '跟随系统', Monitor],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              className="gl-secondary"
              aria-pressed={state.theme === id}
              onClick={() => setState(s => ({...s, theme: id}))}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </div>
      </section>

      {production && wordSettings && onWordSettings && (
        <section className="gl-settings-panel">
          <h2>
            <Settings2 size={19} />
            学习与阅读偏好
          </h2>
          <div>
            <span>
              检测卡片默认布局
              <small>切换单词自测行中“对错按钮”与“中文释义”的左右位置</small>
            </span>
            <div className="gl-setting-actions">
              {[
                ['classic', '对错在左'],
                ['right', '翻译在左'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className="gl-secondary"
                  aria-pressed={wordSettings.layout === id}
                  onClick={() => onWordSettings({layout: id})}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span>
              主题内默认乱序
              <small>开启后新卡片和“再测本部分”在各自主题内随机排列</small>
            </span>
            <button
              className="gl-toggle"
              role="switch"
              aria-checked={!!wordSettings.shuffle}
              onClick={() => onWordSettings({shuffle: !wordSettings.shuffle})}
            >
              <Shuffle size={14} />
              <span>{wordSettings.shuffle ? '已开启' : '已关闭'}</span>
            </button>
          </div>
          <div>
            <span>
              全局阅读字号
              <small>同时调节单词词条、释义与语法阅读器字号</small>
            </span>
            <div className="gl-setting-actions">
              {[
                ['normal', '标准'],
                ['comfortable', '舒适'],
                ['large', '大字'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className="gl-secondary"
                  aria-pressed={(state.font || 'normal') === id}
                  onClick={() => setState(s => ({...s, font: id}))}
                >
                  <Type size={14} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {production && (
        <section className="gl-settings-panel">
          <h2>
            <HardDriveDownload size={19} />
            词库分片与本机存储
          </h2>
          <div>
            <span>
              内置教材按需分片
              <small>当前会话已加载 {cachedCount} / 4 本内置词库；导入的自定义词库存储于本机 IndexedDB 词库仓</small>
            </span>
            <button
              className="gl-secondary"
              disabled={cachingAll || cachedCount >= 4}
              onClick={cacheAllOffline}
            >
              {cachedCount >= 4 ? '已全量就绪' : cachingAll ? '正在缓存…' : '一键加载全部内置词库'}
            </button>
          </div>
        </section>
      )}

      <section className="gl-settings-panel">
        <h2>
          <Waves size={19} />
          切换动画
        </h2>
        <p>通过顶部导航切换查找、单词或语法时，可播放液体升起动画。</p>
        <div className="gl-motion-setting">
          <span>
            液体过渡
            <small>关闭后立即切换空间</small>
          </span>
          <button
            className="gl-toggle"
            role="switch"
            aria-checked={spaceMotion}
            onClick={() => setState(current => ({...current, spaceMotion: !spaceMotion}))}
          >
            <Waves size={14} />
            <span>{spaceMotion ? '已开启' : '已关闭'}</span>
          </button>
        </div>
        <small>此设置会随学习设置一起保存和备份。</small>
      </section>

      <section className="gl-settings-panel">
        <h2>
          {spaceAudio.enabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
          切换音效
        </h2>
        <p>顶部导航的过渡动画可配上轻柔水声。音效默认关闭，开启动画后可播放。</p>
        <div className="gl-sound-setting">
          <span>
            水滴声
            <small>动画开启且设备支持时播放</small>
          </span>
          <button
            className="gl-toggle"
            role="switch"
            aria-checked={spaceAudio.enabled}
            onClick={() => setSpaceAudio({enabled: !spaceAudio.enabled})}
          >
            {spaceAudio.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>{spaceAudio.enabled ? '已开启' : '已关闭'}</span>
          </button>
        </div>
        <div className="gl-sound-volume">
          <label htmlFor="gl-space-volume">音量</label>
          <input
            id="gl-space-volume"
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round(spaceAudio.volume * 100)}
            onChange={event => setSpaceAudio({volume: Number(event.target.value) / 100})}
          />
          <output htmlFor="gl-space-volume">{Math.round(spaceAudio.volume * 100)}%</output>
          <button
            className="gl-secondary"
            disabled={!spaceAudio.enabled || spaceAudio.volume === 0}
            onClick={() => playSpaceTransitionAudio(spaceAudio.volume, 'grammar')}
          >
            试听
          </button>
        </div>
        <small>开启状态与音量会随学习设置一起保存和备份。</small>
      </section>

      <section className="gl-settings-panel">
        <h2>
          <Info size={19} />
          网站介绍与使用教程
        </h2>
        <p>了解词汇检测、语法学习、AI 词库生成与备份迁移。</p>
        <div className="gl-setting-actions">
          <button className="gl-secondary" onClick={() => go('about', undefined, 'words')}>
            单词使用教程
            <ArrowRight size={16} />
          </button>
          {production && (
            <button className="gl-secondary" onClick={() => go('guide', undefined, 'words')}>
              词库生成与导入教程
              <ArrowRight size={16} />
            </button>
          )}
          <button className="gl-secondary" onClick={() => go('about', undefined, 'grammar')}>
            语法使用教程
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <section className="gl-settings-panel">
        <h2>
          <Info size={19} />
          关于法语之光
        </h2>
        <p>
          FranLumi · 法语之光
          <br />
          查找 · 单词 · 语法
        </p>
        <a
          className="gl-secondary"
          href="https://github.com/Alain-0721/french-vocabulary-test"
          target="_blank"
          rel="noreferrer"
        >
          GitHub 开源代码
          <ArrowUpRight size={16} />
        </a>
      </section>
    </>
  );
}

export function GrammarGuide({go}) {
  const steps = [
    ['选择语法专题', '在课本语法中按单元、Part 浏览，或者搜索语法名称。每个专题都可以收藏，下次从学习记录继续。'],
    ['双语阅读', '在课本原文、知识总结和补充复习之间切换；专题页上方可以隐藏中文或放大字号。宽表格可以左右滑动。'],
    ['记录理解程度', '阅读完成、自评理解程度、收藏分别保存。阅读完成不代表掌握；“需要复习”会加入待复习统计。'],
    ['时态专题', '从导航进入时态专题，按 A1、A2、B1 或拓展筛选；查阅 22 个专题、构成与规则，使用 206 个常用动词及特殊模型的完整人称速查，也可进行时态与变位练习。'],
    ['选择练习范围', '练习复习的左框选单元、右框选语法，也可以练习单元或全书综合题。每专题 6 题，共 216 题。'],
    ['翻开题意与查看解析', '点击法语题目展开或隐藏中文题意，切换题目时自动隐藏。选择答案后显示解析，也可以回看对应语法。'],
    ['查看练习记录', '每题保留最后一次选择；改选会更新对错统计，同一道题反复点击不会重复计数。阅读进度和练习统计独立。'],
    ['调整外观与入口', '设置支持浅色、深色和跟随系统。顶部箭头可以收起或展开；学习空间和显示偏好保存在这台设备。'],
    ['切换学习空间', '从顶部导航进入查找、单词或语法。正文中也可点词查阅。切换动画与音效可在设置中调整。'],
    ['备份与迁移', '从头像菜单进入统一设置，导出单词和语法的学习记录。换设备后导入文件，核对范围再恢复。'],
  ];
  return (
    <>
      <button className="gl-back" onClick={() => go('settings')}>
        返回设置
        <ArrowRight size={14} />
      </button>
      <div className="gl-page-intro">
        <div>
          <div className="gl-eyebrow">BIENVENUE À FRANLUMI</div>
          <h1>语法使用教程</h1>
          <p>从理解一条规则，到在句子里运用它。</p>
        </div>
      </div>
      <section className="gl-settings-panel">
        <h2>FranLumi · 法语之光</h2>
        <p>在查找中查词和变位，在单词中积累词汇，在语法中理解规则。三个空间可从顶部导航切换。</p>
      </section>
      {steps.map(([title, description], i) => (
        <section className="gl-settings-panel" key={title}>
          <h2>
            <span className="gl-guide-number">{String(i + 1).padStart(2, '0')}</span>
            {title}
          </h2>
          <p>{description}</p>
        </section>
      ))}
      <button className="gl-primary" onClick={() => go('catalog')}>
        开始学习语法
        <ArrowRight size={16} />
      </button>
    </>
  );
}

export function GrammarRestoreDialog({backup, close, restore}) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = ref.current;
    dialog.querySelector('button').focus();
    const key = e => {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') {
        const buttons = [...dialog.querySelectorAll('button')];
        const first = buttons[0];
        const last = buttons.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [close]);

  return (
    <div
      className="gl-restore-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        ref={ref}
        className="gl-restore-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gl-restore-title"
      >
        <header>
          <h2 id="gl-restore-title">{backup.scope === 'system' ? '恢复学习记录' : '恢复语法学习记录'}</h2>
          <button aria-label="关闭恢复窗口" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <p className="gl-restore-file">{backup.filename}</p>
        <p>
          {backup.scope === 'system' ? 'FranLumi' : 'Édito B1'} ·{' '}
          {backup.scope === 'system'
            ? '完整学习记录备份'
            : backup.scope === 'book'
              ? '本书进度'
              : '完整语法备份'}
        </p>
        <div className="gl-restore-summary">
          <span>
            已阅读 <b>{backup.stats.read}</b>
          </span>
          <span>
            收藏 <b>{backup.stats.bookmarks}</b>
          </span>
          <span>
            已答题 <b>{backup.answered}</b>
          </span>
          <span>
            ✔ {backup.stats.good}　✘ {backup.stats.bad}
          </span>
          {backup.scope !== 'book' && backup.tenseStats && (
            <>
              <span>
                时态已阅读 <b>{backup.tenseStats.read}</b>
              </span>
              <span>
                时态已答题 <b>{backup.tenseAnswered}</b>
              </span>
              <span>
                时态 ✔ {backup.tenseStats.good}　✘ {backup.tenseStats.bad}
              </span>
            </>
          )}
          {backup.bundle?.dictionary && (
            <span>生词本 <b>{backup.bundle.dictionary.saved.length}</b> 词</span>
          )}
          {backup.bundle && (
            <span>
              词汇课本 <b>{backup.bundle.books.filter(b => b.bank || b.status === 'ready').length}</b>
            </span>
          )}
        </div>
        <p>
          {backup.scope === 'system'
            ? '恢复将替换单词和语法的学习记录及设置。'
            : backup.scope === 'book'
              ? '恢复将替换语法学习记录，保留当前外观与阅读设置。'
              : '恢复将替换语法学习记录及外观、阅读设置。'}
          建议先导出当前备份。
        </p>
        <div className="gl-setting-actions">
          <button className="gl-secondary" onClick={close}>
            取消
          </button>
          <button className="gl-primary" onClick={restore}>
            <CheckCircle2 size={16} />
            {backup.scope === 'system' ? '恢复学习记录' : '恢复语法记录'}
          </button>
        </div>
      </section>
    </div>
  );
}
