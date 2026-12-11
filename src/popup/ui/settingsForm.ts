/**
 * 设置表单层。
 *
 * 负责把设置渲染到表单、把表单内容读回为强类型对象；
 * 只操作 DOM，不直接访问 chrome API，因此易于替换和测试。
 */

import { AppError } from "@/domain/errors";
import type { Locale } from "@/domain/i18n";
import { DEFAULT_LOCALE, LOCALE_NAMES } from "@/domain/i18n";
import { isLinkFormat, linkFormats } from "@/domain/linkFormat";
import type { Settings } from "@/domain/settings";
import type { ThemeId } from "@/domain/theme";
import { DEFAULT_THEME } from "@/domain/theme";
import { elements } from "./elements";

/**
 * 当前选中的界面语言——全应用唯一的语言状态。
 *
 * @remarks
 * 语言由右上角弹出菜单维护，没有原生 `<select>` 可以作为唯一数据源，
 * 因此在这里保存一份状态，供 `readSettings()` 与 `getLocale()` 读取。
 *
 * 其他模块（如 `PopupApp`）一律通过 `settingsForm.getLocale()` 取值，
 * 不再各自保留副本——两份状态靠手工同步，迟早会漂。
 */
let currentLocale: Locale = DEFAULT_LOCALE;

/**
 * 当前主题——全应用唯一的主题状态。
 *
 * @remarks
 * 与语言同理：主题按钮没有原生表单控件可以当数据源，
 * 因此在这里存一份供 `readSettings()` 读取，DOM 上的 `data-theme` 由 `setTheme()` 同步。
 * 真正决定配色的仍是 `styles/theme.css`，这里只负责“换哪个”和“按钮选中态”。
 */
let currentTheme: ThemeId = DEFAULT_THEME;

/**
 * 当前音效开关——全应用唯一的“要不要出声”状态。
 *
 * @remarks
 * 与语言、主题同理，需要一个地方存值供 `readSettings()` 读取。
 * 真正让音效层静音的是 `sound.ts` 里的 `setSoundEnabled()`，
 * 这里负责的是“状态”和“按钮外观”，两者由 `PopupApp` 连起来。
 */
let currentSound = true;

/**
 * 当前「可读链接」开关——全应用唯一的“要不要还原链接里的文字”状态。
 *
 * @remarks
 * 与音效同理，需要一个地方存值供 `readSettings()` 读取。
 * 真正执行还原的是 `domain/urlReadable.ts` 的 `toReadableUrl()`，
 * 这里只负责“开关是开是关”和按钮外观。
 */
let currentReadable = true;

/**
 * 重建语言菜单项，并把当前语言标记为选中。
 *
 * 每个选项都是原生单选框（`input[type=radio]`），
 * 因此方向键切换、屏幕阅读器朗读等行为都由浏览器负责。
 * 圆点本身由 CSS 隐藏（`opacity: 0`），选中态改用行尾的对勾表示，
 * 五个选项竖排时左侧不会多出一列小圆点；构建顺序因此是“单选框 → 语言名”，
 * 对勾作为伪元素挂在选中项的末尾。
 */
function renderLocaleMenuItems(): void {
  elements.localeMenu.innerHTML = "";

  Object.entries(LOCALE_NAMES).forEach(([code, name]) => {
    const active = code === currentLocale;

    const item = document.createElement("label");
    item.className = active ? "locale-item locale-item--active" : "locale-item";

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "locale";
    radio.value = code;
    radio.checked = active;
    radio.className = "locale-radio";

    const text = document.createElement("span");
    text.textContent = name;

    item.append(radio, text);
    elements.localeMenu.appendChild(item);
  });
}

/**
 * 设置表单控制器，统一管理语言菜单、格式下拉框与前后缀输入框。
 */
