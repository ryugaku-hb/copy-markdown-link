/**
 * 让焦点环只在「用键盘开始操作」之后出现。
 *
 * 用 `data-kbd` 在根元素上记录最近一次操作是否来自键盘，CSS 以
 * `[data-kbd] … :focus-visible` 组合绘制焦点环。单靠 `:focus-visible` 不够：
 * 弹窗打开时的程序化聚焦也会被判成键盘焦点，一进来就亮一圈。
 * 捕获阶段监听，确保在控件自身处理 keydown 之前完成标记。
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
