import { describe, expect, it } from "vitest";

import type { Locale } from "@/domain/i18n";
import {
  CHROME_LOCALES,
  DEFAULT_LOCALE,
  detectLocale,
  isLocale,
  isMessageKey,
  LOCALE_NAMES,
  LOCALE_SHORT_NAMES,
  MESSAGE_KEYS,
  t,
} from "@/domain/i18n";

function placeholdersOf(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe("语言元信息", () => {
  it("共支持 5 种语言，默认简体中文", () => {
    expect(Object.keys(LOCALE_NAMES)).toEqual([
      "zh-CN",
      "zh-TW",
      "en",
      "ja",
      "ko",
    ]);
    expect(DEFAULT_LOCALE).toBe("zh-CN");
  });

  it("每种语言的显示名都非空", () => {
    expect(Object.values(LOCALE_NAMES).every((name) => name.trim())).toBe(true);
  });

  it("_locales 目录名与语言一一对应，且使用下划线写法", () => {
    expect(Object.keys(CHROME_LOCALES)).toEqual(Object.keys(LOCALE_NAMES));
    expect(Object.values(CHROME_LOCALES)).toEqual([
      "zh_CN",
      "zh_TW",
      "en",
      "ja",
      "ko",
    ]);
  });

  it("每种语言都有非空的短码，键集合与显示名一一对应", () => {
    expect(Object.keys(LOCALE_SHORT_NAMES)).toEqual(Object.keys(LOCALE_NAMES));
    expect(Object.values(LOCALE_SHORT_NAMES).every((code) => code.trim())).toBe(
      true,
    );
  });

  it("短码不超过两个字符，切换语言时按钮宽度不会跳", () => {
    for (const code of Object.values(LOCALE_SHORT_NAMES)) {
      expect([...code].length).toBeLessThanOrEqual(2);
    }
  });

  it("五个短码互不相同，否则看不出当前语言", () => {
    expect(new Set(Object.values(LOCALE_SHORT_NAMES)).size).toBe(
      Object.keys(LOCALE_NAMES).length,
    );
  });
});

describe("detectLocale()", () => {
  it("按主语言标签匹配", () => {
    expect(detectLocale("en-US")).toBe("en");
    expect(detectLocale("ja-JP")).toBe("ja");
    expect(detectLocale("ko-KR")).toBe("ko");
    expect(detectLocale("zh-CN")).toBe("zh-CN");
  });

  it("繁体地区与 Hant 标记都归到繁體中文", () => {
    expect(detectLocale("zh-TW")).toBe("zh-TW");
    expect(detectLocale("zh-HK")).toBe("zh-TW");
    expect(detectLocale("zh-MO")).toBe("zh-TW");
    expect(detectLocale("zh-Hant")).toBe("zh-TW");
    expect(detectLocale("zh_Hant_TW")).toBe("zh-TW");
    expect(detectLocale("zh-Hans-CN")).toBe("zh-CN");
  });

  it("脚本标记压过地区：Hans 的港/澳仍是简体，Hant 的大陆仍是繁體", () => {
    expect(detectLocale("zh-Hans-HK")).toBe("zh-CN");
    expect(detectLocale("zh-Hans-MO")).toBe("zh-CN");
    expect(detectLocale("zh-Hant-CN")).toBe("zh-TW");
  });

  it("无法识别时回退到默认语言", () => {
    expect(detectLocale("fr-FR")).toBe(DEFAULT_LOCALE);
    expect(detectLocale("")).toBe(DEFAULT_LOCALE);
    expect(detectLocale(undefined)).toBe(DEFAULT_LOCALE);
    expect(detectLocale(null)).toBe(DEFAULT_LOCALE);
  });

  it("大小写与下划线写法都能识别", () => {
    expect(detectLocale("EN_us")).toBe("en");
    expect(detectLocale("zh_cn")).toBe("zh-CN");
  });
});

describe("文案表完整性", () => {
  it("共有 28 条文案键", () => {
    expect(MESSAGE_KEYS).toHaveLength(28);
  });

  it.each(Object.keys(LOCALE_NAMES))("%s 的每条文案都非空", (locale) => {
    const missing = MESSAGE_KEYS.filter((key) => {
      const text = t(locale as Locale, key);
      return typeof text !== "string" || !text.trim();
    });

    expect(missing).toEqual([]);
  });

  it.each(Object.keys(LOCALE_NAMES))("%s 的占位符与简体中文一致", (locale) => {
    const mismatched = MESSAGE_KEYS.filter((key) => {
      const base = placeholdersOf(t("zh-CN", key)).join(",");
      const target = placeholdersOf(t(locale as Locale, key)).join(",");
      return base !== target;
    });

    expect(mismatched).toEqual([]);
  });
});

describe("t()", () => {
  it("按语言返回文案", () => {
    expect(t("en", "copyButton")).toBe("Copy link");
    expect(t("ja", "appName")).toBe("Markdown リンクをコピー");
    expect(t("ko", "statusCopied")).toBe("클립보드에 복사되었습니다 ✓");
  });

  it("替换全部占位符", () => {
    expect(t("en", "errorInvalidFormat", { detail: "url" })).toBe(
      "Invalid link format: url",
    );
    expect(t("ja", "errorSaveSettingsFailed", { detail: "quota" })).toBe(
      "設定の保存に失敗しました：quota",
    );
  });

  it("未提供的占位符原样保留，便于排查漏传参数", () => {
    expect(t("ko", "errorInvalidFormat")).toBe(
      "잘못된 링크 형식입니다: {detail}",
    );
  });

  it("数字参数会被转成字符串", () => {
    expect(t("en", "errorInvalidFormat", { detail: 42 })).toBe(
      "Invalid link format: 42",
    );
  });
});

describe("isLocale / isMessageKey", () => {
  it("识别合法语言与非法值", () => {
    expect(isLocale("zh-TW")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale("toString")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });

  it("识别合法文案键与非法值", () => {
    expect(isMessageKey("copyButton")).toBe(true);
    expect(isMessageKey("copyBtn")).toBe(false);
    expect(isMessageKey("")).toBe(false);
  });
});
