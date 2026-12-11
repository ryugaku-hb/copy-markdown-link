/**
 * 存储服务。
 *
 * 一次性读写整份设置，减少 `chrome.storage` 往返次数；
 * 读取时做校验，避免旧版本写入的非法值污染界面。
 */

import { AppError } from "@/domain/errors";
import { detectLocale, isLocale } from "@/domain/i18n";
import { DEFAULT_LINK_FORMAT, isLinkFormat } from "@/domain/linkFormat";
import type { Settings } from "@/domain/settings";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { DEFAULT_THEME, isTheme } from "@/domain/theme";

/**
 * 读取浏览器界面语言，用于首次安装时猜一个默认界面语言。
 *
 * 扩展页面里 `chrome.i18n` 一定存在，优先用它（Chrome 官方推荐，
 * 直接反映浏览器 UI 语言）；在 `npm run dev` 的普通网页预览里没有该 API，
 * 退回 `navigator.language`，两者都拿不到时返回空字符串。
 *
 * @returns 形如 `zh-CN`、`ja-JP` 的语言标签，可能为空字符串。
 * @example
 * getPreferredLanguage(); // => "zh-CN"
 */
function getPreferredLanguage(): string {
  try {
    const uiLanguage = chrome.i18n?.getUILanguage?.();
    if (typeof uiLanguage === "string" && uiLanguage !== "") return uiLanguage;
  } catch {
    // 非扩展页面没有 chrome.i18n 命名空间，走下面的 navigator 兜底。
  }

  return typeof navigator === "undefined" ? "" : (navigator.language ?? "");
}

/**
 * 存储管理器，对外暴露整份设置的读取与保存。
 */
export const storage = {
  /**
   * 一次读取全部设置。
   *
   * 用 `get(null)` 一次性取回整个 storage，而不是按 key 逐个读：
   * 既只付一次 IPC，也让我们能区分“从未存过语言”（交给浏览器语言探测）
   * 和“用户明确选了简体中文”，后者必须原样尊重。
   *
   * @returns 校验后的完整设置；读取失败时回退为默认设置。
   * @example
   * const settings = await storage.getSettings();
   * // 首次安装（浏览器语言 ja-JP）=> { prefix: "", suffix: "", linkFormat: "markdown", locale: "ja" }
   */
  async getSettings(): Promise<Settings> {
    try {
      // 标注成 Record 而不是依赖 chrome 的 any 索引签名，后续逐项校验才有类型保护。
      const stored: Record<string, unknown> =
        await chrome.storage.local.get(null);

      // 存储值可能来自旧版本或被手动改动，逐项校验后再返回。
      return {
        prefix:
          typeof stored.prefix === "string"
            ? stored.prefix
            : DEFAULT_SETTINGS.prefix,
        suffix:
          typeof stored.suffix === "string"
            ? stored.suffix
            : DEFAULT_SETTINGS.suffix,
        linkFormat: isLinkFormat(stored.linkFormat)
          ? stored.linkFormat
          : DEFAULT_LINK_FORMAT,
        // 从未选过语言时按浏览器语言猜一次，用户选过就完全以存储为准。
        locale: isLocale(stored.locale)
          ? stored.locale
          : detectLocale(getPreferredLanguage()),
        theme: isTheme(stored.theme) ? stored.theme : DEFAULT_THEME,
        // 只认真正的布尔值：存储里的 "false" 字符串同样不可信，一并回退到默认。
        sound:
          typeof stored.sound === "boolean"
            ? stored.sound
            : DEFAULT_SETTINGS.sound,
        // 与 sound 同理：字符串 "true" 不算开启，必须是真的布尔。
        readableUrl:
          typeof stored.readableUrl === "boolean"
            ? stored.readableUrl
            : DEFAULT_SETTINGS.readableUrl,
      };
    } catch (error: unknown) {
      console.error("读取设置失败，使用默认设置:", error);
      return { ...DEFAULT_SETTINGS };
    }
  },

  /**
   * 一次写入全部设置。
   *
   * @param settings - 完整的设置对象，包含前缀、后缀、链接格式与界面语言。
   * @returns 写入完成后 resolve，无返回值。
   * @throws {AppError} 写入失败时抛出，错误信息包含原始原因，调用方负责提示用户。
   * @example
   * await storage.saveSettings({
   *   prefix: "★ ",
   *   suffix: "",
   *   linkFormat: "markdown",
   *   locale: "ja",
   * });
   */
  async saveSettings(settings: Settings): Promise<void> {
    try {
      await chrome.storage.local.set(settings);
    } catch (error: unknown) {
      // 兜底文案由 AppError 按错误码从文案表生成，这里只需把原始原因作为 detail 带过去，
      // 用于界面上「保存设置失败：<原因>」的占位符替换。
      const detail = error instanceof Error ? error.message : String(error);
      throw new AppError("save_settings_failed", detail);
    }
  },
};
