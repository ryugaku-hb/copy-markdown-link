# 开发与协作说明

本文件面向修改本仓库的开发者与 AI 协作者，收录 README 之外的实现细节、约束与流程。 README 只保留用户可见的产品说明；两者冲突时，以本文件的实现描述为准，面向用户的行为改动需要同步更新 README。

## 目录

- [项目约束](#项目约束)
- [环境与命令](#环境与命令)
- [持续集成与发布](#持续集成与发布)
- [架构与分层](#架构与分层)
- [关键行为不变量](#关键行为不变量)
- [界面语言](#界面语言)
- [主题体系](#主题体系)
- [反馈机制](#反馈机制)
- [测试策略](#测试策略)
- [实现权衡与已知限制（开发向）](#实现权衡与已知限制开发向)
- [文档维护](#文档维护)

## 项目约束

- Chrome 扩展，Manifest V3，只有一个弹窗入口：没有 background service worker，也没有 content script。

- 权限固定为 `activeTab`、`clipboardWrite`、`storage`；`tests/manifest.test.ts` 对权限白名单做断言，新增权限会直接变红。

- 不发起任何网络请求；不加载外部字体、图片与音频文件。点阵、齿孔、投影全部用 CSS 绘制；音效用 WebAudio 现场合成；动效基于 Web Animations，粒子只依赖 `canvas-confetti`（默认与像素两款主题）。

- 设置只写入 `chrome.storage.local`，没有统计上报。

- 用户可见文案有两套：弹窗内文案在 `domain/i18n.ts`，扩展名称/描述/按钮标题在 `src/public/_locales/<语言>/messages.json`，两者靠 `CHROME_LOCALES`（`zh-CN` ↔ `zh_CN`）对齐。

- 代码注释、提交信息与文档使用中文；提交信息遵循 Conventional Commits，`scripts/release-notes.mjs` 按前缀归类生成 Release 说明。

## 环境与命令

> [!IMPORTANT]
> 环境要求：Node.js **20.19+** 或 **22.12+**（Vite 7 的要求），npm 随 Node 附带。

```bash
npm install

npm run dev          # 预览 popup 页面（无 chrome.*，只能调样式）
npm run build        # 构建到 dist/
npm run package      # 构建并打包成 release/*.zip
npm run typecheck    # tsc -b，检查源码与测试/配置两个工程
npm run lint         # ESLint
npm run lint:fix     # 同上并自动修复
npm test             # Vitest 跑一次
npm run test:watch   # Vitest 监听模式
npm run test:smoke   # 构建后用真实 Chromium 跑 Playwright 冒烟测试
npm run format       # Prettier 格式化（会改写文件）
npm run format:check # 只检查格式（CI 用的就是这条）
```

<!-- prettier-ignore -->
| 命令 | 作用 |
| --- | --- |
| `npm run dev` | Vite 开发服务器，改代码即时热更新；预览地址 `http://localhost:5173/popup/popup.html`（构建根目录是 `src`，所以要带上 `popup/` 这一段） |
| `npm run build` | 打包到 `dist/`，同时复制 `src/public/` 下的 manifest、图标与 `_locales` |
| `npm run package` | 构建后把 `dist/` 压成 `release/copy-markdown-link-<version>.zip`，可直接上传商店 |
| `npm run typecheck` | 只做类型检查（`tsc -b`，分别检查源码与 `tests/`、构建配置两个工程），适合提交前跑一遍 |
| `npm run lint` | ESLint（扁平配置，`src` 开启类型感知规则），代码质量不过就报错 |
| `npm run lint:fix` | 同 `lint`，并自动修复可修的项（如 `import type`、未使用变量） |
| `npm test` | Vitest 跑一次全部单元测试 |
| `npm run test:watch` | Vitest 监听模式，改代码自动重跑 |
| `npm run test:smoke` | 先 `build`，再用 Playwright 启动真实 Chromium 加载 `dist/` 扩展跑冒烟测试 |
| `npm run format` | 按 `.prettierrc` + `.prettierignore` 统一格式并改写文件（含 import 自动排序） |
| `npm run format:check` | 只检查格式是否合规、不改文件，退出码与 CI 一致 |

> [!NOTE]
> `npm run dev` 的页面是普通网页环境，没有 `chrome.*` API，复制功能不可用，只能用来调弹窗的样式和布局。

> [!NOTE]
> `npm run test:smoke` 首次运行前需执行 `npx playwright install chromium` 安装浏览器（Linux CI 用 `--with-deps` 连带装系统依赖）。冒烟用例在真实 Chromium 里加载构建产物，两个用例总共约 10 秒；`npm test` 仍然只跑 Vitest 单元测试。

## 持续集成与发布

### 持续集成

`.github/workflows/ci.yml` 在每次 push 和每个 PR 上依次执行：`npm ci` → `npm run typecheck` → `npm run lint` → `npm run format:check` → `npm run build` → `npm test`。 任一步失败即为红灯。同一分支或 PR 的新提交会通过 `concurrency` 取消仍在跑的旧任务。

另一个 `smoke` job 与 `verify` 并行：`npm ci` → 恢复 Playwright 浏览器缓存 → `npx playwright install --with-deps chromium` → `npm run test:smoke`，在真实 Chromium 里加载扩展验证布局、焦点、状态行无障碍树、五种语言排版、六款主题、键盘操作与受保护页面失败路径。

分工上，**ESLint 管代码质量**（未 await 的 Promise、未使用变量、`import type` 等），**Prettier 管格式**，两者不重叠。

> [!IMPORTANT]
> 构建排在测试之前不是笔误：`manifest.test.ts` 里「产物 version 等于 package.json」的断言需要读取 `dist/`，顺序颠倒会让它在 CI 上永远被静默跳过。

### 打包

`npm run package` 先构建，再用 `scripts/package.mjs` 把 `dist/` 打成 `release/copy-markdown-link-<version>.zip`。压缩包内 `manifest.json` 位于根目录（Web Store 的要求），版本号取自 `package.json`。 `release/` 已加入 `.gitignore`。

### 发布版本（GitHub Release）

发布由 `.github/workflows/release.yml` 自动完成，只需推一个 `v*` 标签：

```bash
npm version 1.1.10 --no-git-tag-version   # 改版本号
git commit -am "chore: 版本号升至 1.1.10"
git tag -a v1.1.10 -m "v1.1.10"            # 附注标签，与历史标签保持一致
git push && git push origin v1.1.10       # 推标签即触发发布
```

工作流会校验 tag 名与 `package.json` 的 version 是否一致（不一致直接失败），再跑类型检查、代码检查、格式检查、单元测试与真实浏览器冒烟测试，最后构建、打包并把 zip 附到 Release。说明由 `scripts/release-notes.mjs` 按提交前缀归类生成：`feat:` → 新功能、`fix:` → 修复、`docs:` → 文档，依次类推，末尾附上一版本到本版本的完整对比链接。

## 架构与分层

```
copy-markdown-link/
├── src/
│   ├── domain/                  # 纯逻辑层：不碰 DOM / chrome API，可直接单测
│   │   ├── copyText.ts          # 复制内容组装：前后缀 + 五种格式 + 可读链接开关
│   │   ├── i18n.ts              # 五语言文案表、语言守卫与占位符插值
│   │   ├── errors.ts            # AppError 错误码与按语言翻译
│   │   ├── linkFormat.ts        # 链接格式注册表、转义规则、类型守卫
│   │   ├── keyboard.ts          # 回车归属规则：哪些控件自己消费回车
│   │   ├── settings.ts          # 设置结构与默认值
│   │   ├── urlReadable.ts       # 把 URL 里的编码文字还原成可读形式（只动文字不动符号）
│   │   ├── theme.ts             # 六款主题的标识、默认值与类型守卫
│   │   └── version.ts           # 版本号（构建时由 Vite define 注入）
│   ├── services/                # 浏览器能力层：对 chrome API 做薄封装
│   │   ├── clipboard.ts         # Clipboard API（失败抛 AppError，不吞异常）
│   │   ├── currentPage.ts       # 读取活动标签页 title / url
│   │   └── storage.ts           # chrome.storage.local 一次性读写（含语言校验）
│   ├── popup/
│   │   ├── popup.html           # 弹窗页面（静态文案用 data-i18n 标记）
│   │   ├── popup.ts             # 弹窗入口，创建并启动 PopupApp
│   │   ├── popup.css            # 样式入口：只按顺序 @import 下面 styles/ 里的文件
│   │   ├── styles/              # 按职责拆分的样式（变量 / 卡片 / 语言 / 表单 / 按钮 / 反馈 / 版本号 / 主题 / 主题反馈 / 收尾）
│   │   └── ui/                  # 界面层：DOM 与交互
│   │       ├── elements.ts      # 元素查询与缓存
│   │       ├── localize.ts      # 把文案表写到 data-i18n / placeholder / aria-label / title
│   │       ├── feedback.ts      # 状态提示 / 预览的显示与隐藏
│   │       ├── focusRing.ts     # 只给键盘操作补焦点环，指针操作不亮
│   │       ├── settingsForm.ts  # 语言、格式、前后缀、主题与两枚开关的渲染与回读
│   │       ├── motion.ts        # 动效编排：入场、复制成功 / 失败、语言菜单
│   │       ├── motionCore.ts    # 动效底座：缓动常量、重播保护、粒子爆发
│   │       ├── themeEffects.ts  # 主题化反馈：逐字打印 / 几何撒片 / 网格填墨 / 像素对勾
│   │       ├── typingStatus.ts  # 小票逐字打印的状态与计时器收尾
│   │       ├── sound.ts         # 六款主题的音效、失败音与开关（WebAudio 现场合成）
│   │       └── popupApp.ts      # 启动、切换语言与复制主流程编排
│   └── public/
│       ├── manifest.json        # 扩展清单（version 由构建从 package.json 注入）
│       ├── _locales/            # Chrome 原生 i18n：五语言的名称 / 描述 / 按钮标题
│       └── icons/               # 16 / 32 / 48 / 128 px 图标
├── tests/                       # Vitest 单元测试（domain + services + 弹窗 UI + manifest 结构）
│   └── e2e/smoke.spec.ts        # Playwright 真实浏览器冒烟测试（不跑在 npm test 里）
├── dist/                        # 构建产物（已 gitignore）
├── release/                     # 发布 zip（已 gitignore）
├── scripts/package.mjs          # 把 dist 打成 Web Store 可上传的 zip
├── scripts/release-notes.mjs    # 按提交前缀归类生成 Release 说明
├── .github/workflows/ci.yml     # 持续集成：类型 / 代码 / 测试 / 格式 / 构建
├── .github/workflows/release.yml # 推 v* 标签：校验版本一致、构建、发 Release
├── eslint.config.mjs            # ESLint 扁平配置（src 开启类型感知规则）
├── alias.ts                     # `@` 别名的唯一来源（vite / vitest 共用，两份 tsconfig 由测试盯住）
├── vitest.config.ts             # 测试配置（node 环境 + @ 别名）
├── playwright.config.ts         # 冒烟测试配置（tests/e2e、单 worker、失败保留 trace）
├── vite.config.ts               # 单入口（popup）、构建时注入 manifest 版本、@ 路径别名
├── tsconfig.json                # 解决方案入口：只串起下面两个子工程
├── tsconfig.app.json            # 源码工程（strict、@/* 别名、只含 browser + chrome 类型）
├── tsconfig.node.json           # 测试与配置工程（可含 node 类型）
├── AGENTS.md                    # 本文件：开发与 AI 协作文档
├── README.md                    # 用户向说明
├── LICENSE                      # MIT
└── package.json
```

分层约定：`domain` 可被任意层引用；`services` 只依赖 `domain`；`popup/ui` 依赖上面两层，并独占 DOM 操作。 跨层引用统一用 `@/...`（如 `@/services/storage`），同层内用相对路径。

## 关键行为不变量

> [!IMPORTANT]
> 修改相关代码时，这些约定不能丢：

1. **复制优先于落盘**：`storage.saveSettings` 失败只降级为警告，复制照常完成；下一次复制会兜底重存，成功即自愈，不回滚界面。

2. **标题净化顺序**：先折叠空白（含换行）再删 `Cc`/`Cf`，否则换行被删会把两行粘成一个词；`ZWJ`/`ZWNJ` 必须保留，组合 emoji 与部分正字法依赖它们。

3. **Markdown 链接文字转义** `\ [ ] < > &`：网页标题是不可信输入，尖括号会被当内联 HTML、`&` 会被当实体二次解码。

4. **可读链接只还原文字**：空格、`+`、`&`、`/` 等 ASCII 符号保持编码；一个编码段里出现不可读码点就保留原样；非法/截断序列不抛错。

5. **焦点不丢**：复制期间用 `aria-disabled` 而不是原生 `disabled`；语言切换在 `finally` 里把焦点还给语言按钮；点主题/开关时不抢焦点。

6. **反馈定时器有唯一所有者**：小票逐字打印由 `typingStatus` 统一 stop；连点复制的 620/720ms 收尾定时器重播前先清除，避免互相掐断。

7. **状态提示常驻无障碍树**：`#status` 不靠 `display:none` 隐藏，空着时由 `.status:empty` 收缩为零高并负 margin 抵消 `.copy-group` 的 gap，有文案时才由 `.status:not(:empty)` 播入场动画；reduced-motion 下要连同这个更高优先级的动画规则一起关掉。

8. **设置写入串行**：设置变更、语言切换与复制兜底保存都走 `enqueueSettingsSave` 队列，每次执行时才读取最新表单；单次失败转成返回值交给调用方提示，不阻断后续写入，避免并发写乱序覆盖新值。

9. **Esc 逐层退出**：语言菜单展开时 `Esc` 必须先 `preventDefault()` 再收起菜单，否则 Chrome 会在同一拍把整个动作弹窗一起关掉；菜单收起后 `Esc` 才调用 `window.close()`。

## 界面语言

<!-- prettier-ignore -->
| 语言 | 代码 | 菜单显示 | 按钮短码 |
| --- | --- | --- | --- |
| 简体中文 | `zh-CN` | 简体中文 | 中 |
| 繁体中文 | `zh-TW` | 繁體中文 | 繁 |
| 英语 | `en` | English | EN |
| 日语 | `ja` | 日本語 | 日 |
| 韩语 | `ko` | 한국어 | 한 |

- **探测规则**：`chrome.i18n.getUILanguage()` 优先，失败退回 `navigator.language`。显式脚本优先于地区：含 `hant` → `zh-TW`、含 `hans` → `zh-CN`；没有脚本时再按 `tw|hk|mo` 判繁體，其余归简体。 识别不出或存储值非法时回退 `DEFAULT_LOCALE`。

- **存储优先**：一旦存有合法 `locale` 就完全以存储为准，浏览器语言变化不再影响界面。

- **切换控件**：按钮约 38×26px，由线框地球图标与当前语言短码组成；面板用原生 radio 实现，展开时焦点移到当前选中项，支持方向键，选中即应用并收起，点击外部或 Esc 也会收起。

- **两套文案体系**：弹窗文案在 `domain/i18n.ts`，由 `data-i18n*` 属性驱动 `ui/localize.ts` 写回 DOM；扩展名称、描述、按钮标题在 `_locales`，由 manifest 的 `__MSG_*__` 引用。`default_locale` 为 `zh_CN`，未覆盖语言显示简体中文；若要改成英文，需同时改 `DEFAULT_LOCALE`，`manifest.test.ts` 会拦住不一致。

## 主题体系

<!-- prettier-ignore -->
| 主题 | 标识 | 观感 |
| --- | --- | --- |
| 默认 | `default` | 原来的浅色卡片，灰白底、绿色主按钮 |
| 像素 | `pixel` | 米黄纸底、点阵背景、直角墨线框、硬阴影、等宽字体 |
| 小票 | `receipt` | 纸白卡片、上下齿孔、虚线分隔、黑色合计行、等宽字 |
| 孟菲斯 | `memphis` | 白底 3px 黑描边、黄粉撞色、胶囊按钮、硬偏移投影 |
| 包豪斯 | `bauhaus` | 米色纸面、顶边红带、原色块、直角、黑色硬投影 |
| 标签 | `manual` | 工业警示标签：灰底横纹、顶部黄黑斜纹带、2px 黑框与 4px 硬投影、黑底黄字按钮、警示黄刷入选中 |

- 状态挂在 `<html data-theme="...">`，配色由 `styles/theme.css` 的变量覆盖（`--color-*`、`--radius-*`、`--shadow-*`）完成，组件规则不改；无法变量化的部分（下拉箭头 SVG、像素按压位移、小票齿孔与合计行、硬偏移投影、标签黄黑警示色）单独写选择器。 新增主题只需加一段变量覆盖，并同步 `THEME_IDS`、`data-theme` 与文案。

- 六枚主题按钮排成三列两行：一行六枚每枚只剩 52px，日文「バウハウス」「マニュアル」会折行；`grid-template-columns: repeat(3, minmax(0, 1fr))`，11px 字号 + `white-space: nowrap`，单枚 29px、两行共 63px，弹窗整体高 439px。

- 存储里的非法主题按「默认」渲染，由 `isTheme()` 守门（含 `toString` 这类原型键）。

- 不加载外部资源：点阵与齿孔是 `radial-gradient`，投影是 `box-shadow`，字体只用系统等宽字体。

## 反馈机制

### 通用编排

- `motion.playCopySuccess`：先播主题音效（不受 reduced-motion 影响），再做按钮缩放、扫光、卡片绿光环，最后交给 `themeEffects.playThemeEffect`。 扫光在包豪斯与标签两款关闭，避免高光掠过黑版或黄底板。

- `motion.playCopyFailure`：失败音 + 卡片左右轻抖；失败音固定、不随主题变化。

- `motionCore.animate`：同一元素重播前先取消旧动画；`finish` 回调只在「自己仍是最新那段」时清登记。

- 系统开启 `prefers-reduced-motion: reduce` 时跳过全部视觉动画，但不关闭声音。

### 六款主题的专属效果

- 默认：四色粒子两波共 28 颗。

- 像素：14 颗方形粒子（`square` + `flat`）+ 现场合成的 8-bit 三连音（C6–E6–G6，方波、55ms 一个）。

- 小票：把状态行那句话逐字「打」出来（每字 28–52ms，整句约 0.5s），末尾方块光标硬闪两下后收笔还原。 放弃「吐纸」是因为 344×439 的弹窗里没有空地（下方是状态与预览，上方只剩 13px），纸必然遮挡内容；用打印「动作」当反馈不新增像素。

- 孟菲斯：七件几何（圆 / 三角 / 方 / 锯齿 / 菱形，1.5px 黑描边）错峰 18ms 向上撒开，飞完即撤。

- 包豪斯：9 条竖线 + 2 条横线的 1px 网格，黑版从左压满版面，左侧顶起 6px 黄缝，黑底浮出白字与红黄蓝色标，停一拍后向右抽出。

- 标签：像素对勾 + 几何爆破（工业警示标签配色）。斜切警示黄板从左扫入（190ms），12 块 9px 黑方块按落笔顺序逐块弹进 7×5 网格拼成像素对勾；拼完轻弹一下再缩掉，同时按钮四角弹出黑色印刷套准标记（挂在卡片层，压在按钮四角外侧），8 个黑黄白硬边图形（圆 / 感叹号警示三角 / 半圆 / 菱形 / 线纹标签方块 / 圆环 / 十字 / 四角星）从按钮中心向上扇形炸开；停一拍后黄板向右扫出，总长约 1s。黄板留在按钮内由按钮直角裁切；像素对勾、套准标记与几何块挂在卡片层，对勾撑满按钮高度并压过上下边缘。无文案，不随语言变化。选框选中时警示黄由 `::before` 从左刷入（`manual-chip-swipe`），选框同时轻弹（`manual-chip-pop`）；按下有回弹，reduced-motion 下全部关闭。

所有图形临时创建、播完即删；反馈层 `pointer-events: none`，不挡操作。

### 主题预览

Alt（Mac 上 Option）+ 单击主题按钮：只演该主题那一段，不演按钮回弹与扫光（那代表「点击生效」），不切主题、不写设置、不写剪贴板、不算一次复制；声音照旧先播。主题单击本身是即时生效并落盘，没有延迟判定窗口。

### 音效配方

全部 WebAudio 现场合成，不打包音频文件；开关在 `play()` 统一检查，关闭时不创建 `AudioContext`。

- 默认：A5 → E6 两记正弦，干净的五度。

- 像素：C6–E6–G6 三记方波，8-bit 过关音。

- 小票：2600Hz 带通白噪声走纸 200ms，加三记 12ms 高频点阵击打。

- 孟菲斯：三角波木琴三跳 E5→B5→E6，末音下滑。

- 包豪斯：190→110Hz、150→85Hz 两记压印，加一记 1568Hz 轻响，分别踩在网格、黑墨、黄缝三个节点。

- 标签：880 / 1174.7Hz 两记 30ms 方波（落笔），587.3→880Hz 三角波（收笔），最后 1760Hz 轻方波定音。

- 失败：196→165Hz、155→118Hz 两记下沉三角波，与成功音一律上行相反。

### 焦点与可访问性

- 焦点环由 `focusRing.ts` 在根元素写 `data-kbd`，CSS 用 `[data-kbd] … :focus-visible` 绘制。不能只看 `:focus-visible`：弹窗打开时的程序化聚焦也会被判成键盘焦点。

- 复制按钮忙碌时用 `aria-disabled="true"` 保持可聚焦，配合 `pointer-events: none` 防悬停与重复点击。

- 语言切换重建菜单项会让焦点掉到 `body`，`handleLocaleChange` 在 `finally` 里归还焦点。

- 语言菜单展开后焦点移到当前选中的 radio，方向键沿用原生 radio 行为；菜单展开时 `Esc` 先 `preventDefault()` 再收菜单并归还焦点，菜单收起后 `Esc` 才关闭弹窗（真实动作弹窗里不取消默认行为会被 Chrome 直接关掉）。

- 复制期间鼠标点主题/音效/可读开关不抢走复制按钮的焦点（`keepFocusOnMouseDown`）。

- 状态行是 `role="status"` 实时区域，始终留在页面与无障碍树里：空着只清文本，不用 `display:none`，否则先隐藏再写文案时读屏不会播报。

## 测试策略

`tests/` 覆盖 `domain` 与 `services` 两层，外加音效层配方和弹窗 UI 的交互编排（jsdom）；浏览器能力（`chrome.*`、`AudioContext`、`Element.animate`、`canvas-confetti`）一律打桩。另有一组针对构建产物结构的静态断言：

<!-- prettier-ignore -->
| 测试文件 | 覆盖内容 |
| --- | --- |
| `linkFormat.test.ts` | 5 种格式输出、Markdown/HTML 转义边界（含 `<` `>` `&`）、`isLinkFormat` 含原型键 |
| `i18n.test.ts` | 5 语言文案完整性与占位符一致性、`t()` 插值、`detectLocale()` 探测（含 Hans/Hant 优先级）、目录名映射 |
| `errors.test.ts` | 5 个错误码 × 5 语言可翻译、无残留占位符、普通 Error 兜底 |
| `storage.test.ts` | 一次读取全部键、逐项校验回退、首装语言探测、读取失败兜底、写入失败抛错 |
| `currentPage.test.ts` | 标题压缩空白、Cc/Cf 与双向控制符过滤、组合 emoji 保留、空标题回退主机名、受保护页面抛错 |
| `clipboard.test.ts` | 写入成功/被拒、缺少 Clipboard API、非字符串参数 |
| `settings.test.ts` | 默认设置结构与取值（含音效默认开启） |
| `sound.test.ts` | 六款主题的音高 / 波形 / 噪声中心频率（标签含定音第四声）、失败音与成功音不撞车、开关关闭后静默 |
| `urlReadable.test.ts` | 汉字 / 日文 / 韩文 / 重音字母 / emoji（含 ZWJ 组合）还原、符号类编码与 base64 签名不动、截断编码与非法序列不抛错 |
| `theme.test.ts` | 六款主题顺序、默认值、`isTheme` 对非法值与原型键的拒绝 |
| `copyText.test.ts` | 前后缀包在最外层、可读开关只改 URL、五种格式与格式层逐一对照、`%20` 保持编码 |
| `keyboard.test.ts` | 回车归属：下拉框 / 多行输入 / 按钮 / 语言菜单让出，单行输入框与普通容器接住 |
| `popupFeedback.test.ts` | 小票主题逐字打印与收笔、旧定时器不覆盖新文案、连点复制的动画收尾、标签黄板 / 12 块像素对勾 / 4 套准标记 / 8 几何块的结构（jsdom） |
| `popupApp.test.ts` | 落盘失败不阻断复制、复制与切语言的焦点保持、语言菜单展开焦点与 Esc、设置写入串行队列与失败不卡后续、主题单击即时应用与 Alt/Option 预览、关窗补存（jsdom） |
| `manifest.test.ts` | MV3、`__MSG__` 与 `_locales` 键对齐、`default_locale`、权限白名单、图标与入口、版本占位与构建注入、`elements.ts` 依赖的全部 DOM id |
| `alias.test.ts` | `alias.ts` 与两份 tsconfig 的 `paths` 一致，改别名忘了同步就变红 |
| `e2e/smoke.spec.ts` | 真实 Chromium 加载 `dist/` 扩展：弹窗布局与启动焦点、空状态行无障碍树、五种语言排版不溢出截断、六款主题样式与存储落盘、语言菜单焦点/方向键/Esc 与 Enter 复制、受保护页面失败提示、无未捕获异常（Playwright） |

`manifest.test.ts` 直接读 `src/public/`，拦三类高频错误：漏翻某个语言的键、多申请权限、图标或弹窗路径写错。 它还会从 `elements.ts` 抽出全部 `getEl("...")` 的 id 逐个核对 `popup.html`。

> [!WARNING]
> `elements` 在模块加载阶段查 DOM，id 写错会直接白屏。

UI 层里能脱离浏览器验证的部分已抽到 `domain/`：`copyText.ts`、`keyboard.ts` 都是纯函数。 弹窗的交互编排用 jsdom 跑在 `popupApp.test.ts` / `popupFeedback.test.ts` 里（文件级 `@vitest-environment jsdom`），计时器用假定时器推进。 真实排版、主题样式与 Chrome 的默认焦点规则由 `tests/e2e/smoke.spec.ts` 在真实 Chromium 里验证；六款主题的视觉细节与音效听感仍需发版前手动检查。

> [!NOTE]
> `e2e/smoke.spec.ts` 由 `npm run test:smoke` 单独运行（先构建），不进入 `npm test`。用例把 `dist/` 复制到临时目录并**只给测试副本**默认临时加上 `tabs` 权限：`chrome.action.openPopup()` 不算用户手势，不会授予 `activeTab`，否则弹窗读不到活动标签页的 URL；受保护页面用例则用一份不带 `tabs` 的副本在 `chrome://version` 上复现拿不到 URL 的失败路径。正式产物的权限白名单仍由 `manifest.test.ts` 守护。扩展没有 background service worker，拿不到 worker URL 里的 id，用例按 Chromium 规则从目录路径的 SHA-256 推算扩展 id，再通过 browser 级 CDP 附着到真正的动作弹窗。

## 实现权衡与已知限制（开发向）

- 弹窗先渲染简体中文静态文本，脚本执行后替换为目标语言，非中文用户可能看到极短闪动。

- 主题要等存储读完才挂到 `<html>`，像素 / 小票 / 孟菲斯用户可能看到第一帧浅色底；与上一条同源，通常几毫秒。

- 像素风只是视觉模拟：中文实际是系统黑体加宽字距，没有真正加载点阵字体。

- 音效靠 WebAudio 合成，不支持或被策略拦下时静默跳过；最长的是包豪斯（约 660ms），按 Esc 立即关窗会被截断。

- 可读链接默认开启，极少数只认纯 ASCII 的老服务端可能出问题；关掉开关即恢复与地址栏一致的编码。

- 前缀 / 后缀在失焦或回车时写入，输入过程有 400ms 防抖，关窗前在 `pagehide` / `visibilitychange` 补存一次；仅进程被强杀时可能丢最后几百毫秒。

- `_locales` 的 `default_locale` 是 `zh_CN`，不支持的语言显示简体中文；若要英文需与 `DEFAULT_LOCALE` 同步修改。

## 文档维护

- README：用户向（功能概览、安装、权限、已知限制、License）。新增用户可见能力时更新。

- AGENTS.md：开发向（本文件）。改动架构、流程、测试或实现细节时更新。

- 同一事实只在一处详细描述，另一处用一句话概括并链接过来，避免两份文档漂移。

- 两份文档共用一套排版规则，改完跑 `npm run format:check` 确认 Prettier 不会改写版式：
  - 表格用紧凑写法（`| a | b |` 配 `| --- | --- |`），不靠补空格对齐列宽；表格上方加 `<!-- prettier-ignore -->`，否则 Prettier 会重新对齐、把列宽撑开。

  - 列表用松散写法：项之间空一行，嵌套列表同理；只作索引用的列表（如目录）例外，保持紧凑。

  - `。` `？` `！` 后接内容时留一个空格；`**加粗**` 与 `[链接](url)` 紧邻正文时两侧各留一个空格，紧邻全角标点则不补。

  - 需要强调的风险与前提用 GitHub Alerts（`> [!NOTE]`、`[!TIP]`、`[!IMPORTANT]`、`[!WARNING]`、`[!CAUTION]`），类型名必须大写且单独成行，不用加粗或「注意：」开头。

  - 标题只用一至三级；四级及以下的细分小节写成 `▋ **标题名**`，不出现 `####`、`#####`、`######`。
