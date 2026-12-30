import { AppError } from "@/domain/errors";
import type { LinkData } from "@/domain/linkFormat";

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
