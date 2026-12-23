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

function normalizeTitle(rawTitle: string | undefined, url: string): string {
  const title = (rawTitle ?? "").replace(/\s+/g, " ").trim();
  if (title) return title;

  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
