// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 默认主题的粒子要桩掉：jsdom 没有 canvas，confetti 会去取 2d 上下文。
vi.mock("canvas-confetti", () => ({ default: vi.fn(() => Promise.resolve()) }));

// elements.ts 在模块加载阶段就查 DOM，先铺一份带全部 id 的最小结构。
const MARKUP = `
  <div class="card">
    <button id="localeBtn"></button>
    <span id="localeCode"></span>
    <div id="localeMenu"></div>
    <select id="format"></select>
    <button id="readableBtn"></button>
    <input id="prefix" />
    <input id="suffix" />
    <div id="themePicker">
      <button type="button" data-theme-value="default"></button>
      <button type="button" data-theme-value="memphis"></button>
    </div>
    <button id="soundBtn"></button>
    <button id="copyBtn"></button>
    <div id="status" class="status hidden"></div>
    <div id="preview" class="preview hidden"></div>
    <p id="version"></p>
    <div id="versionSlot"></div>
  </div>
`;

const COPY_TEXT = "[Example](https://example.com/)";

const originalAnimate = Element.prototype.animate;

const originalMatchMedia = window.matchMedia;

let saveError: Error | null = null;

let storageSet: ReturnType<typeof vi.fn>;

let clipboardWrite: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetModules();
  saveError = null;

  document.body.innerHTML = MARKUP;
  document.documentElement.removeAttribute("data-theme");

  window.matchMedia = (() => ({
    matches: false,
  })) as unknown as typeof window.matchMedia;

  // jsdom 没有 Web Animations API，所有动画调用都换成空壳。
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];

  storageSet = vi.fn(async () => {
    if (saveError) throw saveError;
  });
  clipboardWrite = vi.fn(async () => {});

  vi.stubGlobal("chrome", {
    storage: {
      local: { get: vi.fn(async () => ({})), set: storageSet },
    },
    i18n: { getUILanguage: () => "zh-CN" },
    tabs: {
      query: vi.fn(async () => [
        { title: "Example", url: "https://example.com/" },
      ]),
    },
  });
  vi.stubGlobal("navigator", { clipboard: { writeText: clipboardWrite } });
});

afterEach(() => {
  Element.prototype.animate = originalAnimate;
  window.matchMedia = originalMatchMedia;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function startPopup(): Promise<void> {
  const { PopupApp } = await import("@/popup/ui/popupApp");
  await new PopupApp().init();
}

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

describe("复制与设置的主流程", () => {
  it("保存设置失败时仍然完成复制，并以警告提示", async () => {
    saveError = new Error("quota exceeded");

    await startPopup();
    el<HTMLButtonElement>("copyBtn").click();

    await vi.waitFor(() => {
      expect(el("preview").textContent).toBe(COPY_TEXT);
    });

    // 复制本身照常完成：剪贴板写入了，预览也显示了复制内容。
    expect(clipboardWrite).toHaveBeenCalledWith(COPY_TEXT);
    expect(storageSet).toHaveBeenCalledTimes(1);

    // 落盘失败只降级成警告，而不是「复制失败」。
    expect(el("status").textContent).toBe("保存设置失败：quota exceeded");
    expect(el("status").classList.contains("status-warning")).toBe(true);
    expect(
      el<HTMLButtonElement>("copyBtn").getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("复制期间与结束后焦点都留在复制按钮上", async () => {
    let releaseSave!: () => void;
    const pending = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    storageSet.mockImplementation(() => pending);

    await startPopup();

    const copyBtn = el<HTMLButtonElement>("copyBtn");
    expect(document.activeElement).toBe(copyBtn);

    copyBtn.click();

    // 忙碌标记落下，但焦点没有被原生 disabled 甩到 body。
    expect(copyBtn.getAttribute("aria-disabled")).toBe("true");
    expect(copyBtn.disabled).toBe(false);
    expect(document.activeElement).toBe(copyBtn);

    releaseSave();
    await vi.waitFor(() => {
      expect(el("preview").textContent).toBe(COPY_TEXT);
    });

    expect(copyBtn.getAttribute("aria-disabled")).toBeNull();
    expect(document.activeElement).toBe(copyBtn);
  });

  it("从菜单选语言后焦点回到语言按钮", async () => {
    await startPopup();

    const localeBtn = el<HTMLButtonElement>("localeBtn");
    localeBtn.click();

    const radio = document.querySelector<HTMLInputElement>(
      'input[name="locale"][value="en"]',
    );
    expect(radio).not.toBeNull();
    radio!.focus();
    radio!.checked = true;
    radio!.dispatchEvent(new Event("change", { bubbles: true }));

    // setLocale 会重建菜单项，焦点必须被交还，而不是掉到 body。
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(localeBtn);
    });

    expect(document.documentElement.lang).toBe("en");
    expect(localeBtn.getAttribute("aria-expanded")).toBe("false");
  });

  it("快速双击主题只预演反馈，不切换也不保存", async () => {
    // 落主题有 250ms 判定窗口，用假定时器精确推进。
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await startPopup();

      const chip = document.querySelector<HTMLButtonElement>(
        '[data-theme-value="memphis"]',
      );
      expect(chip).not.toBeNull();

      // 真实双击：两次 click 加一次 dblclick。
      chip!.click();
      chip!.click();
      chip!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

      await vi.advanceTimersByTimeAsync(300);

      expect(document.documentElement.dataset.theme).toBe("default");
      expect(storageSet).not.toHaveBeenCalled();

      // 单击：判定窗口结束后才应用并落盘。
      chip!.click();
      await vi.advanceTimersByTimeAsync(300);

      expect(document.documentElement.dataset.theme).toBe("memphis");
      expect(storageSet).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("关窗前把防抖中的输入和待应用主题一起落盘", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await startPopup();

      const prefix = el<HTMLInputElement>("prefix");
      prefix.value = "> ";
      prefix.dispatchEvent(new Event("input", { bubbles: true }));

      document
        .querySelector<HTMLButtonElement>('[data-theme-value="memphis"]')
        ?.click();

      // 防抖与主题判定窗口都还没到，此时不该写存储。
      expect(storageSet).not.toHaveBeenCalled();

      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(0);

      // 待应用主题先落地，前缀与主题在同一次写入里。
      expect(document.documentElement.dataset.theme).toBe("memphis");
      expect(storageSet).toHaveBeenCalledTimes(1);
      expect(storageSet.mock.calls[0][0]).toMatchObject({
        prefix: "> ",
        theme: "memphis",
      });

      // 两个计时器都已取消，不会再补写第二次。
      await vi.advanceTimersByTimeAsync(500);
      expect(storageSet).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("保存成功时状态仍是绿色成功文案", async () => {
    await startPopup();
    el<HTMLButtonElement>("copyBtn").click();

    await vi.waitFor(() => {
      expect(el("preview").textContent).toBe(COPY_TEXT);
    });

    expect(storageSet).toHaveBeenCalledTimes(1);
    expect(el("status").textContent).toBe("已复制到剪贴板 ✓");
    expect(el("status").classList.contains("status-success")).toBe(true);
  });
});
