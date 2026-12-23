import confetti from "canvas-confetti";

export const EASE = {
  outStrong: "cubic-bezier(0.215, 0.61, 0.355, 1)",

  out: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",

  in: "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
} as const;

const running = new WeakMap<Element, Animation>();

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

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

export interface BurstStyle {
  colors: string[];

  shapes?: confetti.Options["shapes"];

  flat?: boolean;

  particleCount?: number;
}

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
