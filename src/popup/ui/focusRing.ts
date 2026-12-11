/**
 * 焦点环的显示时机。
 *
 * 为什么需要这一层：弹窗打开时会把焦点放到「复制链接」上（按回车就能复制），
 * 这次聚焦是脚本发起的，但 Chrome 在弹窗这种“新窗口首次获得焦点”的场景里
 * 会把它当成键盘焦点，于是 `:focus-visible` 成立，一进弹窗按钮上就顶着一圈高亮。
 * 同理，关掉语言菜单后把焦点还回地球按钮，也会再闪一圈。
 *
 * 浏览器给的 `:focus-visible` 在这种场景下并不可靠（`focus({ focusVisible })`
 * 目前也压不住它），所以改成自己判断输入方式：只有用户按了 Tab 才在
 * `<html>` 上挂 `data-kbd`，样式里所有 `:focus-visible` 规则都以它为前缀；
 * 一旦有指针按下就摘掉。这样“键盘导航有环、鼠标操作无环”是确定的，
 * 也和 `:focus-visible` 原本想表达的意思一致。
 */

/**
 * 按输入方式开关焦点环。
 *
 * 只认 Tab：如果连回车、打字都算，那么用户按回车复制时，
 * 焦点正好在复制按钮上，环会跟着冒出来——那不是导航，是误报。
 *
 * @returns 无返回值。
 */
export function initFocusRing(): void {
  const root = document.documentElement;

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") root.dataset.kbd = "";
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    () => {
      delete root.dataset.kbd;
    },
    true,
  );
}
