import type { Locale } from "./i18n";
import { DEFAULT_LOCALE } from "./i18n";
import type { LinkFormatType } from "./linkFormat";
import { DEFAULT_LINK_FORMAT } from "./linkFormat";
import type { ThemeId } from "./theme";
import { DEFAULT_THEME } from "./theme";

export interface Settings {
  prefix: string;

  suffix: string;

  linkFormat: LinkFormatType;

  locale: Locale;

  theme: ThemeId;

  sound: boolean;

  readableUrl: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  prefix: "",
  suffix: "",
  linkFormat: DEFAULT_LINK_FORMAT,
  locale: DEFAULT_LOCALE,
  theme: DEFAULT_THEME,
  sound: true,
  readableUrl: true,
};
