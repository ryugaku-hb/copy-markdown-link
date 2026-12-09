/**
 * @fileoverview Vite 构建配置：把 `src/` 下的弹窗页面编译成可直接加载的扩展产物 `dist/`。
 *
 * 用法：`npm run dev` 起开发服务器预览弹窗（`http://localhost:5173/popup/popup.html`），
 * `npm run build` 生成 `dist/`。`dist/` 只是目录，压成可上传的 zip 由
 * `scripts/package.mjs` 负责，两者不要混为一件事。
 *
 * @remarks
 * **术语表**：第一次读这个文件，先把下面几条过一遍，后面遇到就直接用。
 *
 * - root：Vite 眼中的「项目根」。相对路径都以它为基准解析，默认静态资源目录是 `<root>/public`。
 * - publicDir：原样复制进输出目录的静态资源，不编译、不改名——`manifest.json` 与
 *   `_locales` 就靠它进 `dist`。
 * - outDir：构建输出目录，相对 root 解析。
 * - 入口（input）：构建的起点，Vite 从它顺着 `import` 收集真正用到的代码。
 * - define：构建期把某个标识符整体替换成字面量。代码里写 `__APP_VERSION__`，
 *   产物里直接是 `"1.1.6"`，不会留下查变量的运行时代价。
 * - 插件（plugin）：在构建流程的固定时机插入自定义逻辑，时机由 hook（钩子）决定。
 * - closeBundle：插件 hook 之一，在所有文件（含 publicDir 复制）都写完之后触发。
 * - 别名（alias）：用 `@` 代替 `src` 的绝对路径，省掉 `../../../`。
 * - `__dirname`：CommonJS 提供的「当前文件所在目录」。本文件最终被 Vite 当成 CJS 加载，
 *   所以能直接用；ESM 文件（如 `eslint.config.mjs`）没有它，要用 `import.meta.dirname`。
 *
 * **哪些选项 dev 与 build 共用**：`root` / `define` / `resolve.alias` 两边都生效；
 * 差别在于 build 才写 `dist/`、才跑插件。
 *
 * @module vite.config
 * @example
 * // npm run dev   → http://localhost:5173/popup/popup.html
 * // npm run build → dist/manifest.json 里的 version 已换成 package.json 的值
 */

// node:fs：构建期要读 package.json、改写 dist/manifest.json、清掉 macOS 垃圾文件。
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
// node:path：只做字符串层面的路径计算，不碰磁盘；resolve 额外保证结果一定是绝对路径。
import { join, resolve } from "node:path";
// defineConfig：一个「原样返回入参」的包装函数，作用纯粹是让编辑器给出选项类型提示。
// type Plugin：只导入类型，编译后不产生任何代码（`type` 前缀专为此而设，也是
// eslint 的 consistent-type-imports 规则要求）。
import { defineConfig, type Plugin } from "vite";
// createHtmlPlugin：压缩 popup.html，去掉注释与多余空白。
import { createHtmlPlugin } from "vite-plugin-html";

// ============================================================
// 构建期工具函数
// ============================================================

/**
 * 递归删除构建产物里的 macOS 垃圾文件。
 *
 * @remarks
 * **为什么会有这些文件**：`src/public` 会被原样复制进 `dist`，本地 Finder 打开过目录后
 * 会留下 `.DS_Store`；从网盘或压缩包解出来的目录还常有 `._xxx` 这类 AppleDouble 文件。
 * 它们对扩展毫无用处，却会跟着进发布 zip，所以在构建末尾统一清掉。
 *
 * **为什么放在 closeBundle 里**：publicDir 的复制发生得比普通产物晚，太早清理会被重新复制回来。
 *
 * **为什么目录不存在就直接 return**：构建可能被中断，此时 `dist` 可能还没建出来；
 * 这里的目标是「顺手清理」，不该因为目录缺失让整个构建失败。
 *
 * @param {string} dir 要清理的目录绝对路径。
 * @returns {void}
 * @example
 * // 删除 dist/ 及所有子目录中的 .DS_Store
 * removeMacJunk(resolve(__dirname, "dist"));
 */
