/**
 * 键盘交互规则模块。
 *
 * 回答一个问题：这条回车该交给控件自己处理，还是由我们拿来做「复制」。
 * 纯逻辑层：只认标签名字符串与一个布尔值，不引用 DOM 全局，可在 node 里单测。
 *
 * @remarks
 * 规则原先写在 `PopupApp.consumesEnter()` 里，用 `instanceof HTMLSelectElement`
 * 之类的 DOM 判断。那样只能在浏览器里验证，而这条逻辑恰恰出过问题——
 * 「点过主题后回车失灵」就是焦点被按钮抢走、回车被按钮吃掉的连锁反应。
 * 把判断收成一个纯函数，至少能保证「哪些控件该让出回车」这件事本身不再变样。
 */

/**
 * 自己会消费回车的控件标签名。
 *
 * @remarks
 * - `select`：回车是展开选项；
 * - `textarea`：回车是换行；
 * - `button`：回车是原生激活（点一次按钮）。
 *
 * `input` 不在其中：前缀、后缀是单行输入框，回车不会插入换行，
 * 用户在那里按回车期望的就是「复制」，所以要让给我们处理。
 */
const ENTER_CONSUMING_TAGS = new Set(["select", "textarea", "button"]);

/**
 * 判断回车是否该让给控件自己处理。
 *
 * @param tagName - 事件目标的标签名，大小写都可以（内部统一转小写比较）。
 * @param insideLocaleMenu - 目标是否位于语言弹出菜单内。菜单里的内容由原生
 * 单选框驱动，回车/方向键属于选项切换，不该顺手复制一次。
 * @returns 该让出回车时返回 `true`；返回 `false` 表示可以拿来做复制。
 * @example
 * isEnterHandledByControl("SELECT"); // => true
 * isEnterHandledByControl("input");  // => false
 * isEnterHandledByControl("div", true); // => true（在语言菜单里）
 */
export function isEnterHandledByControl(
  tagName: string,
  insideLocaleMenu = false,
): boolean {
  if (insideLocaleMenu) return true;

  return ENTER_CONSUMING_TAGS.has(tagName.toLowerCase());
}
