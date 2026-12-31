/** 五种链接输出格式；字符串值同时用作设置键与 `isLinkFormat` 的判定依据。 */
export type LinkFormatType =
  | "markdown"
  | "markdownTitle"
  | "emptyText"
  | "plain"
  | "html";

/** 未选择或存储值非法时使用的默认格式。 */
export const DEFAULT_LINK_FORMAT: LinkFormatType = "markdown";

/** 一次复制所需的页面信息：标题与 URL。 */
export interface LinkData {
  title: string;

  url: string;
}

/** 单个格式的元数据：面板上的示例标签与生成函数。 */
export interface LinkFormat {
  /** 设置面板里显示的格式示例，直接展示给用户。 */
  label: string;

  /** 把页面信息渲染成该格式的文本。 */
  generate: (data: LinkData) => string;
}

/**
 * 转义 Markdown 链接文字。
 *
 * 除反斜杠、方括号外还要处理 `<` `>` `&`：它们会被 Markdown 当作内联 HTML
 * 或实体解析，来自网页标题时属于不可信输入。
 */
function escapeMarkdownText(text: string): string {
  // 字符类里的 `[` 无需转义，`\]` 必须转义，否则会提前闭合字符类。
  // 尖括号会被当成内联 HTML、`&` 会被当成实体再解码一次，链接文字里一律转义。
  return text.replace(/[\\[\]<>&]/g, "\\$&");
}

/**
 * 处理 Markdown 链接目标。
 *
 * 含空白或括号的 URL 必须用尖括号包裹，否则解析器会提前截断链接；
 * 包裹后内部的尖括号改为百分号编码，避免破坏 `<>` 语法。
 */
function formatMarkdownUrl(url: string): string {
  if (!/[\s()<>]/.test(url)) return url;

  // `<...>` 内部不能再出现尖括号，改用百分号编码替代。
  return `<${url.replace(/</g, "%3C").replace(/>/g, "%3E")}>`;
}

/** 转义 Markdown 链接 title 属性中的反斜杠与双引号。 */
function escapeMarkdownTitle(title: string): string {
  return title.replace(/[\\"]/g, "\\$&");
}

/** HTML 特殊字符到实体的映射表。 */
const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** 把任意文本转义为可安全放进 HTML 属性与文本节点的形式。 */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * 格式注册表：键即 {@link LinkFormatType}，设置面板与复制流程都从这里取实现。
 * 对象插入顺序即面板渲染顺序，调整顺序需同步更新相关测试。
 */
export const linkFormats: Record<LinkFormatType, LinkFormat> = {
  markdown: {
    label: "[title](url)",
    generate: ({ title, url }: LinkData): string =>
      `[${escapeMarkdownText(title)}](${formatMarkdownUrl(url)})`,
  },

  markdownTitle: {
    label: '[title](url "title")',
    generate: ({ title, url }: LinkData): string =>
      `[${escapeMarkdownText(title)}](${formatMarkdownUrl(url)} "${escapeMarkdownTitle(title)}")`,
  },

  emptyText: {
    label: '[](url "title")',
    generate: ({ title, url }: LinkData): string =>
      `[](${formatMarkdownUrl(url)} "${escapeMarkdownTitle(title)}")`,
  },

  plain: {
    label: "url",
    generate: ({ url }: LinkData): string => url,
  },

  html: {
    label: '<a href="url" title="title">title</a>',
    generate: ({ title, url }: LinkData): string =>
      `<a href="${escapeHtml(url)}" title="${escapeHtml(title)}">${escapeHtml(title)}</a>`,
  },
};

/**
 * 运行时守卫：确认任意输入是合法格式。
 *
 * 用 `hasOwnProperty` 而不是 `in` 或直接下标，避免 `"toString"`、
 * `"__proto__"` 这类原型键被误判为合法格式。
 *
 * @param value 待校验的值，通常来自存储或 DOM。
 * @returns 类型谓词，为 `true` 时 `value` 可安全用于索引 {@link linkFormats}。
 */
export function isLinkFormat(value: unknown): value is LinkFormatType {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(linkFormats, value)
  );
}
