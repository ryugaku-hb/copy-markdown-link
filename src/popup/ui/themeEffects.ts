import type { ThemeId } from "../../domain/theme";
import { animate, burst, EASE } from "./motionCore";
import { typeOutStatus } from "./typingStatus";

/** 默认主题的粒子配色：绿系 + 一点琥珀色。 */
const DEFAULT_COLORS = ["#10b981", "#34d399", "#a7f3d0", "#fbbf24"];

/** 像素主题的粒子配色，取自像素风插画的四种基色。 */
const PIXEL_COLORS = ["#2f7d4f", "#b45309", "#221f17", "#fdf6e3"];

/** 孟菲斯主题散开的一组几何图形，按顺序从左上到右铺开。 */
const MEMPHIS_SHAPES = [
  { d: "M7 0a7 7 0 1 0 0 14a7 7 0 1 0 0-14", fill: "#ff5a7a" },
  { d: "M7 0 14 13H0Z", fill: "#ffd84d" },
  { d: "M0 0h12v12H0Z", fill: "#2f6bff" },
  { d: "M0 4 4 0l4 4 4-4", fill: "none" },
  { d: "M2 2h10v10H2Z", fill: "#ffd84d" },
  { d: "M7 0 14 7 7 14 0 7Z", fill: "#ff5a7a" },
  { d: "M3.5 3.5h7v7h-7Z", fill: "#14161a" },
] as const;

/** 以效果层坐标系记录锚点位置，供粒子从按钮中心散开。 */
interface Spot {
  card: HTMLElement;

  centerX: number;

  centerY: number;

  top: number;

  bottom: number;

  left: number;

  right: number;
}

/**
 * 计算锚点相对于效果层的坐标。
 *
 * @param anchor 触发反馈的元素。
 * @param layer 挂在该卡片内的绝对定位效果层。
 * @returns 锚点坐标；锚点不在 `.card` 内时返回 `null`。
 */
function spotOf(anchor: HTMLElement, layer: HTMLElement): Spot | null {
  const card = anchor.closest<HTMLElement>(".card");
  if (!card) return null;

  const frame = layer.getBoundingClientRect();
  const box = anchor.getBoundingClientRect();

  return {
    card,
    centerX: box.left - frame.left + box.width / 2,
    centerY: box.top - frame.top + box.height / 2,
    top: box.top - frame.top,
    bottom: box.bottom - frame.top,
    left: box.left - frame.left,
    right: box.right - frame.left,
  };
}

/**
 * 在卡片里创建一次性的特效层。
 *
 * 层本身对读屏隐藏（`aria-hidden`），结束后整层移除，不留在 DOM 里。
 *
 * @param card 承载特效的卡片元素。
 * @returns 已挂载的效果层。
 */
function createLayer(card: HTMLElement): HTMLElement {
  const layer = document.createElement("div");
  layer.className = "fx-layer";
  layer.setAttribute("aria-hidden", "true");
  card.append(layer);
  return layer;
}

/**
 * 延迟移除特效层。
 *
 * @param layer 要移除的效果层。
 * @param delay 延迟毫秒数，需不短于该层最长动画的收尾时间。
 */
function dispose(layer: HTMLElement, delay: number): void {
  window.setTimeout(() => layer.remove(), delay);
}

/**
 * 生成一个孟菲斯风格的小图形（内联 SVG）。
 *
 * @param d SVG path 数据。
 * @param fill 填充色；`none` 表示只画描边。
 */
function glyph(d: string, fill: string): string {
  return `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="${d}" fill="${fill}" stroke="#14161a" stroke-width="1.5" stroke-linejoin="miter" /></svg>`;
}

/**
 * 孟菲斯主题：几何图形从按钮中心向四周散开并旋转。
 *
 * @param anchor 复制按钮或预览锚点。
 */
