/**
 * 链接可读化领域模块。
 *
 * 纯逻辑：把 URL 里用百分号编码写成的**文字**还原成人眼能读的样子，
 * 不依赖 DOM 与 chrome API，可以直接单测。
 *
 * @remarks
 * 这个模块的规矩只有一条：**只还原文字，绝不碰符号。**
 *
 * URL 里有两类 `%XX`：
 *
 * - 文字类：一个汉字在 UTF-8 下占 3 个字节，编码后是 `%E5%AE%98%E7%BD%91` 这样三组，
 *   读起来像乱码，但还原成「官网」不会改变 URL 的含义；
 * - 符号类：`%20` 是空格、`%2B` 是加号、`%26` 是 `&`、`%2F` 是斜杠、`%3D` 是等号。
 *   这些一旦还原，URL 的结构就被破坏了——`&` 会把一个参数劈成两个，
 *   `+` 在查询串里等于空格（会把签名或者 base64 悄悄换掉）。
 *
 * 所以这里只解码「多字节 UTF-8 字符」，单个字节的 `%XX` 一律原样保留。
 * 这样一来，任何签名、token、base64 参数天然不受影响：它们全是 ASCII。
 */

/**
 * 判断解出来的字符能不能安全地放进 URL。
 *
 * @remarks
 * 三重条件，缺一不可：
 *
 * 1. 不含任何 ASCII 字符——ASCII 里的空格、括号、尖括号会破坏 Markdown 链接，
 *    `&`、`=`、`#` 会破坏 URL 结构；
 * 2. 不含空白字符；
 * 3. 不含控制字符与格式字符（Unicode 的 `C` 类）。
 *
 * 第 3 条里有一个容易被忽略的坑：`U+202E`（RIGHT-TO-LEFT OVERRIDE）这类
 * 双向文本控制符能让 URL 的后半段在界面上倒着显示，是钓鱼链接的常用手法。
 * 它属于 `Cf` 类，被 `\p{C}` 一并拦掉。
 *
 * @param text - `decodeURIComponent` 解出来的字符。
 * @returns 可以安全还原到 URL 里时返回 `true`。
 * @example
 * isReadable("官网"); // => true
 * isReadable(" ");    // => false（空格会破坏 Markdown 链接）
 * isReadable("a");    // => false（ASCII 保持编码，不还原）
 */
function isReadable(text: string): boolean {
  if (text === "") return false;
  // 只要出现一个 ASCII 字符就整段放弃：能解出 ASCII，说明这串编码里混了符号。
  // 用逐字符比较而不是 /[\x00-\x7F]/：后者会被 ESLint 的 no-control-regex 拦下，
  // 而且码点比较本来就更直白。
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) < 0x80) return false;
  }
  // `\p{C}` 覆盖 Cc（控制）、Cf（格式，含零宽与双向控制）、Co、Cs、Cn。
  if (/\p{C}/u.test(text)) return false;
  if (/\s/u.test(text)) return false;
  return true;
}

/**
 * 根据 UTF-8 首字节判断这个字符占几个字节。
 *
 * @remarks
 * UTF-8 的字节数写在首字节的高位里：
 *
 * | 首字节范围      | 含义             | 字节数 |
 * | --------------- | ---------------- | ------ |
 * | `0x00`–`0x7F`   | ASCII            | 1      |
 * | `0xC0`–`0xDF`   | 双字节（é、ñ）   | 2      |
 * | `0xE0`–`0xEF`   | 三字节（汉字）   | 3      |
 * | `0xF0`–`0xF7`   | 四字节（emoji）  | 4      |
 * | `0x80`–`0xBF`   | 续字节，不能当首字节 | 0  |
 *
 * 返回 0 表示「这不是一个合法的首字节」，调用方应当把它原样留下。
 *
 * @param byte - 首字节的数值（0–255）。
 * @returns 该字符的字节数；首字节非法时返回 0。
 * @example
 * utf8Length(0xe5); // => 3（汉字）
 * utf8Length(0x41); // => 1（"A"）
 */
function utf8Length(byte: number): number {
  if (byte < 0x80) return 1;
  if (byte >= 0xf0) return byte <= 0xf7 ? 4 : 0;
  if (byte >= 0xe0) return 3;
  if (byte >= 0xc0) return 2;
  return 0;
}

/**
 * 解码一段连续的百分号编码。
 *
 * @remarks
 * 不能直接把整段丢给 `decodeURIComponent`：`%20%E5%AE%98` 这样的混合段
 * 会解出「空格 + 官」，只要其中有一个字符不安全，整段就都被回退了，
 * 汉字也跟着解不出来。所以要按 UTF-8 的字节长度**一个一个字符地走**：
 * 单字节的符号原样保留，多字节的字符才尝试还原。
 *
 * @param run - 形如 `%E5%AE%98%20` 的连续编码片段，每 3 个字符是一组。
 * @returns 还原后的文本，无法安全还原的部分保持原样。
 * @example
 * decodeRun("%E5%AE%98%E7%BD%91"); // => "官网"
 * decodeRun("%20%E5%AE%98");        // => "%20官"
 */
function decodeRun(run: string): string {
  let out = "";
  let index = 0;

  while (index < run.length) {
    // 每 3 个字符是 `%XX`，取出其中两位十六进制转成字节值。
    const byte = Number.parseInt(run.slice(index + 1, index + 3), 16);
    const size = utf8Length(byte);

    // 单字节（ASCII）与非法首字节都不还原，原样搬到结果里。
    if (size <= 1) {
      out += run.slice(index, index + 3);
      index += 3;
      continue;
    }

    // 一个多字节字符正好占 `size * 3` 个字符。
    const seq = run.slice(index, index + size * 3);

    try {
      const char = decodeURIComponent(seq);
      out += isReadable(char) ? char : seq;
    } catch {
      // 序列被截断（比如链接在复制时断在半个汉字上），解不出来就原样留着，
      // 不让一个坏链接导致整个复制流程失败。
      out += seq;
    }

    index += size * 3;
  }

  return out;
}

/**
 * 把 URL 里的文字从百分号编码还原成可读形式。
 *
 * @remarks
 * 只还原多字节 UTF-8 字符，符号类编码一律不动，因此：
 *
 * - 链接的语义不变（浏览器地址栏显示的本来就是解码后的样子）；
 * - 签名、token、base64 参数完全不受影响（它们都是 ASCII）；
 * - 还原后不会引入空格、括号、`&` 这些会破坏 Markdown 或 URL 结构的字符。
 *
 * 已经是明文、或者压根没有编码的链接会原样返回。
 *
 * @param url - 页面 URL，通常来自 `chrome.tabs`。
 * @returns 可读版本；不需要还原时返回原串本身。
 * @example
 * toReadableUrl("https://zh.wikipedia.org/wiki/%E4%B8%AD%E6%96%87");
 * // => "https://zh.wikipedia.org/wiki/中文"
 * toReadableUrl("https://example.com/s?wd=a%20b%2Bc");
 * // => "https://example.com/s?wd=a%20b%2Bc"（符号一个都没动）
 */
export function toReadableUrl(url: string): string {
  // `(?:%[0-9A-Fa-f]{2})+` 匹配一段连续的编码，中间被普通字符隔开就断开。
  return url.replace(/(?:%[0-9A-Fa-f]{2})+/g, decodeRun);
}
