import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";
import { DEFAULT_LOCALE } from "@/domain/i18n";
import { DEFAULT_SETTINGS, type Settings } from "@/domain/settings";
import { storage } from "@/services/storage";

/**
 * 桩对象可配置项。
 */
interface StorageStubOptions {
  /** 存储里已有的内容，默认空对象（等价于全新安装）。 */
  stored?: Settings | Record<string, unknown>;
  /** 浏览器界面语言，默认简体中文。 */
  uiLanguage?: string;
  /** 传入后 `get` 直接抛出该错误。 */
  getError?: Error;
  /** 传入后 `set` 直接抛出该错误。 */
  setError?: Error;
}

/**
 * 用最小桩替代 `chrome.storage.local` 与 `chrome.i18n`。
 *
 * @param options - 存储内容、浏览器语言与模拟的失败场景。
 * @returns 两个 spy，便于断言调用次数与参数。
 */
function stubStorage(options: StorageStubOptions = {}): {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
} {
  const { stored = {}, uiLanguage = "zh-CN", getError, setError } = options;

  const get = vi.fn(async () => {
    if (getError) throw getError;
    return { ...stored };
  });
  const set = vi.fn(async () => {
    if (setError) throw setError;
  });

  vi.stubGlobal("chrome", {
    storage: { local: { get, set } },
    i18n: { getUILanguage: () => uiLanguage },
  });

  return { get, set };
}

beforeEach(() => {
  // 读取失败用例会走 console.error，这里屏蔽掉以保持测试输出干净。
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("storage.getSettings", () => {
  it("一次读取全部键，不依赖调用方传入默认值", async () => {
    const { get } = stubStorage();

    await storage.getSettings();

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(null);
  });

  it("首次使用时按浏览器语言猜默认语言", async () => {
    stubStorage({ uiLanguage: "zh-CN" });

    await expect(storage.getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it.each([
    ["ja-JP", "ja"],
    ["ko-KR", "ko"],
    ["en-GB", "en"],
    ["zh-HK", "zh-TW"],
  ])(
    "首次使用且浏览器语言为 %s 时界面语言取 %s",
    async (uiLanguage, expected) => {
      stubStorage({ uiLanguage });

      await expect(storage.getSettings()).resolves.toMatchObject({
        locale: expected,
      });
    },
  );

  it("浏览器语言不受支持时回退到默认语言", async () => {
    stubStorage({ uiLanguage: "fr-FR" });

    await expect(storage.getSettings()).resolves.toMatchObject({
      locale: DEFAULT_LOCALE,
    });
  });

  it("用户选过语言后完全以存储为准，不再看浏览器语言", async () => {
    const stored: Settings = {
      prefix: "★ ",
      suffix: " 🔗",
      linkFormat: "plain",
      locale: "ko",
      theme: "receipt",
      sound: false,
      readableUrl: false,
    };
    stubStorage({ stored, uiLanguage: "en-US" });

    await expect(storage.getSettings()).resolves.toEqual(stored);
  });

  it("逐项校验，非法值回退到默认值", async () => {
    stubStorage({
      stored: {
        prefix: 123,
        suffix: null,
        linkFormat: "url",
        locale: "fr",
        theme: "neon",
        sound: "yes",
        readableUrl: "true",
      },
      uiLanguage: "zh-CN",
    });

    await expect(storage.getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("读取失败时回退为默认设置", async () => {
    stubStorage({ getError: new Error("boom") });

    await expect(storage.getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("回退的默认设置是副本，修改后不影响下一次读取", async () => {
    stubStorage({ getError: new Error("boom") });

    const first = await storage.getSettings();
    first.prefix = "被改坏的默认值";

    await expect(storage.getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });
});

describe("storage.saveSettings", () => {
  it("一次性写入完整设置", async () => {
    const { set } = stubStorage();
    const settings: Settings = {
      prefix: "P",
      suffix: "S",
      linkFormat: "html",
      locale: "ja",
      theme: "pixel",
      sound: true,
      readableUrl: true,
    };

    await storage.saveSettings(settings);

    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(settings);
  });

  it("写入失败时抛出带错误码的 AppError，并保留原始原因", async () => {
    stubStorage({ setError: new Error("quota exceeded") });

    const error = await storage
      .saveSettings(DEFAULT_SETTINGS)
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("save_settings_failed");
    expect((error as AppError).detail).toBe("quota exceeded");
    expect((error as AppError).message).toContain("quota exceeded");
  });
});
