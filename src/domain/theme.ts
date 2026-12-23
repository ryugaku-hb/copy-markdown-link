export type ThemeId =
  | "default"
  | "pixel"
  | "receipt"
  | "memphis"
  | "bauhaus"
  | "manual";

export const DEFAULT_THEME: ThemeId = "default";

export const THEME_IDS: readonly ThemeId[] = [
  "default",
  "pixel",
  "receipt",
  "memphis",
  "bauhaus",
  "manual",
];

export function isTheme(value: unknown): value is ThemeId {
  return (
    typeof value === "string" &&
    (THEME_IDS as readonly string[]).includes(value)
  );
}
