import { describe, expect, it, vi } from "vitest";

import type { ThemeId } from "@/domain/theme";

/** 一次发声的记录：有音高的记波形与频率，噪声的记带通中心频率。 */
type Played =
  | { kind: "pitch"; type: string; frequency: number }
  | { kind: "noise"; center: number };

/** 假的 AudioParam：只要存住值，不做曲线计算。 */
class FakeParam {
  value = 0;
  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
}

/** 所有假节点共用的连线方法：音效层不关心连接细节，能链式调用即可。 */
class FakeNode {
  connect(): this {
    return this;
  }
}

/**
 * 装一个假 AudioContext，并把每次 `start()` 的波形、频率或带通中心记下来。
 *
 * @returns 记录数组，测试结束时用来断言“响了几声、分别是什么”。
 */
function installAudio(): Played[] {
  const played: Played[] = [];

  class FakeAudioContext {
    state = "running";
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    /** 最近创建的那个带通滤波器，噪声源 start 时从这里读中心频率。 */
    lastFilter: { frequency: FakeParam } | null = null;

    createOscillator(): FakeNode & {
      type: string;
      frequency: FakeParam;
      start: () => void;
      stop: () => void;
    } {
      const oscillator = Object.assign(new FakeNode(), {
        type: "sine",
        frequency: new FakeParam(),
        start: () => {
          played.push({
            kind: "pitch",
            type: oscillator.type,
            frequency: oscillator.frequency.value,
          });
        },
        stop: () => {},
      });
      return oscillator;
    }

    createBufferSource(): FakeNode & {
      buffer: unknown;
      loop: boolean;
      start: () => void;
      stop: () => void;
    } {
      return Object.assign(new FakeNode(), {
        buffer: null as unknown,
        loop: false,
        start: () => {
          played.push({
            kind: "noise",
            center: this.lastFilter?.frequency.value ?? 0,
          });
        },
        stop: () => {},
      });
    }

    createBiquadFilter(): FakeNode & {
      type: string;
      frequency: FakeParam;
      Q: FakeParam;
    } {
      const filter = Object.assign(new FakeNode(), {
        type: "lowpass",
        frequency: new FakeParam(),
        Q: new FakeParam(),
      });
      this.lastFilter = filter;
      return filter;
    }

    createGain(): FakeNode & { gain: FakeParam } {
      return Object.assign(new FakeNode(), { gain: new FakeParam() });
    }

    createBuffer(
      _channels: number,
      length: number,
    ): { getChannelData: () => Float32Array } {
      return { getChannelData: () => new Float32Array(length) };
    }

    resume(): Promise<void> {
      return Promise.resolve();
    }
  }

  vi.stubGlobal("AudioContext", FakeAudioContext);
  return played;
}

/**
 * 重置模块缓存后重新加载音效层，再播放指定主题。
 *
 * 每个用例都要重来一遍：音频上下文是模块级单例，不清缓存的话
 * 第二个用例拿到的还是上一个假实例，记录不到新声音。
 *
 * @param theme - 要播放的主题。
 * @param enabled - 播放前把音效开关设成什么，默认开启。
 * @returns 这次发声的记录。
 */
async function playOf(theme: ThemeId, enabled = true): Promise<Played[]> {
  const played = installAudio();
  vi.resetModules();
  const sound = await import("@/popup/ui/sound");
  sound.setSoundEnabled(enabled);
  sound.playThemeSound(theme);
  return played;
}

/**
 * 重置模块缓存后播放一次失败音。
 *
 * @param enabled - 播放前把音效开关设成什么，默认开启。
 * @returns 这次发声的记录。
 */
async function failureOf(enabled = true): Promise<Played[]> {
  const played = installAudio();
  vi.resetModules();
  const sound = await import("@/popup/ui/sound");
  sound.setSoundEnabled(enabled);
  sound.playFailureSound();
  return played;
}

