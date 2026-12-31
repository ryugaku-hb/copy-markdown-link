import type { Locale, MessageKey } from "./i18n";
import { DEFAULT_LOCALE, t } from "./i18n";

/**
 * 可本地化的错误码。
 *
 * 只有会展示给用户的失败需要错误码；其余异常按普通 `Error` 处理，
 * 直接显示原始 message。
 */
export type ErrorCode =
  | "protected_page"
  | "clipboard_unsupported"
  | "clipboard_write_failed"
  | "save_settings_failed"
  | "invalid_link_format";

/** 错误码到文案键的映射，`errors.test.ts` 会校验五种语言都能翻译。 */
const ERROR_MESSAGE_KEYS: Record<ErrorCode, MessageKey> = {
  protected_page: "errorProtectedPage",
  clipboard_unsupported: "errorClipboardUnsupported",
  clipboard_write_failed: "errorClipboardWriteFailed",
  save_settings_failed: "errorSaveSettingsFailed",
  invalid_link_format: "errorInvalidFormat",
};

/**
 * 带错误码的应用异常。
 *
 * `message` 固定用默认语言渲染，仅用于日志与堆栈；真正展示给用户时
 * 应通过 {@link localizeError} 按当前界面语言重新翻译。
 */
export class AppError extends Error {
  /**
   * @param code 用于查表的错误码。
   * @param detail 可选的补充信息（如底层异常文本），插入文案的 `{detail}` 占位符。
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
 * 把任意异常转换成当前界面语言的用户可读文案。
 *
 * @param error 捕获到的异常；`AppError` 走本地化，普通 `Error` 用原始 message，
 *   其他值直接字符串化。
 * @param locale 当前界面语言。
 * @returns 可直接写入状态行的文本。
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
