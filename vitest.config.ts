import { defineConfig } from "vitest/config";
import { createAlias } from "./alias";

export default defineConfig({
  resolve: {
    alias: createAlias(__dirname),
  },
  // 测试只覆盖纯逻辑与打桩的 chrome API；将来测 DOM 时按文件加
  // `// @vitest-environment jsdom`，不要把这里全局换成 jsdom。
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
