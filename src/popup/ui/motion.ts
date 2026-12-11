/**
 * 弹窗动效层：通用节奏。
 *
 * 为什么单独拆一层：
 * 1. 动效属于“体验”，不属于“逻辑”。混在 `PopupApp` 里会让复制流程的主线读不清；
 * 2. `prefers-reduced-motion` 只在这一层判断一次，业务代码不必到处关心无障碍设置；
 *    唯一的例外是声音——它属于听觉通道，不随这个视觉偏好一起关闭（见 `playCopySuccess`）；
 * 3. 动效实现被关在这一层里，将来换方案不必动业务代码。
 *
 * 三个文件的分工：
 * - `motionCore.ts`：缓动常量、`animate()` 封装、粒子爆发——两边都要用的底座；
 * - 本文件：与主题无关的节奏，入场、按钮回弹、扫光、失败抖动、菜单与文案过渡；
 * - `themeEffects.ts`：六款主题各自的“复制成功”回礼，按当前主题分派。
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
 * 所有动效都遵循一条底线：**动效只作用于视觉，不改变布局尺寸**，
 * 因此动画进行中不会出现按钮跳动、文字换行错位这类问题。
 */

import { DEFAULT_THEME, isTheme, type ThemeId } from "@/domain/theme";
import { animate, EASE, prefersReducedMotion } from "./motionCore";
import { playFailureSound, playThemeSound } from "./sound";
import { playThemeEffect } from "./themeEffects";

/**
 * 读取当前主题。
 *
 * 主题挂在 `<html data-theme>` 上（见 `theme.css`），这里直接从 DOM 读，
 * 免得动效层再依赖一遍设置对象；值缺失或非法时按默认主题处理。
 *
 * @returns 当前生效的主题标识。
 */
function currentTheme(): ThemeId {
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : DEFAULT_THEME;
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
 * 3. 卡片外圈泛一次光，再交给当前主题给出自己的那一下（粒子、音符、打字、几何件……）。
 *
 * 第三步是本层与主题的接缝：通用节奏只管表达“被接收了”，
 * 至于“用什么方式庆祝”由 `themeEffects.ts` 按主题决定。
 *
 * 另外，进入本函数的第一件事是播放当前主题的音效。声音不受“减少动态效果”影响，
 * 因此它在判断之前起播：开了该设置的人看不到动画，依然听得见“复制好了”。
 *
 * @param anchor - 触发动效的按钮，也是主题反馈的坐标原点。
 * @returns 无返回值。
 * @example
 * playCopySuccess(elements.copyBtn);
 */
export function playCopySuccess(anchor: HTMLElement): void {
  // 先出声，再判断要不要动：`prefers-reduced-motion` 表达的是“少看动画”，
  // 不是“别出声”，所以声音必须放在下面那个 return 之前。
  // 顺带一个好处——声音和动画都从这一行起算，仍然落在同一拍上。
  // （原先这一步在 `playThemeEffect()` 内部，位于 return 之后，
  //  等于给开了“减少动态效果”的人静音。）
  playThemeSound(currentTheme());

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

  playThemeEffect(currentTheme(), anchor);
}

/**
 * 预览某一款主题的“复制成功”回礼，不动剪贴板、不算一次复制。
 *
 * @remarks
 * 只演主题自己的那一段（粒子、走纸、几何件、黑墨、标签带），
 * 不演按钮回弹与光扫——那两下是“这次点击生效了”的意思，
 * 用在预览里会让人以为真的复制了一次。
 *
 * 声音照旧先播：想听主题音效的人，不必真的复制一次才能听到；
 * 而“减少动态效果”只拦画面，不拦声音。
 *
 * @param theme - 要预览的主题，通常是刚双击的那一枚。
 * @param anchor - 承载效果的按钮，用复制按钮才与真实结果一致。
 * @returns 无返回值。
 * @example
 * playThemePreview("pixel", elements.copyBtn);
 */
export function playThemePreview(theme: ThemeId, anchor: HTMLElement): void {
  playThemeSound(theme);

  if (prefersReducedMotion()) return;

  playThemeEffect(theme, anchor);
}

/**
 * 播放“复制失败”的抖动。
 *
 * 用 4 段短位移拼出左右衰减的抖动，比单纯变色更容易被余光捕捉到，
 * 又不像整张卡片弹跳那样夸张——失败提示应当被注意到，但不该吓人。
 *
 * 抖动之外还配一记下沉的钝响（见 `playFailureSound`），把“失败”从视觉通道
 * 延伸到听觉通道：成功音全是上行的，往下坠的那一声不必听清也能分出成败。
 *
 * @returns 无返回值。
 * @example
 * // 在 catch 分支里，展示错误状态之后调用
 * playCopyFailure();
 */
export function playCopyFailure(): void {
  // 失败也要出声，理由与成功相同：听觉不该被“减少动态效果”一起关掉。
  // 而且这是唯一一条“坏消息”，眼睛还在看提示文字时，耳朵已经知道没成了。
  playFailureSound();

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
