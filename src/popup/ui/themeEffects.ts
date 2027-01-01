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

/** 标签主题的像素对勾：7 列 × 5 行网格里的 12 块，顺序即落笔顺序。 */
const MANUAL_CHECK = [
  [3, 0],
  [4, 0],
  [4, 1],
  [4, 2],
  [4, 3],
  [3, 3],
  [3, 4],
  [2, 4],
  [2, 5],
  [1, 5],
  [1, 6],
  [0, 6],
] as const;

/** 标签主题向上炸开的硬边图形：警示黄、黑、白三色平涂，统一 16×16 视窗。 */
const MANUAL_GLYPHS = [
  '<circle cx="8" cy="8" r="5.6" fill="#f7c600" stroke="#111111" stroke-width="2"/>',
  '<path d="M8 1.4 14.8 13.8H1.2Z" fill="#f7c600" stroke="#111111" stroke-width="1.8"/><path d="M8 5.2v4M8 11.3v.1" stroke="#111111" stroke-width="1.8" stroke-linecap="square"/>',
  '<path d="M1.6 11.2a6.4 6.4 0 0 1 12.8 0Z" fill="#f7c600" stroke="#111111" stroke-width="2"/>',
  '<path d="M8 1.2 14.8 8 8 14.8 1.2 8Z" fill="#111111"/>',
  '<rect x="1.4" y="1.4" width="13.2" height="13.2" fill="#ffffff" stroke="#111111" stroke-width="2"/><path d="M4.2 5.4h7.6M4.2 8h7.6M4.2 10.6h4.6" stroke="#111111" stroke-width="1.8"/>',
  '<circle cx="8" cy="8" r="5.2" fill="none" stroke="#111111" stroke-width="2.4"/><circle cx="8" cy="8" r="2" fill="#f7c600"/>',
  '<path d="M6 1.4h4V6h4.6v4H10v4.6H6V10H1.4V6H6Z" fill="#f7c600" stroke="#111111" stroke-width="1.8"/>',
  '<path d="M8 0.8 9.7 6.3 15.2 8 9.7 9.7 8 15.2 6.3 9.7 0.8 8 6.3 6.3Z" fill="#111111"/>',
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
 * 标签主题（工业警示标签）：斜切警示黄板扫过按钮，12 块黑色方块按落笔顺序
 * 拼成像素对勾；拼完后四角弹出黑色套准标记，黄黑图形贴着按钮上方炸开，
 * 再让黄板扫出去。
 *
 * @param anchor 复制按钮。
 */
function checkPlate(anchor: HTMLElement): void {
  const card = anchor.closest<HTMLElement>(".card");
  if (!card) return;

  // 黄板留在按钮内，由按钮圆角裁干净。
  const stage = document.createElement("div");
  stage.className = "fx-stage";
  anchor.append(stage);

  // 0–190ms 扫入，停到 700ms 等对勾拼完，再用 300ms 扫出。
  const plate = document.createElement("span");
  plate.className = "fx-plate";
  stage.append(plate);
  animate(
    plate,
    [
      {
        transform: "translateX(-126%) skewX(-18deg)",
        offset: 0,
        easing: "cubic-bezier(0.2, 0.85, 0.25, 1)",
      },
      {
        transform: "translateX(0) skewX(-18deg)",
        offset: 0.19,
        easing: "ease-out",
      },
      {
        transform: "translateX(0) skewX(-18deg)",
        offset: 0.7,
        easing: "cubic-bezier(0.55, 0.05, 0.85, 0.45)",
      },
      { transform: "translateX(128%) skewX(-18deg)", offset: 1 },
    ],
    { duration: 1000, fill: "both" },
  );
  dispose(stage, 1060);

  const layer = createLayer(card);
  const spot = spotOf(anchor, layer);
  if (!spot) {
    layer.remove();
    return;
  }

  // 套准标记压在按钮四角外侧，稍错峰弹出，像印刷时逐角对位。
  const marks = [
    { x: spot.left - 4, y: spot.top - 4, spin: 0 },
    { x: spot.right + 4, y: spot.top - 4, spin: 90 },
    { x: spot.right + 4, y: spot.bottom + 4, spin: 180 },
    { x: spot.left - 4, y: spot.bottom + 4, spin: 270 },
  ];
  marks.forEach(({ x, y, spin }, index) => {
    const mark = document.createElement("span");
    mark.className = "fx-reg";
    mark.style.left = `${x}px`;
    mark.style.top = `${y}px`;
    mark.innerHTML =
      '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 9V1h8" /></svg>';
    layer.append(mark);

    // 角点旋转与缩放合进同一段 transform，四角共用一套关键帧。
    const frame = (turn: number, scale: number) =>
      `translate(-50%, -50%) rotate(${spin + turn}deg) scale(${scale})`;

    animate(
      mark,
      [
        {
          transform: frame(-45, 0.3),
          opacity: 0,
          easing: "cubic-bezier(0.2, 0.9, 0.3, 1)",
        },
        {
          transform: frame(6, 1.14),
          opacity: 1,
          offset: 0.56,
          easing: "ease-out",
        },
        { transform: frame(0, 1), opacity: 1, offset: 0.74 },
        { transform: frame(0, 0.36), opacity: 0, offset: 1 },
      ],
      { duration: 430, delay: 290 + index * 28, fill: "both" },
    );
  });

  // 8 个几何块贴着按钮上方扇形炸开，半径交错，避免排成一条弧。
  const last = MANUAL_GLYPHS.length - 1;
  MANUAL_GLYPHS.forEach((shape, index) => {
    const angle = ((-168 + (index * 156) / last) * Math.PI) / 180;
    const distance = 44 + (index % 3) * 8;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance;
    const spin = index % 2 === 0 ? 96 : -84;

    const bit = document.createElement("span");
    bit.className = "fx-bit";
    bit.style.left = `${spot.centerX}px`;
    bit.style.top = `${spot.centerY}px`;
    bit.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${shape}</svg>`;
    layer.append(bit);

    const frame = (x: number, y: number, turn: number, scale: number) =>
      `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`;

    animate(
      bit,
      [
        { transform: frame(0, 0, 0, 0.2), opacity: 0 },
        {
          transform: frame(dx * 0.68, dy * 0.68, spin * 0.62, 1.2),
          opacity: 1,
          offset: 0.3,
        },
        {
          transform: frame(dx, dy, spin, 1),
          opacity: 1,
          offset: 0.58,
          easing: "cubic-bezier(0.5, 0, 0.75, 0.5)",
        },
        {
          transform: frame(dx * 1.06, dy * 1.06, spin * 1.1, 0.5),
          opacity: 0,
        },
      ],
      {
        duration: 560,
        delay: 330 + index * 22,
        easing: "cubic-bezier(0.2, 0.85, 0.3, 1)",
        fill: "both",
      },
    );
  });

  // 像素对勾挂在卡片层，撑满按钮高度并溢出上下边缘，压住炸开的几何块。
  // 网格尺寸与 theme-effects.css 的 .fx-check / .fx-check-block 对齐。
  const BLOCK = 9;
  const check = document.createElement("span");
  check.className = "fx-check";
  check.style.left = `${spot.centerX - (7 * BLOCK) / 2}px`;
  check.style.top = `${spot.centerY - (5 * BLOCK) / 2}px`;
  layer.append(check);

  // 70–450ms 按落笔顺序逐块弹出，每块带一次过冲。
  MANUAL_CHECK.forEach(([row, col], index) => {
    const block = document.createElement("i");
    block.className = "fx-check-block";
    block.style.left = `${col * BLOCK}px`;
    block.style.top = `${row * BLOCK}px`;
    check.append(block);

    animate(
      block,
      [
        { transform: "translateY(8px) scale(0.2)", opacity: 0 },
        { transform: "translateY(0) scale(1.22)", opacity: 1, offset: 0.62 },
        { transform: "translateY(0) scale(1)", opacity: 1 },
      ],
      {
        duration: 180,
        delay: 70 + index * 20,
        easing: "cubic-bezier(0.2, 0.85, 0.3, 1)",
        fill: "both",
      },
    );
  });

  // 拼完轻弹一下再缩掉，黄板才扫得干净。
  animate(
    check,
    [
      {
        transform: "scale(1)",
        opacity: 1,
        easing: "cubic-bezier(0.3, 1.4, 0.5, 1)",
      },
      {
        transform: "scale(1.12)",
        opacity: 1,
        offset: 0.3,
        easing: "ease-out",
      },
      {
        transform: "scale(1)",
        opacity: 1,
        offset: 0.6,
        easing: "cubic-bezier(0.55, 0, 0.85, 0.45)",
      },
      { transform: "scale(0.72)", opacity: 0, offset: 1 },
    ],
    { duration: 230, delay: 490, fill: "both" },
  );

  // 几何块最晚 1044ms 收完，套准标记 804ms，对勾 720ms，黄板 1000ms 扫完。
  dispose(layer, 1090);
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
      checkPlate(anchor);
      return;

    case "default":
      burst(anchor, { colors: DEFAULT_COLORS });
      return;
  }
}
