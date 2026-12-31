import { AppError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { DEFAULT_LOCALE, LOCALE_NAMES } from "@/domain/i18n";
import { isLinkFormat, linkFormats } from "@/domain/linkFormat";
import type { Settings } from "@/domain/settings";
import type { ThemeId } from "@/domain/theme";
import { DEFAULT_THEME } from "@/domain/theme";
import { elements } from "./elements";

// 界面上「当前值」的唯一来源：控件只负责展示，真正的状态保存在这些变量里。
// 读取设置时从这里回读，而不是反查 DOM，避免自定义控件（开关、语言菜单）难以取值。
let currentLocale: Locale = DEFAULT_LOCALE;

let currentTheme: ThemeId = DEFAULT_THEME;

let currentSound = true;

let currentReadable = true;

/**
 * 重建语言菜单项。
 *
 * 菜单项用原生 radio 实现，语言变化后必须整批重建才能同步选中态；
 * 因此不能在重建前假设焦点还在旧节点上，调用方需要自行处理焦点归还。
 */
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

/**
 * 设置面板的渲染与回读。
 *
 * 主题、音效、可读链接、语言都不直接读 DOM：自定义控件没有可靠的原生取值方式，
 * 统一维护在模块状态里，`readSettings` 只负责把它们拼成存储对象。
 */
export const settingsForm = {
  /** @returns 当前选中的主题。 */
  getTheme(): ThemeId {
    return currentTheme;
  },

  /**
   * 应用主题并同步主题选择器的选中态。
   *
   * @param theme 目标主题；同时写入 `<html>` 的 `data-theme` 供 CSS 变量切换。
   */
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

  /** @returns 音效当前是否开启。 */
  getSound(): boolean {
    return currentSound;
  },

  /**
   * 设置音效开关并同步按钮状态。
   *
   * @param enabled 是否开启；同时更新 `aria-checked` 以支持读屏播报。
   */
  setSound(enabled: boolean): void {
    currentSound = enabled;
    // aria-checked 供读屏播报开/关，CSS 也据此切换图标。
    elements.soundBtn.setAttribute("aria-checked", String(enabled));
    elements.soundBtn.classList.toggle("is-off", !enabled);
  },

  /** @returns 可读链接开关当前是否开启。 */
  getReadable(): boolean {
    return currentReadable;
  },

  /**
   * 设置可读链接开关并同步按钮状态。
   *
   * @param enabled 是否还原 URL 中的文字。
   */
  setReadable(enabled: boolean): void {
    currentReadable = enabled;
    elements.readableBtn.setAttribute("aria-checked", String(enabled));
    elements.readableBtn.classList.toggle("is-off", !enabled);
  },

  /** @returns 当前界面语言。 */
  getLocale(): Locale {
    return currentLocale;
  },

  /**
   * 切换界面语言并重建语言菜单的选中态。
   *
   * @param locale 目标语言。
   */
  setLocale(locale: Locale): void {
    currentLocale = locale;
    renderLocaleMenuItems();
  },

  /** 按 `linkFormats` 的插入顺序重建格式下拉框。 */
  renderFormatOptions(): void {
    elements.formatSelect.innerHTML = "";

    Object.entries(linkFormats).forEach(([type, format]) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = format.label;
      elements.formatSelect.appendChild(option);
    });
  },

  /**
   * 把存储里的设置铺到界面上，作为启动时的唯一入口。
   *
   * @param settings 已校验过的完整设置。
   */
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

  /**
   * 从当前界面状态组装一份完整设置，用于保存与复制。
   *
   * @returns 可直接写入存储的设置对象。
   * @throws {AppError} 下拉框的值不是合法格式（理论上不可达，防御 DOM 被篡改）。
   */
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
