/**
 * @fileoverview ESLint 扁平配置（flat config）：检查哪些文件、按什么规则检查。
 *
 * 用法：`npm run lint` 只报告；`npm run lint:fix` 顺带修掉能自动修的。
 *
 * @remarks
 * 配置是一个**数组**，每一项各自声明「对哪些文件生效」，后面的覆盖前面的——
 * 所以 `ignores` 放最前、`prettier` 放最后。`tseslint.config()` 只是给编辑器
 * 校验写法用的辅助函数，原样返回数组（和 `defineConfig` 同类）。
 *
 * 分工：Prettier 管格式，ESLint 管代码质量（漏 await、未使用变量等），不重叠。
 *
 * @module eslint.config
 */

// @eslint/js：官方的基础推荐规则集。
import js from "@eslint/js";
// eslint-config-prettier：专门关闭格式类规则，放在末尾用。
import prettier from "eslint-config-prettier";
// globals：各运行环境预置全局变量的名单（browser / node / webextensions）。
import globals from "globals";
// typescript-eslint：TS 解析器 + TS 规则集 + config 辅助函数。
import tseslint from "typescript-eslint";

export default tseslint.config(
  /**
   * 全局忽略：构建产物、发布包、覆盖率报告都是生成物，检查它们没意义还慢。
   * 这一项没有 `files`，所以对所有文件生效。
   */
  {
    ignores: ["dist/**", "release/**", "coverage/**"],
  },

  /**
   * 源码（`src` 下的 TS）：开启类型感知规则，这是检查里价值最高的一段。
   *
   * @remarks
   * `recommendedTypeChecked` 需要读 tsconfig 才知道类型，速度慢一些，所以只给源码开。
   */
  {
    // glob 里 `*` 只匹配一段路径，`**` 才跨目录，所以这里表示 src 下任意层。
    files: ["src/**/*.ts"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        // 按文件自动匹配所属 tsconfig，不用手写 project 列表，新增目录也不用回来改。
        projectService: true,
        // 指定查找起点（配置文件所在目录）。本文件是 .mjs，没有 __dirname。
        tsconfigRootDir: import.meta.dirname,
      },
      // 扩展页面同时活在浏览器与 WebExtension 两个环境：前者给 document，后者给 chrome。
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules: {
      // 只允许 error / warn 级别打日志，剩下的 console.log 基本是忘了删的调试代码。
      "no-console": ["warn", { allow: ["error", "warn"] }],
      // smart 模式允许 `== null`（一次判 null 与 undefined），其余比较必须全等。
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",

      // 只用于类型的导入必须写 `import type`，打包器才能整条删掉。
      "@typescript-eslint/consistent-type-imports": "error",
      // 未使用的变量报错，但 `_` 开头的视为「故意不用」，放行。
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // 下面两条是这套配置里最值钱的：弹窗里全是 `void this.handleXxx()` 这类异步
      // 事件处理器，它们能抓出漏掉的 await，以及把 async 函数塞给「期望同步回调」的
      // 位置（如 addEventListener）。
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // switch 漏分支报错：将来给 Locale 加语言却忘了补文案，会在这里被拦下。
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },

  /**
   * 测试与构建配置：只开基础规则，不开类型感知。
   *
   * @remarks
   * 测试里大量 `vi.stubGlobal` 桩代码类型本来就对不上，`no-unsafe-*` 系列会刷出
   * 一片噪音，收益远小于成本。另外 `*.config.ts` 里的 `*` 不跨目录，只匹配根目录这一层。
   */
  {
    files: ["tests/**/*.ts", "*.config.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      // 测试与配置跑在 Node 里，需要 process、Buffer 这类全局变量。
      globals: { ...globals.node },
    },
  },

  /**
   * `.mjs` 脚本（`scripts/` 与本文件自身）：没有 tsconfig，只按普通 JS 检查。
   */
  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // 必须最后一项：关掉所有与 Prettier 冲突的格式规则，格式只有 Prettier 一个来源。
  prettier,
);
