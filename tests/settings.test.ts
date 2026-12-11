import { describe, expect, it } from "vitest";

import { DEFAULT_LOCALE } from "@/domain/i18n";
import { DEFAULT_LINK_FORMAT } from "@/domain/linkFormat";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { DEFAULT_THEME } from "@/domain/theme";

describe("DEFAULT_SETTINGS", () => {
  it("默认前缀与后缀为空、格式为 markdown、语言为简体中文、主题为默认、音效与可读链接开启", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      prefix: "",
      suffix: "",
      linkFormat: DEFAULT_LINK_FORMAT,
      locale: DEFAULT_LOCALE,
      theme: DEFAULT_THEME,
      sound: true,
      readableUrl: true,
    });
  });

  it("各字段均为原始值，可直接写入 chrome.storage", () => {
    // 字符串（前缀、后缀、格式、语言、主题）与布尔（音效）都是
    // `chrome.storage` 能原样序列化的类型，没有嵌套对象或函数。
    expect(
      Object.values(DEFAULT_SETTINGS).every(
        (value) => typeof value === "string" || typeof value === "boolean",
      ),
    ).toBe(true);
  });

  it("音效默认开启：装了扩展就能听到主题的声音，再由用户决定关掉", () => {
    expect(DEFAULT_SETTINGS.sound).toBe(true);
  });

  it("可读链接默认开启：链接里的中文默认就是读得懂的", () => {
    expect(DEFAULT_SETTINGS.readableUrl).toBe(true);
  });
});
