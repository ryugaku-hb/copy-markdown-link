import { defineConfig } from "@playwright/test";

/**
 * 真实浏览器冒烟测试配置。
 *
 * 用例自己启动本地测试页面与持久化浏览器上下文，不需要 webServer；
 * 运行前必须已有构建产物 dist/，`npm run test:smoke` 已把构建串在前面。
 */
export default defineConfig({
  testDir: "./tests/e2e",
  // Vitest 只认 tests/**\/*.test.ts，这里用 *.spec.ts 把两套测试分开。
  testMatch: "**/*.spec.ts",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    trace: "retain-on-failure",
  },
});
