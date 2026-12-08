/**
 * 弹窗动效层。
 *
 * 为什么单独拆一层：
 * 1. 动效属于“体验”，不属于“逻辑”。混在 `PopupApp` 里会让复制流程的主线读不清；
 * 2. `prefers-reduced-motion` 只在这一层判断一次，业务代码不必到处关心无障碍设置；
 * 3. 将来换动效库时，改动面被限制在这一个文件里。
 *
 * 库的分工：
 * - **GSAP** 负责编排：入场错峰、菜单弹性展开、错误抖动、切换语言时的文案过渡。
 *   这些用原生 CSS 写要维护一堆关键帧和延迟，用 timeline / stagger / elastic 缓动几行就能表达。
 * - **canvas-confetti** 只管“复制成功”那一刻的粒子爆发。它 3KB，用一个 canvas 画完所有粒子，
 *   比用 DOM 造几十个 span 再逐个动画便宜得多，也不会污染布局。
 *
 * 所有动效都遵循一条底线：**动效只作用于视觉，不改变布局尺寸**，
 * 因此动画进行中不会出现按钮跳动、文字换行错位这类问题。
 */

import confetti from "canvas-confetti";
import gsap from "gsap";

/** 粒子配色：与按钮主色、状态成功色同源，另加一点暖黄做点缀。 */
const PARTICLE_COLORS = ["#10b981", "#34d399", "#a7f3d0", "#fbbf24"];

/**
 * 判断用户是否开启了系统级的“减少动态效果”。
 *
 * 开启后本模块的所有函数都直接返回，界面变成“瞬间到位”，
 * 不做淡入、不做位移、也不放粒子。
 *
 * @returns 需要减少动态效果时返回 `true`。
 * @example
 * if (prefersReducedMotion()) return;
 */
function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 播放弹窗入场动画。
 *
 * 节奏是“卡片先出现，内容再跟上”：卡片本身 340ms 淡入并轻微放大，
 * 内部区块（页头、表单、按钮组、版本号）以 45ms 的间隔依次上浮。
 * 这比整块一起淡入更像一个被展开的界面，而不是一张被贴上去的图。
 *
 * @returns 无返回值。
 * @example
 * // 初始化完成、文案与表单都已填好后调用
 * playIntro();
 */
export function playIntro(): void {
  if (prefersReducedMotion()) return;

  const card = document.querySelector<HTMLElement>(".card");
  if (!card) return;

  gsap.from(card, {
    autoAlpha: 0,
    scale: 0.97,
    y: 10,
    duration: 0.34,
    ease: "power3.out",
    clearProps: "opacity,visibility,transform",
  });

  // 区块错峰：4 个区块 × 45ms，整段入场约 500ms 收尾，不会让用户等。
  gsap.from(
    card.querySelectorAll<HTMLElement>(
      ".header, .field, .copy-group, .version-slot",
    ),
    {
      autoAlpha: 0,
      y: 8,
      duration: 0.3,
      stagger: 0.045,
      delay: 0.08,
      ease: "power2.out",
      clearProps: "opacity,visibility,transform",
    },
  );

  // 语言按钮从右侧轻轻滑入，暗示它是“可点的入口”，而不是标题的一部分。
  const localeBtn = card.querySelector<HTMLElement>(".locale-btn");
  if (localeBtn) {
    gsap.from(localeBtn, {
      autoAlpha: 0,
      x: 6,
      duration: 0.28,
      delay: 0.18,
      ease: "power2.out",
      clearProps: "opacity,visibility,transform",
    });
  }
}

/**
 * 播放“复制成功”的庆祝动效。
 *
 * 三件事同时发生：
 * 1. 按钮被按下再弹回（elastic 回弹），给出“操作被接收”的物理反馈；
 * 2. 一道高光从按钮左侧扫过（CSS 动画，这里只负责加/摘类）；
 * 3. 卡片外圈泛一次绿光，并从按钮中心炸出两波粒子。
 *
 * 粒子分两波而不是一波：单波看起来像一次性喷溅，两波（第二波更散更慢）才有“炸开”的层次。
 *
 * @param anchor - 触发动效的按钮，粒子的爆发原点取它的中心。
 * @returns 无返回值。
 * @example
 * playCopySuccess(elements.copyBtn);
 */
export function playCopySuccess(anchor: HTMLElement): void {
  if (prefersReducedMotion()) return;

  // 按下再回弹。clearProps 收尾，避免残留的 inline transform 压住 hover 的位移。
  gsap.fromTo(
    anchor,
    { scale: 0.955 },
    {
      scale: 1,
      duration: 0.55,
      ease: "elastic.out(1, 0.42)",
      overwrite: true,
      clearProps: "transform",
    },
  );

  // 光扫：先摘类并强制重排，保证连续点击两次也能重新播放同一段 CSS 动画。
  anchor.classList.remove("is-sweeping");
  void anchor.offsetWidth;
  anchor.classList.add("is-sweeping");
  window.setTimeout(() => anchor.classList.remove("is-sweeping"), 620);

  const card = anchor.closest<HTMLElement>(".card");
  if (card) {
    card.classList.add("is-celebrating");
    window.setTimeout(() => card.classList.remove("is-celebrating"), 720);
  }

  burstFrom(anchor);
}

