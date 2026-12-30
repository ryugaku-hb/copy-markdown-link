import { describe, expect, it } from "vitest";

import { toReadableUrl } from "@/domain/urlReadable";

describe("toReadableUrl 还原文字", () => {
  it("路径里的汉字还原，其余保持原样", () => {
    expect(
      toReadableUrl("https://zh.wikipedia.org/wiki/%E4%B8%AD%E6%96%87"),
    ).toBe("https://zh.wikipedia.org/wiki/中文");
  });

  it("查询参数里的汉字还原，同一串里混着的 %20 不动", () => {
    // 百度那种链接：空格和汉字挨在一起，是最容易写错的一段。
    expect(
      toReadableUrl(
        "https://www.baidu.com/s?wd=party-js%20%E5%AE%98%E7%BD%91&rsv=1",
      ),
    ).toBe("https://www.baidu.com/s?wd=party-js%20官网&rsv=1");
  });

  it("日文与韩文同样还原", () => {
    expect(
      toReadableUrl(
        "https://example.com/a?q=%E6%97%A5%E6%9C%AC%E8%AA%9E&r=%ED%95%9C%EA%B5%AD%EC%96%B4",
      ),
    ).toBe("https://example.com/a?q=日本語&r=한국어");
  });

  it("带重音的拉丁字母还原（它是双字节，不是 ASCII）", () => {
    expect(toReadableUrl("https://example.com/caf%C3%A9")).toBe(
      "https://example.com/café",
    );
  });

  it("四字节字符（emoji）还原", () => {
    expect(toReadableUrl("https://example.com/a?e=%F0%9F%8E%89")).toBe(
      "https://example.com/a?e=🎉",
    );
  });

  it("组合 emoji 里的 ZWJ 一并还原，不会只还原一半", () => {
    expect(
      toReadableUrl(
        "https://example.com/a?e=%F0%9F%91%A8%E2%80%8D%F0%9F%91%A9%E2%80%8D%F0%9F%91%A7",
      ),
    ).toBe("https://example.com/a?e=👨‍👩‍👧");
  });
});

describe("toReadableUrl 不碰符号", () => {
  it("空格、加号、斜杠、等号、与号全部保持编码", () => {
    const url = "https://example.com/s?a=1%202&b=x%2By&c=p%2Fq&d=e%3Df&e=g%26h";
    expect(toReadableUrl(url)).toBe(url);
  });

  it("签名参数里的 base64 原样不动", () => {
    // 这一段来自真实的百度链接：`%2B` 一旦变成 `+`，服务端会把它当成空格。
    const token =
      "b8cbAE%2BMhub1%2F6D5yZ7vqfvtwOVE2z7BOAnUHqia6nZBZGuV4jHYpWnbbI8";
    const url = `https://www.baidu.com/s?rsv_t=${token}&wd=%E5%AE%98%E7%BD%91`;

    // 只该动的部分动了，token 一个字符都没变。
    expect(toReadableUrl(url)).toBe(
      `https://www.baidu.com/s?rsv_t=${token}&wd=官网`,
    );
  });

  it("已经是明文的链接原样返回", () => {
    const url = "https://example.com/path?q=abc#hash";
    expect(toReadableUrl(url)).toBe(url);
  });

  it("结果里不会出现空格、括号、尖括号（否则会破坏 Markdown 链接）", () => {
    const url = "https://example.com/s?a=%E4%B8%AD%E6%96%87%20b";
    const result = toReadableUrl(url);

    expect(result).toBe("https://example.com/s?a=中文%20b");
    expect(result).not.toMatch(/[\s()<>]/);
  });
});

describe("toReadableUrl 坏输入不闯祸", () => {
  it("被截断的编码（半个汉字）原样保留，不抛错", () => {
    // 「中」是 %E4%B8%AD，这里少了最后一组。
    expect(toReadableUrl("https://example.com/a?q=%E4%B8")).toBe(
      "https://example.com/a?q=%E4%B8",
    );
  });

  it("非法的百分号序列原样保留", () => {
    expect(toReadableUrl("https://example.com/100%")).toBe(
      "https://example.com/100%",
    );
    expect(toReadableUrl("https://example.com/%zz")).toBe(
      "https://example.com/%zz",
    );
  });

  it("很长的参数不会爆栈（用 replace 而不是递归）", () => {
    const many = "%E4%B8%AD".repeat(500);
    expect(toReadableUrl(`https://example.com/?q=${many}`)).toBe(
      `https://example.com/?q=${"中".repeat(500)}`,
    );
  });
});
