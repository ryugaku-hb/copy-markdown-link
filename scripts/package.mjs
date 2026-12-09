/**
 * @fileoverview 把 `dist/` 打成可上传 Chrome Web Store 的 zip，输出到 `release/`。
 *
 * 用法：先 `npm run build` 生成 `dist/`，再 `npm run package`（等价于执行本文件）。
 * Web Store 要求 `manifest.json` 位于 zip 根目录，所以不能把 `dist` 目录整体塞进包，
 * 只能按相对路径逐个追加文件。
 *
 * @module scripts/package
 * @example
 * // npm run package
 * // → release/copy-markdown-link-1.2.0.zip
 */

// archiver：用 JS 生成 zip，抹平 Windows / macOS / Linux 上 zip 命令的参数差异，
// 让本地和 CI 打出结构完全一致的包。
import { ZipArchive } from "archiver";

// node:fs 六个同步 API：打包是一次性任务，不需要回调或 Promise，出错直接抛异常。
// 带 node: 前缀是 Node 的约定，表示这是内置模块，不会被同名 npm 包顶上。
import {
  createWriteStream, // 打开可写流，作为 zip 的输出端
  existsSync, // 路径是否存在，不抛异常
  mkdirSync, // 建目录，可连父目录一起建
  readdirSync, // 列目录内容
  readFileSync, // 整个文件读成字符串
  statSync, // 读路径元信息（类型、大小等）
} from "node:fs";

// node:path：只做字符串层面的路径计算，不碰磁盘，所以还不存在的路径也能拼出来。
import {
  dirname, // 去掉最后一段，取所在目录
  join, // 拼接并规范化分隔符
  relative, // 求相对路径
  resolve, // 解析成绝对路径
} from "node:path";

import { fileURLToPath } from "node:url";

/**
 * 项目根目录的绝对路径。
 *
 * @remarks
 * ESM 没有 `__dirname`，只能从本文件的 URL 自己换算，四步：
 *
 *     import.meta.url                 → file:///…/scripts/package.mjs
 *     fileURLToPath(import.meta.url)  → /…/scripts/package.mjs
 *     dirname(...)                    → /…/scripts
 *     resolve(dir, "..")              → /…（项目根）
 *
 * 不依赖 `process.cwd()`：cwd 是「敲命令时所在的目录」，在 `scripts/` 里执行就会算错。
 *
 * @constant {string}
 */
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 构建产物目录 `<root>/dist`。
 *
 * @remarks
 * 用 `join` 而不是字符串拼接：分隔符随平台变（Windows 是 `\`）。
 * 它必须与 `vite.config.ts` 的 `build.outDir` 保持一致。
 *
 * @constant {string}
 */
const distDir = join(projectRoot, "dist");

/**
 * 发布包目录 `<root>/release`，已写进 `.gitignore`，需要时现建。
 *
 * @constant {string}
 */
const releaseDir = join(projectRoot, "release");

/**
 * 递归收集目录下所有文件的绝对路径。
 *
 * @remarks
 * 只收文件、不保留层级：zip 内的路径由调用方用 `relative(distDir, file)` 还原。
 * 递归遇到子目录时再调用自己，目录里没有子目录时自然返回。
 *
 * @param {string} dir 起始目录的绝对路径。
 * @returns {string[]} 该目录（含所有子目录）下所有文件的绝对路径。
 * @example
 * collectFiles("/repo/dist");
 * // => ["/repo/dist/manifest.json", "/repo/dist/popup/popup.js"]
 */
function collectFiles(dir) {
  /** @type {string[]} */
  const result = [];
  // withFileTypes: true 让条目是 Dirent，可直接 isDirectory()，省掉再 stat 一次。
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      // 展开运算符把子结果摊平，并进同一个数组。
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
// 平铺着写而不是包成 main()：脚本只跑一次、不会被 import，末尾直接 await 即可
// （ESM 允许顶层 await）。

// ---- ① 确认 dist/ 存在且是目录 ----
// `||` 会短路：左边为真就不再算右边，所以 statSync 只会在路径存在时执行
// （它对不存在的路径会直接抛错）。存在但不是目录（比如同名普通文件）同样没法打包。
if (!existsSync(distDir) || statSync(distDir).isDirectory() === false) {
  console.error("找不到 dist/，请先执行 npm run build");
  // 退出码非 0 → npm run 与 CI 都判定失败，后续步骤不再执行。
  process.exit(1);
}

// ---- ② 从 package.json 读版本号 ----
// 不读 manifest：manifest 里的 version 是占位 0.0.0，构建时才由 Vite 注入。
/**
 * `package.json` 的内容，这里只用到 `version`。
 *
 * @type {Record<string, unknown>}
 */
const pkg = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf-8"),
);

// JSON.parse 只保证「是合法 JSON」，不保证有 version：缺字段或空串都会让
// zip 名字变成 …-undefined.zip，宁可在这里停掉。
if (typeof pkg.version !== "string" || pkg.version === "") {
  console.error("package.json 缺少合法的 version 字段");
  process.exit(1);
}

// ---- ③ 准备输出 ----
// recursive: true 会连缺失的父目录一起建，已存在也不报错，所以可以无条件调用。
mkdirSync(releaseDir, { recursive: true });

/**
 * zip 产物的完整路径，要能被 release.yml 里 `release/*.zip` 的通配匹配到。
 *
 * @type {string}
 */
const zipPath = join(releaseDir, `copy-markdown-link-${pkg.version}.zip`);

/**
 * zip 的输出流，数据写进 {@link zipPath}。
 *
 * @remarks
 * `createWriteStream` 不会自动建目录（所以上面先 `mkdirSync`）；写完要等
 * 流的 `close` 事件才算真正落盘。
 *
 * @type {import("node:fs").WriteStream}
 */
const output = createWriteStream(zipPath);

/**
 * 压缩包对象，所有文件条目都追加到它上面。
 *
 * @remarks
 * `level: 9` 是最强压缩；包只有几十 KB，多花的 CPU 可以忽略。
 * `ZipArchive` 是类（值）不是类型，用 `InstanceType<typeof ZipArchive>`
 * 拿到实例类型，调用方法时编辑器才有提示。
 *
 * @type {InstanceType<typeof ZipArchive>}
 */
const archive = new ZipArchive({ zlib: { level: 9 } });

// 流是异步写盘的，脚本跑到下一行时文件可能还没写完，所以「已生成」的日志
// 必须挂在 close 事件里，此时 archive.pointer() 的字节数才准确。
output.on("close", () => {
  console.log(
    `已生成 ${relative(projectRoot, zipPath)}（${archive.pointer()} 字节）`,
  );
});

// 出错必须非零退出，否则 CI 会以为打包成功，去发布一个并不存在的附件。
archive.on("error", (error) => {
  console.error("打包失败:", error.message);
  process.exit(1);
});

// ---- ④ 追加文件 ----
// 先把 archive 接到 output 上再追加：archiver 是流式的，顺序反了会丢内容。
archive.pipe(output);

for (const file of collectFiles(distDir)) {
  // name 是文件在包内的路径：用 relative 去掉 dist 前缀，
  // 如 /repo/dist/popup/popup.js → popup/popup.js；不传会多出一层 dist/，商店不认。
  archive.file(file, { name: relative(distDir, file) });
}

// ---- ⑤ 收尾 ----
// finalize() 表示「不再追加了，把剩下的数据写完」，返回 Promise，必须 await；
// 不加的话 Node 可能提前退出，留下被截断的 zip。
await archive.finalize();
