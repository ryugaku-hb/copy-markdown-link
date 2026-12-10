/**
 * 主题领域模块。
 *
 * 只定义「有哪些主题」和校验函数，纯数据、不碰 DOM 与存储。
 * 界面渲染在 `ui/settingsForm.ts`，配色全部落在 `styles/theme.css` 的变量覆盖里，
 * 因此新增一款主题只需要：这里加一个标识 + 那边加一组变量。
 */

/**
 * 可选的主题标识。
 *
 * - `default`：最初的浅色界面；
 * - `pixel`：像素风，直角、粗边框、硬阴影；
 * - `receipt`：小票风，纸白卡片、上下齿孔、虚线分隔与等宽字；
 * - `memphis`：孟菲斯，黑色粗描边、黄粉撞色与硬偏移投影；
 * - `bauhaus`：包豪斯，原色块、直角与黑色硬投影；
 * - `manual`：手册风，白纸蓝黄双色，像装配说明书。
 */
export type ThemeId =
  | "default"
  | "pixel"
  | "receipt"
  | "memphis"
  | "bauhaus"
  | "manual";

/**
 * 默认主题，首次使用或存储值非法时回退到它。
 */
export const DEFAULT_THEME: ThemeId = "default";

/**
 * 全部主题，顺序即界面上按钮的排列顺序。
 */
export const THEME_IDS: readonly ThemeId[] = [
  "default",
  "pixel",
  "receipt",
  "memphis",
  "bauhaus",
  "manual",
];

/**
 * 判断一个值是否为合法的 `ThemeId`。
 *
 * 以 `THEME_IDS` 为准而不是逐个字面量比较，新增主题时这里无需同步修改；
 * 使用 `includes` 前把数组当作字符串数组，避免 `unknown` 直接比较时的类型告警。
 *
 * @param value - 待校验的值，通常来自 `chrome.storage` 或按钮的 `data-theme-value`。
 * @returns 是合法主题时返回 `true`，否则返回 `false`。
 * @example
 * isTheme("pixel"); // => true
 * isTheme("neon");  // => false
 * isTheme(undefined); // => false
 */
export function isTheme(value: unknown): value is ThemeId {
  return (
    typeof value === "string" &&
    (THEME_IDS as readonly string[]).includes(value)
  );
}