function removeMacJunk(dir: string): void {
  // 先尝试列目录；不存在或没权限时静默跳过，不抛错。
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    // 子目录继续深入；文件则按名字判断是不是垃圾文件。
    // withFileTypes 让条目自带 isDirectory()，省掉对每一项再 stat 一次。
    if (entry.isDirectory()) {
      removeMacJunk(fullPath);
      continue;
    }
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      // force: true 表示文件已不存在也不报错，避免并发或重复清理时报失败。
      rmSync(fullPath, { force: true });
    }
  }
}

/**
 * 读取 `package.json` 里的版本号，作为扩展版本的唯一来源。
 *
 * @remarks
 * **为什么直接读文件而不是 `import pkg from "./package.json"`**：import 一个 JSON
 * 需要额外的解析配置，而且会把整个对象塞进构建配置的模块图；这里只要一个字符串，
 * 读一次文件最直接。
 *
 * **为什么要校验**：manifest 里的版本号是从这里注入的，一旦取到 `undefined`，
 * 产出的扩展会因为 manifest 非法而直接装不上。宁可构建报错，也不要发出坏包。
 *
 * **类型断言的写法**：`as { version?: unknown }` 把 JSON 结果说成「只有一个可选字段」，
 * 值仍是 `unknown`，于是下面必须先判类型才能用——这正是想要的谨慎。
 *
 * @returns {string} 形如 `x.y.z` 的版本字符串。
 * @throws {Error} `package.json` 缺失、无法解析，或 `version` 不是非空字符串时抛出。
 * @example
 * readPackageVersion();
 * // => "1.1.6"
 */
function readPackageVersion(): string {
  const raw = readFileSync(resolve(__dirname, "package.json"), "utf-8");
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== "string" || parsed.version === "") {
    throw new Error("package.json 缺少合法的 version 字段");
  }
  return parsed.version;
}

/**
 * 构建时把 `package.json` 的版本号写入 `dist/manifest.json`。
 *
 * @remarks
 * **为什么源码里的 manifest 写 `0.0.0`**：manifest 是 JSON，不能加注释，于是用这个
 * 一眼就知道「不是真版本」的占位值表示「此处不参与发布」。改版本只需
 * `npm version patch|minor|major`，不必再手动同步第二处。
 *
 * **为什么用 `closeBundle` 而不是 `transform`**：manifest 是由 publicDir 复制过来的
 * 普通文件，不经过 `transform`；只有等所有写入结束后再改，才不会改完又被覆盖。
 *
 * **`apply: "build"` 的作用**：`npm run dev` 时这个插件完全不挂载，开发服务器
 * 直接把源码里的 `0.0.0` 拿来用——本地调试不关心版本号。
 *
 * **`JSON.stringify(x, null, 2)`**：第二个参数是「替换函数或保留字段列表」，传 `null`
 * 表示不筛选；第三个参数 `2` 表示缩进两格。末尾补 `\n` 是为了让文件符合常见
 * 文本文件约定（也避免后续 diff 出现「没有换行」提示）。
 *
 * @returns {Plugin} Vite 插件对象，仅在 `vite build` 阶段生效。
 * @example
 * // 构建后 dist/manifest.json 的 version 等于 package.json 的 version
 */
function injectManifestVersion(): Plugin {
  return {
    name: "inject-manifest-version",
    apply: "build",
    closeBundle() {
      const distDir = resolve(__dirname, "dist");
      // 先清垃圾文件，再改写 manifest：万一 manifest 也需要重建，顺序仍是对的。
      removeMacJunk(distDir);
      const manifestPath = resolve(distDir, "manifest.json");
      const manifest = JSON.parse(
        readFileSync(manifestPath, "utf-8"),
      ) as Record<string, unknown>;
      // Record<string, unknown> 表示「键是字符串、值类型未知」的对象，
      // 所以下面赋值不需要为每个键单独声明类型。
      manifest.version = readPackageVersion();
      writeFileSync(
        manifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf-8",
      );
    },
  };
}

