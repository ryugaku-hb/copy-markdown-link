/**
 * @fileoverview Vitest 配置：给 `tests/` 下的单元测试提供路径别名与运行环境。
 *
 * 用法：`npm test`（跑一次）、`npm run test:watch`（改文件自动重跑）。
 *
 * @remarks
 * 存在 `vitest.config.ts` 时 Vitest 只读这一份，**不会**和 `vite.config.ts` 合并，
 * 所以下面的 `alias` 必须与构建配置手动保持一致。
 *
 * @module vitest.config
 */

// resolve：只做字符串层面的路径解析，产出绝对路径。
// 这里沿用原有的 `"path"` 写法（与 `"node:path"` 是同一个内置模块，后者只是显式标注来源）。
import { resolve } from "path";
// 从 vitest/config 导入而不是 vite，这样才认识下面的 test 字段。
import { defineConfig } from "vitest/config";

export default defineConfig({
  /**
   * 与 `vite.config.ts` 一致的 `@` 别名，测试里可以直接写 `@/domain/linkFormat`，
   * 不必数 `../../src` 有几层。两处不同步会报「找不到模块」。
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
     * 运行环境。现有测试都是纯逻辑与服务层桩代码，不碰 DOM，用 `node` 省掉加载 jsdom
     * 的开销；将来要测弹窗 DOM，再单独给那批文件切到 `jsdom`，而不是全局换掉。
     */
    environment: "node",
    /**
     * 参与测试的文件范围：只认 `tests/` 下以 `.test.ts` 结尾的文件，
     * `src/` 里的同名文件不会被误跑。
     */
    include: ["tests/**/*.test.ts"],
  },
});
