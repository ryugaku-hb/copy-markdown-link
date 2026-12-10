/**
 * @fileoverview ESLint 扁平配置（flat config）：检查哪些文件、按什么规则检查。
 *
 * 用法：`npm run lint` 只报告；`npm run lint:fix` 顺带修掉能自动修的。
 *
 * @remarks
 * 配置是一个**数组**，每一项各自声明「对哪些文件生效」，后面的覆盖前面的——
 * 所以 `prettier` 必须放最后。`defineConfig()` 会递归拍平嵌套数组，并把每项里的
 * `extends` 提升到同一层。
 *
 * 分工：Prettier 管格式，ESLint 管代码质量（漏 await、未使用变量等），不重叠。
 *
 * @module eslint.config
 */

// @eslint/js：官方基础推荐规则集，共 61 条核心规则，和 eslint 本体同一个版本发布。
import js from "@eslint/js";
// defineConfig：把数组拍平、把 extends 提升到同层的辅助函数，顺带给编辑器类型提示。
import { defineConfig } from "eslint/config";
// eslint-config-prettier：一份把 400+ 条格式规则统统设为 off 的清单，必须放最后。
import prettier from "eslint-config-prettier";
// globals：各运行环境预置的全局变量名单（browser / node / webextensions），每个名字配布尔值。
import globals from "globals";
// typescript-eslint：一个包同时给出 TS 解析器、TS 规则集，以及旧的 config 辅助函数。
import tseslint from "typescript-eslint";

