/**
 * 音效层：六款主题各有一记专属的“复制成功”声。
 *
 * 为什么不用音频文件：每段音效都不超过 0.7s，用 WebAudio 现场合成只要几十行，
 * 既不用往包里塞 wav，也不存在加载失败要兜底的问题。
 *
 * 每条配方都按“视觉节点”排时间，声音和画面落在同一拍上：
 * 默认是干净的两声上行，像素是上行三连音，小票是热敏打印机的走纸与点阵，
 * 孟菲斯是木琴弹跳，包豪斯是三记压印（咚—咚—叮），手册是标签机的嗒—嗒—贴。
 *
 * 播放时机都在点击回调里（复制按钮的 click），而浏览器要求音频上下文先经历一次
 * 用户手势才允许出声——这里天然满足，不需要额外的“点一下解锁声音”。
 */

import type { ThemeId } from "../../domain/theme";

/** 一记短音的公共部分。 */
interface ToneBase {
  /** 相对整段音效起点的延迟（秒），用来对齐动画节点。 */
  at: number;
  /** 时长（秒）。 */
  duration: number;
  /** 音量峰值，压在 0.15 以下，是“听见但不吵”的程度。 */
  gain: number;
}

/** 有音高的一记：靠振荡器发声。 */
interface PitchTone extends ToneBase {
  kind: "pitch";
  /** 起始频率（Hz）。 */
  frequency: number;
  /** 收尾频率；给“咚”这种下滑音用，省略则保持音高。 */
  glideTo?: number;
  /** 波形：方波硬、三角波软、正弦最闷。 */
  type: OscillatorType;
}

/** 没有音高的一记：靠白噪声过带通，用来做“纸在走”“气在喷”这类摩擦声。 */
interface NoiseTone extends ToneBase {
  kind: "noise";
  /** 带通中心频率（Hz），决定这份噪声是“嘶”还是“沙”。 */
  center: number;
  /** 带宽品质因数，越大越窄、越接近哨音；省略取 0.8。 */
  q?: number;
}

/** 一记短音的完整配方。 */
type Tone = PitchTone | NoiseTone;

/** 起音时长（秒）。直接从 0 跳到峰值会“啪”一声爆音，这几毫秒用来抹掉毛刺。 */
const ATTACK = 0.005;

/** 指数曲线碰到 0 会被浏览器忽略，所有衰减都收到这个极小数而不是 0。 */
const SILENCE = 0.0001;

/**
 * 默认：A5 → E6 两记正弦，上行五度。
 *
 * 五度是最“没有脾气”的音程，听不出情绪，只表达“收到了”。
 * 比像素那记三连音少一声、换成正弦，才不会把中性主题染成游戏味。
 */
const CONFIRM: readonly Tone[] = [
  {
    kind: "pitch",
    type: "sine",
    frequency: 880,
    at: 0,
    duration: 0.1,
    gain: 0.07,
  },
  {
    kind: "pitch",
    type: "sine",
    frequency: 1318.5,
    at: 0.075,
    duration: 0.14,
    gain: 0.065,
  },
];

/**
 * 像素：C6 / E6 / G6 上行三连音，方波。
 *
 * 大三和弦上行、每声 55ms，短促又明亮，听着像游戏里“过关”。
 */
const CHIME: readonly Tone[] = [
  {
    kind: "pitch",
    type: "square",
    frequency: 1046.5,
    at: 0,
    duration: 0.055,
    gain: 0.06,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1318.5,
    at: 0.055,
    duration: 0.055,
    gain: 0.06,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1568,
    at: 0.11,
    duration: 0.055,
    gain: 0.06,
  },
];

/**
 * 小票：热敏打印机的“走纸 + 点阵”。
 *
 * 底下一层是 200ms 的白噪声过高通带通，就是纸从滚轮里被抽出来的“嘶”；
 * 上面三记 12ms 的高频方波是打印头击打的“哒”。
 * 三记刻意不等距（30 / 100 / 170ms），才像机器在点阵里跳着打，而不是节拍器。
 */
const PRINT: readonly Tone[] = [
  { kind: "noise", center: 2600, q: 0.7, at: 0, duration: 0.2, gain: 0.12 },
  {
    kind: "pitch",
    type: "square",
    frequency: 2200,
    at: 0.03,
    duration: 0.012,
    gain: 0.02,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 2100,
    at: 0.1,
    duration: 0.012,
    gain: 0.018,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 2400,
    at: 0.17,
    duration: 0.012,
    gain: 0.016,
  },
];

/**
 * 孟菲斯：三记木琴弹跳，三角波。
 *
 * 三角波接近马林巴的木质感，比方波软、比正弦有棱角。
 * 音程特意选得不规整（E5 → B5 → E6），最后一声再往下滑 74Hz，
 * 听起来是“撒出去的东西落地弹了一下”，而不是一段整齐的琶音。
 */
