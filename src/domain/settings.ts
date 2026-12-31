import type { Locale } from "./i18n";
import { DEFAULT_LOCALE } from "./i18n";
import type { LinkFormatType } from "./linkFormat";
import { DEFAULT_LINK_FORMAT } from "./linkFormat";
import type { ThemeId } from "./theme";
import { DEFAULT_THEME } from "./theme";

/**
 * 持久化在 `chrome.storage.local` 里的用户设置。
 *
 * 读取时逐字段校验、非法值回退默认值，因此这里的字段类型即存储层的信任边界。
 */
export interface Settings {
  /** 复制内容前缀，原样拼在最外层，不参与格式转义。 */
  prefix: string;

  /** 复制内容后缀，原样拼在最外层，不参与格式转义。 */
  suffix: string;

  /** 链接输出格式，决定标题与 URL 如何拼装、如何转义。 */
  linkFormat: LinkFormatType;

  /** 界面语言；默认跟随浏览器，但用户可手动覆盖。 */
  locale: Locale;

  /** 弹窗配色的主题标识。 */
  theme: ThemeId;

  /** 是否在复制、预览与失败时播放主题音效。 */
  sound: boolean;

  /** 是否把 URL 中的编码字符还原成可读文字。 */
  readableUrl: boolean;
}

/** 首次安装、字段缺失或校验失败时使用的设置。 */
export const DEFAULT_SETTINGS: Settings = {
  prefix: "",
  suffix: "",
  linkFormat: DEFAULT_LINK_FORMAT,
  locale: DEFAULT_LOCALE,
  theme: DEFAULT_THEME,
  sound: true,
  readableUrl: true,
};
