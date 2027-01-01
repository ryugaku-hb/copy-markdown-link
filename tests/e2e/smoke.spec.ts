import type { BrowserContext, CDPSession } from "@playwright/test";
import { chromium, expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Playwright 以 CommonJS 方式转译 TS 用例，这里用 __dirname 定位项目根目录。
const PROJECT_ROOT = resolve(__dirname, "../..");

const DIST_DIR = join(PROJECT_ROOT, "dist");

const PACKAGE_VERSION = (
  JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf-8")) as {
    version: string;
  }
).version;

const PAGE_TITLE = "测试页面：标题";

interface TargetInfo {
  targetId: string;
  type: string;
  url: string;
}

interface ProtocolMessage {
  id?: number;
  method?: string;
  params?: {
    exceptionDetails?: { text?: string; exception?: { description?: string } };
  };
  result?: unknown;
  error?: { message?: string };
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * 构造一份只给测试用的扩展副本。
 *
 * 默认在副本的 manifest 里临时补上 `tabs` 权限：`chrome.action.openPopup()` 不是
 * 用户手势，不会授予 `activeTab`，弹窗读不到活动标签页的 URL，正常复制用例会走不通；
 * 正式产物的权限白名单由 `tests/manifest.test.ts` 单独守住，这里不碰它。
 * 受保护页面用例需要一份没有 `tabs` 的副本来重现「拿不到 URL」，传 `withTabs: false`。
 */
function createExtensionFixture(options: { withTabs?: boolean } = {}): {
  dir: string;
  id: string;
} {
  const dir = realpathSync(
    mkdtempSync(join(realpathSync(tmpdir()), "cml-ext-")),
  );

  cpSync(DIST_DIR, dir, { recursive: true });

  if (options.withTabs !== false) {
    const manifestPath = join(dir, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8")) as {
      permissions: string[];
    };
    manifest.permissions = [...new Set([...manifest.permissions, "tabs"])];
    writeFileSync(
      manifestPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf-8",
    );
  }

  return { dir, id: extensionIdForPath(dir) };
}

/**
 * 按 Chromium 的规则从未打包扩展的目录推算扩展 id。
 *
 * 扩展没有 background service worker，没法从 worker URL 里拿到 id；
 * Chromium 取目录绝对路径 SHA-256 的前 16 字节（32 个十六进制位），再把 0-f 映射到 a-p。
 */
function extensionIdForPath(path: string): string {
  const hex = createHash("sha256")
    .update(path, "utf-8")
    .digest("hex")
    .slice(0, 32);

  return [...hex]
    .map((char) => String.fromCharCode(97 + Number.parseInt(char, 16)))
    .join("");
}

async function waitUntil<T>(
  probe: () => Promise<T | undefined | false>,
  message: string,
  timeout = 5_000,
): Promise<T> {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(`等待超时：${message}`);
}

async function listPopupTargets(
  browserCdp: CDPSession,
  popupUrl: string,
): Promise<TargetInfo[]> {
  const { targetInfos } = await browserCdp.send("Target.getTargets");

  return targetInfos.filter(
    (target) => target.type === "page" && target.url === popupUrl,
  );
}

/**
 * 通过原始 CDP 会话驱动动作弹窗。
 *
 * Playwright 不会把 action popup 暴露成 Page，只能从 browser 级 CDP 里找到目标并附着，
 * 再用 `Runtime.evaluate` 检查真实 DOM / 计算样式 / 活动焦点。
 */
class PopupTarget {
  private nextId = 0;

  private readonly pending = new Map<number, PendingCall>();

  readonly exceptions: string[] = [];

