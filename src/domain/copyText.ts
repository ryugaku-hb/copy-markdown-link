import type { LinkData } from "./linkFormat";
import { linkFormats } from "./linkFormat";
import type { Settings } from "./settings";
import { toReadableUrl } from "./urlReadable";

/** 组装复制内容所需的设置子集，便于在测试里只构造相关字段。 */
export type CopyTextSettings = Pick<
  Settings,
  "linkFormat" | "prefix" | "suffix" | "readableUrl"
>;

/**
 * 把页面信息组装成最终写入剪贴板的文本。
 *
 * 顺序固定为「可读化 URL → 格式模板 → 前后缀」，因此前后缀始终包在最外层，
 * 不会被格式层转义，也不会被可读化逻辑改写。前缀、后缀按用户输入原样拼接。
 *
 * @param settings 格式、前后缀与可读链接开关。
 * @param page 当前标签页的标题与 URL。
 * @returns 可直接写入剪贴板的字符串。
 */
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
