/**
 * 国际化（i18n）领域模块。
 *
 * 集中维护五种界面语言的文案与语言元信息，
 * 纯数据 + 查表，不依赖 DOM、chrome API，可直接单测。
 */

/**
 * 支持的界面语言。
 *
 * - `zh-CN`：简体中文（默认）；
 * - `zh-TW`：繁体中文；
 * - `en`：英语；
 * - `ja`：日语；
 * - `ko`：韩语。
 */
export type Locale = "zh-CN" | "zh-TW" | "en" | "ja" | "ko";

/**
 * 默认界面语言，首次安装或存储值非法时使用。
 */
export const DEFAULT_LOCALE: Locale = "zh-CN";

/**
 * 语言选择器中的显示名。
 *
 * 一律使用该语言自身的写法，方便用户在自己的语言里找到对应选项。
 */
export const LOCALE_NAMES: Record<Locale, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
};

/**
 * 语言按钮上显示的短码。
 *
 * 标题行右侧的空间是固定的：全名（“繁體中文”“日本語”）会把标题挤窄，
 * 单字 / 两字符的短码在五种语言之间宽度几乎不变，切语言时按钮不会跳动。
 * 语言全名仍然保留在展开的菜单里，所以短码只负责“我现在是哪种语言”。
 *
 * @example
 * LOCALE_SHORT_NAMES["zh-CN"]; // => "中"
 */
export const LOCALE_SHORT_NAMES: Record<Locale, string> = {
  "zh-CN": "中",
  "zh-TW": "繁",
  en: "EN",
  ja: "日",
  ko: "한",
};

/**
 * 各界面语言在 Chrome `_locales` 目录里对应的目录名。
 *
 * 扩展元信息（`chrome://extensions` 与商店里的名称、描述）由 Chrome 原生的
 * `__MSG_...__` 机制渲染，目录名用下划线写法而非 BCP 47 连字符写法，
 * 这张表是两套语言标识之间的唯一映射，`_locales` 一致性测试也依赖它。
 *
 * @example
 * CHROME_LOCALES["zh-CN"]; // => "zh_CN"
 */
export const CHROME_LOCALES: Record<Locale, string> = {
  "zh-CN": "zh_CN",
  "zh-TW": "zh_TW",
  en: "en",
  ja: "ja",
  ko: "ko",
};

/**
 * 全部界面文案的键集合。
 *
 * 以简体中文为基准定义，`MESSAGES` 的类型为 `Record<Locale, Messages>`，
 * 因此任何语言缺键或写错键名都会在编译期报错。
 */
export interface Messages {
  /** 扩展名（标题栏与页面标题）。 */
  appName: string;
  /** 标题下方的一行说明。 */
  subtitle: string;
  /** 语言选择器的无障碍标签。 */
  languageLabel: string;
  /** “链接格式”标签。 */
  formatLabel: string;
  /** “前缀（可选）”标签。 */
  prefixLabel: string;
  /** 前缀输入框占位符。 */
  prefixPlaceholder: string;
  /** “后缀（可选）”标签。 */
  suffixLabel: string;
  /** 后缀输入框占位符。 */
  suffixPlaceholder: string;
  /** “主题”标签。 */
  themeLabel: string;
  /** 主题名：默认浅色。 */
  themeDefault: string;
  /** 主题名：像素风。 */
  themePixel: string;
  /** 主题名：小票风。 */
  themeReceipt: string;
  /** 主题名：孟菲斯。 */
  themeMemphis: string;
  /** 主题名：包豪斯。 */
  themeBauhaus: string;
  /** 主题名：手册风。 */
  themeManual: string;
  /** 音效开关的无障碍标签（读屏软件念作“复制音效，开关，开/关”）。 */
  soundLabel: string;
  /** 可读链接开关的无障碍标签（读屏软件念作“可读链接，开关，开/关”）。 */
  readableLabel: string;
  /** 可读链接开关的悬浮提示：说明会还原什么、又不会动什么。 */
  readableHint: string;
  /** 主题区的悬浮提示：告诉用户双击可以预览反馈。 */
  themePreviewHint: string;
  /** 复制按钮文案。 */
  copyButton: string;
  /** 复制成功的状态提示。 */
  statusCopied: string;
  /** 复制失败的状态提示。 */
  statusCopyFailed: string;
  /** 初始化失败的状态提示。 */
  statusInitFailed: string;
  /** 错误：受保护页面无法读取。 */
  errorProtectedPage: string;
  /** 错误：环境不支持 Clipboard API。 */
  errorClipboardUnsupported: string;
  /** 错误：写入剪贴板失败。 */
  errorClipboardWriteFailed: string;
  /** 错误：保存设置失败，`{detail}` 为原始错误信息。 */
  errorSaveSettingsFailed: string;
  /** 错误：链接格式非法，`{detail}` 为无效值。 */
  errorInvalidFormat: string;
}

