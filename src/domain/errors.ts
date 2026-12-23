import type { Locale, MessageKey } from "./i18n";
import { DEFAULT_LOCALE, t } from "./i18n";

export type ErrorCode =
  | "protected_page"
  | "clipboard_unsupported"
  | "clipboard_write_failed"
  | "save_settings_failed"
  | "invalid_link_format";

const ERROR_MESSAGE_KEYS: Record<ErrorCode, MessageKey> = {
  protected_page: "errorProtectedPage",
  clipboard_unsupported: "errorClipboardUnsupported",
  clipboard_write_failed: "errorClipboardWriteFailed",
  save_settings_failed: "errorSaveSettingsFailed",
  invalid_link_format: "errorInvalidFormat",
};

export class AppError extends Error {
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

export function localizeError(error: unknown, locale: Locale): string {
  if (error instanceof AppError) {
    return t(locale, ERROR_MESSAGE_KEYS[error.code], {
      detail: error.detail ?? "",
    });
  }

  if (error instanceof Error) return error.message;

  return String(error);
}
