/**
 * @fileoverview Vitest 配置：给 `tests/` 下的单元测试提供路径别名与运行环境。
 *
 * 用法：`npm test`（一次跑完）、`npm run test:watch`（改文件自动重跑）。
 *
 * @remarks
 * **术语表**
 *
 * - Vitest：和 Vite 共用同一套配置与转换管线的测试框架，API 与 Jest 相近。
 * - 运行环境（environment）：测试代码里能用到哪些全局对象。`node` 只有 Node 的那套
 *   （`process`、`Buffer`）；`jsdom` 才是模拟浏览器，带来 `document`、`window`。
 * - glob 通配：`*` 匹配一段路径、`**` 匹配任意层目录；本项目的规则是
 *   「tests 目录下任意层、以 .test.ts 结尾的文件」。
 * - 别名（alias）：用 `@` 代替 `src` 的绝对路径，和 `vite.config.ts` 里的同一份约定。
 * - `__dirname`：CommonJS 提供的「当前文件所在目录」。本文件被当成 CJS 加载所以能直接用；
 *   若将来给 package.json 加上 `"type": "module"`，这里要换成 `import.meta.dirname`。
 *
 * **为什么单独一份配置，不写进 vite.config.ts**：存在 `vitest.config.ts` 时 Vitest
 * 只读这一份，**不会**和 `vite.config.ts` 合并。好处是测试不必背构建插件（HTML 压缩、
 * 版本注入），坏处是重复项要手动对齐——下面的 `alias` 就必须和构建配置保持一致。
 *
 * @module vitest.config
 * @example
 * // npm test
 * // → Test Files  8 passed (8)
 */

// resolve：只做字符串层面的路径解析，产出绝对路径。
// 这里沿用原有的 `"path"` 写法（与 `"node:path"` 是同一个内置模块，后者只是显式标注来源）。
import { resolve } from "path";
// 从 vitest/config 导入而不是 vite：这样才认识下面的 test 字段。
import { defineConfig } from "vitest/config";

export default defineConfig({
  /**
   * 路径解析配置。
   *
   * @remarks
   * 与 `vite.config.ts` 保持一致的 `@` 别名：测试里可以直接写 `@/domain/linkFormat`，
   * 不必数 `../../src` 有几层。两处必须同步改，否则测试会报「找不到模块」。
   */
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },

  /**
   * 测试运行配置。
   */
  test: {
    /**
     * 运行环境。
     *
     * @remarks
     * 现有测试都是纯逻辑（链接格式化、设置读写、i18n 文案）与服务层桩代码，不需要 DOM，
     * 用 `node` 环境省掉加载 jsdom 的开销。将来若要测弹窗 DOM 交互，
     * 再单独给那批文件切到 `jsdom`，而不是全局换掉。
     */
    environment: "node",
    /**
     * 参与测试的文件范围。
     *
     * @remarks
     * 只认 `tests/` 下以 `.test.ts` 结尾的文件，`src/` 里的同名文件不会被误跑；
     * 也意味着新增测试必须放进 `tests/` 并带这个后缀。
     */
    include: ["tests/**/*.test.ts"],
  },
});
