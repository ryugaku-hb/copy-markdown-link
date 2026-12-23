import { AppError } from "@/domain/errors";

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