/**
 * 各语言的完整文案表。
 *
 * 文案中的 `{name}` 会在 `t()` 调用时被同名参数替换。
 */
const MESSAGES: Record<Locale, Messages> = {
  "zh-CN": {
    appName: "复制 Markdown 链接",
    subtitle: "一键复制当前页面的 Markdown 链接",
    languageLabel: "界面语言",
    formatLabel: "链接格式",
    prefixLabel: "前缀（可选）",
    prefixPlaceholder: "例如：★ ",
    suffixLabel: "后缀（可选）",
    suffixPlaceholder: "例如： 🔗",
    themeLabel: "主题",
    themeDefault: "默认",
    themePixel: "像素",
    themeReceipt: "小票",
    themeMemphis: "孟菲斯",
    themeBauhaus: "包豪斯",
    themeManual: "手册",
    soundLabel: "复制音效",
    readableLabel: "可读链接",
    readableHint:
      "链接里的文字（中文、日文、韩文、表情）都会变成 %E4%B8%AD 这种样子。开着复制出原文，关掉保留编码；空格和 & 不变，链接照样能打开。",
    themePreviewHint: "双击任意主题，预览它的复制反馈",
    copyButton: "复制链接",
    statusCopied: "已复制到剪贴板 ✓",
    statusCopyFailed: "复制失败，请重试！",
    statusInitFailed: "初始化失败",
    errorProtectedPage: "无法读取当前标签页，可能是受保护的页面",
    errorClipboardUnsupported: "当前环境不支持 Clipboard API",
    errorClipboardWriteFailed: "写入剪贴板失败，请重试",
    errorSaveSettingsFailed: "保存设置失败：{detail}",
    errorInvalidFormat: "无效的链接格式：{detail}",
  },

  "zh-TW": {
    appName: "複製 Markdown 連結",
    subtitle: "一鍵複製目前頁面的 Markdown 連結",
    languageLabel: "介面語言",
    formatLabel: "連結格式",
    prefixLabel: "前綴（選填）",
    prefixPlaceholder: "例如：★ ",
    suffixLabel: "後綴（選填）",
    suffixPlaceholder: "例如： 🔗",
    themeLabel: "主題",
    themeDefault: "預設",
    themePixel: "像素",
    themeReceipt: "小票",
    themeMemphis: "孟菲斯",
    themeBauhaus: "包浩斯",
    themeManual: "手冊",
    soundLabel: "複製音效",
    readableLabel: "可讀連結",
    readableHint:
      "連結裡的文字（中文、日文、韓文、表情）都會變成 %E4%B8%AD 這種樣子。開著複製出原文，關掉保留編碼；空格和 & 不變，連結照樣能開啟。",
    themePreviewHint: "雙擊任一主題，預覽它的複製回饋",
    copyButton: "複製連結",
    statusCopied: "已複製到剪貼簿 ✓",
    statusCopyFailed: "複製失敗，請再試一次！",
    statusInitFailed: "初始化失敗",
    errorProtectedPage: "無法讀取目前分頁，可能是受保護的頁面",
    errorClipboardUnsupported: "目前環境不支援 Clipboard API",
    errorClipboardWriteFailed: "寫入剪貼簿失敗，請再試一次",
    errorSaveSettingsFailed: "儲存設定失敗：{detail}",
    errorInvalidFormat: "無效的連結格式：{detail}",
  },

  en: {
    appName: "Copy Markdown Link",
    subtitle: "Copy the current page as a Markdown link",
    languageLabel: "Interface language",
    formatLabel: "Link format",
    prefixLabel: "Prefix (optional)",
    prefixPlaceholder: "e.g. ★ ",
    suffixLabel: "Suffix (optional)",
    suffixPlaceholder: "e.g.  🔗",
    themeLabel: "Theme",
    themeDefault: "Light",
    themePixel: "Pixel",
    themeReceipt: "Receipt",
    themeMemphis: "Memphis",
    themeBauhaus: "Bauhaus",
    themeManual: "Manual",
    soundLabel: "Copy sound",
    readableLabel: "Readable links",
    readableHint:
      "Any non-ASCII text in a link — Chinese, Japanese, Korean, emoji — turns into codes like %E4%B8%AD. On: copy the original. Off: keep the codes. Spaces and & never change, so the link still opens.",
    themePreviewHint: "Double-click a theme to preview its copy feedback",
    copyButton: "Copy link",
    statusCopied: "Copied to clipboard ✓",
    statusCopyFailed: "Copy failed, please try again!",
    statusInitFailed: "Failed to initialize",
    errorProtectedPage: "Can't read this tab — it may be a protected page",
    errorClipboardUnsupported:
      "Clipboard API is not available in this environment",
    errorClipboardWriteFailed:
      "Failed to write to the clipboard, please try again",
    errorSaveSettingsFailed: "Failed to save settings: {detail}",
    errorInvalidFormat: "Invalid link format: {detail}",
  },

  ja: {
    appName: "Markdown リンクをコピー",
    subtitle: "現在のページを Markdown リンクとしてコピー",
    languageLabel: "表示言語",
    formatLabel: "リンク形式",
    prefixLabel: "プレフィックス（任意）",
    prefixPlaceholder: "例：★ ",
    suffixLabel: "サフィックス（任意）",
    suffixPlaceholder: "例： 🔗",
    themeLabel: "テーマ",
    themeDefault: "ライト",
    themePixel: "ピクセル",
    themeReceipt: "レシート",
    themeMemphis: "メンフィス",
    themeBauhaus: "バウハウス",
    themeManual: "マニュアル",
    soundLabel: "コピー音",
    readableLabel: "リンクを読みやすく",
    readableHint:
      "リンク内の文字（中国語・日本語・韓国語・絵文字）は %E4%B8%AD のような符号になります。オンで原文、オフで符号のままコピー。空白や & は変わらないのでリンクは開けます。",
    themePreviewHint: "テーマをダブルクリックするとコピー時の演出を試せます",
    copyButton: "リンクをコピー",
    statusCopied: "クリップボードにコピーしました ✓",
    statusCopyFailed: "コピーに失敗しました。もう一度お試しください。",
    statusInitFailed: "初期化に失敗しました",
    errorProtectedPage:
      "このタブを読み取れません。保護されたページの可能性があります",
    errorClipboardUnsupported: "この環境では Clipboard API を利用できません",
    errorClipboardWriteFailed:
      "クリップボードへの書き込みに失敗しました。もう一度お試しください",
    errorSaveSettingsFailed: "設定の保存に失敗しました：{detail}",
    errorInvalidFormat: "無効なリンク形式です：{detail}",
  },

  ko: {
    appName: "Markdown 링크 복사",
    subtitle: "현재 페이지를 Markdown 링크로 복사",
    languageLabel: "표시 언어",
    formatLabel: "링크 형식",
    prefixLabel: "접두사(선택)",
    prefixPlaceholder: "예: ★ ",
    suffixLabel: "접미사(선택)",
    suffixPlaceholder: "예:  🔗",
    themeLabel: "테마",
    themeDefault: "라이트",
    themePixel: "픽셀",
    themeReceipt: "영수증",
    themeMemphis: "멤피스",
    themeBauhaus: "바우하우스",
    themeManual: "매뉴얼",
    soundLabel: "복사음",
    readableLabel: "읽기 쉬운 링크",
    readableHint:
      "링크 속 문자(중국어·일본어·한국어·이모지)는 %E4%B8%AD 같은 코드로 바뀝니다. 켜면 원문, 끄면 코드 그대로 복사합니다. 공백과 & 는 바뀌지 않아 링크는 그대로 열립니다.",
    themePreviewHint: "테마를 더블클릭하면 복사 효과를 미리 볼 수 있습니다",
    copyButton: "링크 복사",
    statusCopied: "클립보드에 복사되었습니다 ✓",
    statusCopyFailed: "복사에 실패했습니다. 다시 시도해 주세요!",
    statusInitFailed: "초기화에 실패했습니다",
    errorProtectedPage: "이 탭을 읽을 수 없습니다. 보호된 페이지일 수 있습니다",
    errorClipboardUnsupported:
      "이 환경에서는 Clipboard API를 사용할 수 없습니다",
    errorClipboardWriteFailed: "클립보드에 쓰지 못했습니다. 다시 시도해 주세요",
    errorSaveSettingsFailed: "설정 저장에 실패했습니다: {detail}",
    errorInvalidFormat: "잘못된 링크 형식입니다: {detail}",
  },
};

