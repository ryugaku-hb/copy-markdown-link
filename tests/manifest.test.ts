import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { CHROME_LOCALES, DEFAULT_LOCALE } from "@/domain/i18n";

const publicDir = fileURLToPath(new URL("../src/public", import.meta.url));

const srcDir = fileURLToPath(new URL("../src", import.meta.url));

interface Manifest {
  manifest_version: number;
  name: string;
  version: string;
  description: string;
  default_locale: string;
  icons: Record<string, string>;
  permissions: string[];
  host_permissions?: string[];
  optional_permissions?: string[];
  content_scripts?: unknown;
  background?: unknown;
  action: {
    default_popup: string;
    default_icon: Record<string, string>;
    default_title: string;
  };
}

type MessagesFile = Record<string, { message: string }>;

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf-8")) as T;
}

function collectMessageKeys(
  value: unknown,
  acc: Set<string> = new Set(),
): Set<string> {
  if (typeof value === "string") {
    for (const match of value.matchAll(/__MSG_(\w+)__/g)) acc.add(match[1]);
    return acc;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectMessageKeys(item, acc));
    return acc;
  }

  if (value !== null && typeof value === "object") {
    Object.values(value).forEach((item) => collectMessageKeys(item, acc));
  }

  return acc;
}

const manifest = readJson<Manifest>(join(publicDir, "manifest.json"));

function readElementIds(): string[] {
  const source = readFileSync(join(srcDir, "popup/ui/elements.ts"), "utf-8")
    // 只去块注释：行注释里不会出现完整的 getEl(...) 调用。
    .replace(/\/\*[\s\S]*?\*\//g, "");
  return [...source.matchAll(/getEl(?:<[^<>]*>)?\("([^"]+)"\)/g)].map(
    (match) => match[1],
  );
}

const PLACEHOLDER_VERSION = "0.0.0";

const distManifestPath = fileURLToPath(
  new URL("../dist/manifest.json", import.meta.url),
);

const localeDirs = readdirSync(join(publicDir, "_locales")).filter((name) =>
  statSync(join(publicDir, "_locales", name)).isDirectory(),
);

function readMessages(dir: string): MessagesFile {
  return readJson<MessagesFile>(
    join(publicDir, "_locales", dir, "messages.json"),
  );
}

describe("manifest 基础字段", () => {
  it("是 Manifest V3", () => {
    expect(manifest.manifest_version).toBe(3);
  });

  it("version 是固定占位值，发布版本只由构建注入", () => {
    expect(manifest.version).toBe(PLACEHOLDER_VERSION);
  });

  it("名称、描述与按钮标题都走 __MSG__ 本地化", () => {
    expect(manifest.name).toMatch(/^__MSG_\w+__$/);
    expect(manifest.description).toMatch(/^__MSG_\w+__$/);
    expect(manifest.action.default_title).toMatch(/^__MSG_\w+__$/);
  });
});

describe("发布版本注入", () => {
  it("源占位值不参与发布：占位不是 package.json 的版本", () => {
    const pkg = readJson<{ version: string }>(
      fileURLToPath(new URL("../package.json", import.meta.url)),
    );
    // 占位值永远不该等于真实版本，否则说明有人手改了占位而不是用 npm version。
    expect(pkg.version).not.toBe(PLACEHOLDER_VERSION);
  });

  it.skipIf(!existsSync(distManifestPath))(
    "构建产物的 version 等于 package.json，而不是占位值",
    () => {
      const pkg = readJson<{ version: string }>(
        fileURLToPath(new URL("../package.json", import.meta.url)),
      );
      const dist = readJson<{ version: string }>(distManifestPath);
      expect(dist.version).toBe(pkg.version);
      expect(dist.version).not.toBe(PLACEHOLDER_VERSION);
    },
  );
});

describe("_locales 多语言资源", () => {
  it("语言目录与支持的界面语言一一对应", () => {
    expect([...localeDirs].sort()).toEqual(
      Object.values(CHROME_LOCALES).sort(),
    );
  });

  it("default_locale 指向存在的目录，并与应用默认语言一致", () => {
    expect(manifest.default_locale).toBe(CHROME_LOCALES[DEFAULT_LOCALE]);
    expect(localeDirs).toContain(manifest.default_locale);
  });

  it("每种语言的文案都非空且不含未翻译的占位符", () => {
    for (const dir of localeDirs) {
      const messages = Object.entries(readMessages(dir));

      // 逐条检查，失败时能直接看出是哪个键。
      expect({
        dir,
        empty: messages.filter(([, e]) => !e.message?.trim()),
      }).toEqual({ dir, empty: [] });
      expect(messages.filter(([, e]) => e.message.includes("__MSG_"))).toEqual(
        [],
      );
    }
  });

  it("manifest 引用的每个 __MSG__ 键在所有语言里都存在", () => {
    const keys = [...collectMessageKeys(manifest)];

    expect(keys.length).toBeGreaterThan(0);

    for (const dir of localeDirs) {
      const messages = readMessages(dir);
      const missing = keys.filter((key) => !messages[key]?.message?.trim());
      expect({ dir, missing }).toEqual({ dir, missing: [] });
    }
  });

  it("各语言的键集合与 default_locale 完全一致，避免漏翻", () => {
    const baseKeys = Object.keys(readMessages(manifest.default_locale)).sort();

    for (const dir of localeDirs) {
      expect({ dir, keys: Object.keys(readMessages(dir)).sort() }).toEqual({
        dir,
        keys: baseKeys,
      });
    }
  });
});

describe("权限最小化", () => {
  it("只申请 activeTab / clipboardWrite / storage", () => {
    expect([...manifest.permissions].sort()).toEqual([
      "activeTab",
      "clipboardWrite",
      "storage",
    ]);
  });

  it("不申请主机权限、可选权限，也不注入内容脚本", () => {
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
  });

  it("没有后台 Service Worker（复制逻辑全在弹窗内）", () => {
    expect(manifest.background).toBeUndefined();
  });
});

describe("图标与弹窗入口", () => {
  it("四档图标齐全", () => {
    expect(Object.keys(manifest.icons).sort()).toEqual([
      "128",
      "16",
      "32",
      "48",
    ]);
  });

  it("所有图标文件都真实存在", () => {
    const files = [
      ...Object.values(manifest.icons),
      ...Object.values(manifest.action.default_icon),
    ];

    for (const file of files) {
      expect(() => statSync(join(publicDir, file))).not.toThrow();
    }
  });

  it("弹窗页面路径正确且文件存在", () => {
    expect(manifest.action.default_popup).toBe("popup/popup.html");
    expect(() =>
      statSync(join(srcDir, manifest.action.default_popup)),
    ).not.toThrow();
  });

  it("弹窗页面包含 elements.ts 依赖的全部 id", () => {
    const ids = readElementIds();
    const html = readFileSync(
      join(srcDir, manifest.action.default_popup),
      "utf-8",
    );

    // 清单为空说明正则没匹配上（elements.ts 写法变了），比缺某个 id 更难排查。
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toEqual([...new Set(ids)]);

    // 缺任何一个 id 都会在模块加载时白屏，必须全量核对。
    const missing = ids.filter((id) => !html.includes(`id="${id}"`));
    expect(missing).toEqual([]);
  });
});
