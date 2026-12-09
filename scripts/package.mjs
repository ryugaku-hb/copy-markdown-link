/**
 * @fileoverview 把 `dist/` 打包成可直接上传 Chrome Web Store 的 zip。
 *
 * 用法：`npm run package`（实际执行 `node scripts/package.mjs`）；前置条件是先
 * `npm run build` 生成 `dist/`，否则脚本在第一步就会退出。
 *
 * 产物：`release/copy-markdown-link-<version>.zip`，版本号取自 `package.json`。
 * Web Store 要求 `manifest.json` 位于 zip 根目录，所以不能把 `dist` 目录本身塞进包里，
 * 只能按相对路径逐个追加文件。
 *
 * @remarks
 * **术语表**：第一次读这个文件，先把下面几条过一遍，后面遇到就直接用。
 *
 * - 流（stream）：数据一块块陆续送出的对象，不必先在内存里拼出完整内容。
 * - Buffer：Node 表示原始字节的对象。读文件时给了编码得到字符串，不给才得到 Buffer。
 * - 模板字符串：反引号包起来的字符串，`${…}` 处会被替换成表达式的值。
 * - 回调（callback）：把函数当参数传进去，等某件事发生时才被调用。
 * - Promise：代表「将来才会完成的操作」，用 `await` 等它完成。
 * - 解构：`const { name } = obj` 按名字取值，等价于 `const name = obj.name`。
 *
 * **模块格式**：本文件是 `.mjs`，属于 ESM。CommonJS 用 `require()` / `module.exports`，
 * 文件自带 `__dirname`；ESM 用 `import` / `export`，没有 `__dirname`，只有
 * `import.meta.url`，想要目录得自己换算（做法见 {@link projectRoot}）。
 *
 * **注释约定**：JSDoc 注释（`/**` 开头的块注释）不影响运行，只服务于编辑器悬停和文档生成；
 * 它只挂在常量、函数这类声明上方，语句内部一律用 `//`。因为悬停窗口窄，
 * 摘要固定一句话，细节写进 `@remarks`。用到的标签：
 *
 *     @fileoverview / @module   文件级说明，只出现在开头
 *     @constant / @type         声明常量的类型
 *     @param / @returns         函数入参与返回值
 *     @remarks                  长说明、补充知识（替代正文里的大段教程）
 *     @example                  用法示例，编辑器原样展示
 *     @see                      相关链接
 *
 * @module scripts/package
 * @example
 * // npm run package
 * // → release/copy-markdown-link-1.2.0.zip
 */

// ============================================================
// 依赖导入
// ============================================================

// ZipArchive：archiver 提供的 zip 构造器，负责把一个个文件条目写成压缩包。
// 用它而不是系统 `zip` 命令，是为了抹平 Windows / macOS / Linux 的参数差异，
// 让本地和 ubuntu 上的 CI 打出结构完全一致的包。
// （`import { X } from "包名"` 叫「具名导入」，即只取这个包里名为 X 的那部分导出。）
import { ZipArchive } from "archiver";

// node:fs 是 Node 内置的文件系统模块，提供读文件、建目录、起文件流等能力。
// 这里只取下面六个「同步版」API（名字带 Sync）：打包是一次性任务，没有并发场景，
// 同步写法更直观，出错会直接抛出异常，而不会像回调或 Promise 那样容易漏掉错误。
// 带 node: 前缀是 Node 的约定，表示「内置模块」，这样不会被同名 npm 包覆盖。
// 六个函数各自干什么，见下面的「文件系统工具箱速查」。
import {
  createWriteStream, // 创建可写文件流，这里作为 zip 的输出端
  existsSync, // 检查路径是否存在，不抛异常
  mkdirSync, // 创建目录，可递归创建父目录
  readdirSync, // 列出目录内容
  readFileSync, // 读取整个文件内容
  statSync, // 读取路径的元信息（大小、类型等）
} from "node:fs";

// node:path 是 Node 内置的路径处理模块：按运行平台自动选分隔符（Windows 的 `\`
// 或统一用 `/`），只做字符串层面的计算、不访问磁盘，因此可以先把还不存在的路径拼出来。
import {
  dirname, // 去掉最后一段，取所在目录
  join, // 拼接片段并规范化分隔符
  relative, // 求一个路径相对于另一个路径的位置
  resolve, // 解析成绝对路径，并消掉 `..` 之类的段
} from "node:path";

// fileURLToPath 把 `file://` 开头的 URL 还原成本地文件路径。
import { fileURLToPath } from "node:url";

