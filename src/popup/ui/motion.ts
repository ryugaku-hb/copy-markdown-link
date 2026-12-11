/**
 * 弹窗动效层。
 *
 * 为什么单独拆一层：
 * 1. 动效属于“体验”，不属于“逻辑”。混在 `PopupApp` 里会让复制流程的主线读不清；
 * 2. `prefers-reduced-motion` 只在这一层判断一次，业务代码不必到处关心无障碍设置；
 * 3. 动效实现被关在这一个文件里，将来换方案不必动业务代码。
 *
 * 技术选型：全部用浏览器原生的 **Web Animations API**（`Element.animate`）。
 * 早先用的是 GSAP，但这里总共只有五段动画、只用到 from / fromTo / timeline / stagger
 * 四种能力，却要多打约 70 kB 的脚本——对一个“打开、复制、立刻关”的弹窗不划算。
 * 原生 API 零额外体积，而 Chrome 扩展本来就不需要考虑老浏览器兼容。
 *
 * 没有内置缓动的两处（`elastic`、`back.out`）用多段关键帧近似：
 * 先冲过头一点、再回一点、最后落位，肉眼几乎看不出与原版动画的差别。
 *
 * 另外，GSAP 的 `clearProps` 在这里也不需要了：原生动画只要不设 `fill: forwards`，
 * 播完就自动回到样式表里的值，不会留下内联样式。
 *
 * **canvas-confetti** 保留：它只管“复制成功”那一刻的粒子爆发，3 kB，
 * 用一个 canvas 画完所有粒子，比用 DOM 造几十个 span 再逐个动画便宜得多，
 * 也不会污染布局。
 *
 * 所有动效都遵循一条底线：**动效只作用于视觉，不改变布局尺寸**，
 * 因此动画进行中不会出现按钮跳动、文字换行错位这类问题。
 */

import confetti from "canvas-confetti";

/** 粒子配色：与按钮主色、状态成功色同源，另加一点暖黄做点缀。 */
const PARTICLE_COLORS = ["#10b981", "#34d399", "#a7f3d0", "#fbbf24"];

/**
 * 缓动常量。
 *
 * 注释里保留了当初 GSAP 的写法，方便对照“这里原来是什么手感”。
 * 值都是标准 CSS 缓动函数，直接交给 `Element.animate` 的 `easing`。
 */
