import { AppError } from "@/domain/errors";

/**
 * 把文本写入系统剪贴板。
 *
 * 失败一律抛出 {@link AppError}，让调用方能区分「不支持 / 写入被拒」并展示
 * 对应文案——绝不能吞掉异常，否则界面会误报复制成功。
 *
 * @param text 要写入的文本。
 * @throws {TypeError} 参数不是字符串（调用方 bug，不面向用户本地化）。
 * @throws {AppError} `clipboard_unsupported` 或 `clipboard_write_failed`。
 */
export async function copyText(text: string): Promise<void> {
  if (typeof text !== "string") {
    throw new TypeError("参数 text 必须是字符串类型");
  }

  if (!navigator.clipboard) {
    throw new AppError("clipboard_unsupported");
  }

  try {
    await navigator.clipboard.writeText(text);
  } catch (error: unknown) {
    // 失败必须抛出，否则调用方会误报成功。
    console.error("复制到剪贴板失败:", error);
    throw new AppError("clipboard_write_failed");
  }
}
