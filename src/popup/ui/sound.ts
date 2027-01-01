import type { ThemeId } from "../../domain/theme";

/** 所有音符共有的时间与音量参数。 */
interface ToneBase {
  /** 相对整段音效起点的偏移，单位秒。 */
  at: number;

  duration: number;

  /** 峰值音量（0–1），包络会从这里指数衰减到静音。 */
  gain: number;
}

/** 振荡器音符：可指定波形、频率与滑音终点。 */
interface PitchTone extends ToneBase {
  kind: "pitch";

  frequency: number;

  /** 有值则在音符持续时间内滑到这个频率，用来做「按下」「啪嗒」的质感。 */
  glideTo?: number;

  type: OscillatorType;
}

/** 噪声音符：经带通滤波后模拟纸张、打印之类的质感。 */
interface NoiseTone extends ToneBase {
  kind: "noise";

  /** 带通中心频率。 */
  center: number;

  /** 带通 Q 值，越大越尖。 */
  q?: number;
}

/** 一个音符，二选一：振荡器或噪声。 */
type Tone = PitchTone | NoiseTone;

/** 起音时间，短到听不出淡入，只避免爆音。 */
const ATTACK = 0.005;

// 指数包络不能到 0，用极小值代表静音。
const SILENCE = 0.0001;

/** 默认主题：两声正弦上行，像系统确认音。 */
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

/** 像素主题：三连方波上行，接近 8-bit 音效。 */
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

/** 小票主题：一段带通噪声加三声极短的方波，模拟热敏打印机。 */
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

/** 孟菲斯主题：三角波马林巴三连音，最后一个音带轻微下滑。 */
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

/** 包豪斯主题：两下沉闷的滑音加一声短促高音，像盖章。 */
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

/** 标签主题：两声短方波落笔，三角波上扬收笔，最后一声清亮定音。 */
const LABEL: readonly Tone[] = [
  {
    kind: "pitch",
    type: "square",
    frequency: 880,
    at: 0,
    duration: 0.03,
    gain: 0.055,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1174.7,
    at: 0.07,
    duration: 0.03,
    gain: 0.05,
  },
  {
    kind: "pitch",
    type: "triangle",
    frequency: 587.3,
    glideTo: 880,
    at: 0.34,
    duration: 0.09,
    gain: 0.085,
  },
  {
    kind: "pitch",
    type: "square",
    frequency: 1760,
    at: 0.46,
    duration: 0.035,
    gain: 0.035,
  },
];

// 全局复用一个 AudioContext：反复 new 会很快撞上浏览器的上下文数量上限。
let context: AudioContext | null = null;

/** 失败音：两声下行的三角波，短促而克制。 */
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

// 音效开关的本地镜像；所有播放最终都经过 play() 里的检查。
let enabled = true;

/**
 * 同步音效开关。
 *
 * @param value 是否允许出声；关闭后正在排队的音符仍会播完，只是不再新起音效。
 */
export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

// 噪声缓冲只生成一次，后续所有噪声音符复用。
let noiseBuffer: AudioBuffer | null = null;

/**
 * 惰性创建并复用 AudioContext。
 *
 * @returns 可用的上下文；环境不支持 WebAudio 时返回 `null`，音效静默降级。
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
 * 生成 0.3 秒的白噪声缓冲，首次调用后缓存复用。
 *
 * @param audio 用于确定采样率并创建缓冲的上下文。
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
 * 为音符生成指数包络（快速起音、指数收尾）。
 *
 * @param audio 音频上下文。
 * @param peak 峰值音量。
 * @param startAt 起音时间（上下文时间）。
 * @param endAt 收尾时间（上下文时间）。
 * @returns 已配置好自动化曲线的增益节点。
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
 * 播放一个振荡器音符。
 *
 * @param audio 音频上下文。
 * @param spec 音符参数。
 * @param base 整段音效的起点时间。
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
  // 多留 10ms 再停，免得尾巴卡在结束点被切出杂音。
  oscillator.stop(endAt + 0.01);
}

/**
 * 播放一个噪声音符：噪声源经带通滤波与包络后输出。
 *
 * @param audio 音频上下文。
 * @param spec 音符参数。
 * @param base 整段音效的起点时间。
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
 * 播放一组音符。
 *
 * 统一的入口负责三件事：检查音效开关、惰性创建上下文、
 * 把 `suspended` 的上下文恢复（弹窗内已有用户手势，恢复才会成功）。
 *
 * @param recipe 音符列表，时间都相对同一段起点。
 */
function play(recipe: readonly Tone[]): void {
  // 所有声音都经这里检查开关，新增音效不会漏。
  if (!enabled) return;

  const audio = audioContext();
  if (!audio) return;

  // 刚打开时 AudioContext 可能 suspended，此前已有手势，直接 resume。
  if (audio.state === "suspended") void audio.resume();

  const base = audio.currentTime + 0.001;
  recipe.forEach((spec) => {
    if (spec.kind === "noise") hiss(audio, spec, base);
    else pitch(audio, spec, base);
  });
}

/**
 * 播放主题对应的复制成功音。
 *
 * @param theme 当前主题；未知值不会发生音效。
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

/** 播放复制失败音。 */
export function playFailureSound(): void {
  play(REJECT);
}
