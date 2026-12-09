/**
 * 应用错误领域模块。
 *
 * 底层服务抛出带错误码的 `AppError`，界面层再按当前语言翻译成用户文案；
 * 这样同一个错误在任何语言下都能正确展示，而不必把中文写死在服务层。
 *
 * @remarks
 * **兜底文案从哪来**：`AppError` 的 `message` 不再是各调用点手写的字符串，
 * 而是用文案表的简体中文版现算出来的。好处是「用户看到的提示」与「日志里的
 * 错误信息」永远是同一句话，改文案只动 `i18n.ts` 一处。
 *
 * **为什么 `message` 固定用中文**：它只服务于日志与调试（`console.error`、
 * 异常栈），界面上的文字由 {@link localizeError} 按 `code` 查表生成。
 */

import type { Locale, MessageKey } from "./i18n";
import { DEFAULT_LOCALE, t } from "./i18n";

/**
 * 可翻译的错误码。
 *
 * - `protected_page`：受保护页面无法读取标题或 URL；
 * - `clipboard_unsupported`：当前环境没有 Clipboard API；
 * - `clipboard_write_failed`：写入剪贴板被拒绝；
 * - `save_settings_failed`：写入 `chrome.storage` 失败；
 * - `invalid_link_format`：下拉框给出了非法格式值。
 */
export type ErrorCode =
  | "protected_page"
  | "clipboard_unsupported"
  | "clipboard_write_failed"
  | "save_settings_failed"
  | "invalid_link_format";

/**
 * 错误码到文案键的映射。
 *
 * @remarks
 * 放在类前面是因为构造函数要用它算兜底文案——`const` 声明不会提升，
 * 写在类后面会撞上「使用前未初始化」。
 *
 * 界面翻译与兜底文案共用这一张表：新增错误码时只在这里补一行，两处同时生效。
 *
 * @constant {Record<ErrorCode, MessageKey>}
 */
const ERROR_MESSAGE_KEYS: Record<ErrorCode, MessageKey> = {
  protected_page: "errorProtectedPage",
  clipboard_unsupported: "errorClipboardUnsupported",
  clipboard_write_failed: "errorClipboardWriteFailed",
  save_settings_failed: "errorSaveSettingsFailed",
  invalid_link_format: "errorInvalidFormat",
};

/**
 * 支持国际化的应用错误。
 *
 * @remarks
 * `code` 决定界面展示哪条文案；`detail` 承载格式化参数，会替换文案里的
 * `{detail}`（例如「无效的链接格式：url」中的 `url`）。
 *
 * 调用方只提供错误码与 detail，不再手写文案——文案模板只有 `i18n.ts` 一个来源。
 *
 * @example
 * throw new AppError("protected_page");
 * throw new AppError("save_settings_failed", "quota exceeded");
 */
export class AppError extends Error {
  /**
   * @param code - 错误码，决定界面展示哪条文案。
   * @param detail - 附加信息，会替换文案中的 `{detail}`；也可留空。
   */
  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
  ) {
    super(
      t(DEFAULT_LOCALE, ERROR_MESSAGE_KEYS[code], { detail: detail ?? "" }),
    );
    this.name = "AppError";
  }
}

/**
 * 把任意错误翻译成当前语言下的用户文案。
 *
 * - `AppError`：按错误码取对应文案，并替换 `{detail}`；
 * - 普通 `Error`：直接返回其 `message`（通常来自浏览器，保持原文）；
 * - 其他值：转成字符串。
 *
 * @param error - 捕获到的任意错误。
 * @param locale - 当前界面语言。
 * @returns 可直接展示给用户的文案。
 * @example
 * catch (error) {
 *   feedback.showPreview(localizeError(error, locale));
 * }
 */
export function localizeError(error: unknown, locale: Locale): string {
  if (error instanceof AppError) {
    return t(locale, ERROR_MESSAGE_KEYS[error.code], {
      detail: error.detail ?? "",
    });
  }

  if (error instanceof Error) return error.message;

  return String(error);
}