function scatterShapes(anchor: HTMLElement): void {
  const card = anchor.closest<HTMLElement>(".card");
  if (!card) return;

  const layer = createLayer(card);
  const spot = spotOf(anchor, layer);
  if (!spot) {
    layer.remove();
    return;
  }
  const last = MEMPHIS_SHAPES.length - 1;

  // 统一用 translate() 拼位移，保证每帧函数个数一致，插值不跳。
  const frame = (x: number, y: number, spin: number, scale: number) =>
    `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${spin}deg) scale(${scale})`;

  MEMPHIS_SHAPES.forEach((shape, index) => {
    const angle = ((-200 + (index * 180) / last) * Math.PI) / 180;
    // 半径 66–82 正好落在主题区与复制按钮之间的空档。
    const distance = 66 + (index % 3) * 8;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance;
    const spin = index % 2 === 0 ? 70 : -55;

    const el = document.createElement("span");
    el.className = "fx-shape";
    el.style.left = `${spot.centerX}px`;
    el.style.top = `${spot.centerY}px`;
    el.innerHTML = glyph(shape.d, shape.fill);
    layer.append(el);

    // 缓动挂在关键帧上；挂在整段会把 380ms 处推到 0.95，粒子没散开就淡出。
    const snap = "cubic-bezier(0.2, 0.85, 0.3, 1)";
    animate(
      el,
      [
        { transform: frame(0, 0, 0, 0.55), opacity: 0, easing: snap },
        {
          transform: frame(dx * 0.35, dy * 0.35, spin * 0.4, 1),
          opacity: 1,
          offset: 0.16,
          easing: snap,
        },
        { transform: frame(dx, dy, spin, 1), opacity: 1, offset: 0.88 },
        { transform: frame(dx * 1.04, dy * 1.04, spin, 0.94), opacity: 0 },
      ],
      {
        duration: 520,
        // 18ms 错峰，否则像一张贴图整体散开。
        delay: index * 18,
        fill: "forwards",
      },
    );
  });

  animate(layer, [{ opacity: 1 }, { opacity: 0 }], {
    duration: 140,
    delay: 500,
    easing: "ease-out",
    fill: "forwards",
  });

  dispose(layer, 720);
}

/**
 * 包豪斯主题：按钮表面先画出网格，再由红色墨块从左向右压满后抽走。
 *
 * @param anchor 复制按钮。
 */
