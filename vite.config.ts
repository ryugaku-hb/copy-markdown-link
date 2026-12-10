/**
 * @fileoverview Vite 构建配置。
 *
 * Vite 是什么？一个「打包工具」：把你写的 TS 源码、HTML、CSS 编译合并成浏览器
 * 能直接运行的文件。本文件就是告诉 Vite「怎么打包这个项目」的说明书。
 * Vite 启动时自动在项目根目录找到并读取它，不用在命令里指定。
 *
 * 两条常用命令（定义在 package.json 的 scripts 里）：
 * - npm run dev   → 起一个本地开发服务器，边改代码边看效果；
 * - npm run build → 把 src/ 编译成扩展产物，输出到 dist/ 目录。
 * 把 dist/ 压成可上传商店的 zip 是另一个脚本 scripts/package.mjs 的事，不归这里管
 * （npm run package = 先 build 再跑那个脚本，一步完成）。
 *
 * 三个新手背景知识：
 * 1. 本文件最终被 Vite 当成 CommonJS（Node 的老式模块格式）加载，所以能直接用
 *    __dirname（「本文件所在目录」的绝对路径）。为什么是 CommonJS：package.json
 *    没写 "type": "module"，Node 就默认按 CommonJS 对待 .ts/.js 配置。纯 ESM
 *    文件里没有 __dirname，要用 import.meta.dirname 代替。
 * 2. 下面的 root / define / alias 在 dev 和 build 两种模式下都生效；
 *    区别只是 build 才会真正写出 dist/ 并执行插件。
 * 3. 本文件自身也在类型检查范围内：tsconfig.node.json 的 include 点名了
 *    vite.config.ts，所以这里写错类型，npm run typecheck 会报错。
 *
 * @module vite.config
 */

// ===================== 导入区：先认识用到的工具 =====================
// node:fs：Node 内置的「文件系统」模块，读写文件、删文件都靠它。
// "node:" 前缀是显式标明「这是 Node 内置模块」的规范写法，和老写法 "fs" 等价。
// 名字里的 Sync 后缀 = 同步版本：执行完才往下走。构建脚本里用同步更简单直观，
// 不用处理回调/Promise；代价是执行期间会占住线程，但构建本来就是一次性任务，无所谓。
// 四个函数分别是：读目录、读文件、删文件、写文件（下面用到时再细讲）。
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
// node:path：路径拼接工具，纯字符串运算，不碰磁盘。
// join = 把几段路径拼起来（保留相对/绝对形态）；resolve = 拼成绝对路径
// （从磁盘根目录开始的完整路径）。两者都会按操作系统用对分隔符（macOS/Linux 是 /）。
import { join, resolve } from "node:path";
// vite：打包工具本体。defineConfig 是个「原样返回」的辅助函数，作用只是让
// 编辑器认识配置字段、给出类型提示和报错，不改变任何配置内容；
// type Plugin 是纯类型导入（type 前缀），编译后会被整个擦除，不产生运行时代码。
import { defineConfig, type Plugin } from "vite";
// vite-plugin-html：第三方插件，用来压缩 HTML（去注释、压空白），用在文末 plugins 里。
import { createHtmlPlugin } from "vite-plugin-html";

// ===================== 辅助函数一：清理 macOS 垃圾文件 =====================
/**
 * 递归删除目录里的 macOS 垃圾文件（.DS_Store 和 ._ 开头的 AppleDouble 文件）。
 *
 * 为什么需要它：src/public 下的文件会被「原样复制」进 dist，macOS 在文件夹里
 * 自动生成的 .DS_Store（记录图标位置等 Finder 信息）也会跟着被复制，进而混进
 * 发布 zip。这些文件对扩展毫无用处，发布前顺手清掉。
 *
 * 「递归」= 函数自己调用自己：遇到子目录就钻进去用同样的逻辑清一遍，
 * 这样任意深度的目录都能清到。
 *
 * @param {string} dir 要清理的目录的绝对路径。
 * @returns {void} 没有返回值，效果是直接删掉垃圾文件。
 */
