export type LinkFormatType =
  | "markdown"
  | "markdownTitle"
  | "emptyText"
  | "plain"
  | "html";

export const DEFAULT_LINK_FORMAT: LinkFormatType = "markdown";

export interface LinkData {
  title: string;

  url: string;
}

export interface LinkFormat {
  label: string;

  generate: (data: LinkData) => string;
}

function escapeMarkdownText(text: string): string {
  // 字符类里的 `[` 无需转义，`\]` 必须转义，否则会提前闭合字符类。
  // 尖括号会被当成内联 HTML、`&` 会被当成实体再解码一次，链接文字里一律转义。
  return text.replace(/[\\[\]<>&]/g, "\\$&");
}

function formatMarkdownUrl(url: string): string {
  if (!/[\s()<>]/.test(url)) return url;

  // `<...>` 内部不能再出现尖括号，改用百分号编码替代。
  return `<${url.replace(/</g, "%3C").replace(/>/g, "%3E")}>`;
}

function escapeMarkdownTitle(title: string): string {
  return title.replace(/[\\"]/g, "\\$&");
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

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

export function isLinkFormat(value: unknown): value is LinkFormatType {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(linkFormats, value)
  );
}
