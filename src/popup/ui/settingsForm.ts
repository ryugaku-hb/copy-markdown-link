import { AppError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { DEFAULT_LOCALE, LOCALE_NAMES } from "@/domain/i18n";
import { isLinkFormat, linkFormats } from "@/domain/linkFormat";
import type { Settings } from "@/domain/settings";
import type { ThemeId } from "@/domain/theme";
import { DEFAULT_THEME } from "@/domain/theme";
import { elements } from "./elements";

let currentLocale: Locale = DEFAULT_LOCALE;

let currentTheme: ThemeId = DEFAULT_THEME;

let currentSound = true;

let currentReadable = true;

function renderLocaleMenuItems(): void {
  elements.localeMenu.innerHTML = "";

  Object.entries(LOCALE_NAMES).forEach(([code, name]) => {
    const active = code === currentLocale;

    const item = document.createElement("label");
    item.className = active ? "locale-item locale-item--active" : "locale-item";

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "locale";
    radio.value = code;
    radio.checked = active;
    radio.className = "locale-radio";

    const text = document.createElement("span");
    text.textContent = name;

    item.append(radio, text);
    elements.localeMenu.appendChild(item);
  });
}

export const settingsForm = {
  getTheme(): ThemeId {
    return currentTheme;
  },

  setTheme(theme: ThemeId): void {
    currentTheme = theme;
    // 挂在 <html> 上，背景与纹理要覆盖整页。
    document.documentElement.dataset.theme = theme;

    elements.themePicker
      .querySelectorAll<HTMLButtonElement>("[data-theme-value]")
      .forEach((chip) => {
        const active = chip.dataset.themeValue === theme;
        chip.classList.toggle("is-active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
  },

  getSound(): boolean {
    return currentSound;
  },

  setSound(enabled: boolean): void {
    currentSound = enabled;
    // aria-checked 供读屏播报开/关，CSS 也据此切换图标。
    elements.soundBtn.setAttribute("aria-checked", String(enabled));
    elements.soundBtn.classList.toggle("is-off", !enabled);
  },

  getReadable(): boolean {
    return currentReadable;
  },

  setReadable(enabled: boolean): void {
    currentReadable = enabled;
    elements.readableBtn.setAttribute("aria-checked", String(enabled));
    elements.readableBtn.classList.toggle("is-off", !enabled);
  },

  getLocale(): Locale {
    return currentLocale;
  },

  setLocale(locale: Locale): void {
    currentLocale = locale;
    renderLocaleMenuItems();
  },

  renderFormatOptions(): void {
    elements.formatSelect.innerHTML = "";

    Object.entries(linkFormats).forEach(([type, format]) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = format.label;
      elements.formatSelect.appendChild(option);
    });
  },

  applySettings(settings: Settings): void {
    elements.prefixInput.value = settings.prefix;
    elements.suffixInput.value = settings.suffix;
    elements.formatSelect.value = settings.linkFormat;
    currentLocale = settings.locale;
    renderLocaleMenuItems();
    this.setTheme(settings.theme);
    this.setSound(settings.sound);
    this.setReadable(settings.readableUrl);
  },

  readSettings(): Settings {
    const format = elements.formatSelect.value;

    if (!isLinkFormat(format)) {
      throw new AppError("invalid_link_format", format);
    }

    return {
      prefix: elements.prefixInput.value,
      suffix: elements.suffixInput.value,
      linkFormat: format,
      locale: currentLocale,
      theme: currentTheme,
      sound: currentSound,
      readableUrl: currentReadable,
    };
  },
};
