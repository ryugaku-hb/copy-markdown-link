/**
 * 按 id 取页面元素，取不到直接抛错。
 *
 * 弹窗的 DOM 由静态 HTML 提供，缺元素属于构建/模板错误；与其在后续逻辑里
 * 到处判空，不如在启动阶段立刻失败，堆栈直接指到缺失的 id。
 *
 * @param id 元素 id（不含 `#`）。
 * @returns 断言为指定元素类型的 DOM 节点。
 * @throws {Error} 页面上不存在该 id 时抛出。
 */
export function getEl<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`[DOM Error] 找不到必要的元素: #${id}`);
  }

  return element as T;
}

/**
 * 弹窗用到的全部元素引用，模块加载时一次性查询并缓存。
 *
 * 集中在这里是为了让「模板缺了哪个 id」在启动时就暴露，
 * 同时避免各模块重复写选择器字符串。
 */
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
