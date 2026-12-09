/**
 * @fileoverview ESLint 扁平配置（flat config）：本项目检查哪些文件、按什么规则检查。
 *
 * 用法：`npm run lint` 只报告；`npm run lint:fix` 顺手把能自动修的改掉。
 *
 * @remarks
 * **术语表**：第一次读这个文件，先把下面几条过一遍，后面遇到就直接用。
 *
 * - flat config：ESLint 9 起的配置格式，导出一个**数组**，每一项是一小段配置，
 *   各自声明自己对哪些文件生效。
 * - extends：复用别人整理好的规则集（如 `js.configs.recommended`），
 *   等于「把那份配置的内容展开到这里」。
 * - files：这段配置作用于哪些文件。glob 里 `*` 只匹配一段路径，`**` 才跨目录。
 * - languageOptions：告诉 ESLint「怎么理解这些文件」——解析器、TS 项目、全局变量。
 * - projectService：让 ESLint 按文件自动找所属的 tsconfig，省掉手写 project 路径列表。
 * - 类型感知规则：需要先知道变量类型才能判断的规则（例如「Promise 创建了却没 await」）。
 *   能力最强，也最慢，只有在能拿到 tsconfig 的文件上才开。
 * - globals：声明运行环境预置的全局变量（browser / node / webextensions），
 *   不声明的话 `chrome`、`process` 会被当成「未定义变量」报错。
 * - 严重级别：`"error"` 让 `npm run lint` 以失败退出（CI 会红）；
 *   `"warn"` 只提示不失败；`"off"` 关闭。数组写法 `["error", 选项]` 表示带配置。
 * - 顺序即覆盖：数组里后面的配置覆盖前面的，所以 `ignores` 放最前、`prettier` 放最后。
 *
 * **分工**：Prettier 管格式（缩进、引号、换行），ESLint 管代码质量（漏 await、
 * 未使用变量等）。所以最后一定要接上 `prettier` 配置，把两者冲突的格式规则全关掉。
 *
 * **`tseslint.config(...)` 是什么**：一个纯类型辅助函数，原样返回传入的数组，
 * 作用只是让编辑器校验每一项的写法（和 `defineConfig` 同一类东西）。
 *
 * @module eslint.config
 * @example
 * // npm run lint
 * // → 无输出即通过；有输出时会带上文件、行号与规则名
 */

// @eslint/js：ESLint 官方的「推荐规则集」，与框架无关的基础规则都在这里。
import js from "@eslint/js";
// eslint-config-prettier：一份「专门关闭格式类规则」的配置，放在数组末尾用。
import prettier from "eslint-config-prettier";
// globals：各运行环境预置全局变量的名单，按需展开进来即可。
import globals from "globals";
// typescript-eslint：TS 解析器 + TS 规则集 + config 辅助函数的合集。
import tseslint from "typescript-eslint";

export default tseslint.config(
  /**
   * 全局忽略：这些目录里的文件完全不参与检查。
   *
   * @remarks
   * `dist` 是构建产物、`release` 是打包产物、`coverage` 是覆盖率报告，都是生成物，
   * 检查它们既没意义又拖慢速度。这一项没有 `files`，所以对全部文件生效。
   */
  {
    ignores: ["dist/**", "release/**", "coverage/**"],
  },

  /**
   * 源码（`src` 下的 TS）：开启类型感知规则，这是检查里价值最高的一段。
   *
   * @remarks
   * `recommendedTypeChecked` 比普通 `recommended` 多出一批需要类型信息的规则，
   * 代价是要读 tsconfig、速度慢一些，因此只给真正需要严格把关的源码开。
   */
  {
    files: ["src/**/*.ts"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        // 按文件自动匹配最近的 tsconfig，不用手写 project 列表；
        // 新增目录时也不需要回来改这里。
        projectService: true,
        // 指定 tsconfig 的查找起点（配置文件所在目录）。
        // 本文件是 .mjs（ESM），没有 __dirname，用的是 Node 20.11+ 的 import.meta.dirname。
        tsconfigRootDir: import.meta.dirname,
      },
      // 扩展页面同时活在浏览器与 WebExtension 两个环境里：
      // 前者给 document / window，后者给 chrome。
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules: {
      // 只允许用 error / warn 级别打日志：剩下的 console.log 基本是忘了删的调试代码。
      "no-console": ["warn", { allow: ["error", "warn"] }],
      // smart 模式允许 `== null`（一次同时判 null 与 undefined），其余比较必须全等。
      eqeqeq: ["error", "smart"],
      // 能用 const 就不许用 let，减少「本来不该被重新赋值」的意外。
      "prefer-const": "error",

      // 只用于类型的导入必须写 `import type`，打包器才能把整条导入删掉。
      "@typescript-eslint/consistent-type-imports": "error",
      // 未使用的参数/变量报错，但名字以 `_` 开头的视为「故意不用」，放行。
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // 下面两条是这套配置里最值钱的：弹窗里全是 `void this.handleXxx()` 这类
      // 异步事件处理器，它们能抓出真正漏掉的 await，以及把 async 函数
      // 直接塞给「期望同步回调」的位置（如 addEventListener）这类错误。
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // switch 漏分支直接报错。例如将来给 Locale 加一种语言，
      // 忘了补文案分支就会在这里被拦下，而不是运行时显示空白。
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },

  /**
   * 测试与构建配置：只开基础规则，不开类型感知。
   *
   * @remarks
   * **为什么不给它们开类型感知**：测试里大量 `vi.stubGlobal` 桩代码，类型本来就
   * 对不上，`no-unsafe-*` 系列会刷出一片噪音，收益远小于维护成本。
   *
   * **`*.config.ts` 只匹配仓库根目录**：glob 里 `*` 不跨目录，所以这里指的是
   * 根下的 `vite.config.ts` / `vitest.config.ts` 这一层，不会误伤 `src` 里的文件。
   */
  {
    files: ["tests/**/*.ts", "*.config.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      // 测试与配置文件跑在 Node 里，需要 process、Buffer 这类全局变量。
      globals: { ...globals.node },
    },
  },

  /**
   * `.mjs` 脚本（`scripts/` 与 `eslint.config.mjs` 自身）：只按普通 JS 检查。
   *
   * @remarks
   * 这些脚本没有 tsconfig，拿不到类型信息，所以只挂 `js.configs.recommended`；
   * 靠 `globals.node` 让 `process`、`console` 等不被误判为未定义。
   */
  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // 必须是最后一项：关闭所有与 Prettier 冲突的格式规则，让格式只有 Prettier 一个来源。
  prettier,
);