/** `Messages` 的键类型，供 `data-i18n` 等场景约束取值。 */
export type MessageKey = keyof Messages;

/**
 * 全部文案键的清单。
 *
 * 以简体中文为基准生成，可用于遍历校验各语言是否齐全，或做开发期断言。
 *
 * @example
 * MESSAGE_KEYS.every((key) => Boolean(t("ko", key))); // => true
 */
export const MESSAGE_KEYS = Object.keys(
  MESSAGES[DEFAULT_LOCALE],
) as MessageKey[];

/**
 * 判断一个值是否为受支持的界面语言。
 *
 * @param value - 待校验的值，通常来自 `chrome.storage` 或语言下拉框。
 * @returns 是合法语言标识时返回 `true`，否则返回 `false`。
 * @example
 * isLocale("ja"); // => true
 * isLocale("fr"); // => false
 */
export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(LOCALE_NAMES, value)
  );
}

/**
 * 判断一个值是否为合法的文案键。
 *
 * 用于校验 HTML 上的 `data-i18n` 属性，避免拼错键名后静默显示空白。
 *
 * @param value - 待校验的值，通常来自 DOM 的 `dataset`。
 * @returns 是合法文案键时返回 `true`，否则返回 `false`。
 * @example
 * isMessageKey("copyButton"); // => true
 * isMessageKey("copyBtn"); // => false
 */