export const settingsForm = {
  /**
   * 读取当前主题。
   *
   * @returns 当前主题；尚未加载设置时为 `DEFAULT_THEME`。
   * @example
   * settingsForm.getTheme(); // => "pixel"
   */
  getTheme(): ThemeId {
    return currentTheme;
  },

  /**
   * 切换主题：写入 `<html data-theme>` 并刷新按钮选中态。
   *
   * 只改状态与 DOM，不接触存储；持久化由调用方负责。
   * 配色本身不在这里拼，全部落在 `styles/theme.css` 的变量覆盖里，
   * 因此新增主题不需要改这个函数。
   *
   * @param theme - 目标主题。
   * @returns 无返回值。
   * @example
   * settingsForm.setTheme("pixel");
   */
  setTheme(theme: ThemeId): void {
    currentTheme = theme;
    // 挂在 <html> 上而不是 .card 上：背景色、点阵纹理都要跟着换，范围是整个页面。
    document.documentElement.dataset.theme = theme;

    elements.themePicker
      .querySelectorAll<HTMLButtonElement>("[data-theme-value]")
      .forEach((chip) => {
        const active = chip.dataset.themeValue === theme;
        chip.classList.toggle("is-active", active);
        // aria-pressed 让读屏软件也能听出当前是哪一款。
        chip.setAttribute("aria-pressed", String(active));
      });
  },

  /**
   * 读取当前音效开关。
   *
   * @returns 音效是否开启。
   * @example
   * settingsForm.getSound(); // => true
   */
  getSound(): boolean {
    return currentSound;
  },

  /**
   * 设置音效开关并刷新按钮外观。
   *
   * 只改状态与 DOM，不接触存储；让音效层真正静音由调用方负责。
   *
   * @param enabled - 是否开启音效。
   * @returns 无返回值。
   * @example
   * settingsForm.setSound(false);
   */
  setSound(enabled: boolean): void {
    currentSound = enabled;
    // role="switch" 的可访问状态：读屏软件据此播报“开/关”，
    // 视觉上的两枚图标也由 CSS 根据这个属性切换。
    elements.soundBtn.setAttribute("aria-checked", String(enabled));
    elements.soundBtn.classList.toggle("is-off", !enabled);
  },

  /**
   * 读取当前「可读链接」开关。
   *
   * @returns 是否把链接里的编码文字还原成可读形式。
   * @example
   * settingsForm.getReadable(); // => true
   */
  getReadable(): boolean {
    return currentReadable;
  },

  /**
   * 设置「可读链接」开关并刷新按钮外观。
   *
   * 只改状态与 DOM，不接触存储；真正影响复制内容的是 `PopupApp` 在复制时
   * 读这一位值来决定要不要调用 `toReadableUrl()`。
   *
   * @param enabled - 是否还原链接里的文字。
   * @returns 无返回值。
   * @example
   * settingsForm.setReadable(false);
   */
  setReadable(enabled: boolean): void {
    currentReadable = enabled;
    elements.readableBtn.setAttribute("aria-checked", String(enabled));
    elements.readableBtn.classList.toggle("is-off", !enabled);
  },

  /**
   * 读取当前界面语言。
   *
   * @remarks
   * 语言状态保存在本模块（见 `currentLocale` 的说明），而不在 `PopupApp` 里。
   * 需要语言的模块都从这里取值，避免同一份状态存在两处、靠手工同步。
   *
   * @returns 当前界面语言；尚未加载设置时为 `DEFAULT_LOCALE`。
   * @example
   * applyLocale(settingsForm.getLocale());
   */
  getLocale(): Locale {
    return currentLocale;
  },

  /**
   * 更新当前语言并刷新菜单的选中态。
   *
   * 只改内部状态和菜单样式，不接触存储；持久化由调用方负责。
   *
   * @param locale - 新的界面语言。
   * @returns 无返回值。
   * @example
   * settingsForm.setLocale("ja");
   */
  setLocale(locale: Locale): void {
    currentLocale = locale;
    renderLocaleMenuItems();
  },

  /**
   * 用格式注册表渲染“链接格式”下拉框。
   *
   * 先清空现有选项再按 `linkFormats` 重建，新增格式时界面会自动同步。
   *
   * @returns 无返回值。
   * @example
   * settingsForm.renderFormatOptions();
   */
  renderFormatOptions(): void {
    // 清空现有选项，防止重复初始化时出现重复条目。
    elements.formatSelect.innerHTML = "";

    Object.entries(linkFormats).forEach(([type, format]) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = format.label;
      elements.formatSelect.appendChild(option);
    });
  },

  /**
   * 把已加载的设置回填到表单。
   *
   * @param settings - 从存储读出的完整设置。
   * @returns 无返回值。
   * @example
   * settingsForm.applySettings(await storage.getSettings());
   */
  applySettings(settings: Settings): void {
    elements.prefixInput.value = settings.prefix;
    elements.suffixInput.value = settings.suffix;
    elements.formatSelect.value = settings.linkFormat;
    currentLocale = settings.locale;
    renderLocaleMenuItems();
    this.setTheme(settings.theme);
    this.setSound(settings.sound);
    this.setReadable(settings.readableUrl);
  },

  /**
   * 读取表单内容并校验链接格式。
   *
   * 返回值可直接用于生成链接和持久化，因此调用前无需再做额外校验。
   *
   * @returns 强类型的完整设置对象。
   * @throws {AppError} 下拉框的值不是合法格式时抛出。
   * @example
   * const settings = settingsForm.readSettings();
   * // => { prefix: "★ ", suffix: "", linkFormat: "markdown", locale: "ja" }
   */
  readSettings(): Settings {
    const format = elements.formatSelect.value;

    if (!isLinkFormat(format)) {
      // 文案模板在 i18n.ts，这里只把非法值作为 detail 带过去。
      throw new AppError("invalid_link_format", format);
    }

    return {
      prefix: elements.prefixInput.value,
      suffix: elements.suffixInput.value,
      linkFormat: format,
      locale: currentLocale,
      theme: currentTheme,
      sound: currentSound,
      readableUrl: currentReadable,
    };
  },
};
