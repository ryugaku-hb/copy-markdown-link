import { composeCopyText } from "@/domain/copyText";
import { localizeError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { isLocale, t } from "@/domain/i18n";
import { isEnterHandledByControl } from "@/domain/keyboard";
import type { ThemeId } from "@/domain/theme";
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

function keepFocusOnMouseDown(el: HTMLElement): void {
  el.addEventListener("mousedown", (event) => {
    // 只挡主键，别牵连右键菜单与中键新标签页。
    if (event.button !== 0) return;
    event.preventDefault();
  });
}

// 双击的第一下也会触发 click，留一个判定窗口再落主题；窗口内收到 dblclick 就取消。
const THEME_COMMIT_DELAY = 250;

export class PopupApp {
  private menuOpen = false;

  private busy = false;

  private saveTimer: number | undefined;

  private themeTimer: number | undefined;

  private pendingTheme: ThemeId | undefined;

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

    // 双击只预演主题反馈，不复制、不写设置（双击的第一下 click 会被这里取消）。
    elements.themePicker.addEventListener("dblclick", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest<HTMLButtonElement>("[data-theme-value]");
      const theme = chip?.dataset.themeValue;

      if (!isTheme(theme)) return;

      this.cancelThemeApply();
      playThemePreview(theme, elements.copyBtn);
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

      // 点回当前主题：撤掉还没落地的切换，免得稍后又跳过去。
      if (theme === settingsForm.getTheme()) {
        this.cancelThemeApply();
        return;
      }

      this.scheduleThemeApply(theme);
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

  private consumesEnter(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;

    return isEnterHandledByControl(
      target.tagName,
      elements.localeMenu.contains(target),
    );
  }

  private toggleLocaleMenu(open: boolean = !this.menuOpen): void {
    // 状态没变就返回，否则点击外部/按 Esc 会反复重放收起动画。
    if (open === this.menuOpen) return;

    this.menuOpen = open;
    elements.localeBtn.setAttribute("aria-expanded", String(open));

    if (open) {
      // 先撤下 display:none，元素才有尺寸可供动画。
      elements.localeMenu.classList.remove("hidden");
      playMenuOpen(elements.localeMenu);
      return;
    }

    playMenuClose(elements.localeMenu, () => {
      // 收起动画期间可能又被打开，收尾前再确认一次状态。
      if (!this.menuOpen) elements.localeMenu.classList.add("hidden");
    });
  }

  private async handleLocaleMenuChange(event: Event): Promise<void> {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;

    const locale = target.value;
    if (!isLocale(locale)) return;

    this.toggleLocaleMenu(false);
    await this.handleLocaleChange(locale);
  }

  private async handleLocaleChange(locale: Locale): Promise<void> {
    try {
      settingsForm.setLocale(locale);

      applyLocale(locale);
      // 文案硬替换，补一段淡入避免闪跳。
      playLocaleSwap();
      feedback.hideStatus();
      feedback.hidePreview();

      await storage.saveSettings(settingsForm.readSettings());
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

  private scheduleSettingSave(delay = 400): void {
    this.cancelSettingSave();
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = undefined;
      void this.handleSettingChange();
    }, delay);
  }

  private cancelSettingSave(): void {
    if (this.saveTimer === undefined) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
  }

  private scheduleThemeApply(theme: ThemeId): void {
    this.cancelThemeApply();
    this.pendingTheme = theme;
    this.themeTimer = window.setTimeout(() => {
      this.themeTimer = undefined;
      if (this.applyPendingTheme() !== undefined) {
        void this.handleSettingChange();
      }
    }, THEME_COMMIT_DELAY);
  }

  /** 把待应用的主题落到界面，返回实际应用的主题（没有则 undefined）。 */
  private applyPendingTheme(): ThemeId | undefined {
    const theme = this.pendingTheme;
    if (theme === undefined) return undefined;

    this.pendingTheme = undefined;
    settingsForm.setTheme(theme);
    return theme;
  }

  private cancelThemeApply(): void {
    this.pendingTheme = undefined;
    if (this.themeTimer === undefined) return;
    window.clearTimeout(this.themeTimer);
    this.themeTimer = undefined;
  }

  /**
   * 弹窗关闭时浏览器不保证跑完异步任务：把还在防抖窗口里的输入与主题
   * 补上并立即发起一次保存，尽最大努力落盘。
   */
  private flushPendingSettings(): void {
    const hadPendingSave = this.saveTimer !== undefined;

    if (this.themeTimer !== undefined) {
      window.clearTimeout(this.themeTimer);
      this.themeTimer = undefined;
    }
    const appliedTheme = this.applyPendingTheme();
    this.cancelSettingSave();

    if (appliedTheme !== undefined || hadPendingSave) {
      void this.handleSettingChange();
    }
  }

  private async handleSettingChange(): Promise<void> {
    try {
      await storage.saveSettings(settingsForm.readSettings());
    } catch (error: unknown) {
      // 保存失败只警告，不打断当前操作。
      feedback.showStatus(
        localizeError(error, settingsForm.getLocale()),
        "warning",
      );
    }
  }

  private handleSoundToggle(): void {
    const next = !settingsForm.getSound();

    settingsForm.setSound(next);
    setSoundEnabled(next);
    if (next) playThemeSound(settingsForm.getTheme());

    void this.handleSettingChange();
  }

  private handleReadableToggle(): void {
    settingsForm.setReadable(!settingsForm.getReadable());
    void this.handleSettingChange();
  }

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

      // 兜底保存：改动可能还没触发 change。
      // 落盘只是副作用，失败不能连累复制，先记下警告，复制成功后再提示。
      let saveWarning: string | undefined;
      try {
        await storage.saveSettings(settings);
      } catch (error: unknown) {
        saveWarning = localizeError(error, settings.locale);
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