function inkGrid(anchor: HTMLElement): void {
  // 舞台挂按钮上：inset:0 即 padding box，坐标不用换算，也不受卡片入场缩放影响。
  const stage = document.createElement("div");
  stage.className = "fx-stage";
  anchor.append(stage);

  const width = anchor.clientWidth;
  const height = anchor.clientHeight;

  // 10 列网格只画 9 条竖线（两端是按钮边缘）。
  const COLUMNS = 10;
  for (let i = 1; i < COLUMNS; i += 1) {
    const line = document.createElement("span");
    line.className = "fx-grid-v";
    line.style.left = `${((width / COLUMNS) * i).toFixed(2)}px`;
    stage.append(line);
    animate(line, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
      duration: 200,
      delay: i * 13,
      easing: EASE.out,
      fill: "both",
    });
  }

  // 3 行网格只画中间 2 条横线。
  const ROWS = 3;
  for (let i = 1; i < ROWS; i += 1) {
    const line = document.createElement("span");
    line.className = "fx-grid-h";
    line.style.top = `${((height / ROWS) * i).toFixed(2)}px`;
    stage.append(line);
    animate(line, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: 200,
      delay: 40 + i * 26,
      easing: EASE.out,
      fill: "both",
    });
  }

  // 缓动写在关键帧上；写进 options 会作用于整段，把 0.16 的停顿拉歪。
  const plate = document.createElement("span");
  plate.className = "fx-ink";
  stage.append(plate);
  animate(
    plate,
    [
      {
        clipPath: "inset(0 100% 0 0)",
        easing: "cubic-bezier(0.65, 0, 0.35, 1)",
      },
      { clipPath: "inset(0 100% 0 0)", offset: 0.16 },
      { clipPath: "inset(0 0 0 0)" },
    ],
    { duration: 340, delay: 250, fill: "both" },
  );

  const seam = document.createElement("span");
  seam.className = "fx-ink-seam";
  stage.append(seam);
  animate(seam, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
    duration: 180,
    delay: 560,
    easing: EASE.out,
    fill: "both",
  });

  // 白字抄按钮的计算样式，字号字距一致，换字不跳版。
  const label = document.createElement("span");
  label.className = "fx-ink-label";
  label.textContent = (anchor.textContent ?? "").trim();
  const btnStyle = getComputedStyle(anchor);
  label.style.font = `${btnStyle.fontWeight} ${btnStyle.fontSize}/1 ${btnStyle.fontFamily}`;
  label.style.letterSpacing = btnStyle.letterSpacing;
  stage.append(label);
  animate(label, [{ opacity: 0 }, { opacity: 1 }], {
    duration: 160,
    delay: 600,
    easing: EASE.out,
    fill: "both",
  });

  const swatches = document.createElement("span");
  swatches.className = "fx-swatches";
  ["#d4372b", "#f0b429", "#1f4fa3"].forEach((color) => {
    const dot = document.createElement("i");
    dot.className = "fx-swatch";
    dot.style.background = color;
    swatches.append(dot);
  });
  stage.append(swatches);
  animate(swatches, [{ opacity: 0 }, { opacity: 1 }], {
    duration: 120,
    delay: 640,
    easing: EASE.out,
    fill: "both",
  });

  // 黑版压满停 0.8s 再向右抽走；不淡出，半透明黑压在红底上会发浑。
  animate(
    stage,
    [{ transform: "translateX(0)" }, { transform: "translateX(102%)" }],
    {
      duration: 220,
      delay: 1420,
      easing: EASE.in,
      fill: "forwards",
    },
  );

  dispose(stage, 1660);
}

/**
 * 手册主题：一条写有 COPIED 的标签带从左侧扫过按钮再滑出。
 *
 * @param anchor 复制按钮。
 */
function tapeLabel(anchor: HTMLElement): void {
  // 挂在按钮里而非卡片上，斜切两端才会被按钮圆角裁干净。
  const stage = document.createElement("div");
  stage.className = "fx-stage";
  anchor.append(stage);

  const tape = document.createElement("div");
  tape.className = "fx-tape";
  tape.innerHTML =
    '<span class="fx-tape-text">COPIED</span><span class="fx-tape-mark">✓</span>';
  stage.append(tape);

  animate(
    tape,
    [
      {
        transform: "translateX(-104%)",
        easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
      },
      {
        transform: "translateX(0%)",
        offset: 0.34,
        easing: "cubic-bezier(0.55, 0, 0.85, 0.4)",
      },
      {
        transform: "translateX(0%)",
        offset: 0.72,
        easing: "cubic-bezier(0.55, 0, 0.85, 0.4)",
      },
      { transform: "translateX(104%)" },
    ],
    { duration: 880, fill: "both" },
  );

  dispose(stage, 960);
}

/**
 * 按主题播放复制反馈的专属效果。
 *
 * 音效由 motion 层负责，这里只处理视觉部分；每个主题的效果都是
 * 「一次性、结束即清理」，不改变按钮的常驻样式。
 *
 * @param theme 要播放效果的主题。
 * @param anchor 反馈锚点，通常是复制按钮。
 */
export function playThemeEffect(theme: ThemeId, anchor: HTMLElement): void {
  switch (theme) {
    case "pixel":
      burst(anchor, {
        colors: PIXEL_COLORS,
        shapes: ["square"],
        flat: true,
        particleCount: 14,
      });
      return;

    case "receipt":
      typeOutStatus(anchor);
      return;

    case "memphis":
      scatterShapes(anchor);
      return;

    case "bauhaus":
      inkGrid(anchor);
      return;

    case "manual":
      tapeLabel(anchor);
      return;

    case "default":
      burst(anchor, { colors: DEFAULT_COLORS });
      return;
  }
}
