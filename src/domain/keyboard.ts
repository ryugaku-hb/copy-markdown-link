const ENTER_CONSUMING_TAGS = new Set(["select", "textarea", "button"]);

export function isEnterHandledByControl(
  tagName: string,
  insideLocaleMenu = false,
): boolean {
  if (insideLocaleMenu) return true;

  return ENTER_CONSUMING_TAGS.has(tagName.toLowerCase());
}
