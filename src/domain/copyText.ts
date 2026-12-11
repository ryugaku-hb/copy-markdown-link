/**
 * 复制文本组装模块。
 *
 * 从「设置 + 当前页面」算出最终写进剪贴板的那段文字。
 * 纯逻辑层：不碰 DOM、不碰 chrome API、不读写存储，可以直接单测。
 *
 * @remarks
 * 这段逻辑原先写在 `PopupApp.handleCopy()` 里，是复制流程中唯一「只做计算」
 * 的一步，其余步骤（读存储、取标签页、写剪贴板、给反馈）都会产生副作用。
 * 抽出来之后，五种格式 × 可读开关 × 前后缀的组合可以在 node 环境里穷举，
 * 不必启动浏览器。
 */

import type { LinkData } from "./linkFormat";
import { linkFormats } from "./linkFormat";
import type { Settings } from "./settings";
import { toReadableUrl } from "./urlReadable";

/**
 * 参与组装文本的设置项。
 *
 * @remarks
 * 只取用得到的四个字段，而不是整份 `Settings`：语言、主题、音效与这段文字
 * 无关，收窄类型能让调用方和测试都清楚「哪些设置会影响复制结果」。
 */
export type CopyTextSettings = Pick<
  Settings,
  "linkFormat" | "prefix" | "suffix" | "readableUrl"
>;

/**
 * 组装要写进剪贴板的最终文本。
 *
 * 三步依次进行：
 * 1. 开关开着时，把 URL 里的百分号编码还原成可读文字（`%E4%B8%AD` → `中`）；
 * 2. 交给所选格式生成基础文本（Markdown、纯链接、HTML 等）；
 * 3. 前后缀包在最外层，所以前缀会出现在 `[title](url)` 之前，而不是标题之前。
 *
 * @param settings - 影响复制结果的四项设置。
 * @param page - 当前页面的标题与 URL。
 * @returns 可直接写入剪贴板的文本。
 * @example
 * composeCopyText(
 *   { linkFormat: "markdown", prefix: "★ ", suffix: "", readableUrl: true },
 *   { title: "官网", url: "https://example.com/wiki/%E4%B8%AD%E6%96%87" },
 * );
 * // => "★ [官网](https://example.com/wiki/中文)"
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
