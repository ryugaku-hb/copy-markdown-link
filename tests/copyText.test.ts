/**
 * @fileoverview 复制文本组装的测试。
 *
 * 这段逻辑以前埋在 `PopupApp.handleCopy()` 里，只能靠真实浏览器点一遍才知道
 * 对不对。抽成纯函数后，这里把「格式 × 可读开关 × 前后缀」的组合穷举一遍：
 * 1. 前后缀包在最外层，不会跑到标题里；
 * 2. 可读开关只切换 URL 的写法，其余部分一个字符都不该变；
 * 3. 五种格式都能在这个函数里正常出结果。
 */

import { describe, expect, it } from "vitest";

import { composeCopyText } from "@/domain/copyText";
import type { LinkFormatType } from "@/domain/linkFormat";
import { linkFormats } from "@/domain/linkFormat";

/** 带编码文字的页面，用来观察可读开关的效果。 */
const page = {
  title: "示例",
  url: "https://example.com/wiki/%E4%B8%AD%E6%96%87",
};

/** 一份干净的默认设置：markdown、无前后缀、开启可读。 */
const base = {
  linkFormat: "markdown" as LinkFormatType,
  prefix: "",
  suffix: "",
  readableUrl: true,
};

describe("composeCopyText 基本组装", () => {
  it("markdown + 开启可读：URL 里的文字被还原", () => {
    expect(composeCopyText(base, page)).toBe(
      "[示例](https://example.com/wiki/中文)",
    );
  });

  it("关掉可读：URL 原样保留编码", () => {
    expect(composeCopyText({ ...base, readableUrl: false }, page)).toBe(
      "[示例](https://example.com/wiki/%E4%B8%AD%E6%96%87)",
    );
  });

  it("前后缀包在整段结果的外层，而不是标题里", () => {
    expect(
      composeCopyText({ ...base, prefix: "★ ", suffix: " ←读" }, page),
    ).toBe("★ [示例](https://example.com/wiki/中文) ←读");
  });

  it("前后缀为空时不留下多余空白", () => {
    expect(composeCopyText(base, { title: "E", url: "https://e.com" })).toBe(
      "[E](https://e.com)",
    );
  });
});

describe("composeCopyText 与格式层一致", () => {
  it.each(Object.keys(linkFormats) as LinkFormatType[])(
    "%s：等于「前缀 + 该格式的输出 + 后缀」",
    (format) => {
      const settings = {
        ...base,
        linkFormat: format,
        prefix: "(",
        suffix: ")",
      };
      // 关掉可读，避免 URL 还原把这里的对照关系搅乱——还原本身另有专门的用例。
      const plain = { ...settings, readableUrl: false };

      expect(composeCopyText(plain, page)).toBe(
        `(${linkFormats[format].generate(page)})`,
      );
    },
  );

  it("标题里的方括号仍然被格式层转义", () => {
    expect(
      composeCopyText(base, { title: "a[b]c", url: "https://e.com" }),
    ).toBe("[a\\[b\\]c](https://e.com)");
  });
});

describe("composeCopyText 还原的边界", () => {
  it("只还原文字，同一串里的 %20 保持编码", () => {
    expect(
      composeCopyText(base, {
        title: "E",
        url: "https://e.com/s?wd=party-js%20%E5%AE%98%E7%BD%91",
      }),
    ).toBe("[E](https://e.com/s?wd=party-js%20官网)");
  });

  it("不带任何编码的 URL 完全不变", () => {
    const plainUrl = "https://example.com/a/b?x=1&y=2";
    expect(composeCopyText(base, { title: "E", url: plainUrl })).toBe(
      `[E](${plainUrl})`,
    );
  });

  it("关掉可读时，连混合着 %20 的串也一字不改", () => {
    const url = "https://e.com/s?wd=party-js%20%E5%AE%98%E7%BD%91";
    expect(
      composeCopyText({ ...base, readableUrl: false }, { title: "E", url }),
    ).toBe(`[E](${url})`);
  });
});
