// 这些控件的默认行为会消费回车：下拉框确认选项、多行输入换行、按钮触发点击。
// 若弹窗仍把回车当复制快捷键，键盘用户就无法正常操作它们。
const ENTER_CONSUMING_TAGS = new Set(["select", "textarea", "button"]);

/**
 * 判断回车事件是否应由焦点所在控件自己处理，而不是触发「复制」。
 *
 * @param tagName 焦点元素的标签名，大小写不敏感。
 * @param insideLocaleMenu 焦点是否位于语言下拉菜单内；菜单项以按钮语义实现，
 *   回车应留给菜单自身的键盘导航与选择。
 * @returns `true` 表示这次回车归控件所有，弹窗不应将其视为复制操作。
 */
export function isEnterHandledByControl(
  tagName: string,
  insideLocaleMenu = false,
): boolean {
  if (insideLocaleMenu) return true;

  return ENTER_CONSUMING_TAGS.has(tagName.toLowerCase());
}