  constructor(
    private readonly browserCdp: CDPSession,
    private readonly sessionId: string,
  ) {
    browserCdp.on("Target.receivedMessageFromTarget", (event) => {
      if (event.sessionId !== sessionId) return;

      const message = JSON.parse(event.message) as ProtocolMessage;

      if (message.id !== undefined) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);

        if (message.error) {
          pending.reject(
            new Error(message.error.message ?? JSON.stringify(message.error)),
          );
        } else {
          pending.resolve(message.result);
        }
        return;
      }

      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params?.exceptionDetails;
        this.exceptions.push(
          details?.exception?.description ?? details?.text ?? "未知页面异常",
        );
      }
    });
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = ++this.nextId;

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });

      void this.browserCdp
        .send("Target.sendMessageToTarget", {
          sessionId: this.sessionId,
          message: JSON.stringify({ id, method, params }),
        })
        .catch((error: unknown) => {
          this.pending.delete(id);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
  }

  /** 在弹窗里求值，返回可序列化结果；页面异常直接抛出。 */
  async evaluate<T>(expression: string): Promise<T> {
    const response = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as {
      result?: { value?: unknown };
      exceptionDetails?: {
        text?: string;
        exception?: { description?: string };
      };
    };

    if (response.exceptionDetails) {
      throw new Error(
        response.exceptionDetails.exception?.description ??
          response.exceptionDetails.text ??
          "弹窗求值失败",
      );
    }

    return response.result?.value as T;
  }

  async detach(): Promise<void> {
    await this.browserCdp.send("Target.detachFromTarget", {
      sessionId: this.sessionId,
    });
  }
}

interface AXNode {
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: Array<{ name?: string; value?: { value?: unknown } }>;
}

/**
 * 在实时无障碍树里找 `role=status` 节点。
 *
 * 状态行若用 `display:none` 隐藏，节点不会出现在这里，后续写入的文案也就不会被读屏播报。
 */
/** 在弹窗焦点上派发一次真实键盘按键。 */
async function pressKey(
  popup: PopupTarget,
  key: string,
  code: string,
  keyCode: number,
): Promise<void> {
  const params = {
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
  };

  await popup.send("Input.dispatchKeyEvent", { type: "keyDown", ...params });
  await popup.send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
}

async function findStatusNode(popup: PopupTarget): Promise<AXNode | undefined> {
  const { nodes } = (await popup.send("Accessibility.getFullAXTree")) as {
    nodes?: AXNode[];
  };

  return nodes?.find(
    (node) => node.ignored !== true && node.role?.value === "status",
  );
}

