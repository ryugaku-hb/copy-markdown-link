/**
 * @fileoverview 把 `dist/` 打成可上传 Chrome Web Store 的 zip，输出到 `release/`。
 *
 * 这个脚本干什么：构建（npm run build）只是把源码编译进 dist/ 目录，Chrome 商店
 * 要的是一个 zip 压缩包。本脚本负责「把 dist/ 里的所有文件按正确结构压成 zip」，
 * 文件名带上版本号，如 release/copy-markdown-link-1.1.7.zip。
 *
 * 用法：先 `npm run build` 生成 `dist/`，再执行本文件。
 * npm run package 的定义是「先 build 再跑本脚本」，所以日常只需一条 npm run package。
 *
 * 为什么不能随手用系统 zip 命令压一下：Web Store 要求 manifest.json 位于 zip
 * 根目录（解压第一层就能看到它）。把 dist 目录整体塞进包会多出一层 dist/，
 * 商店不认。所以这里按「相对 dist 的路径」逐个追加文件（见第 ④ 步）。
 *
 * 两个新手背景知识：
 * 1. 后缀 .mjs = 强制按 ESM（import/export 的新式模块格式）运行，不管
 *    package.json 有没有 "type": "module"。ESM 里没有 __dirname 这个变量，
 *    要自己从 import.meta.url 换算（见下面 projectRoot 的注释）。
 * 2. 本文件是纯 JS（不是 TS），不在 tsconfig 的类型检查范围内；
 *    代码质量由 ESLint 按普通 JS 规则检查（eslint.config.mjs 里 **\/*.mjs 那一段）。
 *    下面的 @type / @param 等 JSDoc 注释不影响运行，只是给编辑器提供类型提示。
 *
 * @module scripts/package
 * @example
 * // npm run package
 * // → release/copy-markdown-link-1.1.7.zip
 */

// archiver：用 JS 生成 zip 的第三方库。为什么用它而不是系统 zip 命令：
// Windows / macOS / Linux 的 zip 命令参数各不相同，用 JS 库能抹平差异，
// 让本地和 CI 打出结构完全一致的包。
// ZipArchive 是它导出的「zip 压缩包」类（本项目用的是 archiver 8.x，
// 老版本教程里的 archiver("zip") 工厂函数写法已不适用）。
import { ZipArchive } from "archiver";

// node:fs：Node 内置的文件系统模块。这里用的六个都是同步 API（Sync 后缀）：
// 执行完才往下走，出错直接抛异常。打包是一次性任务，不需要回调或 Promise 的复杂度。
// 带 node: 前缀是 Node 的规范写法，显式标明「这是内置模块」，不会被同名 npm 包顶上。
import {
  createWriteStream, // 打开可写流，作为 zip 的输出端（流 = 数据分段写入的通道）
  existsSync, // 判断路径是否存在，不存在返回 false 而不抛异常
  mkdirSync, // 建目录，配 recursive 可连父目录一起建
  readdirSync, // 列目录内容，返回条目数组
  readFileSync, // 把整个文件读成字符串（给了编码参数时）
  statSync, // 读路径元信息（是文件还是目录、大小等），路径不存在会抛异常
} from "node:fs";

// node:path：只做字符串层面的路径计算，不碰磁盘，所以还不存在的路径也能拼出来。
import {
  dirname, // 去掉最后一段，取所在目录：/a/b/c.mjs → /a/b
  join, // 拼接路径并规范化分隔符（Windows 用 \，macOS/Linux 用 /）
  relative, // 求相对路径：relative("/a", "/a/b/c") → "b/c"
  resolve, // 解析成绝对路径（从磁盘根目录开始的完整路径）
} from "node:path";

// node:url 的 fileURLToPath：把 file:// 开头的 URL 转成本地文件路径。
// ESM 里拿「本文件在哪」要靠它，见下面 projectRoot。
import { fileURLToPath } from "node:url";