function removeMacJunk(dir: string): void {
  // 变量声明放在 try 外面：try 块里声明的变量出了块就消失，外面的 for 就用不到了。
  // 用 let 而不是 const：它要先声明、后在 try 里赋值，const 不允许声明后再赋值。
  let entries;
  try {
    // readdirSync：读目录，返回里面所有条目的数组。
    // { withFileTypes: true } 让每个条目自带 isDirectory() 方法（能直接问
    // 「你是目录吗」），省掉对每个条目再查一次磁盘；目录读不到会抛错，交给 catch。
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    // 目录不存在（比如构建中途被打断）就直接返回：这只是顺手清理，
    // 不该因为「没东西可清」而让整个构建失败。catch 后不写 (e) 是因为用不到错误对象。
    return;
  }
  // 逐个处理条目。entry 是 Dirent 对象，带 name（文件名）和 isDirectory()。
  for (const entry of entries) {
    // 拼出完整路径：递归和删除都需要它。join 只做字符串拼接，不碰磁盘。
    const fullPath = join(dir, entry.name);
    // 是子目录 → 递归进去清；continue = 这一项处理完，直接跳到下一项，
    // 不再执行下面的文件判断（目录不是文件，不该走删除分支）。
    if (entry.isDirectory()) {
      removeMacJunk(fullPath);
      continue;
    }
    // 是文件 → 只删两种名字：.DS_Store，以及 ._ 开头的 AppleDouble 文件。
    // startsWith("._") = 判断文件名是否以 "._" 开头。其他文件一律不碰——
    // 这个函数只清垃圾，绝不删正常产物。
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      // rmSync：同步删除。{ force: true } 表示文件已经不在了也不报错。
      // 没写 recursive 选项，因为这里只删单个文件；目录由上面的递归负责。
      rmSync(fullPath, { force: true });
    }
  }
}

// ===================== 辅助函数二：读版本号 =====================
/**
 * 从 package.json 读版本号。它是全项目版本号的「唯一来源」：
 * 改版本只改 package.json 一处（npm version 命令），别处都从这里取。
 *
 * @returns {string} 形如 "1.1.7" 的版本字符串。
 * @throws {Error} package.json 读不到，或 version 不是非空字符串时抛错、构建停止。
 */
function readPackageVersion(): string {
  // 第一步：把 package.json 整个读成字符串。
  // resolve(__dirname, "package.json")：从「本文件所在目录」拼出绝对路径，
  // 这样不管从哪个目录启动构建都能找对文件。
  // readFileSync 的第二个参数 "utf-8" 是编码：给了它返回字符串，不给返回二进制 Buffer。
  const raw = readFileSync(resolve(__dirname, "package.json"), "utf-8");
  // 第二步：把 JSON 文本解析成 JS 对象。
  // JSON.parse 遇到不合法的 JSON 会抛错，这里故意不捕获——文件坏了就该立刻停下。
  // as { version?: unknown } 是类型断言：告诉 TS「这对象可能有个 version 字段
  // （? 表示可选），但值的类型未知（unknown）」，用之前必须自己验证，不能直接当字符串用。
  const parsed = JSON.parse(raw) as { version?: unknown };
  // 第三步：验证 version 是「非空字符串」。两道检查用 ||（或）连接，任一命中就报错：
  // typeof !== "string" 排除数字、对象、null、缺失；=== "" 排除空字符串。
  if (typeof parsed.version !== "string" || parsed.version === "") {
    // 为什么抛错而不是给个默认值：版本不合法 → manifest 不合法 → 扩展装不上，
    // 宁可在构建期大声报错，也不要默默发出去一个坏包。
    throw new Error("package.json 缺少合法的 version 字段");
  }
  // 通过检查后，TS 自动把类型收窄成 string（这叫「类型收窄」），可以放心返回。
  return parsed.version;
}