// ------------------------------------------------------------
// 文件系统（node:fs）工具箱速查
// ------------------------------------------------------------
// 它是一张查表用的参考，不属于任何单个声明，所以用 // 而不是 JSDoc。
//
// 六个 API 都带 Sync 后缀：同步执行，脚本会停在这行等它做完，出错直接抛异常。
// 打包是一次性任务、没有并发，同步版最省心；像 Web 服务那样同时处理很多请求时，
// 才需要换成异步版（不加 Sync 的 readFile / stat，用 Promise 或回调）。
//
// ① existsSync(path) —— 路径存在吗？
//    只回答 true / false，不抛异常（权限不足也只是 false）。
//    它只说明「在不在」，不说明「是文件还是目录」，判断类型得用 ②。
//
// ② statSync(path) —— 这个路径的元信息
//    返回 Stats 对象：isDirectory() / isFile() 判断类型，还有 size、mtime 等。
//    路径不存在时直接抛错，所以标准写法是先 ① 再 ②（本脚本第一步就是这么做的）。
//
// ③ readdirSync(dir, 选项) —— 目录里有什么
//    只列一层、不递归；默认返回名字的字符串数组。
//    传 { withFileTypes: true } 返回 Dirent，可以直接 isDirectory()，
//    省掉对每个条目再 statSync 一次。
//
// ④ mkdirSync(dir, { recursive: true }) —— 建目录
//    recursive 会连缺失的父目录一起建，且目录已存在也不报错，
//    所以每次打包前都可以无条件调用，不用先判断。
//
// ⑤ readFileSync(path, 编码) —— 把整个文件读进内存
//    传 "utf-8" 得到字符串；不传编码得到 Buffer（原始字节）。
//    大文件会一直占内存，读几十 KB 的 package.json 完全无所谓。
//
// ⑥ createWriteStream(path) —— 打开一个可写流
//    适合「数据一块块写、不必先攒在内存」的场景，本脚本用它把 zip 落盘。
//    它不会自动建目录（所以要先 ④），写完要等流的 close 事件才算真的结束。
//
// 路径类函数（join / resolve / dirname / relative）不在这里，见下面的
// 「路径工具箱速查」——那一组只算字符串、不碰磁盘，别和这一组混在一起。

// ------------------------------------------------------------
// 路径工具箱速查
// ------------------------------------------------------------
// 同样是一张参考表，所以用 //。
//
// 六个概念都只算字符串、不碰磁盘：路径不存在也能算，也不会帮你建目录或改文件。
// 真正读写磁盘的是上面 fs 那六个。
//
// 数据怎么流动，记住这一条链就够了：
//
//     模块自身的 URL  →  本地文件路径  →  所在目录  →  上一级（项目根）
//     import.meta.url    fileURLToPath    dirname     resolve(…, "..")
//
// ① import.meta.url（ESM 属性，不是函数）
//    当前模块自己的地址，形如 file:///…/scripts/package.mjs。
//    它是 URL 不是路径：带 file:// 前缀，特殊字符会被百分号编码。
//
// ② fileURLToPath(url)（node:url）
//    URL → 本地路径：解码百分号编码（"My%20Project" → "My Project"），
//    并按平台还原分隔符（Windows 上是 C:\...）。
//    例：fileURLToPath("file:///a/b.js") → /a/b.js
//
// ③ dirname(path)（node:path）
//    去掉路径最后一段：传文件路径得到所在目录，传目录得到上一级。
//    例：dirname("/a/b/c.js") → /a/b
//
// ④ join(...片段)（node:path）
//    把片段拼成一个路径字符串，分隔符随系统（macOS / Linux 是 /，Windows 是 \）。
//    只管字符串：不检查是否存在、不建目录、不会把相对路径变成绝对路径。
//    顺手规范化：合并重复的 //、去掉结尾的 /、删掉 ./、a/../b 化简成 b。
//    例：join("/a/b", "dist") → /a/b/dist
//
// ⑤ resolve(...片段)（node:path）
//    拼完之后解析成绝对路径，比 join 多保证一条：结果一定以 /（或 C:\）开头。
//    片段里的 ".." 会被当成「上一级」应用，和终端敲 cd .. 同义。
//    例：resolve("/a/b/c", "..") → /a/b
//
// ⑥ relative(基准, 目标)（node:path）
//    求目标相对基准的位置，把长绝对路径缩短：zip 内路径、日志显示都靠它。
//    例：relative("/a/b", "/a/b/c/d.js") → c/d.js

