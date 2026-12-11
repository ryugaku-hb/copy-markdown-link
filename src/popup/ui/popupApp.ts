/**
 * Popup 应用编排层。
 *
 * 把表单、存储、当前页面与剪贴板等能力组装起来，
 * 只负责流程控制、语言菜单交互与错误提示，具体细节交给各下层模块。
 */

import { localizeError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { isLocale, t } from "@/domain/i18n";
import { linkFormats } from "@/domain/linkFormat";
import { isTheme } from "@/domain/theme";
import { toReadableUrl } from "@/domain/urlReadable";
import { APP_VERSION } from "@/domain/version";
import { copyText } from "@/services/clipboard";
import { getCurrentPageInfo } from "@/services/currentPage";
import { storage } from "@/services/storage";
import { elements } from "./elements";
import { feedback } from "./feedback";
import { applyLocale } from "./localize";
import {
  playCopyFailure,
  playCopySuccess,
  playIntro,
  playLocaleSwap,
  playMenuClose,
  playMenuOpen,
  playThemePreview,
} from "./motion";
import { settingsForm } from "./settingsForm";
import { playThemeSound, setSoundEnabled } from "./sound";

/**
 * 让「鼠标按下」不抢走焦点。
 *
 * @remarks
 * 弹窗打开时焦点被放在「复制链接」上，回车就能复制——这是整个界面的主操作。
 * 但主题按钮、两枚开关都是 `<button>`，浏览器默认会在鼠标按下的一瞬间把焦点
 * 移过去。焦点一走，回车就不再是复制，而是「再按一次这个按钮」：切完主题想
 * 按回车复制，结果又把同一个主题选了一遍，只能先用鼠标点一下复制按钮把焦点
 * 抢回来，体验上就像键盘失灵。
 *
 * 在 `mousedown` 里调用 `preventDefault()` 即可让焦点原地不动：按下、点击、
 * 悬停样式都照常，只有「转移焦点」这一步被拦下。键盘操作不经过 `mousedown`，
 * 所以用 Tab 走到主题按钮再按回车，依旧能选中主题。
 *
 * @param el - 需要套用的元素；给它的事件是冒泡监听，容器上的子按钮也算。
 * @returns 无返回值。
 * @example
 * // 主题选择器里有六个按钮，绑在容器上一次就够
 * keepFocusOnMouseDown(elements.themePicker);
 */
function keepFocusOnMouseDown(el: HTMLElement): void {
  el.addEventListener("mousedown", (event) => {
    // 只挡主键：右键菜单和中键的新标签页行为不该被牵连。
    if (event.button !== 0) return;
    event.preventDefault();
  });
}

/**
 * Popup 应用。
 *
 * 负责启动页面、绑定事件，并编排复制流程、语言菜单与语言切换流程。
 */
export class PopupApp {
  /**
   * 语言状态不在这里保存。
   *
   * @remarks
   * 界面语言是「设置」的一部分，唯一真相源在 `settingsForm`，
   * 需要时调用 `settingsForm.getLocale()`。曾经这里也存过一份 `locale` 字段，
   * 结果两份状态要靠 `setLocale()` 与赋值手工同步，属于迟早会漏的结构。
   */

  /** 语言弹出菜单是否处于打开状态。 */
  private menuOpen = false;

  /** 复制流程是否正在进行，用于挡住连点造成的并发写入。 */
  private busy = false;

  /** 输入框防抖保存的定时器；`undefined` 表示当前没有待写入的改动。 */
  private saveTimer: number | undefined;

  /**
   * 启动应用。
   *
   * 顺序：填版本号 → 读取设置 → 渲染语言菜单与格式选项 → 应用界面语言 → 回填表单 → 绑定事件。
   * 初始化过程中的错误会以状态提示和预览的形式反馈，不会向外抛出。
   *
   * @returns 初始化完成后 resolve，无返回值。
   * @example
   * const popupApp = new PopupApp();
   * await popupApp.init();
   */
  async init(): Promise<void> {
    // 版本号与语言、设置都无关，先填上：即使随后读存储失败也能正常显示。
    elements.version.textContent = `v${APP_VERSION}`;

    try {
      const settings = await storage.getSettings();

      settingsForm.renderFormatOptions();
      applyLocale(settings.locale);
      // applySettings 内部会回填表单并重绘语言菜单，菜单只需要渲染这一次。
      // 它同时把 locale 写进 settingsForm，之后全应用都从那里读。
      settingsForm.applySettings(settings);
      // 表单只负责按钮外观，真正让音效层静音的是这一句：开关在存储里关着，
      // 第一次复制就不该出声（而不是等用户再点一次开关才生效）。
      setSoundEnabled(settings.sound);

      this.bindEvents();

      // 初始化全部完成后再放动画：文案、菜单、表单都已就位，
      // 入场时不会出现“先显示中文又切成英文”的二次跳动。
      playIntro();

      // 焦点默认落在复制按钮上：弹窗唯一的主动作就是它，键盘用户开窗即可按 Enter。
      // preventScroll 避免浏览器为了“把按钮滚进视野”挪动刚入场的内容。
      elements.copyBtn.focus({ preventScroll: true });

      // 扩展弹窗拿到窗口焦点的时间不固定，第一次 focus() 有时会被丢掉，焦点停在 body。
      // 等窗口真正拿到焦点再补一次，并且只在焦点还停在 body 时动手，不打断用户操作。
      window.addEventListener(
        "focus",
        () => {
          if (document.activeElement === document.body) {
            elements.copyBtn.focus({ preventScroll: true });
          }
        },
        { once: true },
      );
    } catch (error: unknown) {
      // 初始化早期就失败时 settingsForm 还没写入设置，getLocale() 会退回默认语言，
      // 因此这里总能拿到一个可用的 locale。
      const locale = settingsForm.getLocale();
      feedback.showStatus(t(locale, "statusInitFailed"), "warning");
      feedback.showPreview(localizeError(error, locale));
    }
  }

  /**
   * 绑定页面上的全部交互事件。
   *
   * 包括复制按钮、语言按钮与菜单，以及点击外部收菜单、Esc 逐层退出、回车复制。
   *
   * @returns 无返回值。
   */
  private bindEvents(): void {
    elements.copyBtn.addEventListener("click", () => {
      void this.handleCopy();
    });

    // 鼠标点这几处时，别把焦点从「复制链接」上带走。
    keepFocusOnMouseDown(elements.themePicker);
    keepFocusOnMouseDown(elements.soundBtn);
    keepFocusOnMouseDown(elements.readableBtn);

    elements.localeBtn.addEventListener("click", () => {
      this.toggleLocaleMenu();
    });

    // 选中任意一项后立刻收起菜单（单选框的 change 事件随后触发语言切换）。
    elements.localeMenu.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("label")) this.toggleLocaleMenu(false);
    });

    elements.localeMenu.addEventListener("change", (event) => {
      void this.handleLocaleMenuChange(event);
    });

    // 格式、前缀、后缀改动后立即保存：`change` 对下拉框是选中另一项、对输入框是失焦或回车，
    // 值没变都不会触发，因此不像 `input` 那样每敲一个字写一次存储。
    for (const control of [
      elements.formatSelect,
      elements.prefixInput,
      elements.suffixInput,
    ]) {
      control.addEventListener("change", () => {
        // change 已经把最新值存了，排队中的那次防抖保存就是多余的。
        this.cancelSettingSave();
        void this.handleSettingChange();
      });
    }

    // 但只靠 `change` 有一个洞：打完字直接去点网页，扩展弹窗一关，文档就销毁了，
    // `blur` 和 `change` 都不会发生，最后这几次输入直接丢失，下次打开还是旧值。
    // 所以输入框额外监听 `input`，用 400ms 防抖保存——手停下来就落盘一次，
    // 既不必等失焦，也不会每敲一个字写一次存储。
    for (const input of [elements.prefixInput, elements.suffixInput]) {
      input.addEventListener("input", () => {
        this.scheduleSettingSave();
      });
    }

    // 双击主题按钮：把那一款的“回礼”演一遍，不复制、不写剪贴板。
    // 双击必然先触发两次 click，第一次已经把主题切过去、第二次因为“已是当前主题”被忽略，
    // 因此这里只负责演，不再碰设置。
    elements.themePicker.addEventListener("dblclick", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest<HTMLButtonElement>("[data-theme-value]");
      const theme = chip?.dataset.themeValue;

      if (!isTheme(theme)) return;

      playThemePreview(theme, elements.copyBtn);
    });

    // 音效开关：点一下切换并立即保存，与主题同一策略。
    elements.soundBtn.addEventListener("click", () => {
      this.handleSoundToggle();
    });

    // 可读链接开关：同样点一下即生效、即保存。它不影响任何已复制的内容，
    // 只决定下一次复制时要不要还原链接里的文字。
    elements.readableBtn.addEventListener("click", () => {
      this.handleReadableToggle();
    });

    // 主题三选一：点击即应用并保存，与语言、格式走同一条「即时生效」策略。
    elements.themePicker.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest<HTMLButtonElement>("[data-theme-value]");
      const theme = chip?.dataset.themeValue;

      // 点到的不是主题按钮、或者点的就是当前主题，都直接忽略，免得白写一次存储。
      if (!isTheme(theme) || theme === settingsForm.getTheme()) return;

      settingsForm.setTheme(theme);
      void this.handleSettingChange();
    });

    // 点击菜单与按钮之外的区域时收起菜单。
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        elements.localeBtn.contains(target) ||
        elements.localeMenu.contains(target)
      ) {
        return;
      }
      this.toggleLocaleMenu(false);
    });

    // 键盘操作：Esc 逐层退出，Enter 在输入框里也能直接复制。
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // 菜单开着时先收菜单（并落回语言按钮，保持焦点不丢）；
        // 菜单已经收起，就把整个弹窗关掉——符合浮层逐层退出的通用习惯。
        if (this.menuOpen) {
          this.toggleLocaleMenu(false);
          elements.localeBtn.focus();
          return;
        }
        window.close();
        return;
      }

      // 回车复制：焦点在按钮上时走浏览器原生（Enter 转成 click），其余位置由这里兜底，
      // 因此焦点没落在按钮上（刚打开、点过空白处）也能一按就复制。
      if (event.key === "Enter") {
        // 输入法正在组词时，回车是「上屏」，不该顺手复制一次。
        if (event.isComposing) return;
        // 语言菜单展开时回车交给菜单，避免「想选语言却复制了一次」。
        if (this.menuOpen) return;
        // 自己会消费回车的控件让给原生行为：展开下拉框、菜单里选语言、按钮自身激活。
        if (this.consumesEnter(event.target)) return;
        event.preventDefault();
        void this.handleCopy();
      }
    });
  }

  /**
   * 判断控件是否自己会消费回车。
   *
   * @remarks
   * 下拉框按回车是展开选项、菜单里的单选框是选项切换、按钮是原生激活，
   * 这些都要留给浏览器，全局的回车复制只在「按了也没别的作用」的位置生效。
   *
   * @param target - 键盘事件的目标元素。
   * @returns 该让出回车时返回 `true`。
   * @example
   * this.consumesEnter(document.getElementById("format")); // => true
   */
  private consumesEnter(target: EventTarget | null): boolean {
    if (target instanceof HTMLSelectElement) return true;
    if (target instanceof HTMLTextAreaElement) return true;
    if (target instanceof HTMLButtonElement) return true;
    return target instanceof Element && elements.localeMenu.contains(target);
  }

  /**
   * 打开或关闭语言弹出菜单。
   *
   * @param open - 目标状态；不传则在当前状态上取反。
   * @returns 无返回值。
   * @example
   * this.toggleLocaleMenu(true);  // 打开
   * this.toggleLocaleMenu(false); // 关闭
   */
  private toggleLocaleMenu(open: boolean = !this.menuOpen): void {
    // 状态没变就直接返回：点击外部、按 Esc 都会重复调用关闭，
    // 不加这个判断会让每次点击都重放一遍收起动画。
    if (open === this.menuOpen) return;

    this.menuOpen = open;
    elements.localeBtn.setAttribute("aria-expanded", String(open));

    if (open) {
      // 先摘掉 display:none，元素才有尺寸可供动画。
      elements.localeMenu.classList.remove("hidden");
      playMenuOpen(elements.localeMenu);
      return;
    }

    playMenuClose(elements.localeMenu, () => {
      // 收起动画 130ms 内用户可能又点开了菜单，
      // 这里再确认一次状态，避免把刚打开的菜单重新藏起来。
      if (!this.menuOpen) elements.localeMenu.classList.add("hidden");
    });
  }

  /**
   * 处理语言菜单中的选择变化。
   *
   * @param event - 菜单容器上冒泡的 `change` 事件。
   * @returns 语言切换与保存完成后 resolve，无返回值。
   * @example
   * // 由 #localeMenu 的 change 事件触发，无需手动调用。
   */
  private async handleLocaleMenuChange(event: Event): Promise<void> {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;

    const locale = target.value;
    if (!isLocale(locale)) return;

    this.toggleLocaleMenu(false);
    await this.handleLocaleChange(locale);
  }

  /**
   * 应用并保存新的界面语言。
   *
   * 立即刷新文案并隐藏旧的提示/预览，避免出现两种语言混排；
   * 语言属于即时生效的偏好，因此这里立即写入存储——
   * 格式与前后缀也走同一策略（见 handleSettingChange），三者不再有先后差异。
   *
   * @param locale - 新的界面语言。
   * @returns 保存完成后 resolve，无返回值。
   * @example
   * await this.handleLocaleChange("ko");
   */
  private async handleLocaleChange(locale: Locale): Promise<void> {
    try {
      settingsForm.setLocale(locale);

      applyLocale(locale);
      // 文案是硬替换的，补一段淡入，避免整页文字“闪一下”。
      playLocaleSwap();
      feedback.hideStatus();
      feedback.hidePreview();

      await storage.saveSettings(settingsForm.readSettings());
    } catch (error: unknown) {
      feedback.showStatus(
        localizeError(error, settingsForm.getLocale()),
        "warning",
      );
    }
  }

  /**
   * 安排一次延迟保存。
   *
   * @remarks
   * 只服务「边打字边存」：每敲一个字就重排一次定时器，等手停下来才真正写入。
   * 400ms 是打字停顿与「感觉已经存好了」之间的折中——比它短的连续输入只会
   * 覆盖同一个定时器，不会产生多余的存储写入。
   *
   * @param delay - 静默多久后写入，毫秒。
   * @returns 无返回值。
   * @example
   * // 由 #prefix / #suffix 的 input 事件触发
   * this.scheduleSettingSave();
   */
  private scheduleSettingSave(delay = 400): void {
    this.cancelSettingSave();
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = undefined;
      void this.handleSettingChange();
    }, delay);
  }

  /**
   * 取消排队中的那次保存。
   *
   * @remarks
   * `change` 已经把最新值写进存储时调用，避免 400ms 后再重复写一次；
   * 字段本身就是「有没有排队」的标记，`undefined` 时直接返回。
   *
   * @returns 无返回值。
   */
  private cancelSettingSave(): void {
    if (this.saveTimer === undefined) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
  }

  /**
   * 保存格式、前缀、后缀的改动。
   *
   * @remarks
   * 绑定的是 `change` 而不是 `input`：`input` 每敲一个字符触发一次，会把存储写爆；
   * `change` 对下拉框是选中另一项、对输入框是失焦或按回车，且值没变时不触发。
   * 这里静默保存——改设置不需要额外提示，用户本来就在看着控件。
   *
   * @returns 保存完成后 resolve，无返回值。
   * @example
   * // 由 #format / #prefix / #suffix 的 change 事件触发，无需手动调用。
   */
  private async handleSettingChange(): Promise<void> {
    try {
      await storage.saveSettings(settingsForm.readSettings());
    } catch (error: unknown) {
      // 保存失败不打断用户：给一条警告，界面继续可用，下次改动会再试一次。
      feedback.showStatus(
        localizeError(error, settingsForm.getLocale()),
        "warning",
      );
    }
  }

  /**
   * 切换音效开关。
   *
   * @remarks
   * 三件事按顺序做：改表单状态与图标 → 让音效层立即生效 → 存盘。
   *
   * 打开时顺手放一声当前主题的音效：用户刚打开的就是听觉反馈，
   * 让他当场听到“开了之后是什么样”，比任何说明文字都直接。
   * 关闭时反过来不出声——已经静音了，再响一下自相矛盾。
   *
   * @returns 无返回值。
   * @example
   * // 由 #soundBtn 的点击事件触发，无需手动调用。
   */
  private handleSoundToggle(): void {
    const next = !settingsForm.getSound();

    settingsForm.setSound(next);
    setSoundEnabled(next);
    if (next) playThemeSound(settingsForm.getTheme());

    void this.handleSettingChange();
  }

  /**
   * 切换「可读链接」开关。
   *
   * @remarks
   * 只改状态与按钮外观，然后存盘。不做即时演示——这个开关改的是复制出去的内容，
   * 而复制本身有明确的动作和反馈，切换开关时再演一遍反而会让人以为已经复制了。
   *
   * @returns 无返回值。
   * @example
   * // 由 #readableBtn 的点击事件触发，无需手动调用。
   */
  private handleReadableToggle(): void {
    settingsForm.setReadable(!settingsForm.getReadable());
    void this.handleSettingChange();
  }

  /**
   * 处理复制按钮点击。
   *
   * 流程：收起版本号 → 读取表单 → 兜底保存设置 → 读取当前页 → 生成链接文本 →
   * 写入剪贴板 → 展示成功提示与预览。
   * 任一步失败都会展示当前语言下的错误状态，并在预览区给出具体原因。
   *
   * @returns 复制流程结束后 resolve，无返回值。
   * @example
   * // 私有方法，仅由 init() 中绑定的按钮点击事件调用。
   */
  private async handleCopy(): Promise<void> {
    // 连点会让存储和剪贴板各写两次、光扫动画重放一遍，重复触发直接忽略。
    if (this.busy) return;
    this.busy = true;
    elements.copyBtn.disabled = true;

    // 点过一次复制后，底部已有状态与预览，版本号（连同分隔线）随之收起。
    // 收起交给 CSS 过渡：容器高度收拢 + 文字淡出上移，不是瞬间消失。
    elements.versionSlot.classList.add("is-collapsed");

    try {
      const settings = settingsForm.readSettings();

      // 兜底保存：格式、前后缀与语言在改动时已即时落盘，这里再写一次是防止
      // 「改完立刻点复制、change 还没触发」这类时序漏网；值相同，写入无副作用。
      await storage.saveSettings(settings);

      const page = await getCurrentPageInfo();
      // 开关开着时，把链接里的编码文字还原成可读形式：`/wiki/%E4%B8%AD%E6%96%87`
      // 变成 `/wiki/中文`。只动文字不动符号，所以签名参数不会受影响
      // （规则与理由见 domain/urlReadable.ts）。五个格式共用这一份 URL。
      const data = settings.readableUrl
        ? { ...page, url: toReadableUrl(page.url) }
        : page;
      const baseText = linkFormats[settings.linkFormat].generate(data);
      const finalText = `${settings.prefix}${baseText}${settings.suffix}`;

      await copyText(finalText);

      feedback.showStatus(t(settings.locale, "statusCopied"), "success");
      feedback.showPreview(finalText);
      playCopySuccess(elements.copyBtn);
    } catch (error: unknown) {
      // 上面任一步都可能抛错（包括 readSettings 的格式校验），此时没有 settings 可用，
      // 语言统一从 settingsForm 取。
      const locale = settingsForm.getLocale();
      feedback.showStatus(t(locale, "statusCopyFailed"), "error");
      feedback.showPreview(localizeError(error, locale));
      playCopyFailure();
    } finally {
      // 无论成功失败都解锁：失败后用户往往要立刻重试，卡住按钮会让人以为坏了。
      this.busy = false;
      elements.copyBtn.disabled = false;
    }
  }
}
