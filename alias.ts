import { resolve } from "node:path";

export const ALIAS_PREFIX = "@";

export const ALIAS_TARGET = "src";

// 两个配置共用本文件；两份 tsconfig 只能写字面量，由 tests/alias.test.ts 盯住漂移。
export function createAlias(rootDir: string): Record<string, string> {
  return { [ALIAS_PREFIX]: resolve(rootDir, ALIAS_TARGET) };
}

export const tsconfigPaths: Record<string, string[]> = {
  [`${ALIAS_PREFIX}/*`]: [`./${ALIAS_TARGET}/*`],
};
