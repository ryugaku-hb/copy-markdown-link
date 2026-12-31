import confetti from "canvas-confetti";

/** 动效统一使用的缓动曲线：强出场、常规出场与退场。 */
export const EASE = {
  outStrong: "cubic-bezier(0.215, 0.61, 0.355, 1)",

  out: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",

  in: "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
} as const;

// 记录每个元素当前正在播的动画，重播前先取消，避免同一元素上动画叠加。
const running = new WeakMap<Element, Animation>();

/**
 * 读取系统的「减弱动态效果」偏好。
 *
 * @returns 用户要求减少动效时为 `true`。
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 播放 Web Animations，并保证同一元素同一时刻只有一段动画。
 *
 * 新动画会取消旧的；登记只在「自己仍是最新那段」时才清除，
 * 防止旧动画的 finish 回调把新动画的登记删掉。
 *
 * @param el 目标元素。
 * @param keyframes 关键帧。
 * @param options 时长、缓动等选项。
 * @returns 已开始播放的动画对象。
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

/** 一次粒子爆发的可配置项；颜色必填，形状与数量有默认值。 */
export interface BurstStyle {
  colors: string[];

  shapes?: confetti.Options["shapes"];

  flat?: boolean;

  particleCount?: number;
}

/**
 * 以元素中心为原点放两波粒子（第二波更散、更慢）。
 *
 * 原点按视口尺寸归一化，因为 canvas-confetti 要求 0–1 的相对坐标。
 *
 * @param anchor 爆发中心对应的元素。
 * @param style 色彩、形状与数量。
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
