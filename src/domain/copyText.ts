import type { LinkData } from "./linkFormat";
import { linkFormats } from "./linkFormat";
import type { Settings } from "./settings";
import { toReadableUrl } from "./urlReadable";

export type CopyTextSettings = Pick<
  Settings,
  "linkFormat" | "prefix" | "suffix" | "readableUrl"
>;

export function composeCopyText(
  settings: CopyTextSettings,
  page: LinkData,
): string {
  // 还原只改「文字」不改「符号」：空格、`+`、`&` 保持编码，否则链接会失效。
  const data = settings.readableUrl
    ? { ...page, url: toReadableUrl(page.url) }
    : page;

  const baseText = linkFormats[settings.linkFormat].generate(data);

  return `${settings.prefix}${baseText}${settings.suffix}`;
}