test("真实 Chromium 中加载扩展，弹窗布局、焦点、换肤与复制均正常", async () => {
  const extension = createExtensionFixture();
  const userDataDir = realpathSync(
    mkdtempSync(join(realpathSync(tmpdir()), "cml-user-")),
  );

  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(
      `<!doctype html><title>${PAGE_TITLE}</title><h1>冒烟测试页面</h1>`,
    );
  });

  let context: BrowserContext | undefined;
  let browserCdp: CDPSession | undefined;
  let popup: PopupTarget | undefined;

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("无法获取本地测试服务器端口");
    }

    const origin = `http://127.0.0.1:${address.port}`;
    // 路径里放百分号编码的中文与空格，顺带验证可读链接在真实复制链路上的表现。
    const testUrl = `${origin}/%E6%B5%8B%E8%AF%95?q=a%20b&x=1`;

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      locale: "zh-CN",
      args: [
        "--lang=zh-CN",
        `--disable-extensions-except=${extension.dir}`,
        `--load-extension=${extension.dir}`,
      ],
    });

    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });

    const testPage = context.pages()[0] ?? (await context.newPage());
    await testPage.goto(testUrl);

    // 借助一个后台扩展页调用 chrome.action.openPopup()，打开真正的动作弹窗。
    const helper = await context.newPage();
    const popupUrl = `chrome-extension://${extension.id}/popup/popup.html`;
    await helper.goto(popupUrl);
    await expect(helper.locator("#version")).toHaveText(`v${PACKAGE_VERSION}`);

    await testPage.bringToFront();

    const browser = context.browser();
    if (!browser) throw new Error("无法获取持久化上下文的浏览器实例");

    const cdp = await browser.newBrowserCDPSession();
    browserCdp = cdp;
    const existingTargetIds = new Set(
      (await listPopupTargets(cdp, popupUrl)).map((target) => target.targetId),
    );

    const windowId = await helper.evaluate(
      async () => (await chrome.windows.getCurrent()).id,
    );
    if (windowId === undefined) throw new Error("无法获取浏览器窗口 id");

    await helper.evaluate(async (id) => {
      await chrome.action.openPopup({ windowId: id });
    }, windowId);

    const popupTarget = await waitUntil(async () => {
      const targets = await listPopupTargets(cdp, popupUrl);
      return targets.find((target) => !existingTargetIds.has(target.targetId));
    }, "动作弹窗出现");

    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId: popupTarget.targetId,
      flatten: false,
    });
    const actionPopup = new PopupTarget(cdp, sessionId);
    popup = actionPopup;
    await actionPopup.send("Runtime.enable");

    // 等启动流程写完版本号、入场动画播完，再验证静态呈现。
    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("version")?.textContent ?? ""',
        ),
      )
      .toBe(`v${PACKAGE_VERSION}`);

    await expect
      .poll(() =>
        actionPopup.evaluate<boolean>(
          'document.getAnimations().every((animation) => animation.playState !== "running")',
        ),
      )
      .toBe(true);

    expect(
      await actionPopup.evaluate<string>(
        'document.querySelector(".app-title")?.textContent ?? ""',
      ),
    ).toBe("复制 Markdown 链接");

    expect(
      await actionPopup.evaluate<string[]>(
        'Array.from(document.querySelectorAll("#format option"), (option) => option.value)',
      ),
    ).toEqual(["markdown", "markdownTitle", "emptyText", "plain", "html"]);

    // 真实 Chrome 里的启动焦点：按钮必须真的拿到焦点，而不是只看属性。
    expect(
      await actionPopup.evaluate<string>('document.activeElement?.id ?? ""'),
    ).toBe("copyBtn");

    interface LayoutSnapshot {
      viewportWidth: number;
      scrollWidth: number;
      bodyWidth: number;
      card: { left: number; right: number; width: number; height: number };
      copy: { width: number; height: number };
      background: string;
      pageColor: string;
    }

    const layout = await actionPopup.evaluate<LayoutSnapshot>(`(() => {
      const card = document.querySelector(".card").getBoundingClientRect();
      const copy = document.getElementById("copyBtn").getBoundingClientRect();
      const bodyStyle = getComputedStyle(document.body);
      return {
        viewportWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        bodyWidth: Number.parseFloat(bodyStyle.width),
        card: {
          left: card.left,
          right: card.right,
          width: card.width,
          height: card.height,
        },
        copy: { width: copy.width, height: copy.height },
        background: bodyStyle.backgroundColor,
        pageColor: getComputedStyle(document.documentElement)
          .getPropertyValue("--color-page")
          .trim(),
      };
    })()`);

    // 固定 344px 宽是 CSS 变量的约定，弹出窗口据此确定尺寸；同时不能出现横向滚动。
    expect(layout.bodyWidth).toBe(344);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.card.left).toBeGreaterThanOrEqual(0);
    expect(layout.card.right).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.card.width).toBeGreaterThan(300);
    expect(layout.card.height).toBeGreaterThan(300);
    expect(layout.copy.width).toBeGreaterThan(0);
    expect(layout.copy.height).toBeGreaterThan(0);
    expect(layout.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(layout.pageColor).not.toBe("");

    const expectedText = `[${PAGE_TITLE}](${origin}/测试?q=a%20b&x=1)`;

    // 复制前空状态行也必须留在无障碍树里：读屏只播报已存在实时区域里的文本变化。
    const statusBeforeCopy = await findStatusNode(actionPopup);
    expect(statusBeforeCopy).toBeDefined();
    expect(statusBeforeCopy?.name?.value ?? "").toBe("");
    expect(
      statusBeforeCopy?.properties?.find((property) => property.name === "live")
        ?.value?.value,
    ).toBe("polite");

    await actionPopup.evaluate('document.getElementById("copyBtn").click()');

    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("status")?.textContent ?? ""',
        ),
      )
      .toBe("已复制到剪贴板 ✓");

    expect(
      await actionPopup.evaluate<string>(
        'document.getElementById("preview")?.textContent ?? ""',
      ),
    ).toBe(expectedText);
    expect(await testPage.evaluate(() => navigator.clipboard.readText())).toBe(
      expectedText,
    );
    expect(
      await actionPopup.evaluate<boolean>(
        'document.getElementById("versionSlot")?.classList.contains("is-collapsed") ?? false',
      ),
    ).toBe(true);

    // 语言菜单：展开后焦点落在当前选中的语言选项上。
    const readActive = () =>
      actionPopup.evaluate<{ tag: string; value: string; id: string }>(
        `(() => {
          const active = document.activeElement;
          return {
            tag: active?.tagName ?? "",
            value: active?.value ?? "",
            id: active?.id ?? "",
          };
        })()`,
      );

    await actionPopup.evaluate('document.getElementById("localeBtn").click()');
    expect(await readActive()).toEqual({
      tag: "INPUT",
      value: "zh-CN",
      id: "",
    });

    // 菜单里五种语言的全称都不能被截断。
    expect(
      await actionPopup.evaluate<string[]>(`(() => {
        const truncated = [];
        for (const item of document.querySelectorAll(".locale-item")) {
          if (item.scrollWidth > item.clientWidth + 1) {
            truncated.push(item.textContent ?? "");
          }
        }
        return truncated;
      })()`),
    ).toEqual([]);

    interface LocaleMetrics {
      lang: string;
      viewportWidth: number;
      scrollWidth: number;
      bodyWidth: number;
      cardHeight: number;
      cardOverflow: boolean;
      truncated: string[];
    }

    async function readLocaleMetrics(): Promise<LocaleMetrics> {
      return actionPopup.evaluate<LocaleMetrics>(`(() => {
        const truncated = [];
        const selectors = [
          ".app-title",
          ".subtitle",
          ".field-label",
          ".theme-chip",
          "#localeBtn",
          ".toggle",
        ];
        for (const selector of selectors) {
          for (const element of document.querySelectorAll(selector)) {
            if (element.scrollWidth > element.clientWidth + 1) {
              truncated.push(
                selector + ": " + (element.textContent ?? "").trim(),
              );
            }
          }
        }
        const card = document.querySelector(".card");
        return {
          lang: document.documentElement.lang,
          viewportWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          bodyWidth: Number.parseFloat(getComputedStyle(document.body).width),
          cardHeight: card.getBoundingClientRect().height,
          cardOverflow: card.scrollHeight > card.clientHeight + 1,
          truncated,
        };
      })()`);
    }

    function expectLocaleLayout(metrics: LocaleMetrics, lang: string): void {
      expect(metrics.lang).toBe(lang);
      expect(metrics.bodyWidth).toBe(344);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);
      expect(metrics.cardHeight).toBeLessThanOrEqual(576);
      expect(metrics.cardOverflow).toBe(false);
      expect(metrics.truncated).toEqual([]);
    }

    // 菜单展开时按 Esc 只收起菜单并归还焦点：preventDefault 让浏览器不会连带关掉弹窗。
    await pressKey(actionPopup, "Escape", "Escape", 27);
    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("localeBtn")?.getAttribute("aria-expanded") ?? ""',
        ),
      )
      .toBe("false");
    expect(
      await actionPopup.evaluate<string>('document.activeElement?.id ?? ""'),
    ).toBe("localeBtn");
    await expect
      .poll(() =>
        actionPopup.evaluate<boolean>(
          'document.getElementById("localeMenu")?.classList.contains("hidden") ?? false',
        ),
      )
      .toBe(true);

    // 再次展开后，方向键沿用原生 radio 行为：从简体中文向下切到繁體中文。
    await actionPopup.evaluate('document.getElementById("localeBtn").click()');
    expect((await readActive()).value).toBe("zh-CN");
    await pressKey(actionPopup, "ArrowDown", "ArrowDown", 40);
    await expect
      .poll(() => actionPopup.evaluate<string>("document.documentElement.lang"))
      .toBe("zh-TW");
    await expect
      .poll(() =>
        actionPopup.evaluate<string>('document.activeElement?.id ?? ""'),
      )
      .toBe("localeBtn");
    await expect
      .poll(() =>
        actionPopup.evaluate<boolean>(
          'document.getElementById("localeMenu")?.classList.contains("hidden") ?? false',
        ),
      )
      .toBe(true);
    expectLocaleLayout(await readLocaleMetrics(), "zh-TW");

    // 其余语言逐个切换，最后回到简体中文，检查每种语言的排版都不溢出、不截断。
    let currentLocale = "zh-TW";
    for (const locale of ["en", "ja", "ko", "zh-CN"]) {
      await actionPopup.evaluate(
        'document.getElementById("localeBtn").click()',
      );
      expect((await readActive()).value).toBe(currentLocale);
      await actionPopup.evaluate(
        `document.querySelector('input[name="locale"][value="${locale}"]').click()`,
      );
      await expect
        .poll(() =>
          actionPopup.evaluate<string>("document.documentElement.lang"),
        )
        .toBe(locale);
      await expect
        .poll(() =>
          actionPopup.evaluate<string>('document.activeElement?.id ?? ""'),
        )
        .toBe("localeBtn");
      await expect
        .poll(() =>
          actionPopup.evaluate<boolean>(
            'document.getElementById("localeMenu")?.classList.contains("hidden") ?? false',
          ),
        )
        .toBe(true);
      expectLocaleLayout(await readLocaleMetrics(), locale);
      currentLocale = locale;
    }

    // 六款主题：DOM 属性、计算样式、激活态与落盘都要同步变化。
    const themeIds = [
      "pixel",
      "receipt",
      "memphis",
      "bauhaus",
      "manual",
      "default",
    ] as const;
    const pageColors = new Set<string>([layout.pageColor]);
    let previousBackground = layout.background;

    for (const theme of themeIds) {
      await actionPopup.evaluate(
        `document.querySelector('[data-theme-value="${theme}"]').click()`,
      );
      await expect
        .poll(() =>
          actionPopup.evaluate<string>(
            'document.documentElement.dataset.theme ?? ""',
          ),
        )
        .toBe(theme);
      await expect
        .poll(() =>
          helper.evaluate(async () => {
            const stored = await chrome.storage.local.get("theme");
            return String(stored.theme ?? "");
          }),
        )
        .toBe(theme);

      const themed = await actionPopup.evaluate<{
        background: string;
        pageColor: string;
        active: boolean;
        overflow: boolean;
      }>(`(() => {
        const chip = document.querySelector('[data-theme-value="${theme}"]');
        return {
          background: getComputedStyle(document.body).backgroundColor,
          pageColor: getComputedStyle(document.documentElement)
            .getPropertyValue("--color-page")
            .trim(),
          active: chip?.classList.contains("is-active") ?? false,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      })()`);

      expect(themed.active).toBe(true);
      expect(themed.pageColor).not.toBe("");
      expect(themed.background).not.toBe(previousBackground);
      expect(themed.overflow).toBe(false);
      previousBackground = themed.background;
      pageColors.add(themed.pageColor);

      // 标签主题：选框的警示黄底由 ::before 刷出来，复制反馈是黑色像素对勾 + 几何爆破。
      if (theme === "manual") {
        interface ChipBefore {
          background: string;
          transform: string;
        }

        const chipBefore = () =>
          actionPopup.evaluate<ChipBefore>(`(() => {
            const chip = document.querySelector('[data-theme-value="manual"]');
            if (!chip) return { background: "", transform: "" };
            const style = getComputedStyle(chip, "::before");
            return {
              background: style.backgroundColor,
              transform: style.transform,
            };
          })()`);

        await expect
          .poll(async () => (await chipBefore()).transform, {
            intervals: [50],
            timeout: 3000,
          })
          .toBe("matrix(1, 0, 0, 1, 0, 0)");
        expect((await chipBefore()).background).toBe("rgb(247, 198, 0)");

        await actionPopup.evaluate(
          `document.querySelector('[data-theme-value="manual"]').dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }))`,
        );

        interface ManualFx {
          plate: string;
          blocks: number;
          blockColor: string;
          blockWidth: string;
          regs: number;
          bits: number;
          bitColors: string[];
        }

        let fx: ManualFx | null = null;
        await expect
          .poll(
            async () => {
              fx = await actionPopup.evaluate<ManualFx | null>(`(() => {
                const plate = document.querySelector(".fx-plate");
                if (!plate) return null;
                const blocks = document.querySelectorAll(".fx-check-block");
                const first = blocks[0];
                return {
                  plate: getComputedStyle(plate).backgroundColor,
                  blocks: blocks.length,
                  blockColor: first ? getComputedStyle(first).backgroundColor : "",
                  blockWidth: first ? getComputedStyle(first).width : "",
                  regs: document.querySelectorAll(".fx-reg").length,
                  bits: document.querySelectorAll(".fx-bit").length,
                  bitColors: [...document.querySelectorAll(".fx-bit svg [fill]")]
                    .map((el) => el.getAttribute("fill") ?? "")
                    .filter((fill) => fill !== "" && fill !== "none"),
                };
              })()`);
              return fx;
            },
            { intervals: [50], timeout: 3000 },
          )
          .not.toBeNull();

        // 黄板在按钮内铺满整块，12 块 9px 黑方块拼成对勾，四角套准标记 + 8 个黑黄白几何块。
        expect(fx!.plate).toBe("rgb(247, 198, 0)");
        expect(fx!.blocks).toBe(12);
        expect(fx!.blockColor).toBe("rgb(17, 17, 17)");
        expect(fx!.blockWidth).toBe("9px");
        expect(fx!.regs).toBe(4);
        expect(fx!.bits).toBe(8);
        expect(new Set(fx!.bitColors)).toEqual(
          new Set(["#f7c600", "#111111", "#ffffff"]),
        );

        // 等黄板、对勾与几何块全部按时清理完，避免残留在按钮上影响后续断言。
        await expect
          .poll(
            () =>
              actionPopup.evaluate<boolean>(
                'Boolean(document.querySelector(".fx-stage, .fx-layer"))',
              ),
            { intervals: [100], timeout: 3000 },
          )
          .toBe(false);
      }
    }

    // 六款主题的页面底色互不相同，统一用 --color-page 驱动。
    expect(pageColors.size).toBe(themeIds.length);

    // 真实键盘路径：焦点在单行输入框时按 Enter 直接复制，前缀原样拼在最外层。
    const prefix = "★ ";
    await actionPopup.evaluate(`(() => {
      const input = document.getElementById("prefix");
      input.value = ${JSON.stringify(prefix)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    })()`);
    expect(
      await actionPopup.evaluate<string>('document.activeElement?.id ?? ""'),
    ).toBe("prefix");

    await pressKey(actionPopup, "Enter", "Enter", 13);

    const expectedWithPrefix = `${prefix}${expectedText}`;
    await expect
      .poll(() => testPage.evaluate(() => navigator.clipboard.readText()))
      .toBe(expectedWithPrefix);
    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("preview")?.textContent ?? ""',
        ),
      )
      .toBe(expectedWithPrefix);
    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("status")?.textContent ?? ""',
        ),
      )
      .toBe("已复制到剪贴板 ✓");

    expect(actionPopup.exceptions).toEqual([]);

    // 菜单收起时按 Esc 关闭弹窗：真实动作弹窗会从目标列表消失。
    await actionPopup.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
    await expect
      .poll(async () =>
        (await listPopupTargets(cdp, popupUrl)).some(
          (target) => target.targetId === popupTarget.targetId,
        ),
      )
      .toBe(false);
    popup = undefined;
  } finally {
    if (popup) {
      await popup.detach().catch(() => undefined);
    }
    if (browserCdp) {
      await browserCdp.detach().catch(() => undefined);
    }
    if (context) {
      await context.close().catch(() => undefined);
    }
    if (server.listening) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
    rmSync(extension.dir, { recursive: true, force: true });
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test("受保护页面上复制失败时给出错误提示", async () => {
  // 正式扩展没有 tabs 权限；在受保护页面（chrome://）上 activeTab 也不会授予，
  // 弹窗读不到活动标签页的 URL，正好复现这条失败路径。
  const extension = createExtensionFixture({ withTabs: false });
  const userDataDir = realpathSync(
    mkdtempSync(join(realpathSync(tmpdir()), "cml-protected-")),
  );

  let context: BrowserContext | undefined;
  let browserCdp: CDPSession | undefined;
  let popup: PopupTarget | undefined;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      locale: "zh-CN",
      args: [
        "--lang=zh-CN",
        `--disable-extensions-except=${extension.dir}`,
        `--load-extension=${extension.dir}`,
      ],
    });

    const protectedPage = await context.newPage();
    await protectedPage.goto("chrome://version", {
      waitUntil: "domcontentloaded",
    });
    await protectedPage.bringToFront();

    const helper = await context.newPage();
    const popupUrl = `chrome-extension://${extension.id}/popup/popup.html`;
    await helper.goto(popupUrl);
    await expect(helper.locator("#version")).toHaveText(`v${PACKAGE_VERSION}`);

    await protectedPage.bringToFront();

    const browser = context.browser();
    if (!browser) throw new Error("无法获取持久化上下文的浏览器实例");

    const cdp = await browser.newBrowserCDPSession();
    browserCdp = cdp;
    const existingTargetIds = new Set(
      (await listPopupTargets(cdp, popupUrl)).map((target) => target.targetId),
    );

    const windowId = await helper.evaluate(
      async () => (await chrome.windows.getCurrent()).id,
    );
    if (windowId === undefined) throw new Error("无法获取浏览器窗口 id");

    await helper.evaluate(async (id) => {
      await chrome.action.openPopup({ windowId: id });
    }, windowId);

    const popupTarget = await waitUntil(async () => {
      const targets = await listPopupTargets(cdp, popupUrl);
      return targets.find((target) => !existingTargetIds.has(target.targetId));
    }, "受保护页面的动作弹窗出现");

    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId: popupTarget.targetId,
      flatten: false,
    });
    const actionPopup = new PopupTarget(cdp, sessionId);
    popup = actionPopup;
    await actionPopup.send("Runtime.enable");

    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("version")?.textContent ?? ""',
        ),
      )
      .toBe(`v${PACKAGE_VERSION}`);

    await actionPopup.evaluate('document.getElementById("copyBtn").click()');

    await expect
      .poll(() =>
        actionPopup.evaluate<string>(
          'document.getElementById("status")?.textContent ?? ""',
        ),
      )
      .toBe("复制失败，请重试！");
    expect(
      await actionPopup.evaluate<string>(
        'document.getElementById("status")?.className ?? ""',
      ),
    ).toContain("status-error");
    expect(
      await actionPopup.evaluate<string>(
        'document.getElementById("preview")?.textContent ?? ""',
      ),
    ).toBe("无法读取当前标签页，可能是受保护的页面");
    expect(
      await actionPopup.evaluate<string>(
        'document.getElementById("copyBtn")?.getAttribute("aria-disabled") ?? ""',
      ),
    ).toBe("");
    expect(actionPopup.exceptions).toEqual([]);
  } finally {
    if (popup) {
      await popup.detach().catch(() => undefined);
    }
    if (browserCdp) {
      await browserCdp.detach().catch(() => undefined);
    }
    if (context) {
      await context.close().catch(() => undefined);
    }
    rmSync(extension.dir, { recursive: true, force: true });
    rmSync(userDataDir, { recursive: true, force: true });
  }
});