const EASE = {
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
 * 在元素上播放一段关键帧动画，并自动处理“重播前先停下来”。
 *
 * 同时是一个薄封装：把 `Element.animate` 的 options 收窄成我们实际会用到的几项，
 * 免得每个调用点都写一遍 `fill` 与重播逻辑。
 *
 * @param el - 要动画的元素。
 * @param keyframes - 关键帧数组，`offset` 用 0~1 表示在时间轴上的位置。
 * @param options - 时长、延迟、缓动与填充模式，单位毫秒。
 * @returns 本次播放的动画对象，可用于监听结束。
 * @example
 * animate(menu, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
 */
function animate(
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

  animate(
    card,
    [
      { opacity: 0, transform: "translateY(10px) scale(0.97)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 340, easing: EASE.outStrong },
  );

  // 区块错峰：4 个区块 × 45ms，整段入场约 500ms 收尾，不会让用户等。
  const blocks = card.querySelectorAll<HTMLElement>(
    ".header, .field, .copy-group, .version-slot",
  );
  blocks.forEach((block, index) => {
    animate(
      block,
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 300,
        delay: 80 + index * 45,
        easing: EASE.out,
        // 延迟期间先按第一帧显示，否则区块会先亮着、再突然消失重来一遍。
        fill: "backwards",
      },
    );
  });

  // 语言按钮从右侧轻轻滑入，暗示它是“可点的入口”，而不是标题的一部分。
  const localeBtn = card.querySelector<HTMLElement>(".locale-btn");
  if (localeBtn) {
    animate(
      localeBtn,
      [
        { opacity: 0, transform: "translateX(6px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 280,
        delay: 180,
        easing: EASE.out,
        fill: "backwards",
      },
    );
  }
}

/**
 * 播放“复制成功”的庆祝动效。
 *
 * 三件事同时发生：
 * 1. 按钮被按下再弹回，给出“操作被接收”的物理反馈；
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

  // 按下再回弹：0.955 → 冲过头 → 回落 → 落位，四段拼出 elastic 的余振。
  animate(
    anchor,
    [
      { transform: "scale(0.955)", offset: 0 },
      { transform: "scale(1.026)", offset: 0.3 },
      { transform: "scale(0.993)", offset: 0.58 },
      { transform: "scale(1)", offset: 1 },
    ],
    { duration: 550, easing: "ease-in-out" },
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
 * 而弹窗只有 344px 宽，直接传像素会让粒子从屏幕外飞进来。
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

  // 段长比例对应原来的 70 / 70 / 70 / 140ms，总时长一致。
  animate(
    card,
    [
      { transform: "translateX(0)", offset: 0 },
      { transform: "translateX(-4px)", offset: 0.2 },
      { transform: "translateX(3px)", offset: 0.4 },
      { transform: "translateX(-2px)", offset: 0.6 },
      { transform: "translateX(0)", offset: 1 },
    ],
    { duration: 350, easing: "ease-in-out" },
  );
}

/**
 * 播放语言菜单的展开动画。
 *
 * 菜单从按钮右下方“钻出来”：起点缩放 0.95 略小、位置上移 6px，
 * 中途过冲到 1.012 再落回 1，末尾这一点点回弹就是原来的 `back.out` 手感。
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

  animate(
    menu,
    [
      { opacity: 0, transform: "translateY(-6px) scale(0.95)", offset: 0 },
      { opacity: 1, transform: "translateY(1px) scale(1.012)", offset: 0.62 },
      { opacity: 1, transform: "none", offset: 1 },
    ],
    { duration: 240, easing: EASE.out },
  );

  const items = menu.querySelectorAll<HTMLElement>(".locale-item");
  items.forEach((item, index) => {
    animate(
      item,
      [
        { opacity: 0, transform: "translateX(-5px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 200,
        delay: 40 + index * 22,
        easing: EASE.out,
        fill: "backwards",
      },
    );
  });
}

/**
 * 播放语言菜单的收起动画。
 *
 * 收起比展开快得多（130ms，加速离场）：展开可以慢慢看清楚，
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

  const animation = animate(
    menu,
    [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: "translateY(-4px) scale(0.97)" },
    ],
    { duration: 130, easing: EASE.in, fill: "forwards" },
  );

  // 用 finish 事件而不是取消：动画若被下一段（重新展开）打断，回调就不会执行，
  // 菜单也就不会在“正在展开”时被硬塞回隐藏状态。
  animation.addEventListener(
    "finish",
    () => {
      // 先撤掉 forwards 留下的最后一帧，再把显示权交还给样式表里的 `.hidden`
      animation.cancel();
      onHidden();
    },
    { once: true },
  );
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

  const nodes = document.querySelectorAll<HTMLElement>(
    "[data-i18n], [data-i18n-placeholder]",
  );
  nodes.forEach((node, index) => {
    animate(
      node,
      [
        { opacity: 0.25, transform: "translateY(1px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 260,
        // 6ms 的间隔很轻，读起来是一道扫过的波纹，而不是逐个“跳”一遍。
        delay: index * 6,
        easing: EASE.out,
        fill: "backwards",
      },
    );
  });

  const code = document.querySelector<HTMLElement>("#localeCode");
  if (code) {
    animate(
      code,
      [
        { transform: "scale(0.7)", offset: 0 },
        { transform: "scale(1.06)", offset: 0.6 },
        { transform: "scale(1)", offset: 1 },
      ],
      { duration: 360, easing: EASE.out },
    );
  }
}
