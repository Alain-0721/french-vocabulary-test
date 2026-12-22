import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './grammar-preview/main.jsx';
import {startPwa} from './pwa.js';
import './native-app.css';
import {startNativeUpdates} from './native-updates.js';
import {legacyVisit} from './site-migration.js';
import './site-migration.css';

const visit = legacyVisit(window);
if (visit && !visit.backup) {
  window.location.replace(visit.href);
} else {
  const root = createRoot(document.getElementById('root'));
  if (visit) {
    root.render(
      <main className="franlumi-move">
        <div>
          <header><img alt="" width="40" height="40" src="/favicon.svg" />FranLumi</header>
          <h1>学习网站搬家了</h1>
          <p>新网址是 <strong>franlumi.loc.cc</strong>。登录原账号就能读取已同步的记录。</p>
          <p>游客记录和未同步的进度仍在这个浏览器里。请先导出完整备份，再到新站的「设置与备份」选择「导入学习记录」。</p>
          <nav>
            <a href="/?backup=1#/settings">在旧站导出备份</a>
            <a href={visit.href}>前往新站 →</a>
          </nav>
        </div>
      </main>,
    );
  } else {
    root.render(<App production/>);
    startNativeUpdates();
  }
  if (import.meta.env?.PROD) startPwa();
}
