/**
 * @fileoverview `@` 别名的唯一来源。
 *
 * 之前这个别名在四处各写一遍：vite.config.ts、vitest.config.ts、
 * tsconfig.app.json、tsconfig.node.json。改一处忘了另一处，症状是
 * 「类型检查能过、构建或测试报找不到模块」，或者反过来。
 * 现在配置侧的两个文件都从这里取，剩下两个 tsconfig 由 tests/alias.test.ts 拦住漂移。
 *
 * @module alias
 */

import { resolve } from "node:path";

/** 别名的前缀：代码里写 `@/domain/x` 就会命中它。 */
export const ALIAS_PREFIX = "@";

/** 别名指向的目录，相对仓库根；改目录只改这一行。 */
export const ALIAS_TARGET = "src";

/**
 * 给打包 / 测试工具用的 alias 配置（Vite 与 Vitest 共用）。
 *
 * @param rootDir - 仓库根目录的绝对路径；两个配置文件各自传自己的 `__dirname`。
 * @returns 形如 `{ "@": "/仓库根/src" }` 的别名表。
 * @example
 * // vite.config.ts 里
 * resolve: { alias: createAlias(__dirname) }
 */
export function createAlias(rootDir: string): Record<string, string> {
  // 必须给绝对路径：相对路径会按「启动命令时所在的目录」解析，换个目录启动就指错地方。
  return { [ALIAS_PREFIX]: resolve(rootDir, ALIAS_TARGET) };
}

/**
 * 别名在 tsconfig 里的写法，供测试比对用。
 *
 * tsconfig 是 JSON，不能 import 本模块，所以两份 tsconfig 只能写字面量；
 * 一致性由 `tests/alias.test.ts` 断言，写错就会测试失败。
 */
export const tsconfigPaths: Record<string, string[]> = {
  [`${ALIAS_PREFIX}/*`]: [`./${ALIAS_TARGET}/*`],
};
