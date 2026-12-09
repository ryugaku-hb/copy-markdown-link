/**
 * @fileoverview Vite 构建配置：把 `src/` 下的弹窗页面编译成可加载的扩展产物 `dist/`。
 *
 * `npm run dev` 起开发服务器（`http://localhost:5173/popup/popup.html`），
 * `npm run build` 生成 `dist/`；压成可上传的 zip 是 `scripts/package.mjs` 的事。
 *
 * @remarks
 * 本文件最终被 Vite 当成 CommonJS 加载，所以能直接用 `__dirname`（ESM 文件没有它，
 * 要用 `import.meta.dirname`）。`root` / `define` / `alias` 在 dev 与 build 下都生效，
 * 区别只是 build 才会写 `dist/` 并执行插件。
 *
 * @module vite.config
 * @example
 * // npm run build → dist/manifest.json 里的 version 已换成 package.json 的值
 */

// node:fs：构建期要读 package.json、改写 dist/manifest.json、清 macOS 垃圾文件。
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
// node:path：只算字符串、不碰磁盘；resolve 额外保证结果是绝对路径。
import { join, resolve } from "node:path";
// defineConfig 只是让编辑器给出选项类型提示；type Plugin 只导入类型，编译后不留代码。
import { defineConfig, type Plugin } from "vite";
// createHtmlPlugin：压缩 popup.html。
import { createHtmlPlugin } from "vite-plugin-html";

/**
 * 递归删除构建产物里的 macOS 垃圾文件。
 *
 * @remarks
 * `src/public` 会被原样复制进 `dist`，本地留下的 `.DS_Store` 与 `._xxx`（AppleDouble）
 * 也会跟着进发布 zip。清理放在 `closeBundle` 里，因为 publicDir 的复制发生得比普通产物晚。
 * 目录不存在（构建被中断）时直接返回，这只是顺手清理，不该让构建失败。
 *
 * @param {string} dir 要清理的目录绝对路径。
 * @returns {void}
 */
function removeMacJunk(dir: string): void {
  // withFileTypes 让条目自带 isDirectory()，省掉对每一项再 stat 一次。
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      removeMacJunk(fullPath);
      continue;
    }
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      // force: true 表示文件已不在也不报错。
      rmSync(fullPath, { force: true });
    }
  }
}

/**
 * 读取 `package.json` 里的版本号，作为扩展版本的唯一来源。
 *
 * @remarks
 * 直接读文件而不是 `import` 一个 JSON：只要一个字符串，没必要把整个对象带进构建配置。
 * `version` 缺失会让 manifest 非法、扩展装不上，所以这里宁可报错也不放行。
 *
 * @returns {string} 形如 `x.y.z` 的版本字符串。
 * @throws {Error} `package.json` 无法读取，或 `version` 不是非空字符串时抛出。
 */
function readPackageVersion(): string {
  const raw = readFileSync(resolve(__dirname, "package.json"), "utf-8");
  // 断言成「只有一个可选字段」，值仍是 unknown，下面必须先判类型才能用。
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
 * 源码里的 manifest 写死 `0.0.0` 占位（manifest 是 JSON，不能加注释，用这个一眼就知道
 * 不是真版本的值表示「此处不参与发布」），改版本只需 `npm version`，不必同步两处。
 *
 * manifest 由 publicDir 复制而来、不经过 `transform`，所以只能在 `closeBundle`
 * （所有文件写完之后）里改；`apply: "build"` 让它不在 `npm run dev` 时挂载。
 *
 * @returns {Plugin} Vite 插件对象。
 */
function injectManifestVersion(): Plugin {
  return {
    name: "inject-manifest-version",
    apply: "build",
    closeBundle() {
      const distDir = resolve(__dirname, "dist");
      removeMacJunk(distDir);
      const manifestPath = resolve(distDir, "manifest.json");
      // Record<string, unknown>：键是字符串、值类型暂不保证，赋值前不必逐键声明。
      const manifest = JSON.parse(
        readFileSync(manifestPath, "utf-8"),
      ) as Record<string, unknown>;
      manifest.version = readPackageVersion();
      // 第二个参数 null 表示不筛字段，第三个参数 2 表示缩进两格；末尾补换行。
      writeFileSync(
        manifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf-8",
      );
    },
  };
}

export default defineConfig({
  /**
   * 项目根目录：设为 `src`，让源码与产物分开，`src/public` 也因此成为默认静态资源目录
   * （`manifest.json`、`_locales`、`icons` 会自动复制进 `dist`，不用逐个列）。
   *
   * 代价是相对路径都按「相对 src」算，所以下面的 `outDir` 写成 `"../dist"`。
   */
  root: "src",

  /**
   * 构建期常量替换：代码里写 `__APP_VERSION__`，产物里直接是 `"1.1.6"`。
   *
   * `JSON.stringify` 不能省：`define` 是文本替换，裸写 `"1.1.6"` 会被当成非法标识符，
   * 序列化后才是合法的字符串字面量。dev 下同样生效。
   */
  define: {
    __APP_VERSION__: JSON.stringify(readPackageVersion()),
  },

  /**
   * 构建配置。
   */
  build: {
    /** 输出目录，相对 `root`（`src`）解析，实际写到项目根下的 `dist`。 */
    outDir: "../dist",
    /**
     * 每次构建前清空输出目录。
     *
     * 必须显式写 `true`：输出目录在 `root` 外面，Vite 出于安全默认不清空外部目录，
     * 不写的话旧文件可能一起被打进 zip。
     */
    emptyOutDir: true,
    /** 生产构建不生成 source map，减小体积；本地调试可临时改 `true`。 */
    sourcemap: false,

    /** Rollup 构建选项。 */
    rollupOptions: {
      /**
       * 入口：只有弹窗页面一个。复制逻辑都在弹窗内完成，不需要后台 Service Worker。
       */
      input: {
        // 键名 popup 会成为产物的 [name]。
        popup: resolve(__dirname, "src/popup/popup.html"),
      },
      /** 输出配置。 */
      output: {
        /**
         * 入口产物固定为 `popup/popup.js`，与 `popup.html` 里的引用始终对得上。
         * 不加内容哈希：哈希一变 HTML 里的引用也得变，而扩展不需要靠哈希做缓存失效。
         */
        entryFileNames: "popup/[name].js",
      },
    },
  },

  /**
   * 路径别名：`@` 指向 `src`，跨层引用统一写 `@/domain/xxx`。
   *
   * 打包用这里的 `alias`，类型检查用 `tsconfig.app.json` 的 `paths`，两处必须同步改，
   * 否则会出现「编辑器不报错、构建找不到模块」。
   */
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },

  /**
   * 构建插件。第二个用 `closeBundle`，在所有文件写完之后才执行，放哪个位置都行。
   */
  plugins: [
    /** 压缩 `popup.html`（去注释、压空白）。 */
    createHtmlPlugin({
      minify: true,
    }),
    /** 让 `dist/manifest.json` 的 version 与 `package.json` 一致。 */
    injectManifestVersion(),
  ],
});
