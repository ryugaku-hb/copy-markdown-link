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
    <div id="status" class="status"></div>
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
  vi.restoreAllMocks();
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

  it("展开语言菜单后焦点落在当前选项，Esc 只收起菜单并归还焦点", async () => {
    await startPopup();

    const localeBtn = el<HTMLButtonElement>("localeBtn");
    localeBtn.click();

    expect(localeBtn.getAttribute("aria-expanded")).toBe("true");
    const active = document.activeElement as HTMLInputElement;
    expect(active.tagName).toBe("INPUT");
    expect(active.value).toBe("zh-CN");
    expect(active.checked).toBe(true);

    // 早期用例留下的旧监听器会在 Esc 时调用 window.close()：jsdom 会因此终止后续分发。
    // 桩掉它，让当前实例的菜单收起逻辑有机会执行。
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    // dispatchEvent 返回 false 说明 keydown 被 preventDefault，浏览器不会顺势关闭弹窗。
    expect(active.dispatchEvent(escape)).toBe(false);

    expect(localeBtn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(localeBtn);
  });

  it("单击主题立即应用并落盘", async () => {
    await startPopup();

    const chip = document.querySelector<HTMLButtonElement>(
      '[data-theme-value="memphis"]',
    );
    expect(chip).not.toBeNull();

    chip!.click();

    // 没有判定窗口：同一拍就挂上主题。
    expect(document.documentElement.dataset.theme).toBe("memphis");
    await vi.waitFor(() => {
      expect(storageSet).toHaveBeenCalledTimes(1);
    });
    expect(storageSet.mock.calls[0][0]).toMatchObject({ theme: "memphis" });
  });

  it("Alt/Option + 单击只预演反馈，不切换也不保存", async () => {
    await startPopup();

    const chip = document.querySelector<HTMLButtonElement>(
      '[data-theme-value="memphis"]',
    );
    expect(chip).not.toBeNull();

    chip!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, altKey: true }),
    );

    expect(document.documentElement.dataset.theme).toBe("default");
    expect(storageSet).not.toHaveBeenCalled();
  });

  it("关窗前把防抖中的输入落盘", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await startPopup();

      const prefix = el<HTMLInputElement>("prefix");
      prefix.value = "> ";
      prefix.dispatchEvent(new Event("input", { bubbles: true }));

      // 防抖还没到，此时不该写存储。
      expect(storageSet).not.toHaveBeenCalled();

      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(0);

      expect(storageSet).toHaveBeenCalledTimes(1);
      expect(storageSet.mock.calls[0][0]).toMatchObject({ prefix: "> " });

      // 计时器已取消，不会再补写第二次。
      await vi.advanceTimersByTimeAsync(500);
      expect(storageSet).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("并发设置变更按顺序串行落盘，最后一次写入最新状态", async () => {
    await startPopup();

    const calls: Array<Record<string, unknown>> = [];
    let releaseFirst!: () => void;
    const firstPending = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    storageSet.mockImplementation((settings: unknown) => {
      calls.push(settings as Record<string, unknown>);
      return calls.length === 1 ? firstPending : Promise.resolve();
    });

    document
      .querySelector<HTMLButtonElement>('[data-theme-value="memphis"]')!
      .click();
    await vi.waitFor(() => {
      expect(storageSet).toHaveBeenCalledTimes(1);
    });
    expect(calls[0]).toMatchObject({ theme: "memphis" });

    // 第一次还没写完又切回默认主题：队列应挡住第二次写入。
    document
      .querySelector<HTMLButtonElement>('[data-theme-value="default"]')!
      .click();
    await Promise.resolve();
    expect(storageSet).toHaveBeenCalledTimes(1);

    releaseFirst();
    await vi.waitFor(() => {
      expect(storageSet).toHaveBeenCalledTimes(2);
    });
    expect(calls[1]).toMatchObject({ theme: "default" });
  });

  it("前一次保存失败不会卡住后续写入", async () => {
    await startPopup();

    const calls: Array<Record<string, unknown>> = [];
    storageSet
      .mockImplementationOnce(async (settings: unknown) => {
        calls.push(settings as Record<string, unknown>);
        throw new Error("quota exceeded");
      })
      .mockImplementation(async (settings: unknown) => {
        calls.push(settings as Record<string, unknown>);
      });

    document
      .querySelector<HTMLButtonElement>('[data-theme-value="memphis"]')!
      .click();
    await vi.waitFor(() => {
      expect(el("status").textContent).toBe("保存设置失败：quota exceeded");
    });

    document
      .querySelector<HTMLButtonElement>('[data-theme-value="default"]')!
      .click();
    await vi.waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    expect(calls[1]).toMatchObject({ theme: "default" });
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
