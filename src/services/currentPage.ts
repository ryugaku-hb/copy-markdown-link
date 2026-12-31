import { AppError } from "@/domain/errors";
import type { LinkData } from "@/domain/linkFormat";

/**
 * 读取当前活动标签页的标题与 URL，供复制流程使用。
 *
 * @returns 规整后的标题与原始 URL。
 * @throws {AppError} 页面不暴露 URL（`chrome://`、扩展商店、PDF 查看器等受保护页面）。
 */
export async function getCurrentPageInfo(): Promise<LinkData> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  // 受保护页面（chrome://、扩展商店、PDF 等）不暴露 url。
  if (!tab?.url) {
    throw new AppError("protected_page");
  }

  return {
    title: normalizeTitle(tab.title, tab.url),
    url: tab.url,
  };
}

// 标题来自任意网页：控制符（Cc）与格式符（Cf，含双向覆盖、零宽、BOM）会伪装或污染复制结果。
// 但 ZWJ / ZWNJ 是组合 emoji 与波斯语、印度语正字法的一部分，必须保留。
const INVISIBLE_CHARS = /(?![\u200C\u200D])[\p{Cc}\p{Cf}]/gu;

/**
 * 规整网页标题，必要时退回主机名。
 *
 * 处理顺序有讲究：先把空白（含换行）折叠成单个空格，再删除不可见字符，
 * 否则换行被当作 Cc 删掉会把两行标题粘成一个词。
 *
 * @param rawTitle 标签页标题，可能为空。
 * @param url 原始 URL，用于标题为空时兜底。
 * @returns 非空标题；URL 也无法解析时退回原始 URL。
 */
function normalizeTitle(rawTitle: string | undefined, url: string): string {
  const title = (rawTitle ?? "")
    // 先折叠空白：换行也属于 Cc，先删掉会把两行粘成一个词。
    .replace(/\s+/g, " ")
    .replace(INVISIBLE_CHARS, "")
    .trim();

  if (title) return title;

  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
