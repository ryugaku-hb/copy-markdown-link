import { DEFAULT_THEME, isTheme, type ThemeId } from "@/domain/theme";
import { animate, EASE, prefersReducedMotion } from "./motionCore";
import { playFailureSound, playThemeSound } from "./sound";
import { playThemeEffect } from "./themeEffects";

function currentTheme(): ThemeId {
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : DEFAULT_THEME;
}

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

export function playThemePreview(theme: ThemeId, anchor: HTMLElement): void {
  playThemeSound(theme);

  if (prefersReducedMotion()) return;

  playThemeEffect(theme, anchor);
}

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
