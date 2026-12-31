/**
 * 小票主题的逐字打印控制器。
 *
 * 整句与两个计时器都放在模块状态里，因为状态行随时会被 showStatus / hideStatus
 * 换成别的内容，收尾逻辑必须先停掉上一轮，否则旧定时器会把新文案覆盖回旧句。
 */

let typingStatus: HTMLElement | null = null;

let typingFull = "";

let typingTick = 0;

let typingStop = 0;

/**
 * 立即停止逐字打印并清空状态，可重复调用。
 *
 * 状态行当前是半句还是完整句都不影响：调用方负责随后写入新内容。
 */
export function stopStatusTyping(): void {
  window.clearInterval(typingTick);
  window.clearTimeout(typingStop);
  typingTick = 0;
  typingStop = 0;
  typingStatus = null;
  typingFull = "";
}

/**
 * 在状态行上把当前文案逐字打印出来（仅小票主题使用）。
 *
 * 同一行若仍在打字，沿用本轮完整句而不是 DOM 里只剩半句的文本；
 * 状态行为空时直接返回，避免把空串写进打字区。
 *
 * @param anchor 主题容器内的任意元素，用于定位同卡片的状态行。
 */
export function typeOutStatus(anchor: HTMLElement): void {
  const card = anchor.closest<HTMLElement>(".card");
  const status = card?.querySelector<HTMLElement>(".status");
  if (!status) return;

  // 同一行还在打字时沿用原句：连点复制或主题预览会读到只剩半句的状态行。
  const full =
    typingStatus === status && typingFull !== ""
      ? typingFull
      : (status.textContent ?? "").trim();

  // 状态行为空（例如刚开窗预览主题）就没有可打的内容，也不能留下任何状态。
  if (!full) return;

  // 上一轮没打完又重新触发：先停旧计时器，避免两个定时器抢着写同一行。
  stopStatusTyping();
  typingStatus = status;
  typingFull = full;

  // 状态行居中，逐字增长会让整行反复居中；先量整句宽度钉住打字区。
  const ruler = document.createElement("span");
  ruler.textContent = full;
  ruler.style.cssText =
    "position:absolute;visibility:hidden;white-space:pre;font:inherit;letter-spacing:inherit";
  status.append(ruler);
  const width = ruler.getBoundingClientRect().width;
  ruler.remove();

  const holder = document.createElement("span");
  holder.className = "fx-typed";
  holder.style.width = `${width.toFixed(1)}px`;

  const typed = document.createElement("span");
  const caret = document.createElement("span");
  caret.className = "fx-caret";
  holder.append(typed, caret);

  status.textContent = "";
  status.append(holder);

  const step = Math.max(28, Math.min(52, 520 / full.length));
  let index = 0;
  typingTick = window.setInterval(() => {
    index += 1;
    typed.textContent = full.slice(0, index);
    if (index < full.length) return;

    window.clearInterval(typingTick);
    typingTick = 0;
    // 停一拍再收笔还原整句，让光标多闪一下。
    typingStop = window.setTimeout(() => {
      status.textContent = full;
      stopStatusTyping();
    }, 760);
  }, step);
}
