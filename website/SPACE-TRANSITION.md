# FranLumi 单词/语法空间切换

网站与 Android App 共用 `src/grammar-preview/main.jsx` 的空间入口。顶部“单词之光 / 语法之光”按钮和首次欢迎页都调用同一个液体切换流程，因此两端不需要分别维护动画。

## 用户体验

- 液面从视口底部上升，经过波浪边缘、泡沫、液滴和气泡后覆盖页面。
- 覆盖期间才提交空间与路由，页面底部的内容不会提前跳变；随后液面下落并露出目标空间。
- 动画总时长为 1,250 ms，可点击“跳过切换”。重复触发会替换当前会话，不累加定时器或重复提交。
- 统一设置中的“切换动画”默认开启；关闭后立即切换，并跳过切换水声。
- 浅色与深色分别沿用网站和 App 已有配色，不引入提示词中的参考色。
- `prefers-reduced-motion: reduce` 时直接切换，不创建全屏动画。
- 顶部栏、内容滚动区和底部导航维持现有布局；切换不清空学习记录、题目状态、空间记忆或课本选择。

## 接入位置

- `src/grammar-preview/main.jsx`：唯一空间切换入口，负责会话、路由提交、懒加载和音效触发。
- `src/space-transition.jsx`：液体层、覆盖阶段、跳过与无障碍状态。
- `src/space-transition.js`：双空间浅/深配色、动画时间和可测试路径工具。
- `src/space-transition-audio.js`：Web Audio 实时合成水声，不依赖外部音频或版权素材。
- `src/space-transition.css`：液面、高光、浪花、液滴、气泡和窄屏布局。
- `src/grammar-preview/state.js`：`spaceMotion`、`spaceAudio.enabled` 与 `spaceAudio.volume` 的设置保存。
- `src/grammar-preview/backup.js`：完整备份校验与恢复；旧备份缺少音效字段时采用默认静音。

## 音效规则

音效默认关闭。只有用户点击空间按钮时才会创建并恢复 `AudioContext`；页面加载、后台恢复和普通导航不会自动播放。设置页提供动画开关、音效开关、0–100% 音量滑块和试听按钮。液体动画关闭时直接切换且不播放水声。切换结束、跳过、切换被替换或组件卸载时都会释放音频节点与上下文。

## 验证

- `node scripts/test-grammar-preview.mjs`：配色、时长、路径覆盖、设置持久化、旧备份兼容。
- `npm run typecheck`。
- 在 PowerShell 中从 `.local/migration/franlumi-build-env.json` 加载环境变量后，运行 PWA、Cloudflare 和原生 App 检查。
- 浏览器验证覆盖 320、390 和 1366 px，包含浅色、深色、快速重复切换、跳过、减少动态效果与音效设置重载。

正式发布仍需由用户单独授权；本文件不包含部署步骤或生产凭据。
