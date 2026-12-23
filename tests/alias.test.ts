import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  ALIAS_PREFIX,
  ALIAS_TARGET,
  createAlias,
  tsconfigPaths,
} from "../alias";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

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
