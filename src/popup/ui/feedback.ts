import { elements } from "./elements";
import { stopStatusTyping } from "./typingStatus";

type StatusType = keyof typeof STATUS_COLORS;

const STATUS_COLORS = {
  success: "status-success",
  error: "status-error",
  warning: "status-warning",
} as const;

export const feedback = {
  showStatus(message: string, type: StatusType): void {
    // 打字效果可能正打到一半或等着收笔，旧定时器会把这句新文案覆盖掉。
    stopStatusTyping();
    elements.status.classList.remove("hidden", ...Object.values(STATUS_COLORS));
    elements.status.classList.add(STATUS_COLORS[type]);
    elements.status.textContent = message;
  },

  hideStatus(): void {
    stopStatusTyping();
    elements.status.classList.add("hidden");
    elements.status.textContent = "";
  },

  showPreview(content: string): void {
    elements.preview.classList.remove("hidden");
    elements.preview.textContent = content;

    // 先显示再量：隐藏时 scrollHeight 为 0；溢出加 .is-long 提示可滚动。
    const overflowing =
      elements.preview.scrollHeight > elements.preview.clientHeight + 1;
    elements.preview.classList.toggle("is-long", overflowing);
  },

  hidePreview(): void {
    elements.preview.classList.add("hidden");
    elements.preview.classList.remove("is-long");
    elements.preview.textContent = "";
  },
};