/**
 * 项目根目录的绝对路径。
 *
 * @remarks
 * ESM 没有 `__dirname`（那是 CommonJS 的变量），只能从本文件的 URL 自己换算，四步：
 *
 *     import.meta.url                 → file:///…/scripts/package.mjs（本文件的 URL）
 *     fileURLToPath(import.meta.url)  → /…/scripts/package.mjs（转成本地路径）
 *     dirname(...)                    → /…/scripts（去掉文件名，取所在目录）
 *     resolve(dir, "..")              → /…（向上一层 = 项目根）
 *
 * 为什么不依赖 `process.cwd()`：cwd 是「敲命令时所在的目录」，
 * 如果 cd 进 scripts/ 再执行就会算错；从本文件位置换算则永远正确。
 *
 * @constant {string}
 */
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 构建产物目录 `<root>/dist`。
 *
 * @remarks
 * 用 `join` 而不是字符串拼接（root + "/dist"）：分隔符随平台变（Windows 是 `\`），
 * join 会自动用对。这个路径必须与 `vite.config.ts` 的 `build.outDir` 保持一致，
 * 否则这里找不到构建产物。
 *
 * @constant {string}
 */
const distDir = join(projectRoot, "dist");

/**
 * 发布包目录 `<root>/release`，已写进 `.gitignore`（生成物不进版本库），需要时现建。
 *
 * @constant {string}
 */
const releaseDir = join(projectRoot, "release");

/**
 * 递归收集目录下所有文件的绝对路径。
 *
 * @remarks
 * 「递归」= 函数自己调用自己：遇到子目录就钻进去用同样逻辑收一遍，
 * 任意深度都能收全；目录里没有子目录时自然返回，不会无限循环。
 * 只收文件、不保留层级结构：zip 内的路径由调用方用 `relative(distDir, file)` 还原。
 *
 * @param {string} dir 起始目录的绝对路径。
 * @returns {string[]} 该目录（含所有子目录）下所有文件的绝对路径。
 * @example
 * collectFiles("/repo/dist");
 * // => ["/repo/dist/manifest.json", "/repo/dist/popup/popup.js"]
 */
function collectFiles(dir) {
  /** @type {string[]} */ // JSDoc 类型标注：告诉编辑器这是字符串数组（纯 JS 没有类型语法）
  const result = [];
  // withFileTypes: true 让每个条目是 Dirent 对象，自带 isDirectory() 方法，
  // 能直接问「你是目录吗」，省掉对每个条目再调一次 statSync 查磁盘。
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      // ... 是展开运算符：把子目录收上来的数组「摊平」逐个 push，
      // 而不是把整个数组当一个元素塞进去（那样会嵌套数组）。
      result.push(...collectFiles(fullPath));
    } else {
      result.push(fullPath);
    }
  }
  return result;
}

// ============================================================
// 打包主流程
// ============================================================
// ① 校验 dist/ → ② 读版本号 → ③ 准备输出 → ④ 追加文件 → ⑤ 收尾落盘。
// 平铺着写而不是包成 main() 函数：脚本只跑一次、不会被别的文件 import，
// 末尾直接 await 即可（ESM 允许「顶层 await」，CommonJS 不允许）。

// ---- ① 确认 dist/ 存在且是目录 ----
// `||`（或）会短路：左边为真就不再算右边。所以 statSync 只会在路径存在时执行——
// 它对不存在的路径会直接抛错，短路正好避免了这个错。
// 存在但不是目录（比如恰好有个叫 dist 的普通文件）同样没法打包，一并拦下。
if (!existsSync(distDir) || statSync(distDir).isDirectory() === false) {
  // console.error 写到标准错误流（stderr），与正常输出分开，日志里更醒目。
  console.error("找不到 dist/，请先执行 npm run build");
  // 退出码非 0 → npm run 与 CI 都判定失败，后续步骤不再执行。
  // （正常结束默认退出码 0 = 成功；这里必须显式给 1 表示失败。）
  process.exit(1);
}

// ---- ② 从 package.json 读版本号 ----
// 为什么读 package.json 而不是 manifest：源码里 manifest 的 version 是占位 0.0.0，
// 真版本由 Vite 构建时注入到 dist/manifest.json；而 package.json 是全项目
// 版本号的唯一来源（vite.config.ts 也是从它读的），zip 文件名跟它走才一致。
/**
 * `package.json` 的内容，这里只用到 `version`。
 *
 * @type {Record<string, unknown>} // 键是字符串、值类型未知的对象
 */
const pkg = JSON.parse(
  // 第二个参数 "utf-8" 是编码：给了返回字符串，不给返回二进制 Buffer。
  readFileSync(join(projectRoot, "package.json"), "utf-8"),
);

// JSON.parse 只保证「是合法 JSON」，不保证有 version 字段：缺字段或空串都会让
// zip 名字变成 …-undefined.zip / …-.zip，宁可在这里停掉，不发坏包。
// typeof !== "string" 排除数字、对象、null、缺失；=== "" 排除空字符串。
if (typeof pkg.version !== "string" || pkg.version === "") {
  console.error("package.json 缺少合法的 version 字段");
  process.exit(1);
}

// ---- ③ 准备输出 ----
// recursive: true 会连缺失的父目录一起建，目录已存在也不报错，所以可以无条件调用。
mkdirSync(releaseDir, { recursive: true });

/**
 * zip 产物的完整路径。文件名带版本号，且必须落在 release/ 下——
 * 发布工作流（release.yml）用 `release/*.zip` 通配匹配附件，位置错了就传不上去。
 *
 * @type {string}
 */