/**
 * 从元素中心炸出两波粒子。
 *
 * 坐标要换算成 0~1 的比例：`canvas-confetti` 用的是视口相对坐标，
 * 而弹窗只有 320px 宽，直接传像素会让粒子从屏幕外飞进来。
 *
 * @param anchor - 粒子爆发原点所在的元素。
 * @returns 无返回值。
 */
function burstFrom(anchor: HTMLElement): void {
  const rect = anchor.getBoundingClientRect();
  const origin = {
    x: (rect.left + rect.width / 2) / window.innerWidth,
    y: (rect.top + rect.height / 2) / window.innerHeight,
  };

  const base = {
    origin,
    colors: PARTICLE_COLORS,
    disableForReducedMotion: true,
    zIndex: 2147483647,
  } as const;

  void confetti({
    ...base,
    particleCount: 18,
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

/**
 * 播放“复制失败”的抖动。
 *
 * 用 4 段短位移拼出左右衰减的抖动，比单纯变色更容易被余光捕捉到，
 * 又不像整张卡片弹跳那样夸张——失败提示应当被注意到，但不该吓人。
 *
 * @returns 无返回值。
 * @example
 * // 在 catch 分支里，展示错误状态之后调用
 * playCopyFailure();
 */
export function playCopyFailure(): void {
  if (prefersReducedMotion()) return;

  const card = document.querySelector<HTMLElement>(".card");
  if (!card) return;

  gsap
    .timeline()
    .to(card, { x: -4, duration: 0.07, ease: "power2.out" })
    .to(card, { x: 3, duration: 0.07 })
    .to(card, { x: -2, duration: 0.07 })
    .to(card, {
      x: 0,
      duration: 0.14,
      ease: "power2.out",
      clearProps: "transform",
    });
}

/**
 * 播放语言菜单的展开动画。
 *
 * 菜单从按钮右下方“钻出来”：起点缩放 0.95 略小、位置上移 6px，
 * 用 `back.out` 收尾，末尾会有一点点过冲，读起来是弹性的而不是生硬的线性展开。
 * 菜单项再以 22ms 的间隔依次从左侧滑入，五个选项像被逐个推出来。
 *
 * @param menu - 语言菜单容器（调用前 `.hidden` 已被摘掉）。
 * @returns 无返回值。
 * @example
 * menu.classList.remove("hidden");
 * playMenuOpen(menu);
 */
export function playMenuOpen(menu: HTMLElement): void {
  if (prefersReducedMotion()) return;

  gsap.fromTo(
    menu,
    { autoAlpha: 0, y: -6, scale: 0.95 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.24,
      ease: "back.out(2)",
      overwrite: true,
      clearProps: "visibility",
    },
  );

  gsap.fromTo(
    menu.querySelectorAll<HTMLElement>(".locale-item"),
    { autoAlpha: 0, x: -5 },
    {
      autoAlpha: 1,
      x: 0,
      duration: 0.2,
      stagger: 0.022,
      delay: 0.04,
      ease: "power2.out",
      overwrite: true,
      clearProps: "opacity,visibility,transform",
    },
  );
}

/**
 * 播放语言菜单的收起动画。
 *
 * 收起比展开快得多（130ms，`power2.in` 加速离场）：展开可以慢慢看清楚，
 * 收起只是在“我改主意了”，拖慢会显得黏。
 *
 * @param menu - 语言菜单容器。
 * @param onHidden - 动画结束后的回调，骨架里负责真正加回 `.hidden`。
 * @returns 无返回值。
 * @example
 * playMenuClose(menu, () => menu.classList.add("hidden"));
 */
export function playMenuClose(menu: HTMLElement, onHidden: () => void): void {
  if (prefersReducedMotion()) {
    onHidden();
    return;
  }

  gsap.to(menu, {
    autoAlpha: 0,
    y: -4,
    scale: 0.97,
    duration: 0.13,
    ease: "power2.in",
    overwrite: true,
    onComplete: onHidden,
  });
}

/**
 * 播放切换语言时的文案过渡。
 *
 * 文案是 `textContent` 直接替换的，若不处理会“硬切”，视觉上像闪了一下。
 * 这里让所有带 `data-i18n*` 的节点从 0.25 透明度、1px 位移淡回原位，
 * 同时让语言短码单独弹一下，明确指出“变的是这一项”。
 *
 * @returns 无返回值。
 * @example
 * applyLocale(locale);
 * playLocaleSwap();
 */
export function playLocaleSwap(): void {
  if (prefersReducedMotion()) return;

  gsap.fromTo(
    document.querySelectorAll<HTMLElement>(
      "[data-i18n], [data-i18n-placeholder]",
    ),
    { autoAlpha: 0.25, y: 1 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 0.26,
      stagger: 0.006,
      ease: "power2.out",
      overwrite: true,
      clearProps: "opacity,visibility,transform",
    },
  );

  const code = document.querySelector<HTMLElement>("#localeCode");
  if (code) {
    gsap.fromTo(
      code,
      { scale: 0.7 },
      {
        scale: 1,
        duration: 0.36,
        ease: "back.out(3)",
        overwrite: true,
        clearProps: "transform",
      },
    );
  }
}
