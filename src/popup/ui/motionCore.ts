/**
 * 动效底座：缓动常量、动画封装与粒子爆发。
 *
 * 单独拆出来，是因为 `motion.ts`（通用节奏）与 `themeEffects.ts`（主题专属反馈）
 * 都要用同一套“重播前先停下上一段”的保护；如果互相 import 就会成环，
 * 于是把两边都要用的东西放这里，两个模块都只依赖它。
 */

import confetti from "canvas-confetti";

/**
 * 缓动常量。
 *
 * 注释里保留了当初 GSAP 的写法，方便对照“这里原来是什么手感”。
 * 值都是标准 CSS 缓动函数，直接交给 `Element.animate` 的 `easing`。
 */
export const EASE = {
  /** 对应 `power3.out`：起步快、收尾极缓，适合整块入场。 */
  outStrong: "cubic-bezier(0.215, 0.61, 0.355, 1)",
  /** 对应 `power2.out`：日常小位移的默认手感。 */
  out: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
  /** 对应 `power2.in`：起步慢、越走越快，适合离场。 */
  in: "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
} as const;

/**
 * 记下每个元素“当前正在播放的那段动画”。
 *
 * 作用等价于 GSAP 的 `overwrite: true`：连续点击时先掐掉上一段，免得两段动画叠着跑。
 *
 * 这里刻意不用 `element.getAnimations()`：它会把元素上的 CSS 动画一并返回
 * （比如复制按钮那道扫光），取消它就会把扫光也打断。
 */
const running = new WeakMap<Element, Animation>();

/**
 * 判断用户是否开启了系统级的“减少动态效果”。
 *
 * 开启后动效层所有函数都直接返回，界面变成“瞬间到位”，
 * 不做淡入、不做位移、也不放粒子。
 *
 * @returns 需要减少动态效果时返回 `true`。
 * @example
 * if (prefersReducedMotion()) return;
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 在元素上播放一段关键帧动画，并自动处理“重播前先停下来”。
 *
 * @param el - 要动画的元素。
 * @param keyframes - 关键帧数组，`offset` 用 0~1 表示在时间轴上的位置。
 * @param options - 时长、延迟、缓动与填充模式，单位毫秒。
 * @returns 本次播放的动画对象，可用于监听结束。
 * @example
 * animate(menu, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
 */
export function animate(
  el: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
): Animation {
  running.get(el)?.cancel();

  const animation = el.animate(keyframes, options);
  running.set(el, animation);

  // 只有“自己仍是最新那段”时才清登记，避免把后来者挤出表外。
  animation.addEventListener(
    "finish",
    () => {
      if (running.get(el) === animation) running.delete(el);
    },
    { once: true },
  );

  return animation;
}

/** 一波粒子的外观参数，主题之间只在这几项上有区别。 */
export interface BurstStyle {
  /** 粒子配色。 */
  colors: string[];
  /** 粒子形状，默认圆形纸片；像素风传 `["square"]` 得到方块。 */
  shapes?: confetti.Options["shapes"];
  /** 置为 `true` 时纸片不翻转，永远正面朝上，适合像素方块的观感。 */
  flat?: boolean;
  /** 第一波的粒子数，默认 18；第二波固定 10。 */
  particleCount?: number;
}

/**
 * 从元素中心炸出两波粒子。
 *
 * 坐标要换算成 0~1 的比例：`canvas-confetti` 用的是视口相对坐标，
 * 而弹窗只有 344px 宽，直接传像素会让粒子从屏幕外飞进来。
 *
 * 分两波而不是一波：单波看起来像一次性喷溅，第二波更散更慢，才有“炸开”的层次。
 *
 * @param anchor - 粒子爆发原点所在的元素。
 * @param style - 配色与形状。
 * @returns 无返回值。
 * @example
 * burst(anchor, { colors: ["#10b981"], shapes: ["square"], flat: true });
 */
export function burst(anchor: HTMLElement, style: BurstStyle): void {
  const rect = anchor.getBoundingClientRect();
  const origin = {
    x: (rect.left + rect.width / 2) / window.innerWidth,
    y: (rect.top + rect.height / 2) / window.innerHeight,
  };

  const base = {
    origin,
    colors: style.colors,
    shapes: style.shapes,
    flat: style.flat ?? false,
    disableForReducedMotion: true,
    zIndex: 2147483647,
  } as const;

  void confetti({
    ...base,
    particleCount: style.particleCount ?? 18,
    spread: 55,
    startVelocity: 22,
    scalar: 0.62,
    ticks: 70,
    gravity: 0.9,
  });

  window.setTimeout(() => {
    void confetti({
      ...base,
      origin: { x: origin.x, y: origin.y - 0.02 },
      particleCount: 10,
      spread: 95,
      startVelocity: 14,
      scalar: 0.45,
      ticks: 90,
      gravity: 0.7,
    });
  }, 120);
}