const zipPath = join(releaseDir, `copy-markdown-link-${pkg.version}.zip`);

/**
 * zip 的输出流，数据写进 {@link zipPath}。
 *
 * @remarks
 * 「流」（stream）= 数据分段写入的通道，不必把整个 zip 先在内存里攒好。
 * `createWriteStream` 不会自动建目录（所以上面先 `mkdirSync`）；
 * 写完要等流的 `close` 事件才算真正落盘（见下面 output.on("close")）。
 *
 * @type {import("node:fs").WriteStream}
 */
const output = createWriteStream(zipPath);

/**
 * 压缩包对象，所有文件条目都追加到它上面。
 *
 * @remarks
 * `level: 9` 是最强压缩（0=不压缩，9=最狠）；包只有几十 KB，多花的 CPU 可以忽略。
 * `ZipArchive` 是类（值）不是类型，JSDoc 里用 `InstanceType<typeof ZipArchive>`
 * 拿到「它的实例」的类型，调用方法时编辑器才有提示。
 *
 * @type {InstanceType<typeof ZipArchive>}
 */
const archive = new ZipArchive({ zlib: { level: 9 } });

// 流是异步写盘的：脚本跑到下一行时文件可能还没写完。所以「已生成」的日志
// 必须挂在 close 事件里（close = 流彻底关闭、数据全部落盘），
// 此时 archive.pointer()（已写入的字节数）才准确。
output.on("close", () => {
  // relative 把绝对路径转成相对项目根的短路径，日志更简洁：release/xxx.zip。
  console.log(
    `已生成 ${relative(projectRoot, zipPath)}（${archive.pointer()} 字节）`,
  );
});

// 出错必须非零退出，否则 CI 会以为打包成功，去发布一个并不存在的附件。
// .on("error", ...) = 给对象注册错误监听：archiver 内部出错时回调这里。
archive.on("error", (error) => {
  console.error("打包失败:", error.message);
  process.exit(1);
});

// ---- ④ 追加文件 ----
// pipe = 把 archive 的输出「接」到 output 流上：archive 产出的压缩数据流向文件。
// 必须先接好再追加文件：archiver 是流式的，顺序反了会丢内容。
archive.pipe(output);

for (const file of collectFiles(distDir)) {
  // 第一个参数是磁盘上的真实路径；name 是文件在 zip 内的路径。
  // 用 relative 去掉 dist 前缀：/repo/dist/popup/popup.js → popup/popup.js。
  // 不传 name 会多出一层 dist/，manifest.json 就不在 zip 根目录了，商店不认。
  archive.file(file, { name: relative(distDir, file) });
}

// ---- ⑤ 收尾 ----
// finalize() = 告诉 archiver「不再追加了，把缓冲里剩下的数据写完、封好包尾」。
// 它返回 Promise，必须 await 等它完成；不等的话 Node 可能提前退出，
// 留下被截断的坏 zip。（zip 格式有「中央目录」收尾结构，没写完整个包就废了。）
await archive.finalize();