// ============================================================
// Vite 配置
// ============================================================

export default defineConfig({
  /**
   * 项目根目录。
   *
   * @remarks
   * 设为 `src` 而不是默认的项目根，好处有两个：源码与构建产物彻底分开；
   * `src/public` 自动成为静态资源目录，`manifest.json`、`_locales`、`icons`
   * 不用在配置里一个个列出来。
   *
   * 代价是所有相对路径都要按「相对 src」来想——`build.outDir` 因此写成 `"../dist"`。
   */
  root: "src",

  /**
   * 构建期常量替换。
   *
   * @remarks
   * 版本号同样以 `package.json` 为唯一来源，这里把它编译成字面量，弹窗运行时
   * 直接拿到字符串，不必再读 manifest 或发请求。
   *
   * **为什么套一层 `JSON.stringify`**：`define` 做的是文本替换。直接写 `"1.1.6"`
   * 会被当成标识符 `1.1.6`（非法表达式）；`JSON.stringify("1.1.6")` 得到 `"\"1.1.6\""`，
   * 替换后才是合法的字符串字面量。
   *
   * `npm run dev` 下同样生效，所以调样式时也能看到真实版本号。
   */
  define: {
    __APP_VERSION__: JSON.stringify(readPackageVersion()),
  },

  /**
   * 构建配置。
   */
  build: {
    /**
     * 输出目录。
     *
     * 相对于 `root`（`src`）解析，因此实际写到项目根下的 `dist`。
     */
    outDir: "../dist",
    /**
     * 每次构建前清空输出目录，确保 `dist` 里只有本次产物，没有上一版的残留。
     *
     * 这里必须显式写 `true`：输出目录在 `root` 外面，Vite 出于安全默认不会清空
     * 外部目录（只给个警告），不写就可能把旧文件一起打进 zip。
     */
    emptyOutDir: true,
    /**
     * 生产构建不生成 source map，减小产物体积；
     * 需要调试弹窗时可在本地临时改为 `true`（记得改回来）。
     */
    sourcemap: false,

    /**
     * Rollup 构建选项（Vite 生产构建底层用的打包器）。
     */
    rollupOptions: {
      /**
       * 入口配置。
       *
       * 只有一个入口：扩展弹窗页面。复制逻辑全部在弹窗内完成，扩展不需要后台
       * Service Worker，因此不打包 `background`。
       */
      input: {
        // 键名 popup 会成为产物的 [name]，最终写到 popup/popup.js。
        popup: resolve(__dirname, "src/popup/popup.html"),
      },
      /**
       * 输出配置。
       */
      output: {
        /**
         * 入口产物的文件名。
         *
         * 只有一个入口，所以固定产出 `popup/popup.js`，与 `popup.html` 里的相对引用
         * 始终对得上。这里不加内容哈希：哈希一变，HTML 里的引用也得跟着变，
         * 而扩展不需要靠哈希做浏览器缓存失效。
         */
        entryFileNames: "popup/[name].js",
      },
    },
  },

  /**
   * 路径解析配置。
   */
  resolve: {
    /**
     * 路径别名映射。
     *
     * `@` 指向 `src`，跨层引用统一写成 `@/domain/xxx`、`@/services/xxx`。
     * 注意 TypeScript 与打包器各管一套：`tsconfig.json` 的 `paths` 供类型检查，
     * 这里的 `alias` 供实际打包，改一处就要同步另一处，否则会出现
     * 「编辑器不报错、构建找不到模块」。
     */
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },

  /**
   * 构建插件列表。
   */
  plugins: [
    /**
     * HTML 插件：处理并压缩 `popup.html`（去注释、压空白）。
     */
    createHtmlPlugin({
      minify: true,
    }),
    /**
     * 版本注入插件：让 `dist/manifest.json` 的 version 与 `package.json` 一致。
     *
     * 它用的是 `closeBundle`，在所有文件写完之后才执行，所以放在列表哪个位置都不影响结果。
     */
    injectManifestVersion(),
  ],
});
