import { DEFAULT_THEME, isTheme, type ThemeId } from "@/domain/theme";
import { animate, EASE, prefersReducedMotion } from "./motionCore";
import { playFailureSound, playThemeSound } from "./sound";
import { playThemeEffect } from "./themeEffects";

/**
 * 读取当前生效的主题。
 *
 * 以 `<html data-theme>` 为准而不是 settingsForm 的状态：动效模块只关心
 * 「屏幕上现在是什么主题」，预览时也可能与已保存的主题不同。
 *
 * @returns 合法的主题；属性缺失或非法时回退默认主题。
 */
function currentTheme(): ThemeId {
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : DEFAULT_THEME;
}

/**
 * 弹窗入场：卡片整体先出现，各区块与语言按钮错峰跟进。
 *
 * @remarks 尊重 reduced-motion，直接跳过动画。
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

  // 4 个区块错峰 45ms，入场约 500ms 收尾。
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
        // 延迟期间先按第一帧显示，否则区块会先亮起再突然消失。
        fill: "backwards",
      },
    );
  });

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

// 连点会重播同一组类名：先清掉上一轮的收尾定时器，避免它提前摘掉新一轮的类。
let sweepTimer = 0;

let celebrateTimer = 0;

/**
 * 复制成功的完整反馈：音效、按钮回弹、扫光、卡片庆祝与主题专属效果。
 *
 * 音效先于 reduced-motion 判断——少看动画不等于静音。
 * 收尾定时器在重播前会被清掉，连点复制不会互相掐断动画。
 *
 * @param anchor 触发复制的按钮，用作缩放、扫光与粒子爆发的锚点。
 */
export function playCopySuccess(anchor: HTMLElement): void {
  // 先出声再判断 reduced-motion：少看动画不等于静音。
  playThemeSound(currentTheme());

  if (prefersReducedMotion()) return;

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

  // 先摘类再强制重排，连续点击也能重播同一段 CSS 动画。
  anchor.classList.remove("is-sweeping");
  void anchor.offsetWidth;
  anchor.classList.add("is-sweeping");
  window.clearTimeout(sweepTimer);
  sweepTimer = window.setTimeout(() => {
    anchor.classList.remove("is-sweeping");
    sweepTimer = 0;
  }, 620);

  const card = anchor.closest<HTMLElement>(".card");
  if (card) {
    card.classList.add("is-celebrating");
    window.clearTimeout(celebrateTimer);
    celebrateTimer = window.setTimeout(() => {
      card.classList.remove("is-celebrating");
      celebrateTimer = 0;
    }, 720);
  }

  playThemeEffect(currentTheme(), anchor);
}

/**
 * 主题预览：只播放指定主题的反馈，不改变当前主题。
 *
 * @param theme 要预演的主题。
 * @param anchor 反馈锚点，通常是按钮本身。
 */
export function playThemePreview(theme: ThemeId, anchor: HTMLElement): void {
  playThemeSound(theme);

  if (prefersReducedMotion()) return;

  playThemeEffect(theme, anchor);
}

/**
 * 复制失败的反馈：失败音 + 卡片左右轻抖。
 *
 * @remarks 失败音不受 reduced-motion 影响，用户需要明确的听觉信号。
 */
export function playCopyFailure(): void {
  // 失败也出声：听觉不受 reduced-motion 影响。
  playFailureSound();

  if (prefersReducedMotion()) return;

  const card = document.querySelector<HTMLElement>(".card");
  if (!card) return;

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
 * 语言菜单展开：面板下坠回弹，菜单项自左依次滑入。
 *
 * @param menu 语言菜单容器。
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
 * 语言菜单收起：等淡出动画结束后再切到隐藏态。
 *
 * 用 `finish` 而不是 `cancel` 收尾：动画若被打断，不应把菜单强行塞回隐藏态，
 * 否则会与「重新打开」的动画抢状态。reduced-motion 下直接回调。
 *
 * @param menu 语言菜单容器。
 * @param onHidden 动画结束（或跳过动画）后执行，通常是加 `.hidden`。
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

  // 用 finish 而非取消：动画被打断时不该把菜单塞回隐藏态。
  animation.addEventListener(
    "finish",
    () => {
      // 撤掉 forwards 的最后一帧，再把显示权交还 .hidden。
      animation.cancel();
      onHidden();
    },
    { once: true },
  );
}

/**
 * 切换语言后让所有静态文案轻微淡入，制造「整页刷新」的观感。
 *
 * @remarks 节点较多，用 6ms 的递增延迟形成从左到右的波纹。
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