describe("主题音效", () => {
  it("默认是 A5 → E6 两记正弦，干净的五度", async () => {
    expect(await playOf("default")).toEqual([
      { kind: "pitch", type: "sine", frequency: 880 },
      { kind: "pitch", type: "sine", frequency: 1318.5 },
    ]);
  });

  it("小票是一层走纸噪声加三记点阵击打", async () => {
    const played = await playOf("receipt");
    expect(played[0]).toEqual({ kind: "noise", center: 2600 });
    expect(played.slice(1)).toEqual([
      { kind: "pitch", type: "square", frequency: 2200 },
      { kind: "pitch", type: "square", frequency: 2100 },
      { kind: "pitch", type: "square", frequency: 2400 },
    ]);
  });

  it("包豪斯是三条压印：两记低频下滑加一记轻响", async () => {
    expect(await playOf("bauhaus")).toEqual([
      { kind: "pitch", type: "sine", frequency: 190 },
      { kind: "pitch", type: "sine", frequency: 150 },
      { kind: "pitch", type: "square", frequency: 1568 },
    ]);
  });

  it("手册是标签机的三声，前两声高、最后一声沉", async () => {
    expect(await playOf("manual")).toEqual([
      { kind: "pitch", type: "square", frequency: 1480 },
      { kind: "pitch", type: "square", frequency: 1100 },
      { kind: "pitch", type: "sine", frequency: 300 },
    ]);
  });

  it("孟菲斯是三记三角波，音高逐级上行", async () => {
    expect(await playOf("memphis")).toEqual([
      { kind: "pitch", type: "triangle", frequency: 659.3 },
      { kind: "pitch", type: "triangle", frequency: 987.8 },
      { kind: "pitch", type: "triangle", frequency: 1318.5 },
    ]);
  });

  it("像素仍是三声方波", async () => {
    const played = await playOf("pixel");
    const types = played.map((note) =>
      note.kind === "pitch" ? note.type : "noise",
    );
    expect(types).toEqual(["square", "square", "square"]);
  });

  it("关掉音效后一声不响，连音频上下文都不创建", async () => {
    for (const theme of [
      "default",
      "pixel",
      "receipt",
      "memphis",
      "bauhaus",
      "manual",
    ] as ThemeId[]) {
      expect(await playOf(theme, false)).toEqual([]);
    }
  });

  it("开关是即时的：关掉再打开，下一次复制又能出声", async () => {
    const played = installAudio();
    vi.resetModules();
    const sound = await import("@/popup/ui/sound");

    sound.setSoundEnabled(false);
    sound.playThemeSound("default");
    expect(played).toEqual([]);

    sound.setSoundEnabled(true);
    sound.playThemeSound("default");
    expect(played).toHaveLength(2);
  });

  it("失败音是两记下沉的三角波，起点逐级降低", async () => {
    expect(await failureOf()).toEqual([
      { kind: "pitch", type: "triangle", frequency: 196 },
      { kind: "pitch", type: "triangle", frequency: 155 },
    ]);
  });

  it("失败音与包豪斯的压印音不撞车：频率、波形都不同", async () => {
    const failure = await failureOf();
    const bauhaus = await playOf("bauhaus");

    const keys = (list: Played[]) =>
      list.map((n) =>
        n.kind === "pitch" ? `${n.type}:${n.frequency}` : `noise:${n.center}`,
      );

    // 包豪斯是 sine 190 / 150 / square 1568，失败音是 triangle 196 / 155。
    // 只差几个赫兹但波形不同，听觉上是“闷响”与“压印”的差别；
    // 这条断言防的是将来有人把两边调成同一个音。
    expect(keys(failure).some((key) => keys(bauhaus).includes(key))).toBe(
      false,
    );
  });

  it("关掉音效后失败也不出声", async () => {
    expect(await failureOf(false)).toEqual([]);
  });

  it("环境里没有 AudioContext 时静默跳过，不抛错", async () => {
    vi.resetModules();
    vi.stubGlobal("AudioContext", undefined);
    const sound = await import("@/popup/ui/sound");
    expect(() => sound.playThemeSound("bauhaus")).not.toThrow();
  });
});