const MARIMBA: readonly Tone[] = [
  {
    kind: "pitch",
    type: "triangle",
    frequency: 659.3,
    at: 0,
    duration: 0.09,
    gain: 0.085,
  },
  {
    kind: "pitch",
    type: "triangle",
    frequency: 987.8,
    at: 0.045,
    duration: 0.09,
    gain: 0.08,
  },
  {
    kind: "pitch",
    type: "triangle",
    frequency: 1318.5,
    glideTo: 1244.5,
    at: 0.09,
    duration: 0.12,
    gain: 0.075,
  },
];

/**
 * 包豪斯：印刷机的三记动作声。
 *
 * 0ms 网格落线、260ms 黑墨开始压、560ms 黄缝顶起——三处都踩在 `inkGrid` 的关键帧上。
 * 前两声是低频正弦下滑，闷得像机器砸在纸上；最后一声是很轻的高频方波，对应色标亮起的那一下“叮”。
 * 低频在等响曲线上显得轻，所以这两记的增益给到 0.12 以上，才能和像素的三连音同样响。
 */
const PRESS: readonly Tone[] = [
  {
    kind: "pitch",
    type: "sine",
    frequency: 190,
    glideTo: 110,
    at: 0,
    duration: 0.14,
    gain: 0.13,
  },
  {
    kind: "pitch",
    type: "sine",
    frequency: 150,
    glideTo: 85,
    at: 0.26,
    duration: 0.12,
    gain: 0.12,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1568,
    at: 0.56,
    duration: 0.05,
    gain: 0.035,
  },
];

/**
 * 手册：标签机的“嗒—嗒—贴”。
 *
 * 前两声是极短的高频方波，像走纸的齿轮；第三声换成低频下滑的正弦，
 * 落在标签带停住的那一刻（`tapeLabel` 的 0.34 关键帧，880ms × 0.34 ≈ 300ms），
 * 是一张贴纸被按实的声音。
 */
const LABEL: readonly Tone[] = [
  {
    kind: "pitch",
    type: "square",
    frequency: 1480,
    at: 0,
    duration: 0.03,
    gain: 0.055,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1100,
    at: 0.06,
    duration: 0.03,
    gain: 0.05,
  },
  {
    kind: "pitch",
    type: "sine",
    frequency: 300,
    glideTo: 210,
    at: 0.3,
    duration: 0.07,
    gain: 0.09,
  },
];

/** 共享的音频上下文，第一次出声时才创建（创建本身有开销，不该拖慢弹窗启动）。 */
let context: AudioContext | null = null;

/**
 * 复制失败：两记下沉的钝响，第二声更低更长。
 *
 * 与成功音的分工是“方向”：六款成功音一律往上走（五度上行、三连音上行、
 * 木琴逐级升高），失败就往下坠，不需要听清旋律也能分出成败。
 *
 * 音色用三角波而不是正弦：笔记本扬声器下潜有限，110–120Hz 的纯正弦几乎听不到，
 * 三角波的奇次谐波能把这个音高“托”上来，仍保留闷而不刺耳的质感。
 * 每声 70–120ms，比任何一款成功音都短——失败提示要干脆，不该拖成一句旋律。
 */
const REJECT: readonly Tone[] = [
  {
    kind: "pitch",
    type: "triangle",
    frequency: 196,
    glideTo: 165,
    at: 0,
    duration: 0.07,
    gain: 0.12,
  },
  {
    kind: "pitch",
    type: "triangle",
    frequency: 155,
    glideTo: 118,
    at: 0.085,
    duration: 0.12,
    gain: 0.1,
  },
];

/**
 * 音效开关。
 *
 * @remarks
 * 放在本模块而不是 `settingsForm`：判断“要不要出声”是音效层自己的事，
 * 任何调用 `playThemeSound()` 的地方都自动受它约束，不必逐个记得先查设置。
 * 真实值由 `PopupApp` 在启动时和用户切换开关时写入（见 `setSoundEnabled`）。
 */
let enabled = true;

/**
 * 设置音效开关。
 *
 * @param value - `true` 允许出声，`false` 让随后所有音效静默。
 * @returns 无返回值。
 * @example
 * setSoundEnabled(settings.sound);
 */
export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

/** 白噪声缓冲，第一次用到时生成一段 0.3s 反复取用，不必每次现算。 */
let noiseBuffer: AudioBuffer | null = null;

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
 * 取（必要时生成）白噪声缓冲。
 *
 * 0.3s 的随机采样循环播放，人耳听不出循环点；
 * 噪声本身没有音高，靠后面的带通滤波器塑形。
 *
 * @param audio - 已经就绪的音频上下文。
 * @returns 一段单声道白噪声。
 */
