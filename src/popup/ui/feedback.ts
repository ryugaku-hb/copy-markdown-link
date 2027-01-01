import { elements } from "./elements";
import { stopStatusTyping } from "./typingStatus";

/** 状态行的语义类型，决定配色（成功 / 失败 / 警告）。 */
type StatusType = keyof typeof STATUS_COLORS;

/** 状态类型到 CSS 类名的映射。 */
const STATUS_COLORS = {
  success: "status-success",
  error: "status-error",
  warning: "status-warning",
} as const;

/**
 * 状态行与预览区的显示控制。
 *
 * 所有状态变更都会先停掉小票主题的逐字打印：旧的收笔定时器会在新文案之后
 * 触发，把「保存失败」之类的提示覆盖回「已复制」。
 */
export const feedback = {
  /**
   * 显示一条状态提示。
   *
   * @param message 已本地化、可直接展示的文本。
   * @param type 语义类型，决定配色。
   */
  showStatus(message: string, type: StatusType): void {
    // 打字效果可能正打到一半或等着收笔，旧定时器会把这句新文案覆盖掉。
    stopStatusTyping();
    // 状态行常驻无障碍树（不靠 display:none 隐藏），读屏才会播报这里的新文案。
    elements.status.classList.remove(...Object.values(STATUS_COLORS));
    elements.status.classList.add(STATUS_COLORS[type]);
    elements.status.textContent = message;
  },

  /** 清空状态行；节点保留在无障碍树里，只靠 `:empty` 收起占位。 */
  hideStatus(): void {
    stopStatusTyping();
    elements.status.classList.remove(...Object.values(STATUS_COLORS));
    elements.status.textContent = "";
  },

  /**
   * 显示复制内容预览。
   *
   * 先取消隐藏再测量高度：隐藏元素的 `scrollHeight` 为 0，
   * 测不到真实溢出，也就无法给长内容加上 `.is-long` 滚动提示。
   *
   * @param content 即将复制的完整文本。
   */
  showPreview(content: string): void {
    elements.preview.classList.remove("hidden");
    elements.preview.textContent = content;

    // 先显示再量：隐藏时 scrollHeight 为 0；溢出加 .is-long 提示可滚动。
    const overflowing =
      elements.preview.scrollHeight > elements.preview.clientHeight + 1;
    elements.preview.classList.toggle("is-long", overflowing);
  },

  /** 隐藏预览并重置滚动提示，防止下次短内容误带 `.is-long`。 */
  hidePreview(): void {
    elements.preview.classList.add("hidden");
    elements.preview.classList.remove("is-long");
    elements.preview.textContent = "";
  },
};
