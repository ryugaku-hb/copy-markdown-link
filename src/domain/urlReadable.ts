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

function utf8Length(byte: number): number {
  if (byte < 0x80) return 1;
  if (byte >= 0xf0) return byte <= 0xf7 ? 4 : 0;
  if (byte >= 0xe0) return 3;
  if (byte >= 0xc0) return 2;
  return 0;
}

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

export function toReadableUrl(url: string): string {
  // 匹配连续编码段，被普通字符隔开就断开。
  return url.replace(/(?:%[0-9A-Fa-f]{2})+/g, decodeRun);
}