function noise(audio: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;

  const length = Math.ceil(audio.sampleRate * 0.3);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  noiseBuffer = buffer;
  return buffer;
}

/**
 * 给一个增益节点套上统一的音量包络：5ms 起音，随后指数衰减到底。
 *
 * @param audio - 已经就绪的音频上下文。
 * @param peak - 这一记的音量峰值。
 * @param startAt - 起始时刻。
 * @param endAt - 结束时刻。
 * @returns 已挂好曲线的增益节点。
 */
function envelope(
  audio: AudioContext,
  peak: number,
  startAt: number,
  endAt: number,
): GainNode {
  const gain = audio.createGain();

  gain.gain.setValueAtTime(SILENCE, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + ATTACK);
  gain.gain.exponentialRampToValueAtTime(SILENCE, endAt);

  return gain;
}

/**
 * 把配方里的一条渲染成振荡器。
 *
 * @param audio - 已经就绪的音频上下文。
 * @param spec - 这一条的配方。
 * @param base - 整段音效的起点时刻（`audio.currentTime` 之后一点点）。
 * @returns 无返回值；节点用完由浏览器自动回收。
 */
function pitch(audio: AudioContext, spec: PitchTone, base: number): void {
  const oscillator = audio.createOscillator();
  const startAt = base + spec.at;
  const endAt = startAt + spec.duration;

  oscillator.type = spec.type;
  oscillator.frequency.setValueAtTime(spec.frequency, startAt);
  if (spec.glideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(spec.glideTo, endAt);
  }

  const gain = envelope(audio, spec.gain, startAt, endAt);
  oscillator.connect(gain);
  gain.connect(audio.destination);

  oscillator.start(startAt);
  // 多留 10ms 再停，免得尾巴正好卡在结束点上被切出杂音。
  oscillator.stop(endAt + 0.01);
}

/**
 * 把配方里的一条渲染成噪声：白噪声 → 带通 → 音量包络。
 *
 * @param audio - 已经就绪的音频上下文。
 * @param spec - 这一条的配方。
 * @param base - 整段音效的起点时刻。
 * @returns 无返回值；节点用完由浏览器自动回收。
 */
function hiss(audio: AudioContext, spec: NoiseTone, base: number): void {
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const startAt = base + spec.at;
  const endAt = startAt + spec.duration;

  source.buffer = noise(audio);
  source.loop = true;

  filter.type = "bandpass";
  filter.frequency.value = spec.center;
  filter.Q.value = spec.q ?? 0.8;

  const gain = envelope(audio, spec.gain, startAt, endAt);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);

  source.start(startAt);
  source.stop(endAt + 0.01);
}

/**
 * 播放一段配方。
 *
 * @param recipe - 若干记短音，各自带相对延迟。
 * @returns 无返回值；环境不支持音频时什么也不做。
 */
function play(recipe: readonly Tone[]): void {
  // 音效开关统一在这里把关：所有声音都得走这个函数，
  // 就不用每个入口各写一遍，也不会有人新增音效时忘了检查。
  if (!enabled) return;

  const audio = audioContext();
  if (!audio) return;

  // 弹窗刚打开时上下文可能处于 suspended，上一次手势已经发生，这里恢复即可。
  if (audio.state === "suspended") void audio.resume();

  const base = audio.currentTime + 0.001;
  recipe.forEach((spec) => {
    if (spec.kind === "noise") hiss(audio, spec, base);
    else pitch(audio, spec, base);
  });
}

/**
 * 播放当前主题的“复制成功”音效。
 *
 * 调用前提：调用方已经判断过“减少动态效果”，这里不再重复判断。
 * 音效开关由 `play()` 统一把关（见 `enabled`）：关掉后什么也不做，
 * 连音频上下文都不会创建。
 *
 * @param theme - 当前主题标识。
 * @returns 无返回值。
 * @example
 * // 与视觉反馈一起播放
 * playThemeSound("bauhaus");
 */
export function playThemeSound(theme: ThemeId): void {
  switch (theme) {
    case "default":
      play(CONFIRM);
      return;
    case "pixel":
      play(CHIME);
      return;
    case "receipt":
      play(PRINT);
      return;
    case "memphis":
      play(MARIMBA);
      return;
    case "bauhaus":
      play(PRESS);
      return;
    case "manual":
      play(LABEL);
      return;
  }
}

/**
 * 播放“复制失败”的提示音。
 *
 * @remarks
 * 与成功音共用同一条出口与同一个开关：关掉音效后失败也不出声——
 * 用户关的是“声音”，不是“好消息的声音”。
 *
 * 同样不受“减少动态效果”影响，由调用方在判断动画之前调用。
 *
 * @returns 无返回值。
 * @example
 * // 在 catch 分支里，展示错误状态之后调用
 * playFailureSound();
 */
export function playFailureSound(): void {
  play(REJECT);
}
