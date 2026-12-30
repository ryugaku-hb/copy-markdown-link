// 小票主题：把状态行那句话逐字打出来。
// 整句与计时器都放在模块状态里：状态行随时会被 showStatus / hideStatus 换成别的内容。

let typingStatus: HTMLElement | null = null;

let typingFull = "";

let typingTick = 0;

let typingStop = 0;

export function stopStatusTyping(): void {
  window.clearInterval(typingTick);
  window.clearTimeout(typingStop);
  typingTick = 0;
  typingStop = 0;
  typingStatus = null;
  typingFull = "";
}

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
