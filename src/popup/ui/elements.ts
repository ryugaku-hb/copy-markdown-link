export function getEl<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`[DOM Error] 找不到必要的元素: #${id}`);
  }

  return element as T;
}

export const elements = {
  localeBtn: getEl<HTMLButtonElement>("localeBtn"),

  localeCode: getEl<HTMLSpanElement>("localeCode"),

  localeMenu: getEl<HTMLDivElement>("localeMenu"),

  formatSelect: getEl<HTMLSelectElement>("format"),

  readableBtn: getEl<HTMLButtonElement>("readableBtn"),

  prefixInput: getEl<HTMLInputElement>("prefix"),

  suffixInput: getEl<HTMLInputElement>("suffix"),

  themePicker: getEl<HTMLDivElement>("themePicker"),

  soundBtn: getEl<HTMLButtonElement>("soundBtn"),

  copyBtn: getEl<HTMLButtonElement>("copyBtn"),

  status: getEl<HTMLDivElement>("status"),

  preview: getEl<HTMLDivElement>("preview"),

  version: getEl<HTMLParagraphElement>("version"),

  versionSlot: getEl<HTMLDivElement>("versionSlot"),
};