export default defineConfig(
  // 第一项：全局忽略。只有「只含 ignores / name」的配置才算全局忽略，所以这里不能加 files。
  // 放在第一位只是习惯，位置不影响生效；dist / release 都是生成物，检查它们没意义又慢。
  {
    // ignores：这些路径 ESLint 直接跳过、连读都不读；** 表示该目录下任意层级。
    ignores: ["dist/**", "release/**"],
  },

  // 第二项：src 下的 TS 源码，开启「类型感知」规则，这是整套检查里最有价值的一段。
  // 代价是每条规则都要先算出类型，比普通规则慢，所以只给源码开、不给测试和配置开。
  {
    // files：这段配置管哪些文件。glob 里 * 只匹配一段路径，** 才跨目录，所以 src 下任意层都算。
    files: ["src/**/*.ts"],
    // extends：把别人写好的规则集整包搬进来，不用自己一条条列规则。
    // 数组里每一项都是一份「规则的集合」，全部叠加生效。
    extends: [
      // js.configs.recommended —— ESLint 官方基础集（61 条），管「明显写错了」的问题。
      // 但在 TS 文件里，凡是 TS 自己能查的（未定义变量、重复键、不可达代码）都会被 tseslint 关掉，
      // 真正留下来的多是 no-duplicate-case、no-fallthrough、no-debugger 这类核心规则。
      js.configs.recommended,
      // ...tseslint.configs.recommendedTypeChecked —— TS 规则集，本身是 3 项配置组成的数组。
      // 前面的 ... 就是展开：展开后这 3 项各自成为 extends 里的独立一项（不展开也能跑，
      // defineConfig 会自动拍平，展开只是和官方示例保持一致、读起来更清楚）。
      // 它带来 73 条规则：TS 语法类、必须知道类型才能判断的（no-floating-promises），以及核心规则的 TS 版。
      ...tseslint.configs.recommendedTypeChecked,
    ],
    // languageOptions：这一项回答「ESLint 该用哪套规则去读这些代码」——怎么解析、有哪些全局名字。
    languageOptions: {
      // parser 是「解析器」，负责把源码文本变成语法树，ESLint 看懂语法树才能判断对错。
      // 类型感知规则除了语法树还要「变量的类型」，类型信息就靠下面这两个参数去 tsconfig 里取。
      parserOptions: {
        // projectService: true —— 打开后，ESLint 按「当前文件路径」就近找它所属的那份 tsconfig。
        // 好处：不用手写 project: ["./tsconfig.app.json", ...] 这种路径表，
        // 以后新增目录、再拆一份 tsconfig，这里一个字都不用改。
        projectService: true,
        // tsconfigRootDir —— 找 tsconfig 时从哪个目录开始往下搜，必须给绝对路径。
        // 本文件是 .mjs（ESM 模块），ESM 里没有 CommonJS 的 __dirname 变量，
        // 所以用 import.meta.dirname，它的值就是「本配置文件所在的目录」。
        tsconfigRootDir: import.meta.dirname,
      },
      // globals —— 声明「哪些名字天生就存在」，名单里每个名字配一个布尔值（false 表示只读）。
      // 两个 ... 合并两份名单：browser 给 document / window，webextensions 给 chrome。
      // 注意：TS 文件里 no-undef 已被 tseslint 关掉，未定义名字由 tsc 报，这份名单主要喂给编辑器和少数规则。
      globals: { ...globals.browser, ...globals.webextensions },
    },
    // rules：逐条开关规则。数组写法是 [严重级别, 选项]，级别只有 off / warn / error。
    rules: {
      // no-console：官方推荐集里没有它，属于我们主动加的；级别是 warn，只提示、不阻断构建。
      // allow 里只留 error / warn，剩下的 console.log 基本是忘删的调试代码。
      "no-console": ["warn", { allow: ["error", "warn"] }],
      // eqeqeq：smart 表示允许 `== null`（一次判掉 null 和 undefined），其他比较必须用 ===。
      eqeqeq: ["error", "smart"],
      // prefer-const：能用 const 就别用 let，避免后面被意外重新赋值。
      // tseslint 推荐集其实已经开着它，这里再写一遍是为了在本文件里一眼看得到。
      "prefer-const": "error",

      // 只用来当类型的导入必须写 `import type`，打包器才能整条删掉、不进产物。
      "@typescript-eslint/consistent-type-imports": "error",
      // 未使用的变量报错；但 `_` 开头的视为「故意不用」，放行（常见于占位的回调参数）。
      "@typescript-eslint/no-unused-vars": [
        "error",
        // 选项对象：^_ 是正则，表示「下划线开头」的参数/变量不报错，即作者刻意不用。
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // 下面两条最值钱：弹窗里全是 `void this.handleXxx()` 这类异步事件处理器，
      // 它们能抓出漏写的 await，以及把 async 函数塞给「期望同步回调」的位置（如 addEventListener）。
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // switch 漏分支报错：将来给 Locale 加语言却忘了补文案，会在这里被拦下。
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },

  // 第三项：tests/ 与根目录的 *.config.ts，只装基础规则集，不开类型感知。
  // 原因：测试里大量 vi.stubGlobal 桩代码类型本来就对不上，no-unsafe-* 会刷一屏噪音，收益小于成本。
  // 代价：这批文件享受不到 no-floating-promises 这类检查，漏 await 只能靠 tsc 和 review 兜底。
  {
    // *.config.ts 里的 * 不跨目录，只匹配根目录这一层；tests/** 才是任意深度。
    files: ["tests/**/*.ts", "*.config.ts"],
    // extends：引入现成的规则集。这里只装基础版、不装 type-checked，
    // 所以不用读 tsconfig，跑得快，也不会被桩代码的类型问题刷屏。
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    // languageOptions：这一项声明这批文件「跑在什么环境里」，也就是有哪些名字算合法全局。
    languageOptions: {
      // globals：给的是 Node 环境名单（process、Buffer…）；外层 { ... } 是浅拷贝一份，不改原对象。
      // 注意 TS 文件里 no-undef 已被关掉，写错的全局名由 tsc 报，这份名单主要喂给编辑器和少数规则。
      globals: { ...globals.node },
    },
  },

  // 第四项：.mjs 脚本（scripts/ 与这个配置文件自身）。它们不属于任何一个 tsconfig，只能按普通 JS 查。
  // 与上面三块的关键差别：这里没有 tseslint，no-undef 是开着的，Node 全局名单必须给全。
  {
    // files：** 跨目录，所以 scripts/ 里的 .mjs 和根目录这个配置文件自己都被这条管到。
    files: ["**/*.mjs"],
    // extends：只装官方基础集（61 条），不带任何 TS 规则——这些脚本本来就是普通 JS。
    extends: [js.configs.recommended],
    // languageOptions：标明这些脚本跑在 Node 里（由 npm 脚本调用），不是浏览器环境。
    languageOptions: {
      // globals：Node 全局名单（process、Buffer、__dirname…）。
      // 不给的话，脚本里用到 process 就会被 no-undef 报成「未定义变量」。
      globals: { ...globals.node },
    },
  },

  // 最后一项必须是 prettier：它把 400+ 条与 Prettier 冲突的格式规则全部设为 off，格式只留一个来源。
  // 必须排在最后，否则后面启用格式规则会把它盖掉；它不新增任何检查，只负责关。
  prettier,
);
