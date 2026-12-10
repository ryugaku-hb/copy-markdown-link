/**
 * 别名一致性测试。
 *
 * `@` 别名要同时被四处认识：vite.config.ts、vitest.config.ts（两者都从 alias.ts 取，
 * 结构上已经一致）以及两份 tsconfig 的 paths（JSON 不能 import，只能写字面量）。
 * 这里断言两份 tsconfig 与 alias.ts 里的定义完全一致，防止改一处忘另一处。
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  ALIAS_PREFIX,
  ALIAS_TARGET,
  createAlias,
  tsconfigPaths,
} from "../alias";

/** 仓库根目录的绝对路径：本文件在 tests/ 下，往上一级就是根。 */
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/**
 * 去掉 JSONC 里的注释，好让 `JSON.parse` 能读。
 *
 * tsconfig 允许注释，标准 JSON 不允许；这里用一个逐字符扫描器，
 * 会跳过字符串内部的 `//`（比如路径里的双斜杠），避免误删。
 *
 * @param source - 带注释的 JSON 文本。
 * @returns 只含空白替换后的纯 JSON 文本。
 */
function stripJsonComments(source: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];

    if (inString) {
      out += char;
      // 反斜杠转义：连同下一个字符一起原样保留，否则 \" 会被当成字符串结束。
      if (char === "\\") {
        out += next;
        i += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    if (char === "/" && next === "*") {
      i += 2;
      while (
        i < source.length &&
        !(source[i] === "*" && source[i + 1] === "/")
      ) {
        i += 1;
      }
      i += 1;
      continue;
    }

    out += char;
  }
  return out;
}

/**
 * 读取一个 tsconfig 里的 `compilerOptions.paths`。
 *
 * @param fileName - 相对仓库根的文件名，如 `tsconfig.app.json`。
 * @returns paths 映射；该文件没写 paths 时返回 undefined。
 */
function readPaths(fileName: string): Record<string, string[]> | undefined {
  const raw = readFileSync(new URL(`../${fileName}`, import.meta.url), "utf8");
  const config = JSON.parse(stripJsonComments(raw)) as {
    compilerOptions?: { paths?: Record<string, string[]> };
  };
  return config.compilerOptions?.paths;
}

describe("别名单一来源", () => {
  it("createAlias 生成对象形式的绝对路径别名", () => {
    expect(createAlias(repoRoot)).toEqual({
      [ALIAS_PREFIX]: `${repoRoot.replace(/\/$/, "")}/${ALIAS_TARGET}`,
    });
  });

  it("tsconfig.app.json 的 paths 与 alias.ts 一致", () => {
    expect(readPaths("tsconfig.app.json")).toEqual(tsconfigPaths);
  });

  it("tsconfig.node.json 的 paths 与 alias.ts 一致", () => {
    expect(readPaths("tsconfig.node.json")).toEqual(tsconfigPaths);
  });

  it("注释剥离器不会误删字符串里的双斜杠", () => {
    const jsonc = '{\n  // 注释\n  "a": "https://example.com/x" /* 行尾 */\n}';

    expect(JSON.parse(stripJsonComments(jsonc))).toEqual({
      a: "https://example.com/x",
    });
  });
});
