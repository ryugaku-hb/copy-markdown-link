import { describe, expect, it } from "vitest";

import { AppError, localizeError } from "@/domain/errors";
import { LOCALE_NAMES, t } from "@/domain/i18n";

/** 全部错误码，与 `ErrorCode` 保持一致。 */
const CODES = [
  "protected_page",
  "clipboard_unsupported",
  "clipboard_write_failed",
  "save_settings_failed",
  "invalid_link_format",
] as const;

/** 需要替换 `detail` 占位符的错误码（其余几条文案里没有占位符）。 */
const DETAILED_CODES = ["save_settings_failed", "invalid_link_format"];

describe("AppError", () => {
  it("只传错误码时，兜底文案取自简体中文文案表", () => {
    const error = new AppError("clipboard_unsupported");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.code).toBe("clipboard_unsupported");
    expect(error.detail).toBeUndefined();
    // 文案不再由调用方手写，而是和界面共用同一份模板。
    expect(error.message).toBe(t("zh-CN", "errorClipboardUnsupported"));
  });

  it("带 detail 时用它替换兜底文案中的占位符", () => {
    const error = new AppError("save_settings_failed", "quota");

    expect(error.detail).toBe("quota");
    expect(error.message).toBe("保存设置失败：quota");
  });
});

describe("localizeError", () => {
  const locales = Object.keys(LOCALE_NAMES) as (keyof typeof LOCALE_NAMES)[];

  it.each(CODES)("%s 在 5 种语言下都可翻译且无残留占位符", (code) => {
    for (const locale of locales) {
      const error = new AppError(
        code,
        DETAILED_CODES.includes(code) ? "ARG" : undefined,
      );
      const text = localizeError(error, locale);

      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/\{\w+\}/);
      if (DETAILED_CODES.includes(code)) {
        expect(text).toContain("ARG");
      }
    }
  });

  it("普通 Error 直接返回其 message", () => {
    expect(localizeError(new Error("raw boom"), "ja")).toBe("raw boom");
  });

  it("非 Error 值转成字符串", () => {
    expect(localizeError("plain", "en")).toBe("plain");
    expect(localizeError(42, "en")).toBe("42");
  });
});
