# Copy Markdown Link

[![CI](https://github.com/ryugaku-hb/copy-markdown-link/actions/workflows/ci.yml/badge.svg)](https://github.com/ryugaku-hb/copy-markdown-link/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

一个 Chrome 扩展（Manifest V3）：把当前页面一键复制成 Markdown 链接，粘贴到笔记、文档、聊天窗口里即可。

## 1. 功能

- **一键复制**：点击工具栏图标，在弹窗里点「复制链接」，复制的是**当前活动标签页**的标题和 URL
- **五种链接格式**：

  | 格式                      | 复制结果                                              |
  | ------------------------- | ----------------------------------------------------- |
  | Markdown                  | `[标题](https://example.com)`                         |
  | Markdown（带 title 属性） | `[标题](https://example.com "标题")`                  |
  | 空文本链接                | `[](https://example.com "标题")`                      |
  | 纯 URL                    | `https://example.com`                                 |
  | HTML                      | `<a href="https://example.com" title="标题">标题</a>` |

- **前缀 / 后缀**：给结果加固定装饰，例如前缀 `★ `、后缀 ` 🔗`
- **五种界面语言**：简体中文（默认）、繁體中文、English、日本語、한국어。点弹窗标题行右侧的地球按钮（图标后跟当前语言短码，如 `中`）弹出语言菜单，选择后立即生效
- **首次安装自动匹配语言**：从没选过语言时，按浏览器界面语言（`chrome.i18n.getUILanguage()`）猜一个；扩展自身的名称与描述也用 Chrome 原生 `_locales` 本地化，`chrome://extensions` 列表和商店页跟着浏览器语言走。手动选过语言后完全以存储为准
- **六款主题**：默认（浅色）、像素风、小票风、孟菲斯、包豪斯、手册风。弹窗里「主题」按三列排成两行，点一下立即换肤并保存；像素风是米黄纸底 + 点阵 + 直角墨线，小票风是纸白卡片 + 齿孔，孟菲斯是黑描边 + 黄粉撞色，包豪斯是原色块 + 直角硬投影，手册风是白纸蓝黄双色，全部由 CSS 画出，不加载外部字体或图片
- **设置本地保存**：格式、前缀、后缀、界面语言、主题、音效开关与可读链接开关存在 `chrome.storage.local`，改动即写入，不上传任何数据
- **版本号可见**：弹窗底部居中显示 `v1.1.10` 这样的当前版本（上方一条细分隔线），取自 `package.json`，构建时由 Vite `define` 编译成字面量（`src/public/manifest.json` 里的 `version` 固定写占位 `0.0.0`，发布版本只由构建注入，有测试拦截回填）；点过一次「复制链接」后，版本号先淡出（90ms）、再把占位高度收拢（160ms，延迟 60ms 起步），把空间让给状态与预览
- **键盘操作**：弹窗打开即把焦点放在「复制链接」上，按回车就能复制——焦点在别处（点过空白、刚关掉菜单）也照样生效；焦点环只在按过 `Tab` 之后才画（弹窗打开时的自动聚焦是脚本发起的，Chrome 会误判成键盘焦点，一进来就顶一圈高亮；鼠标点过之后就撤掉）。按 Esc 关掉弹窗，语言菜单展开时 Esc 只收菜单，再按一次才关窗。下拉框上的回车仍用于展开选项，输入法选词时的回车不会触发复制
- **界面动效**：弹窗打开时各区块错峰入场；复制成功时按钮按下再回弹、扫过一道光（包豪斯与手册两款关掉了这道光，免得白色高光掠过黑版和白带），卡片亮起一圈绿光环，随后交给当前主题补上自己的那一下（见下条）；复制失败时整张卡片左右轻微抖动；语言菜单弹性展开并逐项浮现，切换语言时文案淡入淡出。编排全部基于浏览器原生 Web Animations API（`Element.animate`），不引入动画库；只有默认与像素两款主题的粒子用 3 kB 的 `canvas-confetti`。系统开启「减少动态效果」（`prefers-reduced-motion: reduce`）时跳过全部动画，**但不会连声音一起关掉**——那是视觉偏好，不是听觉偏好
- **主题即行为**：复制成功的反馈跟着主题换。通用层只表达「被接收了」（按钮回弹、光扫、绿光环），「怎么庆祝」由主题决定：
  - 默认：四色粒子两波共 28 颗
  - 像素：14 颗方形粒子（`square` + `flat`）+ 现场合成的 8-bit 三连音（C6–E6–G6，方波、55ms 一个）
  - 小票：把状态行那句确认一个字一个字「打」出来（每字 28–52ms，整句控制在 0.5s），末尾跟一个方块光标硬闪两下，再收笔还原。放弃「吐一张纸」是因为这块 344×439 的弹窗里没有空地——按钮下方是状态行与预览、上方只剩 13px，纸一定会盖住点什么；改成用打印机的**动作**当反馈，不新增任何像素尺寸，也就没有遮挡
  - 孟菲斯：七件几何（圆 / 三角 / 方 / 锯齿 / 菱形，各带 1.5px 黑描边）错峰 18ms 向上撒开，飞完即撤
  - 包豪斯：先铺 9 条竖线 + 2 条横线的 1px 网格，一块黑版从左向右把版面压满，左侧顶起一条 6px 黄缝，黑底上浮出白字与红黄蓝三颗色标；停一拍后整层向右抽出
  - 手册：一条白底、1px 蓝框、右端斜切的标签带从左侧滑入贴住按钮，写着 COPIED 与一个蓝勾，像标签机打好一张贴上去；停一拍后滑出右侧

  所有图形都临时创建、播完即删，反馈层 `pointer-events: none` 不挡任何操作，也为六款主题省掉了新增文案

- **主题反馈预览**：想看清一款主题的回礼，不用真的复制一次——按住 Alt（Mac 上 Option）单击那枚主题按钮就演一遍。只演主题自己那一段，不演按钮回弹与光扫（那两下代表「这次点击生效了」，用在预览里会误导），也不切主题、不写设置、不写剪贴板、不算一次复制；声音照旧先播
- **可读链接，可关**：复制出去的链接里，用百分号编码写成的**文字**会被还原成看得懂的样子（中文、日文、韩文、俄文、重音字母、emoji 都算——凡是 UTF-8 多字节字符）——维基百科的 `/wiki/%E4%B8%AD%E6%96%87` 复制出来就是 `/wiki/中文`。只动文字、不动符号：`%20`（空格）、`%2B`（加号）、`%26`（`&`）、`%2F`（斜杠）一律保持编码，签名与 token 因此天然不受影响——它们全是 ASCII，压根不在还原范围内。开关在「链接格式」标签行右端，图标就是一个「%」——关掉时被一道横线划断（% 自带一条斜线，同向再压一条会在 16px 下糊成一片，所以用与它正交的横线）
- **六款音效，可关**：每款主题的「复制成功」都有一记专属声音，与画面同一拍起播，全部用 WebAudio 现场合成——不往包里塞音频文件，也不发网络请求：
  - 默认：A5 → E6 两记正弦，干净的五度
  - 像素：C6–E6–G6 三记方波，8-bit 的过关音
  - 小票：2600Hz 带通白噪声走纸 200ms，加三记 12ms 高频点阵击打
  - 孟菲斯：三角波木琴三跳 E5→B5→E6，末音下滑
  - 包豪斯：190→110Hz、150→85Hz 两记压印，加一记 1568Hz 轻响，分别踩在网格、黑墨、黄缝三个节点上
  - 手册：1480 / 1100Hz 两记 30ms 方波（走纸齿轮），接 300→210Hz 正弦（贴标签）

  主题标签行右端有一枚喇叭开关（`role="switch"`，读屏会念出开与关）。关掉后所有音效静默，连 `AudioContext` 都不创建；重新打开时会当场放一声当前主题的音效。开关存在 `sound` 字段里，默认开启。**复制失败**也有一记声音：196→165Hz、155→118Hz 两记下沉的三角波，与六款一律上行的成功音在方向上对立；失败音不随主题变化，但同样受开关约束

- **权限最小化**：只用 `activeTab` 临时读取当前标签页的标题和 URL，不申请任何全站读取权限；另需 `clipboardWrite`（写剪贴板）和 `storage`（存设置）

## 2. 环境要求

- Node.js **20.19+** 或 **22.12+**（Vite 7 的要求）
- npm（随 Node 附带）

## 3. 开发与构建

```bash
# 安装依赖
npm install

# 启动开发服务器（在浏览器里预览 popup 页面）
npm run dev

# 构建扩展，产物输出到 dist/
npm run build

# 构建并打包成可上传 Web Store 的 zip（输出到 release/）
npm run package

# 类型检查（tsc -b，检查源码与测试/配置两个工程，不产出文件）
npm run typecheck

# 代码质量检查（ESLint，不自动修改代码）
npm run lint

# 同上，并自动修复可修的项
npm run lint:fix

# 运行单元测试（Vitest，跑一次）
npm test

# 测试监听模式，改代码自动重跑
npm run test:watch

# 用 Prettier 格式化整个项目（会改写文件）
npm run format

# 只检查格式是否合规，不改文件（CI 用的就是这条）
npm run format:check
```

| 命令                   | 作用                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`          | Vite 开发服务器，改代码即时热更新；预览地址 `http://localhost:5173/popup/popup.html`（构建根目录是 `src`，所以要带上 `popup/` 这一段） |
| `npm run build`        | 打包到 `dist/`，同时复制 `src/public/` 下的 manifest、图标与 `_locales`                                                                |
| `npm run package`      | 构建后把 `dist/` 压成 `release/copy-markdown-link-<version>.zip`，可直接上传商店                                                       |
| `npm run typecheck`    | 只做类型检查（`tsc -b`，分别检查源码与 `tests/`、构建配置两个工程），适合提交前跑一遍                                                  |
| `npm run lint`         | ESLint（扁平配置，`src` 开启类型感知规则），代码质量不过就报错                                                                         |
| `npm run lint:fix`     | 同 `lint`，并自动修复可修的项（如 `import type`、未使用变量）                                                                          |
| `npm test`             | Vitest 跑一次全部单元测试                                                                                                              |
| `npm run test:watch`   | Vitest 监听模式，改代码自动重跑                                                                                                        |
| `npm run format`       | 按 `.prettierrc` + `.prettierignore` 统一格式并改写文件（含 import 自动排序）                                                          |
| `npm run format:check` | 只检查格式是否合规、不改文件，退出码与 CI 一致                                                                                         |

### 持续集成

`.github/workflows/ci.yml` 会在每次 push 和每个 PR 上依次执行：`npm ci` → `npm run typecheck` → `npm run lint` → `npm run format:check` → `npm run build` → `npm test`。任一步失败即为红灯，不必靠本地记得手动跑。分工上，**ESLint 管代码质量**（未 await 的 Promise、未使用变量、`import type` 等），**Prettier 管格式**，两者不重叠。构建排在测试之前不是笔误：`manifest.test.ts` 里「产物 version 等于 package.json」的断言需要读取 `dist/`，顺序颠倒会让它在 CI 上永远被静默跳过。

### 发布打包

`npm run package` 会先构建，再用 `scripts/package.mjs` 把 `dist/` 打成 `release/copy-markdown-link-<version>.zip`。压缩包内 `manifest.json` 位于根目录（Web Store 的要求），版本号取自 `package.json`。`release/` 已加入 `.gitignore`。

### 发布版本（GitHub Release）

发布由 `.github/workflows/release.yml` 自动完成，只需推一个 `v*` 标签：

```bash
npm version 1.1.10 --no-git-tag-version   # 改版本号
git commit -am "chore: 版本号升至 1.1.10"
git tag -a v1.1.10 -m "v1.1.10"            # 附注标签，与历史标签保持一致
git push && git push origin v1.1.10       # 推标签即触发发布
```

工作流会校验「tag 名」与 `package.json` 的 version 是否一致（不一致直接失败），再跑类型检查、代码检查与测试，最后构建、打包并把 zip 附到 Release。说明由 `scripts/release-notes.mjs` 按提交前缀归类生成：`feat:` → 新功能、`fix:` → 修复、`docs:` → 文档，依次类推，末尾附上一版本到本版本的完整对比链接。发布记录见仓库的 **Releases** 页面。

### 测试范围

`tests/` 覆盖了 `domain` 与 `services` 两层，外加音效层的配方和弹窗 UI 的交互编排（jsdom），浏览器能力（`chrome.*`、`AudioContext`、`Element.animate`）一律用 `vi.stubGlobal` 打桩；另有一组针对**构建产物结构**的静态断言：

| 测试文件                | 覆盖内容                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `linkFormat.test.ts`    | 5 种格式输出、Markdown/HTML 转义边界（含 `<` `>` `&`）、`isLinkFormat` 含原型键                                                    |
| `i18n.test.ts`          | 5 语言文案完整性与占位符一致性、`t()` 插值、`detectLocale()` 探测（含 Hans/Hant 优先级）、目录名映射                               |
| `errors.test.ts`        | 5 个错误码 × 5 语言可翻译、无残留占位符、普通 Error 兜底                                                                           |
| `storage.test.ts`       | 一次读取全部键、逐项校验回退、首装语言探测、读取失败兜底、写入失败抛错                                                             |
| `currentPage.test.ts`   | 标题压缩空白、Cc/Cf 与双向控制符过滤、组合 emoji 保留、空标题回退主机名、受保护页面抛错                                            |
| `clipboard.test.ts`     | 写入成功/被拒、缺少 Clipboard API、非字符串参数                                                                                    |
| `settings.test.ts`      | 默认设置结构与取值（含音效默认开启）                                                                                               |
| `sound.test.ts`         | 六款主题的音高 / 波形 / 噪声中心频率、失败音与成功音不撞车、开关关闭后静默                                                         |
| `urlReadable.test.ts`   | 汉字 / 日文 / 韩文 / 重音字母 / emoji（含 ZWJ 组合）还原、符号类编码与 base64 签名不动、截断编码与非法序列不抛错                   |
| `theme.test.ts`         | 六款主题顺序、默认值、`isTheme` 对非法值与原型键的拒绝                                                                             |
| `copyText.test.ts`      | 前后缀包在最外层、可读开关只改 URL、五种格式与格式层逐一对照、`%20` 保持编码                                                       |
| `keyboard.test.ts`      | 回车归属：下拉框 / 多行输入 / 按钮 / 语言菜单让出，单行输入框与普通容器接住                                                        |
| `popupFeedback.test.ts` | 小票主题逐字打印与收笔、旧定时器不覆盖新文案、连点复制的动画收尾互不掐断（jsdom）                                                  |
| `popupApp.test.ts`      | 落盘失败不阻断复制、复制与切语言的焦点保持、主题单击即时应用与 Alt/Option 预览、关窗补存（jsdom）                                  |
| `manifest.test.ts`      | MV3、`__MSG__` 与 `_locales` 键对齐、`default_locale`、权限白名单、图标与入口、版本占位与构建注入、`elements.ts` 依赖的全部 DOM id |
| `alias.test.ts`         | `alias.ts` 与两份 tsconfig 的 `paths` 一致，改别名忘了同步就变红                                                                   |

`manifest.test.ts` 直接读 `src/public/`，改 manifest 时最容易犯的三类错误——漏翻某个语言的键、多申请一个权限、图标或弹窗路径写错——都会在 CI 里直接变红，而不是等加载扩展时才发现。它还会从 `elements.ts` 里抽出全部 `getEl("...")` 的 id 逐个核对 `popup.html`：`elements` 在模块加载阶段就查询 DOM，id 写错会让弹窗直接白屏，这类错误现在也在 CI 阶段拦下。

UI 层里能脱离浏览器验证的部分已经抽到 `domain/`：`copyText.ts`（复制内容的组装）、`keyboard.ts`（回车的归属规则）都是纯函数，测试直接跑在 node 环境。弹窗的交互编排——复制主流程、焦点归还、主题与语言菜单、关窗补存——用 jsdom 跑在 `popupApp.test.ts` / `popupFeedback.test.ts` 里（文件级 `@vitest-environment jsdom`），计时器用假定时器推进。仍然只能手动加载扩展验证的是真实排版、样式与 Chrome 的默认焦点规则：jsdom 不算布局，也不还原浏览器在控件被禁用时的焦点行为。

> **注意**：`npm run dev` 里的页面是普通网页环境，没有 `chrome.*` API，复制功能不可用，只能用来调弹窗的样式和布局。要测真实功能，请用下面的「加载未打包扩展」方式。

## 4. 加载到 Chrome（开发模式）

1. 先构建一次：`npm run build`
2. 打开 `chrome://extensions`
3. 右上角打开 **开发者模式**
4. 点 **加载已解压的扩展程序**，选择项目下的 **`dist`** 目录（不是项目根目录）
5. 在工具栏固定扩展图标，点图标即可使用

修改代码后：重新 `npm run build`，然后在扩展卡片上点 **刷新**（↻），再重新打开弹窗。

## 5. 目录结构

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
│   │       ├── themeEffects.ts  # 主题化反馈：逐字打印 / 几何撒片 / 网格填墨 / 标签带
│   │       ├── typingStatus.ts  # 小票逐字打印的状态与计时器收尾
│   │       ├── sound.ts         # 六款主题的音效、失败音与开关（WebAudio 现场合成）
│   │       └── popupApp.ts      # 启动、切换语言与复制主流程编排
│   └── public/
│       ├── manifest.json        # 扩展清单（version 由构建从 package.json 注入）
│       ├── _locales/            # Chrome 原生 i18n：五语言的名称 / 描述 / 按钮标题
│       └── icons/               # 16 / 32 / 48 / 128 px 图标
├── tests/                       # Vitest 单元测试（domain + services + 弹窗 UI + manifest 结构）
│   ├── linkFormat.test.ts       # 格式输出与转义边界
│   ├── i18n.test.ts             # 五语言文案完整性与语言探测
│   ├── errors.test.ts           # 错误码 × 语言的翻译
│   ├── storage.test.ts          # 设置读写、校验、首装语言探测与失败兜底
│   ├── currentPage.test.ts      # 标签页信息与标题规整
│   ├── clipboard.test.ts        # 剪贴板成功/失败分支
│   ├── settings.test.ts         # 默认设置与音效默认值
│   ├── sound.test.ts            # 六款音效配方、失败音与开关
│   ├── urlReadable.test.ts      # 链接可读化：该还原的还原、符号一个不动、坏输入不闯祸
│   ├── theme.test.ts            # 主题清单、默认值与类型守卫
│   ├── popupFeedback.test.ts    # 小票逐字打印与连点动画收尾（jsdom）
│   ├── popupApp.test.ts         # 复制主流程、焦点、主题与关窗补存（jsdom）
│   ├── alias.test.ts            # 别名与 tsconfig paths 的一致性
│   └── manifest.test.ts         # manifest 结构、_locales 对齐与权限白名单
├── dist/                        # 构建产物（已 gitignore）
├── release/                     # 发布 zip（已 gitignore）
├── scripts/package.mjs          # 把 dist 打成 Web Store 可上传的 zip
├── scripts/release-notes.mjs    # 按提交前缀归类生成 Release 说明
├── LICENSE                      # MIT
├── .github/workflows/ci.yml     # 持续集成：类型 / 代码 / 测试 / 格式 / 构建
├── .github/workflows/release.yml # 推 v* 标签：校验版本一致、构建、发 Release
├── eslint.config.mjs            # ESLint 扁平配置（src 开启类型感知规则）
├── alias.ts                     # `@` 别名的唯一来源（vite / vitest 共用，两份 tsconfig 由测试盯住）
├── vitest.config.ts             # 测试配置（node 环境 + @ 别名）
├── vite.config.ts               # 单入口（popup）、构建时注入 manifest 版本、@ 路径别名
├── tsconfig.json                # 解决方案入口：只串起下面两个子工程
├── tsconfig.app.json            # 源码工程（strict、@/* 别名、只含 browser + chrome 类型）
├── tsconfig.node.json           # 测试与配置工程（可含 node 类型）
└── package.json
```

分层约定：`domain` 可被任意层引用；`services` 只依赖 `domain`；`popup/ui` 依赖上面两层，并独占 DOM 操作。跨层引用统一用 `@/...`（如 `@/services/storage`），同层内用相对路径。

## 6. 界面语言

| 语言     | 代码    | 菜单显示 | 按钮短码 |
| -------- | ------- | -------- | -------- |
| 简体中文 | `zh-CN` | 简体中文 | 中       |
| 繁体中文 | `zh-TW` | 繁體中文 | 繁       |
| 英语     | `en`    | English  | EN       |
| 日语     | `ja`    | 日本語   | 日       |
| 韩语     | `ko`    | 한국어   | 한       |

- **默认语言**：从没选过语言时，按浏览器界面语言猜一次——`chrome.i18n.getUILanguage()` 取到 `zh-TW` / `zh-HK` / `zh-MO` / `zh-Hant` 归为繁體中文，其余按主语言标签匹配 `ja` / `ko` / `en` / `zh`；识别不出（如 `fr-FR`）或存储里的值非法时回退到简体中文
- **存储优先**：`chrome.storage.local` 里一旦有合法的 `locale` 就以它为准（切换语言时立即写入，点「复制链接」时也会连同其他设置一起落盘），此后浏览器语言变化不再影响界面
- **切换位置**：弹窗标题行右侧的按钮，由线框地球图标与当前语言短码组成（`中` / `繁` / `EN` / `日` / `한`）。点击后在小面板里列出五种语言全名（原生单选框，支持方向键切换，选中项行尾打勾），选中即应用并收起面板；点击面板外部或按 Esc 也会收起。按钮整体约 38×26px，与标题同行，不会挤压副标题或主流程的布局；短码让用户一眼看出当前是哪种语言，也让切换语言时按钮宽度几乎不跳动
- **持久化**：切换语言后立即写入 `chrome.storage.local` 的 `locale` 字段，下次打开弹窗按保存值渲染；链接格式、前缀、后缀、主题同样是即时保存（下拉框选中另一项、输入框失去焦点或按回车、点主题按钮时写入），点「复制链接」时再做一次兜底写入
- **实现方式**：`domain/i18n.ts` 维护五份文案表，HTML 用 `data-i18n` / `data-i18n-placeholder` / `data-i18n-aria-label` 标记，`ui/localize.ts` 负责写回 DOM；服务层抛 `AppError` 错误码，由 `localizeError()` 按当前语言翻译，因此错误提示也会跟随语言变化
- **扩展名称与描述**：`src/public/_locales/<语言>/messages.json` 提供五语言文案，manifest 用 `__MSG_extName__` / `__MSG_extDescription__` / `__MSG_actionTitle__` 引用，`chrome://extensions` 列表、右键菜单与商店页由 Chrome 按浏览器语言自动选择。`default_locale` 为 `zh_CN`，未被覆盖的语言显示简体中文。两套体系靠 `domain/i18n.ts` 的 `CHROME_LOCALES`（`zh-CN` ↔ `zh_CN`）对齐，`manifest.test.ts` 会校验目录集合与键集合完全一致

## 7. 界面主题

| 主题   | 标识      | 观感                                             |
| ------ | --------- | ------------------------------------------------ |
| 默认   | `default` | 原来的浅色卡片，灰白底、绿色主按钮               |
| 像素   | `pixel`   | 米黄纸底、点阵背景、直角墨线框、硬阴影、等宽字体 |
| 小票   | `receipt` | 纸白卡片、上下齿孔、虚线分隔、黑色合计行、等宽字 |
| 孟菲斯 | `memphis` | 白底 3px 黑描边、黄粉撞色、胶囊按钮、硬偏移投影  |
| 包豪斯 | `bauhaus` | 米色纸面、顶边红带、原色块、直角、黑色硬投影     |
| 手册   | `manual`  | 白纸、蓝色顶边条与主按钮、黄色高亮、步骤圆点     |

- **切换位置**：表单里「主题」三列两行共六枚等宽按钮（344px 下每枚约 91px），选中的那枚用主题色填充；点击即应用并写入 `chrome.storage.local` 的 `theme` 字段，重复点当前主题不会白白写一次存储。按住 Alt（Mac 上 Option）单击任一按钮会就地预览该主题的复制反馈（见「功能」里的说明），「主题」标签行右端还有一枚音效开关
- **实现方式**：状态挂在 `<html data-theme="...">` 上，配色全部落在 `styles/theme.css` 的变量覆盖（`--color-*`、`--radius-*`、`--shadow-*`）里，组件规则一行都不用改；少数没法用变量表达的地方（下拉箭头的内嵌 SVG、像素按钮的按压位移、小票风的齿孔与合计行、孟菲斯与包豪斯的硬偏移投影、手册风的蓝黄双色）单独写选择器。新增一款主题只需加一段变量覆盖
- **不加载外部资源**：像素风的点阵是 `radial-gradient` 平铺，小票风的齿孔是两排 `radial-gradient` 打的缺口，孟菲斯与包豪斯的投影是 `box-shadow`，字体只用系统等宽字体，扩展依旧不发起任何网络请求
- **非法值回退**：存储里的 `theme` 不在六款之内时按「默认」渲染，由 `isTheme()` 守门（`tests/theme.test.ts` 覆盖，含 `toString` 这类原型键）
- **按钮排成三列两行**：六枚排一行每枚只剩 52px，日文「バウハウス」「マニュアル」会折行，所以用 `grid-template-columns: repeat(3, minmax(0, 1fr))` 排两行；主题按钮保持 11px 字号并禁止折行（`white-space: nowrap`），单枚 29px、两行连间距共 63px，弹窗整体高 439px

## 8. 权限说明

| 权限             | 用途                                                         |
| ---------------- | ------------------------------------------------------------ |
| `activeTab`      | 用户点击扩展时临时获得当前标签页的访问权，用于读取标题和 URL |
| `clipboardWrite` | 向系统剪贴板写入文本                                         |
| `storage`        | 保存格式、前缀、后缀、界面语言、主题、音效与可读链接开关     |

扩展不发起任何网络请求，也没有统计上报；所有设置只存在本机浏览器中。

## 9. 已知限制

- `chrome://`、`edge://`、`about:`、扩展商店等受保护页面无法读取内容，会提示复制失败
- 前缀 / 后缀在输入框失焦或按回车时即时写入存储，输入过程中另有 400ms 防抖兜底；关窗前还会在 `pagehide` / `visibilitychange` 时补存一次。只有进程被强杀（如浏览器崩溃）时，最后几百毫秒的改动才可能丢失
- 弹窗打开时会先渲染一份简体中文静态文本，脚本执行后立刻替换为目标语言（已保存的，或按浏览器语言探测出的），非中文用户可能看到极短闪动
- 主题要等存储读完才挂到 `<html>` 上，选像素风 / 小票风 / 孟菲斯的用户在第一帧可能看到浅色底一闪，和上一条同源；存储读取只需几毫秒，通常察觉不到
- 像素风只做视觉模拟：字体回落到系统等宽字体（中文实际是系统黑体加宽字距），并没有真正加载点阵字体
- 音效靠 WebAudio 现场合成，环境不支持或被策略拦下时静默跳过，不影响复制流程；浏览器要求先有一次用户手势才允许出声——这里的每个音效都由点击触发，天然满足
- 音效最长的是包豪斯（约 660ms），按 Esc 立刻关弹窗会把它拦腰截断；这与动画被截断是同一回事，弹窗一关就什么都不剩
- 可读链接默认开启，还原后的地址在极少数只认纯 ASCII 的老服务端上可能出问题（现代浏览器与服务器都按 IRI 处理，通常无碍）。遇到这种情况把「链接格式」右侧的「中」字开关关掉即可，复制内容会回到与地址栏完全一致的原样
- `_locales` 的 `default_locale` 是 `zh_CN`：浏览器语言不在支持的五种之内时，扩展名与描述显示简体中文。若更希望这类用户看到英文，把 `default_locale` 改成 `en` 即可（但需与 `DEFAULT_LOCALE` 保持一致，`manifest.test.ts` 会拦住不一致的改动）

## 10. License

[MIT](./LICENSE)
