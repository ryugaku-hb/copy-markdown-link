// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom 没有 canvas：默认主题的粒子必须桩掉，否则 confetti 会去取 2d 上下文。
vi.mock("canvas-confetti", () => ({ default: vi.fn(() => Promise.resolve()) }));

// elements.ts 在模块加载阶段就查 DOM，这里先铺一份带全部 id 的最小结构。
const MARKUP = `
  <div class="card">
    <button id="localeBtn"></button>
    <span id="localeCode"></span>
    <div id="localeMenu"></div>
    <select id="format"></select>
    <button id="readableBtn"></button>
    <input id="prefix" />
    <input id="suffix" />
    <div id="themePicker"></div>
    <button id="soundBtn"></button>
    <button id="copyBtn"></button>
    <div id="status" class="status"></div>
    <div id="preview"></div>
    <p id="version"></p>
    <div id="versionSlot"></div>
  </div>
`;

const FULL_SUCCESS = "已复制到剪贴板 ✓";

const originalAnimate = Element.prototype.animate;

const originalMatchMedia = window.matchMedia;

let motion: typeof import("@/popup/ui/motion");

let feedback: (typeof import("@/popup/ui/feedback"))["feedback"];

let status: HTMLElement;

let copyBtn: HTMLButtonElement;

let card: HTMLElement;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();

  document.body.innerHTML = MARKUP;
  document.documentElement.dataset.theme = "receipt";

  // prefersReducedMotion 读 matchMedia；这里固定成“不减少动效”。
  window.matchMedia = (() => ({
    matches: false,
  })) as unknown as typeof window.matchMedia;

  // jsdom 没有 Web Animations API，所有动画调用都换成空壳。
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];

  motion = await import("@/popup/ui/motion");
  feedback = (await import("@/popup/ui/feedback")).feedback;

  status = document.getElementById("status") as HTMLElement;
  copyBtn = document.getElementById("copyBtn") as HTMLButtonElement;
  card = document.querySelector(".card") as HTMLElement;
});

afterEach(() => {
  Element.prototype.animate = originalAnimate;
  window.matchMedia = originalMatchMedia;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("状态行无障碍", () => {
  it("显示与清空状态都不使用 hidden 类，实时区域始终留在页面里", () => {
    feedback.showStatus(FULL_SUCCESS, "success");

    expect(status.classList.contains("hidden")).toBe(false);
    expect(status.textContent).toBe(FULL_SUCCESS);
    expect(status.classList.contains("status-success")).toBe(true);

    feedback.hideStatus();

    // 清空文本但不加 .hidden：display:none 会把 role=status 移出无障碍树。
    expect(status.classList.contains("hidden")).toBe(false);
    expect(status.textContent).toBe("");
  });

  it("切换状态类型时替换颜色类，不残留旧语义", () => {
    feedback.showStatus(FULL_SUCCESS, "success");
    feedback.showStatus("复制失败，请重试！", "error");

    expect(status.classList.contains("status-error")).toBe(true);
    expect(status.classList.contains("status-success")).toBe(false);
  });
});

describe("标签主题像素对勾与几何爆破", () => {
  it("黄板留在按钮内，像素对勾、套准标记与几何块挂在卡片层", () => {
    motion.playThemePreview("manual", copyBtn);

    // 黄板会被按钮圆角裁切，必须挂在按钮内的舞台上。
    expect(copyBtn.querySelector(".fx-stage .fx-plate")).not.toBeNull();

    // 对勾撑满按钮高度，和套准标记、几何块一起挂在卡片层。
    expect(card.querySelectorAll(".fx-layer .fx-check")).toHaveLength(1);
    const blocks = card.querySelectorAll<HTMLElement>(
      ".fx-check .fx-check-block",
    );
    expect(blocks).toHaveLength(12);

    // 第一笔落在网格第 4 行第 0 列，最后一笔收在右上角（行 0、列 6）。
    expect(blocks[0].style.left).toBe("0px");
    expect(blocks[0].style.top).toBe("27px");
    expect(blocks[11].style.left).toBe("54px");
    expect(blocks[11].style.top).toBe("0px");

    // 套准标记压在按钮四角外侧；几何块向上炸开，共 8 个且都是内联 SVG。
    expect(card.querySelectorAll(".fx-layer .fx-reg")).toHaveLength(4);
    const bits = card.querySelectorAll(".fx-layer .fx-bit");
    expect(bits).toHaveLength(8);
    bits.forEach((bit) => expect(bit.querySelector("svg")).not.toBeNull());
  });
});

describe("小票主题逐字打印", () => {
  it("空状态预览之后再复制，仍然会逐字打印", () => {
    motion.playThemePreview("receipt", copyBtn);

    // 预览时状态行为空：不该留下任何“已取过全文”的残留状态。
    expect(status.textContent).toBe("");

    status.textContent = FULL_SUCCESS;
    motion.playCopySuccess(copyBtn);

    // 200ms 时只是前几个字；被残留状态毒化时会一次性显示整句。
    vi.advanceTimersByTime(200);
    expect(status.textContent.length).toBeGreaterThan(0);
    expect(status.textContent.length).toBeLessThan(FULL_SUCCESS.length);

    vi.advanceTimersByTime(1500);
    expect(status.textContent).toBe(FULL_SUCCESS);
  });

  it("收笔前来了新文案，旧定时器不会把它覆盖回已复制", () => {
    status.textContent = FULL_SUCCESS;
    motion.playCopySuccess(copyBtn);

    // 468ms 打完 9 个字，收笔定时器要到 1228ms；600ms 换文案正好落在空档里。
    vi.advanceTimersByTime(600);
    expect(status.textContent).toBe(FULL_SUCCESS);

    feedback.showStatus("复制失败，请重试！", "error");

    vi.advanceTimersByTime(2000);
    expect(status.textContent).toBe("复制失败，请重试！");
  });
});

describe("连点复制的收尾定时器", () => {
  it("旧一轮的清理定时器不会提前摘掉新一轮的动画类", () => {
    document.documentElement.dataset.theme = "default";

    motion.playCopySuccess(copyBtn);
    vi.advanceTimersByTime(100);
    motion.playCopySuccess(copyBtn);

    // t=680：第一轮的 620ms 定时器若没被清理，扫光类已经消失。
    vi.advanceTimersByTime(580);
    expect(copyBtn.classList.contains("is-sweeping")).toBe(true);
    expect(card.classList.contains("is-celebrating")).toBe(true);

    // t=780：这一轮的扫光到点（100+620），庆祝还没到（100+720）。
    vi.advanceTimersByTime(100);
    expect(copyBtn.classList.contains("is-sweeping")).toBe(false);
    expect(card.classList.contains("is-celebrating")).toBe(true);

    // t=830：庆祝也到点。
    vi.advanceTimersByTime(50);
    expect(card.classList.contains("is-celebrating")).toBe(false);
  });
});
