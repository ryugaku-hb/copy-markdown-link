import type { Locale } from "@/domain/i18n";
import { isMessageKey, LOCALE_SHORT_NAMES, t } from "@/domain/i18n";
import { elements } from "./elements";

/**
 * 按当前语言刷新整个弹窗的静态文案。
 *
 * 文案通过 `data-i18n*` 属性声明在 HTML 上，这里统一扫描替换，避免为每个
 * 元素写一次赋值；属性值不是已知文案键时跳过，防止 HTML 笔误污染界面。
 * 只改静态文案，状态行与预览属于动态内容，由反馈层负责。
 *
 * @param locale 目标界面语言。
 */
export function applyLocale(locale: Locale): void {
  document.documentElement.lang = locale;
  document.title = t(locale, "appName");

  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (isMessageKey(key)) el.textContent = t(locale, key);
  });

  document
    .querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]")
    .forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (isMessageKey(key)) el.placeholder = t(locale, key);
    });

  document
    .querySelectorAll<HTMLElement>("[data-i18n-aria-label]")
    .forEach((el) => {
      const key = el.dataset.i18nAriaLabel;
      if (isMessageKey(key)) el.setAttribute("aria-label", t(locale, key));
    });

  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => {
    const key = el.dataset.i18nTitle;
    if (isMessageKey(key)) el.title = t(locale, key);
  });

  // 语言按钮短码是“当前语言”的标记，不走翻译表。
  elements.localeCode.textContent = LOCALE_SHORT_NAMES[locale];
}
