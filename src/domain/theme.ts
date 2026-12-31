/**
 * 可选主题标识。
 *
 * 字符串同时用作 `data-theme` 属性值与存储键，新增主题时需同步
 * CSS 变量块、`THEME_IDS` 与本地化文案。
 */
export type ThemeId =
  | "default"
  | "pixel"
  | "receipt"
  | "memphis"
  | "bauhaus"
  | "manual";

/** 首次安装与数据校验失败时回退到的主题。 */
export const DEFAULT_THEME: ThemeId = "default";

/** 主题的权威顺序，设置面板按此渲染，测试据此校验完整性。 */
export const THEME_IDS: readonly ThemeId[] = [
  "default",
  "pixel",
  "receipt",
  "memphis",
  "bauhaus",
  "manual",
];

/**
 * 运行时守卫：确认任意输入是合法主题。
 *
 * 存储里的旧数据可能来自更早的版本，直接用 `as ThemeId` 断言会把未知值
 * 带进 DOM，所以读取设置时必须经过这里。
 *
 * @param value 待校验的值。
 * @returns 类型谓词，为 `true` 时 `value` 可安全当作 {@link ThemeId}。
 */
export function isTheme(value: unknown): value is ThemeId {
  return (
    typeof value === "string" &&
    (THEME_IDS as readonly string[]).includes(value)
  );
}
