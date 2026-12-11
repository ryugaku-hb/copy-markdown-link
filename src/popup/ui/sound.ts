/**
 * 音效层：目前只服务像素风的“8-bit 三音”。
 *
 * 为什么不用音频文件：三个方波音符加起来不到 200ms，用 WebAudio 现场合成只要几行，
 * 既不用往包里塞 20 kB 的 wav，也不存在加载失败要兜底的问题。
 *
 * 播放时机都在点击回调里（复制按钮的 click），而浏览器要求音频上下文先经历一次
 * 用户手势才允许出声——这里天然满足，不需要额外的“点一下解锁声音”。
 */

/** 三音的音高：C6 / E6 / G6。大三和弦上行，短促又明亮，听着像游戏里“过关”。 */
const CHIME_NOTES = [1046.5, 1318.5, 1568] as const;

/** 每个音符的时长（秒）与音量峰值。音量压得很低，是“听见但不吵”的程度。 */
const NOTE_SECONDS = 0.055;
const NOTE_GAIN = 0.06;

/** 共享的音频上下文，第一次出声时才创建（创建本身有开销，不该拖慢弹窗启动）。 */
let context: AudioContext | null = null;

/**
 * 取（必要时创建）共享的音频上下文。
 *
 * 用 try/catch 兜住两种环境问题：浏览器不支持 WebAudio，或者上下文数量超限。
 * 拿不到就静默降级成“没有声音”，绝不能因此中断复制流程。
 *
 * @returns 可用的音频上下文；不可用时返回 `null`。
 */
function audioContext(): AudioContext | null {
  if (context) return context;

  try {
    context = new AudioContext();
    return context;
  } catch {
    return null;
  }
}

/**
 * 播放像素风的成功音效：三声方波，每声之间隔 55ms。
 *
 * 波形选 `square` 而不是默认的 `sine`：方波才有 8-bit 那种硬邦邦的电声味道。
 * 每个音符都做一次极短的音量包络（起音 6ms、收音到 52ms），
 * 直接开合会“啪”一声爆音，包络能把这个毛刺抹掉。
 *
 * @returns 无返回值；环境不支持音频时什么也不做。
 * @example
 * // 像素主题复制成功后调用
 * playChime();
 */
export function playChime(): void {
  const audio = audioContext();
  if (!audio) return;

  // 弹窗刚打开时上下文可能处于 suspended，上一次手势已经发生，这里恢复即可。
  if (audio.state === "suspended") void audio.resume();

  const start = audio.currentTime;

  CHIME_NOTES.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const at = start + index * NOTE_SECONDS;

    oscillator.type = "square";
    oscillator.frequency.value = frequency;

    // 用 0.0001 而不是 0 作为底线：指数曲线碰到 0 会被浏览器直接忽略。
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(NOTE_GAIN, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_SECONDS - 0.003);

    oscillator.connect(gain);
    gain.connect(audio.destination);

    oscillator.start(at);
    oscillator.stop(at + NOTE_SECONDS);
  });
}