// ===================== 辅助函数三：自定义插件，回填版本号 =====================
/**
 * 造一个 Vite 插件：构建结束后，把 dist/manifest.json 里的版本号改成真版本。
 *
 * 背景：manifest.json 是扩展的「身份证」，Chrome 靠它认识扩展，里面必须有 version
 * 字段。但源码里那份 manifest 故意写死 "0.0.0" 占位——因为 JSON 不能写注释，
 * 用一个一眼就知道不是真版本的值表示「此处不参与发布」，真版本只在构建时注入。
 * 这样改版本只需改 package.json 一处，不用两个文件来回同步。
 * （tests/manifest.test.ts 里有断言盯着这件事：产物 version 必须等于 package.json。）
 *
 * 「插件」是什么：一个带钩子函数的普通对象。Vite 在构建的特定时间点会来调用
 * 这些钩子（比如「所有文件写完之后」），让你插入自己的逻辑。不需要写 class。
 *
 * @returns {Plugin} Vite 插件对象。Plugin 是 vite 导出的类型，import 时带 type
 * 前缀，保证编译后被擦除、不留运行时代码。
 */
function injectManifestVersion(): Plugin {
  return {
    // name：插件的名字，只出现在日志和报错里，方便定位「是哪个插件干的」。
    name: "inject-manifest-version",
    // apply: "build" = 只在 npm run build 时挂载；npm run dev 时完全不执行。
    // 开发时不需要产物 manifest，所以这个插件没必要跑。
    apply: "build",
    // closeBundle：钩子函数，「所有产物文件都写完之后」被调用。
    // 为什么选这个时机：manifest 是从 public 目录原样复制来的、不经过编译转换，
    // 只有等全部写完，dist/manifest.json 才确定存在、可以改。
    closeBundle() {
      // 定位 dist 目录的绝对路径，下面两步都基于它。
      const distDir = resolve(__dirname, "dist");
      // 先清垃圾：public 复制可能带进来 .DS_Store / ._ 文件，趁发布前清掉。
      removeMacJunk(distDir);
      // 目标文件：dist/manifest.json。
      const manifestPath = resolve(distDir, "manifest.json");
      // 读出来 → 解析成对象。as Record<string, unknown> 的意思是
      // 「键是字符串、值的类型未知」的对象，改字段前 TS 不会拦你，但值要自己负责。
      const manifest = JSON.parse(
        readFileSync(manifestPath, "utf-8"),
      ) as Record<string, unknown>;
      // 就地改字段：把占位的 0.0.0 换成 package.json 里的真版本。
      manifest.version = readPackageVersion();
      // 写回去。writeFileSync 是「整个覆盖」不是追加。
      // JSON.stringify(对象, null, 2)：对象转回 JSON 文本；第二个参数 null 表示
      // 不筛选字段，第三个参数 2 表示缩进两格（保持文件可读）。末尾补一个换行符
      // （POSIX 惯例：文本文件以换行结尾，diff 也更干净）。
      writeFileSync(
        manifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf-8",
      );
    },
  };
}

