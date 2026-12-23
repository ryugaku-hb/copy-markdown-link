import type { ThemeId } from "../../domain/theme";

interface ToneBase {
  at: number;

  duration: number;

  gain: number;
}

interface PitchTone extends ToneBase {
  kind: "pitch";

  frequency: number;

  glideTo?: number;

  type: OscillatorType;
}

interface NoiseTone extends ToneBase {
  kind: "noise";

  center: number;

  q?: number;
}

type Tone = PitchTone | NoiseTone;

const ATTACK = 0.005;

const SILENCE = 0.0001;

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

let context: AudioContext | null = null;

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

let enabled = true;

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

let noiseBuffer: AudioBuffer | null = null;

function audioContext(): AudioContext | null {
  if (context) return context;

  try {
    context = new AudioContext();
    return context;
  } catch {
    return null;
  }
}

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

export function playFailureSound(): void {
  play(REJECT);
}
