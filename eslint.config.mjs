import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * ESLint 扁平配置。
 *
 * 分工：Prettier 负责格式，ESLint 只负责代码质量。
 * - `src` 开启需要类型信息的规则（如未 await 的 Promise），这是静态检查里价值最高的一类；
 * - `tests` 与构建配置不开类型信息规则 —— 大量 `vi.stubGlobal` 桩代码会撞上
 *   `no-unsafe-*` 系列，收益远小于噪音；
 * - `prettier` 放在最后，关掉所有与格式化冲突的风格规则。
 */
export default tseslint.config(
  {
    // 构建产物、发布包与覆盖率报告都不参与检查。
    ignores: ["dist/**", "release/**", "coverage/**"],
  },

  {
    files: ["src/**/*.ts"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        // 用 project service 自动匹配 tsconfig，避免手写 project 路径。
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
      // 扩展页面同时是浏览器环境与 WebExtension 环境。
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules: {
      // 只在调试时允许打日志，且必须用 error/warn 级别。
      "no-console": ["warn", { allow: ["error", "warn"] }],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",

      // 纯类型导入必须标 `type`，让打包器能整条剪掉。
      "@typescript-eslint/consistent-type-imports": "error",
      // 未使用的参数用 `_` 前缀显式忽略。
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // 弹窗里全是 `void this.handleXxx()` 的异步事件处理器，
      // 这条规则能抓住真正漏掉的 await。
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // switch 分支遗漏时直接报错，例如将来给 Locale 加语言。
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },

  {
    files: ["tests/**/*.ts", "*.config.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // 必须放最后：关闭所有与 Prettier 冲突的格式规则。
  prettier,
);