// ============================================================
// 路径与常量配置
// ============================================================

/**
 * 项目根目录的绝对路径，从本文件位置往上退一级算出，不依赖敲命令时所在的目录。
 *
 * @remarks
 * **为什么要自己算**：ESM 没有 `__dirname`（见文件头「模块格式」），
 * 只给了 `import.meta.url`，得手动换算成目录。
 *
 * **换算链**（每个函数的细节见上面的「路径工具箱速查」）：
 *
 *     import.meta.url                 → file:///Users/me/copy-markdown-link/scripts/package.mjs
 *     fileURLToPath(import.meta.url)  → /Users/me/copy-markdown-link/scripts/package.mjs
 *     dirname(...)                    → /Users/me/copy-markdown-link/scripts
 *     resolve(dir, "..")              → /Users/me/copy-markdown-link
 *
 * **为什么不用 `process.cwd()`**：cwd 是「敲命令时所在的目录」，在项目根执行和在
 * `scripts/` 里执行结果不同；上面的推导只取决于文件自身位置，谁在哪儿调用都一样。
 *
 * **用在哪**：拼 {@link distDir} 与 {@link releaseDir}、读 `package.json` 拿版本号、
 * 打包完成后用 `relative(projectRoot, zipPath)` 把长路径缩成 `release/x.zip` 打印。
 *
 * @constant {string}
 * @see https://developer.mozilla.org/docs/Web/JavaScript/Reference/Operators/import.meta
 */
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 构建产物目录，即 `<root>/dist`。
 *
 * @remarks
 * **怎么拼**：`join(projectRoot, "dist")`。别写成 `projectRoot + "/dist"`——
 * `join` 会自动换成当前平台的分隔符（Windows 是 `\`），手写字符串在那上面就是坏路径。
 *
 * **必须和谁对齐**：`vite.config.ts` 的 `build.outDir`（值 `"../dist"`），
 * 改了构建输出目录，这里要同步改。
 *
 * **用在哪**：判断「有没有先 `npm run build`」、递归收集要打进包的文件、
 * 用 `relative(distDir, file)` 算出 zip 内的相对路径。
 *
 * @constant {string}
 */
const distDir = join(projectRoot, "dist");

/**
 * 发布包目录，即 `<root>/release`。
 *
 * @remarks
 * **怎么拼**：同样是一次 `join`，第二个片段换成 `"release"`。
 *
 * **注意**：它已写进 `.gitignore`，只在本地打包和 CI 里临时存在，
 * 所以后面的 `mkdirSync` 要先把它建出来——`join` 只算字符串，建目录得另做。
 *
 * **用在哪**：`mkdirSync(releaseDir, …)` 建目录、拼出 {@link zipPath}；
 * 日志里交给 `relative` 显示成 `release/xxx.zip`。
 *
 * @constant {string}
 */
const releaseDir = join(projectRoot, "release");

// ============================================================
// 工具函数
// ============================================================

/**
 * 递归收集目录下的所有文件绝对路径。
 *
 * @remarks
 * **为什么只收文件**：目录结构由调用方用 `relative(distDir, file)` 还原成 zip 内部路径，
 * 所以这里不用保留层级，返回扁平数组即可。
 *
 * **递归怎么停下来**：遍历到子目录时再次调用自己，直到某个目录里只剩文件
 * （或什么都不剩）时自然返回；`readdirSync` 不会跟随符号链接进目录，所以不会无限递归。
 *
 * @param {string} dir 起始目录的绝对路径；传相对路径也能跑，但返回的路径同样相对，容易出错。
 * @returns {string[]} 该目录（含所有子目录）下所有文件的绝对路径，不含目录本身。
 * @example
 * collectFiles("/repo/dist");
 * // => ["/repo/dist/manifest.json", "/repo/dist/popup/popup.js", ...]
 */
function collectFiles(dir) {
  /** @type {string[]} 存放结果的扁平数组，递归时逐层往里追加。 */
  const result = [];
  // readdirSync 同步列出目录内容；withFileTypes: true 让每个条目是带类型的 Dirent，
  // 可以直接调 isDirectory()，省掉对每个条目再 stat 一次。
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    // 当前条目的绝对路径，递归和收集都基于它。
    const fullPath = join(dir, entry.name);
    // 目录：递归收集子目录，再用扩展运算符把子结果摊平进同一个数组。
    if (entry.isDirectory()) {
      result.push(...collectFiles(fullPath));
    } else {
      // 文件：直接收下，层级信息留给调用方用 relative 还原。
      result.push(fullPath);
    }
  }
  return result;
}

// ============================================================
// 打包主流程
// ============================================================
// 从这里到文件末尾是一条从上往下执行的流水线，共五步：
//
//     ① 校验 dist/  →  ② 读版本号  →  ③ 准备输出  →  ④ 追加文件  →  ⑤ 收尾落盘
//
// 为什么没有 main() 函数：脚本只在命令行被跑一次，不会被别的模块 import，
// 平铺着写最好读；包成函数反而要在末尾多写一句 main() 去调用它。
//
// 为什么文件末尾可以直接写 await：await 原本只能在 async 函数里用，
// 但 ESM 允许「顶层 await」，前提是模块是 ESM（`.mjs` 或 package.json 里 "type": "module"）。

// ---- 第一步：确认 dist/ 已经构建过 ----
//
// 下面这一行用 || 把两个检查连在一起，靠的是 || 的「短路」：左边算出 true，
// 整个表达式就是 true，右边根本不会执行。
//
//     !existsSync(distDir)                        dist/ 不存在 → true，直接进 if
//     statSync(distDir).isDirectory() === false   存在但不是目录 → true，进 if
//
// 为什么不把 statSync 写在前面：它对不存在的路径会直接抛错。
// 让 existsSync 先挡一道，statSync 就只在「路径确实存在」时才会被调用。
//
// 为什么还要判断 isDirectory()：路径存在不代表是目录，也可能是同名的普通文件
// （比如手动 touch dist），那种情况同样没法打包，一律按失败处理。
if (!existsSync(distDir) || statSync(distDir).isDirectory() === false) {
  // console.error 写「标准错误」stderr，而 console.log 写「标准输出」stdout；
  // 分开的好处是日志不会混进命令的正常输出里。
  console.error("找不到 dist/，请先执行 npm run build");
  // process.exit(1) 立刻结束进程，参数是退出码：0 表示成功，非 0 表示失败。
  // npm run 和 CI 都看这个值，非 0 就判定失败，后面的步骤不再执行。
  process.exit(1);
}

// ---- 第二步：从 package.json 读出打包用的版本号 ----
//
// 为什么读 package.json 而不是 manifest.json：manifest 里的 version 是占位 0.0.0，
// 真实版本号是构建时由 Vite 注入的；package.json 里那个才是唯一可信来源。
//
// 下面这一句嵌了三层调用，从里往外读就顺了：
//
//     join(projectRoot, "package.json")   拼出绝对路径：<项目根>/package.json
//     readFileSync(路径, "utf-8")          按 UTF-8 读成字符串（不传编码会得到 Buffer）
//     JSON.parse(字符串)                   把 JSON 文本解析成 JS 对象

/**
 * `package.json` 的内容，这里只用到 `version`。
 *
 * @remarks
 * **怎么读**：`readFileSync` 按给定编码读成字符串（不传编码会拿到 Buffer），
 * 再交给 `JSON.parse` 解析。不读 manifest，因为它的 version 是构建期注入的占位 `0.0.0`。
 *
 * **类型**：`Record<string, unknown>` 表示「键都是字符串、值的类型暂不保证」的对象。
 * `unknown` 比 `any` 安全——用之前必须先判断类型，而 `any` 会关掉全部检查。
 *
 * @type {Record<string, unknown>}
 */
const pkg = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf-8"),
);

// 拿到对象后还要自己验一遍：JSON.parse 只保证「是个合法 JSON」，不保证有 version。
//
//     typeof pkg.version !== "string"   version 缺失时是 undefined，写成数字时是 number
//     pkg.version === ""                有字段但是空字符串
//
// 两种情况都会让 zip 名字变成 …-undefined.zip 或 …-.zip，宁可在这里停掉。
if (typeof pkg.version !== "string" || pkg.version === "") {
  console.error("package.json 缺少合法的 version 字段");
  process.exit(1);
}

// ---- 第三步：准备输出（建目录、起文件流、建压缩包）----
//
// 建目录：recursive: true 会连缺失的父目录一起建，且目录已存在也不报错，
// 所以每次打包都能无条件调用，不用先判断。
mkdirSync(releaseDir, { recursive: true });

/**
 * zip 产物的完整路径，要能被 release.yml 里 `release/*.zip` 的通配匹配到。
 *
 * @remarks
 * **写法**：反引号加 `${…}` 是模板字符串，等价于字符串拼接
 * `"copy-markdown-link-" + pkg.version + ".zip"`，但不用手工数引号。
 *
 * **改名前注意**：命名规则同时影响发布工作流里的通配，两边要一起改。
 *
 * @type {string}
 */