export function isMessageKey(value: unknown): value is MessageKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(MESSAGES[DEFAULT_LOCALE], value)
  );
}

/**
 * 根据浏览器界面语言猜一个受支持的界面语言。
 *
 * 用在“从未选过语言”的首次安装场景：让日韩英用户第一次打开弹窗就是母语，
 * 而不是从简体中文开始再自己找地球图标。匹配只看主语言标签，
 * 繁体中文按地区（台湾 / 香港 / 澳门）或 `Hant` 标记单独识别。
 *
 * @param language - 浏览器语言标签，通常来自 `chrome.i18n.getUILanguage()`
 *   或 `navigator.language`，形如 `zh-CN`、`zh_Hant_TW`、`ja-JP`。
 * @returns 匹配到的界面语言；无法识别或为空时回退到 `DEFAULT_LOCALE`。
 * @example
 * detectLocale("ja-JP");    // => "ja"
 * detectLocale("zh-HK");    // => "zh-TW"
 * detectLocale("fr-FR");    // => "zh-CN"
 * detectLocale(undefined);  // => "zh-CN"
 */
export function detectLocale(language: string | undefined | null): Locale {
  // 统一成小写、连字符写法，兼容 `zh_Hans_CN` 这类下划线标签。
  const tag = (language ?? "").trim().toLowerCase().replace(/_/g, "-");
  if (tag === "") return DEFAULT_LOCALE;

  const [primary] = tag.split("-");

  switch (primary) {
    case "zh":
      // 台湾、香港、澳门以及显式声明 Hant 的标签都归到繁體中文。
      return /hant|tw|hk|mo/.test(tag) ? "zh-TW" : "zh-CN";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    case "en":
      return "en";
    default:
      return DEFAULT_LOCALE;
  }
}

/**
 * 取指定语言下的文案，并替换其中的 `{name}` 占位符。
 *
 * @param locale - 目标界面语言。
 * @param key - 文案键。
 * @param vars - 占位符参数，例如 `{ format: "url" }`。
 * @returns 替换完成的文案；未提供的占位符会原样保留，便于排查漏传参数。
 * @example
 * t("en", "copyButton"); // => "Copy link"
 * t("ja", "errorInvalidFormat", { detail: "url" });
 * // => "無効なリンク形式です：url"
 */
export function t(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const text = MESSAGES[locale][key];

  if (!vars) return text;

  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = vars[name];
    return value === undefined ? placeholder : String(value);
  });
}
