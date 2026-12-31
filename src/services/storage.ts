import { AppError } from "@/domain/errors";
import { detectLocale, isLocale } from "@/domain/i18n";
import { DEFAULT_LINK_FORMAT, isLinkFormat } from "@/domain/linkFormat";
import type { Settings } from "@/domain/settings";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { DEFAULT_THEME, isTheme } from "@/domain/theme";

/**
 * 读取浏览器的首选语言：扩展环境优先 `chrome.i18n`，否则退回 `navigator.language`。
 *
 * @returns BCP 47 语言标签；全部不可用时返回空串。
 */
function getPreferredLanguage(): string {
  try {
    const uiLanguage = chrome.i18n?.getUILanguage?.();
    if (typeof uiLanguage === "string" && uiLanguage !== "") return uiLanguage;
  } catch {
    // 非扩展页面没有 chrome.i18n，走 navigator 兜底。
  }

  return typeof navigator === "undefined" ? "" : (navigator.language ?? "");
}

/**
 * 设置持久化门面：读取时逐字段校验兜底，写入失败统一转成 {@link AppError}。
 *
 * 存储层是旧数据、手改数据与当前代码之间的信任边界，任何字段都可能缺失或类型错误。
 */
export const storage = {
  /**
   * 读取设置，对每个字段做类型校验，非法值回退默认值。
   *
   * 整体读取失败（如无扩展权限）时返回默认设置的副本，保证弹窗仍可复制。
   *
   * @returns 始终合法、可直接用于渲染的设置对象。
   */
  async getSettings(): Promise<Settings> {
    try {
      // 标注成 Record，避免依赖 chrome 的 any 索引签名。
      const stored: Record<string, unknown> =
        await chrome.storage.local.get(null);

      // 存储值可能来自旧版本或被手改，逐项校验。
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
        // 没存过语言才按浏览器语言猜，存过就以存储为准。
        locale: isLocale(stored.locale)
          ? stored.locale
          : detectLocale(getPreferredLanguage()),
        theme: isTheme(stored.theme) ? stored.theme : DEFAULT_THEME,
        // 只认真正的布尔值，字符串 "false" 也回退默认。
        sound:
          typeof stored.sound === "boolean"
            ? stored.sound
            : DEFAULT_SETTINGS.sound,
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
   * 把整份设置写入本地存储。
   *
   * @param settings 已通过界面校验的完整设置。
   * @throws {AppError} `save_settings_failed`，原始异常文本放进 `detail` 供文案插值。
   */
  async saveSettings(settings: Settings): Promise<void> {
    try {
      await chrome.storage.local.set(settings);
    } catch (error: unknown) {
      // 原始原因作为 detail 传给 AppError，用于占位符替换。
      const detail = error instanceof Error ? error.message : String(error);
      throw new AppError("save_settings_failed", detail);
    }
  },
};