const zipPath = join(releaseDir, `copy-markdown-link-${pkg.version}.zip`);

/**
 * zip 文件的输出流，数据落盘到 {@link zipPath}。
 *
 * @remarks
 * **什么是「流」**：把数据一块块陆续送出去的对象，好处是不必先在内存里拼出整个文件。
 * `createWriteStream(path)` 打开一个可写流，写进去的数据会落盘到该路径。
 *
 * **两个前提**：它不会自动建目录，所以上面要先 `mkdirSync`；
 * 写完要等流的 `close` 事件才算结束。
 *
 * **类型写法**：`import("node:fs").WriteStream` 是「动态取类型」，
 * 不额外写 import，直接引用 `node:fs` 模块里导出的类型。
 *
 * @type {import("node:fs").WriteStream}
 * @see https://nodejs.org/api/stream.html
 */
const output = createWriteStream(zipPath);

/**
 * zip 压缩包对象，所有文件条目都追加到它上面。
 *
 * @remarks
 * **参数**：`level: 9` 是最强压缩；包只有几十 KB，多花的 CPU 可以忽略。
 * 外层是选项对象，`zlib` 是其中一项，里面再套 `level`——比记一串位置参数好读。
 *
 * **类型写法**：`InstanceType<T>` 是「由构造器 T new 出来的实例类型」。
 * `ZipArchive` 是类（值）而不是类型，所以先 `typeof` 取它的类型，
 * 再用 `InstanceType` 转成实例类型，这样调用方法时编辑器才有提示。
 *
 * @type {InstanceType<typeof ZipArchive>}
 */
