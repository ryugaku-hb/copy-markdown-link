/** 支持的界面语言；同时用作存储值与 `_locales` 目录的映射键。 */
export type Locale = "zh-CN" | "zh-TW" | "en" | "ja" | "ko";

/** 探测失败或文案缺失时的兜底语言。 */
export const DEFAULT_LOCALE: Locale = "zh-CN";

/** 语言选择菜单里显示的全称。 */
export const LOCALE_NAMES: Record<Locale, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
};

/** 语言按钮上显示的单字/短标签，空间只够放一两个字。 */
export const LOCALE_SHORT_NAMES: Record<Locale, string> = {
  "zh-CN": "中",
  "zh-TW": "繁",
  en: "EN",
  ja: "日",
  ko: "한",
};

/** 界面语言到 Chrome 扩展 `_locales` 目录名的映射（下划线而非连字符）。 */
export const CHROME_LOCALES: Record<Locale, string> = {
  "zh-CN": "zh_CN",
  "zh-TW": "zh_TW",
  en: "en",
  ja: "ja",
  ko: "ko",
};

/**
 * 一份完整的界面文案。
 *
 * 接口字段必须与五种语言的表保持同步——少一个键 TypeScript 就会报错，
 * 多出的键则会被 `MESSAGE_KEYS` 与 `manifest.test.ts` 的一致性检查发现。
 */
export interface Messages {
  appName: string;

  subtitle: string;

  languageLabel: string;

  formatLabel: string;

  prefixLabel: string;

  prefixPlaceholder: string;

  suffixLabel: string;

  suffixPlaceholder: string;

  themeLabel: string;

  themeDefault: string;

  themePixel: string;

  themeReceipt: string;

  themeMemphis: string;

  themeBauhaus: string;

  themeManual: string;

  soundLabel: string;

  readableLabel: string;

  readableHint: string;

  themePreviewHint: string;

  copyButton: string;

  statusCopied: string;

  statusCopyFailed: string;

  statusInitFailed: string;

  errorProtectedPage: string;

  errorClipboardUnsupported: string;

  errorClipboardWriteFailed: string;

  errorSaveSettingsFailed: string;

  errorInvalidFormat: string;
}

/** 全部界面文案的表；`{name}` 是运行时插值占位符。 */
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
    themePreviewHint: "Alt/Option + 单击主题，预览它的复制反馈",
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
    themePreviewHint: "Alt/Option + 點擊任一主題，預覽它的複製回饋",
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
    themePreviewHint: "Alt/Option-click a theme to preview its copy feedback",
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
    themePreviewHint: "Alt/Option + クリックでコピー時の演出をプレビュー",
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
    themePreviewHint: "Alt/Option + 클릭으로 복사 효과 미리보기",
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

/** 文案键的类型，即 {@link Messages} 的字段名。 */
export type MessageKey = keyof Messages;

/** 全部文案键，供测试遍历校验五种语言的完整性。 */
export const MESSAGE_KEYS = Object.keys(
  MESSAGES[DEFAULT_LOCALE],
) as MessageKey[];

/**
 * 运行时守卫：确认任意输入是受支持的语言。
 *
 * @param value 通常来自存储或 `detectLocale` 之外的来源。
 * @returns 类型谓词，为 `true` 时 `value` 可安全用于索引文案表。
 */
export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(LOCALE_NAMES, value)
  );
}

/**
 * 运行时守卫：确认字符串是已知文案键，防止 `data-i18n` 写错时静默失败。
 *
 * @param value 待校验的值。
 * @returns 类型谓词，为 `true` 时 `value` 可用于 {@link t}。
 */
export function isMessageKey(value: unknown): value is MessageKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(MESSAGES[DEFAULT_LOCALE], value)
  );
}

/**
 * 把 BCP 47 语言标签映射到支持的界面语言。
 *
 * 中文最容易出错，规则是「显式脚本优先于地区」：`zh-Hans-HK` 判为简体，
 * `zh-Hant-CN` 判为繁體；只有没写脚本时才按地区（TW/HK/MO）兜底。
 *
 * @param language 浏览器或 `chrome.i18n` 给出的语言标签，可为空。
 * @returns 受支持的语言；无法识别时返回 {@link DEFAULT_LOCALE}。
 */
export function detectLocale(language: string | undefined | null): Locale {
  // 统一成小写、连字符写法，兼容 `zh_Hans_CN` 这类下划线标签。
  const tag = (language ?? "").trim().toLowerCase().replace(/_/g, "-");
  if (tag === "") return DEFAULT_LOCALE;

  const [primary] = tag.split("-");

  switch (primary) {
    case "zh":
      // 显式脚本优先：Hans 一律简体（即便地区是 HK/MO），Hant 一律繁體。
      if (tag.includes("hant")) return "zh-TW";
      if (tag.includes("hans")) return "zh-CN";
      // 没有脚本时按地区判断：台湾、香港、澳门归到繁體中文。
      return /tw|hk|mo/.test(tag) ? "zh-TW" : "zh-CN";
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
 * 取指定语言下的文案，并替换 `{name}` 占位符。
 *
 * 未提供的占位符保持原样输出，便于在测试里发现漏传参数，
 * 而不是渲染出 `undefined`。
 *
 * @param locale 目标界面语言。
 * @param key 文案键。
 * @param vars 占位符取值；缺省时直接返回原文。
 * @returns 可直接写入 DOM 的文本。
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