// ===================== 配置主体 =====================
// defineConfig：原样返回传入的对象，唯一作用是让编辑器按 Vite 的字段定义
// 给提示、查拼写错误。export default = 把配置作为本模块的默认导出，Vite 来读它。
export default defineConfig({
  // root：Vite 眼里的「项目根目录」。这里设成 src，让源码和产物彻底分开。
  // 连带效果：src/public 自动成为「静态资源目录」（Vite 约定 root 下的 public
  // 目录原样复制），里面的 manifest.json、_locales（多语言文案）、icons（图标）
  // 会被原样复制进 dist，不用逐个配置。
  // 代价：其他相对路径都按「相对 src」算，所以下面 outDir 要写 "../dist"。
  root: "src",

  // define：构建期「文本替换」。代码里凡出现 __APP_VERSION__ 这个名字，
  // 编译时整个被替换成版本字符串（src/domain/version.ts 里用到它显示版本号）。
  define: {
    // 值必须包一层 JSON.stringify：define 是纯文本替换，裸写 1.1.7 会被当成
    // 非法代码；序列化成 "1.1.7"（带引号）才是合法的字符串字面量。
    // 版本从 readPackageVersion() 来，所以全项目只维护 package.json 一处。
    // dev 模式下同样生效。
    __APP_VERSION__: JSON.stringify(readPackageVersion()),
  },

  // build：只影响 npm run build 的选项；npm run dev 基本用不到这一块。
  build: {
    // outDir：产物输出目录。相对 root（即 src）解析，"../dist" = 项目根下的 dist。
    outDir: "../dist",
    // emptyOutDir：每次构建前先清空 dist，免得上一版的残留文件混进发布 zip。
    // （outDir 在 root 之外时 Vite 默认不清空、还会警告，这里显式开启。）
    emptyOutDir: true,
    // sourcemap：是否生成 .map 调试映射文件（能把压缩代码对应回源码）。
    // false = 不生成，产物更小；本地调试压缩代码时可临时改 true。
    sourcemap: false,

    // rollupOptions：Vite 底层用 Rollup 打包，这里的参数原样转交给它。
    rollupOptions: {
      // input：打包入口——从哪个文件开始顺藤摸瓜找依赖。
      // 本项目只有弹窗一个页面；复制逻辑都在弹窗里完成，不需要后台脚本
      // （manifest.json 里也确实没有 background 字段，只有 action.default_popup）。
      input: {
        // 键名 popup 会成为产物文件名里的 [name] 占位符的值（见下面 entryFileNames）。
        popup: resolve(__dirname, "src/popup/popup.html"),
      },
      // output：产物文件的命名与位置规则。
      output: {
        // entryFileNames：入口 JS 固定叫 popup/popup.js（[name] 被换成键名 popup）。
        // 故意不加内容哈希（如 popup-a1b2c3.js）：哈希一变，popup.html 里的引用
        // 也得跟着变；而扩展是本地加载，不靠文件名哈希做缓存失效，固定名最省心。
        // （CSS 仍带哈希，如 assets/popup-BOB7AiVh.css——它由 Vite 自动注入引用，
        // 改名不用手动维护；入口 JS 的引用则写在 HTML 里，固定名更稳。）
        entryFileNames: "popup/[name].js",
      },
    },
  },

  // resolve：模块路径解析规则。这里配「别名」，让 import "@/xxx" 能找到真实文件。
  resolve: {
    // alias：键是代码里写的别名，值是它实际指向的目录（必须是绝对路径，
    // 所以套一层 resolve 把相对路径转成绝对的）。
    alias: {
      // "@" 指向 src：跨目录引用统一写 "@/domain/xxx"，不用数 "../../../" 有几层。
      // 重要：这份别名在项目里共有四处副本，改任何一处都要同步其余三处——
      // 1. 本文件的 resolve.alias（开发/构建时用）；
      // 2. vitest.config.ts 的 resolve.alias（测试运行时用）；
      // 3. tsconfig.app.json 的 paths（src 源码的类型检查与编辑器跳转用）；
      // 4. tsconfig.node.json 的 paths（测试与构建配置的类型检查用）。
      // 不同步的典型症状：类型检查能过、构建或测试却报「找不到模块」，或反过来。
      "@": resolve(__dirname, "src"),
    },
  },

  // plugins：插件数组，构建时按顺序挂载执行。
  plugins: [
    // 第三方插件：压缩 popup.html（去注释、压空白），产物更小。
    createHtmlPlugin({
      minify: true,
    }),
    // 上面自定义的插件：构建结束后清垃圾文件 + 回填 manifest 版本号。
    injectManifestVersion(),
  ],
});
