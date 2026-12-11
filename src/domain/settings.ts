/**
 * 设置领域模块。
 *
 * 定义用户设置的数据结构与默认值，供 services 层与 ui 层共享，
 * 不包含任何读写逻辑。
 */

import type { Locale } from "./i18n";
import { DEFAULT_LOCALE } from "./i18n";
import type { LinkFormatType } from "./linkFormat";
import { DEFAULT_LINK_FORMAT } from "./linkFormat";
import type { ThemeId } from "./theme";
import { DEFAULT_THEME } from "./theme";

/**
 * 用户设置项结构，对应存储中的一份完整设置。
 */
export interface Settings {
  /** 链接前缀，会拼在最终结果之前，默认空字符串。 */
  prefix: string;
  /** 链接后缀，会拼在最终结果之后，默认空字符串。 */
  suffix: string;
  /** 链接格式，决定最终结果的样式。 */
  linkFormat: LinkFormatType;
  /** 界面语言，决定弹窗中所有文案的语言。 */
  locale: Locale;
  /** 界面主题，决定弹窗的配色与质感。 */
  theme: ThemeId;
  /**
   * 复制成功后是否播放当前主题的音效。
   *
   * @remarks
   * 与主题分开存，而不是“跟主题绑死”：同一个人可能喜欢包豪斯的视觉，
   * 但不想在办公室听到压印声。默认开启——音效是六款主题的一部分体验，
   * 但必须留一个关掉它的出口。
   */
  sound: boolean;
}

/** 默认设置，同时用作 `chrome.storage.local.get` 的默认值。 */
export const DEFAULT_SETTINGS: Settings = {
  prefix: "",
  suffix: "",
  linkFormat: DEFAULT_LINK_FORMAT,
  locale: DEFAULT_LOCALE,
  theme: DEFAULT_THEME,
  sound: true,
};
