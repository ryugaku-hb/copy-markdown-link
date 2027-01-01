import { composeCopyText } from "@/domain/copyText";
import { localizeError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { isLocale, t } from "@/domain/i18n";
import { isEnterHandledByControl } from "@/domain/keyboard";
import { isTheme } from "@/domain/theme";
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
 * 阻止鼠标按下时把焦点从当前控件移走。
 *
 * 主题块与几枚开关都是用按钮模拟的控件，点完还要继续用键盘操作时，
 * 默认的聚焦行为会把焦点丢给被点元素或 body。
 *
 * @param el 需要保留焦点的容器或控件。
 */
function keepFocusOnMouseDown(el: HTMLElement): void {
  el.addEventListener("mousedown", (event) => {
    // 只挡主键，别牵连右键菜单与中键新标签页。
    if (event.button !== 0) return;
    event.preventDefault();
  });
}

/**
 * 弹窗的启动与交互编排。
 *
 * 负责把存储、表单、反馈与动效串起来：启动时回填状态并绑定事件，
 * 之后每次复制/设置变更都按「读状态 → 执行 → 反馈」的顺序推进。
 * 具体渲染与副作用分别交给 settingsForm、feedback、motion 等模块。
 */
export class PopupApp {
  /** 语言菜单是否展开；Esc、点击外部与选择语言都依赖它做分支。 */
  private menuOpen = false;

  /** 复制进行中标记，防止连点造成重复写剪贴板与存储。 */
  private busy = false;

  /** 输入防抖计时器；`undefined` 表示没有待落盘的改动。 */
  private saveTimer: number | undefined;

  /** 设置写入队列：同一时刻只跑一次落盘，避免并发写乱序覆盖新值。 */
  private saveQueue: Promise<void> = Promise.resolve();

  /**
   * 初始化：回填设置、绑定事件、播放入场动画并放置焦点。
   *
   * 早期失败（如存储不可读）时不清空界面，而是在状态行提示并展示原因。
   */
  async init(): Promise<void> {
    // 先填版本号：即使随后读存储失败也能显示。
    elements.version.textContent = `v${APP_VERSION}`;

    try {
      const settings = await storage.getSettings();

      settingsForm.renderFormatOptions();
      applyLocale(settings.locale);
      // 回填表单、重绘语言菜单，并把 locale 写进 settingsForm。
      settingsForm.applySettings(settings);
      // 让音效层立刻静音：存储里关着时，第一次复制就不该出声。
      setSoundEnabled(settings.sound);

      this.bindEvents();

      // 等文案与表单就位再放动画，避免先中文后英文的二次跳动。
      playIntro();

      // 焦点落在主按钮；preventScroll 防止刚入场的内容被挪动。
      elements.copyBtn.focus({ preventScroll: true });

      // 弹窗首次 focus() 常被丢掉；窗口真正获得焦点时补一次，且只在焦点仍在 body 时补。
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
      // 初始化早期失败时 settingsForm 尚无设置，getLocale() 会退回默认语言。
      const locale = settingsForm.getLocale();
      feedback.showStatus(t(locale, "statusInitFailed"), "warning");
      feedback.showPreview(localizeError(error, locale));
    }
  }

  /** 绑定全部事件：复制、语言菜单、设置项、主题、快捷键与关窗补存。 */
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

    // 选中即收起；随后 change 事件触发语言切换。
    elements.localeMenu.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("label")) this.toggleLocaleMenu(false);
    });

    elements.localeMenu.addEventListener("change", (event) => {
      void this.handleLocaleMenuChange(event);
    });

    // change 只在值真正变化时触发，适合落盘；input 会每敲一个字写一次存储。
    for (const control of [
      elements.formatSelect,
      elements.prefixInput,
      elements.suffixInput,
    ]) {
      control.addEventListener("change", () => {
        this.cancelSettingSave();
        void this.handleSettingChange();
      });
    }

    // change 有洞：输完直接关弹窗时不触发 blur/change，再用 input + 400ms 防抖兜底。
    for (const input of [elements.prefixInput, elements.suffixInput]) {
      input.addEventListener("input", () => {
        this.scheduleSettingSave();
      });
    }

    // 弹窗关闭没有可靠的卸载回调：两个事件都挂上，把防抖中的改动尽力落盘。
    const flush = () => this.flushPendingSettings();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });

    elements.soundBtn.addEventListener("click", () => {
      this.handleSoundToggle();
    });

    // 只影响下一次复制，不改动已复制的内容。
    elements.readableBtn.addEventListener("click", () => {
      this.handleReadableToggle();
    });

    elements.themePicker.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest<HTMLButtonElement>("[data-theme-value]");
      const theme = chip?.dataset.themeValue;

      if (!isTheme(theme)) return;

      // Alt/Option + 单击只预演反馈，不切主题、不写设置，也不给单击加延迟。
      if (event.altKey) {
        playThemePreview(theme, elements.copyBtn);
        return;
      }

      // 点当前主题直接忽略，免得白写一次存储。
      if (theme === settingsForm.getTheme()) return;

      settingsForm.setTheme(theme);
      void this.handleSettingChange();
    });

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

    // Esc 逐层退出；Enter 在输入框里也能直接复制。
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // 菜单开着先收菜单并回落焦点，否则关闭弹窗。
        if (this.menuOpen) {
          // 不阻止默认行为的话，Chrome 会在收起菜单的同一拍把整个动作弹窗关掉。
          event.preventDefault();
          this.toggleLocaleMenu(false);
          elements.localeBtn.focus();
          return;
        }
        window.close();
        return;
      }

      // 按钮上由原生 Enter→click 处理，这里兜底其余位置。
      if (event.key === "Enter") {
        // 输入法正在组词时，回车是「上屏」，不该顺手复制一次。
        if (event.isComposing) return;
        // 语言菜单展开时回车归菜单，避免误复制。
        if (this.menuOpen) return;
        // 会消费回车的控件（select/textarea/button）让给原生行为。
        if (this.consumesEnter(event.target)) return;
        event.preventDefault();
        void this.handleCopy();
      }
    });
  }

  /**
   * 判断回车是否应交给焦点控件自己处理。
   *
   * @param target 键盘事件的原始目标。
   * @returns `true` 表示不要把它当作复制快捷键。
   */
  private consumesEnter(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;

    return isEnterHandledByControl(
      target.tagName,
      elements.localeMenu.contains(target),
    );
  }

  /**
   * 展开或收起语言菜单。
   *
   * @param open 目标状态，缺省为切换；状态未变化时直接返回，避免重放动画。
   */
  private toggleLocaleMenu(open: boolean = !this.menuOpen): void {
    // 状态没变就返回，否则点击外部/按 Esc 会反复重放收起动画。
    if (open === this.menuOpen) return;

    this.menuOpen = open;
    elements.localeBtn.setAttribute("aria-expanded", String(open));

    if (open) {
      // 先撤下 display:none，元素才有尺寸可供动画与聚焦。
      elements.localeMenu.classList.remove("hidden");
      playMenuOpen(elements.localeMenu);
      // 展开后焦点交给当前选中的语言：键盘用户可直接用方向键切换，Esc 再收起。
      elements.localeMenu
        .querySelector<HTMLInputElement>('input[name="locale"]:checked')
        ?.focus({ preventScroll: true });
      return;
    }

    playMenuClose(elements.localeMenu, () => {
      // 收起动画期间可能又被打开，收尾前再确认一次状态。
      if (!this.menuOpen) elements.localeMenu.classList.add("hidden");
    });
  }

  /**
   * 处理语言菜单里选中的语言。
   *
   * @param event 菜单容器上的 `change` 事件。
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
   * 切换界面语言：重绘文案、写入存储，并把焦点还给语言按钮。
   *
   * 菜单项在切换过程中被重建，正在聚焦的 radio 会消失、焦点掉到 body，
   * 所以归还焦点放在 finally 里，保存失败时同样生效。
   *
   * @param locale 目标语言。
   */
  private async handleLocaleChange(locale: Locale): Promise<void> {
    try {
      settingsForm.setLocale(locale);

      applyLocale(locale);
      // 文案硬替换，补一段淡入避免闪跳。
      playLocaleSwap();
      feedback.hideStatus();
      feedback.hidePreview();

      const saveError = await this.enqueueSettingsSave();
      if (saveError !== undefined) {
        feedback.showStatus(
          localizeError(saveError, settingsForm.getLocale()),
          "warning",
        );
      }
    } catch (error: unknown) {
      feedback.showStatus(
        localizeError(error, settingsForm.getLocale()),
        "warning",
      );
    } finally {
      // setLocale 会重建菜单项，焦点此刻已掉到 body；交还给触发菜单的按钮。
      elements.localeBtn.focus({ preventScroll: true });
    }
  }

  /**
   * 延迟落盘，合并连续输入。
   *
   * @param delay 防抖毫秒数，默认 400ms。
   */
  private scheduleSettingSave(delay = 400): void {
    this.cancelSettingSave();
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = undefined;
      void this.handleSettingChange();
    }, delay);
  }

  /** 取消尚未触发的防抖落盘。 */
  private cancelSettingSave(): void {
    if (this.saveTimer === undefined) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
  }

  /**
   * 弹窗关闭时浏览器不保证跑完异步任务：把还在防抖窗口里的输入
   * 补上并立即发起一次保存，尽最大努力落盘。
   */
  private flushPendingSettings(): void {
    if (this.saveTimer === undefined) return;

    this.cancelSettingSave();
    void this.handleSettingChange();
  }

  /**
   * 把一次「按当前表单值保存」排进写队列，完成后提示失败。
   *
   * 保存失败只警告，不打断当前操作。
   */
  private async handleSettingChange(): Promise<void> {
    const error = await this.enqueueSettingsSave();
    if (error !== undefined) {
      feedback.showStatus(
        localizeError(error, settingsForm.getLocale()),
        "warning",
      );
    }
  }

  /**
   * 把当前表单状态排进串行写队列。
   *
   * 真正执行时才读取表单，所以排队期间的新改动也会进入落盘快照；队列保证
   * 同一时刻只有一次写入，避免并发写乱序完成导致旧快照覆盖新值。
   *
   * @returns 本次写入失败时的原始错误；成功为 `undefined`。
   */
  private enqueueSettingsSave(): Promise<unknown> {
    const task = this.saveQueue.then(() => this.persistCurrentSettings());
    // 一次失败不能卡住后续写入：persistCurrentSettings 已把异常转成返回值。
    this.saveQueue = task.then(() => undefined);
    return task;
  }

  /**
   * 写入一份当前设置。
   *
   * 错误作为返回值而不是抛出：调用方（设置变更 / 语言切换 / 复制兜底）
   * 对失败的展示时机不同，队列本身也不应被单次失败阻断。
   *
   * @returns 原始错误；成功为 `undefined`。
   */
  private async persistCurrentSettings(): Promise<unknown> {
    try {
      await storage.saveSettings(settingsForm.readSettings());
      return undefined;
    } catch (error: unknown) {
      return error;
    }
  }

  /** 切换音效开关；打开时立刻播放一声当前主题音作为确认。 */
  private handleSoundToggle(): void {
    const next = !settingsForm.getSound();

    settingsForm.setSound(next);
    setSoundEnabled(next);
    if (next) playThemeSound(settingsForm.getTheme());

    void this.handleSettingChange();
  }

  /** 切换可读链接开关，只影响下一次复制。 */
  private handleReadableToggle(): void {
    settingsForm.setReadable(!settingsForm.getReadable());
    void this.handleSettingChange();
  }

  /**
   * 复制主流程：读取设置与页面信息、组装文本、写剪贴板并反馈。
   *
   * 落盘是副作用而非前置条件：保存失败只降级为警告，复制照常完成。
   * 全程用 `busy` 防连点，并用 `aria-disabled` 保持按钮可聚焦。
   */
  private async handleCopy(): Promise<void> {
    // 防连点：重复触发会双写存储与剪贴板。
    if (this.busy) return;
    this.busy = true;
    // 用 aria-disabled 而不是原生 disabled：原生禁用会把焦点甩到 body。
    elements.copyBtn.setAttribute("aria-disabled", "true");

    // 有结果后收起版本号，动画交给 CSS 过渡。
    elements.versionSlot.classList.add("is-collapsed");

    try {
      const settings = settingsForm.readSettings();

      // 兜底保存：改动可能还没触发 change，走同一队列避免并发写乱序。
      // 落盘只是副作用，失败不能连累复制，先记下警告，复制成功后再提示。
      let saveWarning: string | undefined;
      const saveError = await this.enqueueSettingsSave();
      if (saveError !== undefined) {
        saveWarning = localizeError(saveError, settings.locale);
      }

      const page = await getCurrentPageInfo();
      const finalText = composeCopyText(settings, page);

      await copyText(finalText);

      if (saveWarning) {
        // 复制已经完成，用警告替代成功文案；预览与动效仍然表示复制成功。
        feedback.showStatus(saveWarning, "warning");
      } else {
        feedback.showStatus(t(settings.locale, "statusCopied"), "success");
      }
      feedback.showPreview(finalText);
      playCopySuccess(elements.copyBtn);
    } catch (error: unknown) {
      // 失败时可能没有 settings，语言统一从 settingsForm 取。
      const locale = settingsForm.getLocale();
      feedback.showStatus(t(locale, "statusCopyFailed"), "error");
      feedback.showPreview(localizeError(error, locale));
      playCopyFailure();
    } finally {
      // 无论成败都解锁，失败后可以直接重试；焦点全程留在按钮上。
      this.busy = false;
      elements.copyBtn.removeAttribute("aria-disabled");
    }
  }
}