const archive = new ZipArchive({ zlib: { level: 9 } });

// ---- 给两个对象挂「事件回调」（异步，不会立刻执行）----
//
// `.on(事件名, 回调函数)` 是 Node 注册事件的标准写法：它只是「登记」一句话，
// 等事件发生时才调用这个函数。`() => { … }` 是箭头函数，等价于 function () { … }。
//
// 为什么「生成成功」的日志要放在 close 事件里：流是异步写盘的，
// 脚本跑到下一行时文件可能才写了一半，那时 archive.pointer()（已写入字节数）还不完整；
// 等 close 触发，说明流真的写完并关闭了，这时打印的字节数才准确。
output.on("close", () => {
  // relative 去掉项目前缀，日志里只留 release/xxx.zip，不受本地绝对路径影响；
  // 反引号里的 ${…} 会被替换成实际的值，拼出一整句提示。
  console.log(
    `已生成 ${relative(projectRoot, zipPath)}（${archive.pointer()} 字节）`,
  );
});

// error 事件只在出错时触发，参数 error 是错误对象（有 message 等字段）。
// 这里必须非零退出，否则 CI 会以为打包成功，继续去发布一个并不存在的附件。
archive.on("error", (error) => {
  console.error("打包失败:", error.message);
  process.exit(1);
});

// ---- 第四步：把 dist/ 里的文件逐个追加进压缩包 ----
//
// pipe 是流的标准连接方式：把 archive 的输出「接到」output 这条文件流上，
// 之后 archive 写出的字节会自动流进文件。
// archiver 是流式的，必须先接好管道再追加文件；顺序反了，先追加的内容会丢。
archive.pipe(output);

// collectFiles(distDir) 返回一个数组（dist 下所有文件的绝对路径）；
// `for (const file of 数组)` 就是「逐个取出元素」，比传统 for 循环好读。
for (const file of collectFiles(distDir)) {
  // archive.file(磁盘路径, 选项对象)：把一个磁盘文件加进压缩包。
  // name 是它在包内的路径——用 relative 去掉 dist 前缀，
  // 例如 /repo/dist/popup/popup.js 变成 popup/popup.js；
  // 不传 name 会按绝对路径写入，包里多出一层 dist/，商店不认。
  archive.file(file, { name: relative(distDir, file) });
}

// ---- 第五步：收尾，等压缩包真正写完 ----
//
// finalize() 表示「不再追加文件了，把剩下的数据写完」，它返回一个 Promise
// （代表「将来才会完成的操作」），所以要用 await 等它。
// 不加 await 的话，Node 可能还没写完就退出进程，留下被截断的 zip。
//
// 用 await 而不是 .then()：出错时异常会直接抛到顶层，Node 以非零码退出，
// CI 立刻就能看到失败；.then() 写法容易把错误吞掉。
await archive.finalize();
