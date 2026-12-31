/**
 * 判断一段已解码的文字是否值得替换回 URL。
 *
 * 只接受「纯文字」：含 ASCII、空白或控制/格式字符的段落保持编码，
 * 因为 `%20`、`%2F`、`%26` 这类符号一旦还原就会改变 URL 语义。
 *
 * @param text 已 `decodeURIComponent` 的字符。
 * @returns 可以安全替换回 URL 时为 `true`。
 */
function isReadable(text: string): boolean {
  if (text === "") return false;
  // 出现一个 ASCII 字符就说明编码里混了符号，整段放弃（也避开 no-control-regex）。
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) < 0x80) return false;
  }
  // \p{C} 覆盖控制、格式（含零宽）、私用、代理与未分配码点。
  // 例外：ZWJ / ZWNJ 是组合 emoji（👨‍👩‍👧）与波斯语等正字法的一部分，按可读处理。
  if (/(?![\u200C\u200D])\p{C}/u.test(text)) return false;
  if (/\s/u.test(text)) return false;
  return true;
}

/**
 * 根据 UTF-8 首字节推算整个字符占用的字节数。
 *
 * @param byte 首字节的数值。
 * @returns 1–4 表示合法长度，`0` 表示非法首字节（`%XX` 应原样保留）。
 */
function utf8Length(byte: number): number {
  if (byte < 0x80) return 1;
  if (byte >= 0xf0) return byte <= 0xf7 ? 4 : 0;
  if (byte >= 0xe0) return 3;
  if (byte >= 0xc0) return 2;
  return 0;
}

/**
 * 解码一段连续的 `%XX` 序列，按字符粒度决定是否还原。
 *
 * 逐字符处理而非整段 `decodeURIComponent`，是为了让「汉字相邻 %20」这类
 * 混合内容只还原文字部分、保留符号编码。
 *
 * @param run 形如 `%E4%B8%AD%E6%96%87` 的连续编码段。
 * @returns 还原后的文本；不可读或损坏的部分保持原样。
 */
function decodeRun(run: string): string {
  let out = "";
  let index = 0;

  while (index < run.length) {
    // 每 3 个字符是一个 %XX。
    const byte = Number.parseInt(run.slice(index + 1, index + 3), 16);
    const size = utf8Length(byte);

    // 单字节与非法首字节原样保留。
    if (size <= 1) {
      out += run.slice(index, index + 3);
      index += 3;
      continue;
    }

    // 多字节字符占 size * 3 个字符。
    const seq = run.slice(index, index + size * 3);

    try {
      const char = decodeURIComponent(seq);
      out += isReadable(char) ? char : seq;
    } catch {
      // 序列被截断时原样保留，别让坏链接中断复制。
      out += seq;
    }

    index += size * 3;
  }

  return out;
}

/**
 * 把 URL 中的百分号编码按「能读就还原」的规则转成可读形式。
 *
 * 仅改动文字：符号、空格、结构性字符保持编码，保证还原后的链接仍然有效；
 * 非法或截断的编码序列原样保留，坏链接也不会中断复制。
 *
 * @param url 原始 URL。
 * @returns 还原后的 URL，可能出现非 ASCII 字符。
 */
export function toReadableUrl(url: string): string {
  // 匹配连续编码段，被普通字符隔开就断开。
  return url.replace(/(?:%[0-9A-Fa-f]{2})+/g, decodeRun);
}
