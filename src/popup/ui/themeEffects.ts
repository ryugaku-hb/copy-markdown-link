/**
 * 主题专属的“复制成功”反馈。
 *
 * 为什么要有这一层：六款主题如果只是换配色，本质上是同一件衣服的六个色号。
 * 让人记住一款主题的，是它“回应你的方式”——小票会把确认一个字一个字打出来，像素会响一声，
 * 孟菲斯会飞出一把几何件，包豪斯会把版面用网格和黑墨填满，手册会贴一条标签带。
 *
 * 统一约定，避免六份实现各走各的：
 * 1. 所有反馈都是**临时节点**：挂在 `.card` 里的 `.fx-layer` 上，动画结束即删除；
 * 2. 反馈层 `pointer-events: none`，绝不挡住主题按钮、复制按钮或版本号；
 * 3. 不新增文案：需要文字的只有小票主题，它复用的就是状态行那句现成的话；
 * 4. 颜色一律取主题变量（个别形状用固定品牌色），换配色时不用回来改这里。
 */

import type { ThemeId } from "../../domain/theme";
import { animate, burst, EASE } from "./motionCore";

/** 默认主题的粒子配色：与按钮主色、状态成功色同源，另加一点暖黄点缀。 */
const DEFAULT_COLORS = ["#10b981", "#34d399", "#a7f3d0", "#fbbf24"];

/** 像素主题的粒子配色：墨绿、赭黄、墨色与纸色，四色都取自像素主题的调色板。 */
const PIXEL_COLORS = ["#2f7d4f", "#b45309", "#221f17", "#fdf6e3"];

/** 孟菲斯的几何件：每件都带 1.5px 黑描边，形状坐标为固定的 14×14。 */
const MEMPHIS_SHAPES = [
  { d: "M7 0a7 7 0 1 0 0 14a7 7 0 1 0 0-14", fill: "#ff5a7a" },
  { d: "M7 0 14 13H0Z", fill: "#ffd84d" },
  { d: "M0 0h12v12H0Z", fill: "#2f6bff" },
  { d: "M0 4 4 0l4 4 4-4", fill: "none" },
  { d: "M2 2h10v10H2Z", fill: "#ffd84d" },
  { d: "M7 0 14 7 7 14 0 7Z", fill: "#ff5a7a" },
  { d: "M3.5 3.5h7v7h-7Z", fill: "#14161a" },
] as const;

/**
 * 元素在反馈层坐标系里的位置。
 *
 * 为什么不直接拿卡片算：绝对定位子元素的坐标原点是卡片的 **padding box**，
 * 而 `getBoundingClientRect()` 给的是 **border box**，两者之间差着边框的宽度。
 * 大多数主题只差 1px 可以忽略，但包豪斯在卡片顶部有一条 10px 的红带，
 * 用卡片算就会让所有反馈整体往下掉 10px（色块被推出卡片外，实测踩过）。
 * 反馈层自己是 `inset: 0`，起点正好是 padding box，拿它当原点就不用关心边框了。
 */
interface Spot {
  card: HTMLElement;
  /** 触发元素中心点的横坐标。 */
  centerX: number;
  /** 触发元素中心点的纵坐标。 */
  centerY: number;
  /** 触发元素的上边缘。 */
  top: number;
  /** 触发元素的下边缘。 */
  bottom: number;
  /** 触发元素的左边缘。 */
  left: number;
  /** 触发元素的右边缘。 */
  right: number;
}

/**
 * 量出触发元素在反馈层坐标系里的位置。
 *
 * @param anchor - 复制按钮。
 * @param layer - 已经挂到卡片上的反馈层。
 * @returns 位置信息；按钮不在卡片里时返回 `null`。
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
 * 建一个铺满卡片的反馈层。
 *
 * @param card - 卡片元素。
 * @returns 新建的层，调用方负责在动画结束后删掉它。
 */
function createLayer(card: HTMLElement): HTMLElement {
  const layer = document.createElement("div");
  layer.className = "fx-layer";
  layer.setAttribute("aria-hidden", "true");
  card.append(layer);
  return layer;
}

/**
 * 到点就把反馈层删掉，结构里不留节点。
 *
 * @param layer - 反馈层。
 * @param delay - 延迟毫秒数，要留够所有动画播完的时间。
 * @returns 无返回值。
 */
function dispose(layer: HTMLElement, delay: number): void {
  window.setTimeout(() => layer.remove(), delay);
}

/**
 * 生成一个 14×14 的几何件（内联 SVG）。
 *
 * 用 SVG 而不是 CSS 的 `clip-path`：孟菲斯和包豪斯都要 1.5px 黑描边，
 * 而 `clip-path` 会把描边一起裁掉，SVG 的 `stroke` 才能保住。
 *
 * @param d - 路径数据。
 * @param fill - 填充色，`none` 表示只有线。
 * @returns 可直接插进 DOM 的 SVG 字符串。
 */
function glyph(d: string, fill: string): string {
  return `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="${d}" fill="${fill}" stroke="#14161a" stroke-width="1.5" stroke-linejoin="miter" /></svg>`;
}

/** 打字机的逐字定时器与收笔定时器，重播时要能一起停掉。 */
let typingTick = 0;
let typingStop = 0;

/**
 * 小票主题：把状态行那句确认一个字一个字“打”出来，末尾跟一个方块光标。
 *
 * 为什么放弃“吐一张纸”：这块 344×520 的弹窗里没有一块空地。按钮下方是状态行与预览，
 * 上方只剩 13px 间隙，吐出来的纸一定会盖住点什么——盖状态行就是盖掉“复制成功了”本身，
 * 盖预览和盖主题按钮同样说不通。于是改用打印机**动作**本身当反馈：
 * 逐字落字 + 光标闪两下，不新增任何像素尺寸，也就没有遮挡问题。
 *
 * 动的是真实的状态行，不是浮层：文案是本来就有的那句，既不需要新的 i18n 键，
 * 也不会出现“同一句话两个副本”的重影。
 *
 * @param anchor - 复制按钮。
 * @returns 无返回值。
 */
function typeOutStatus(anchor: HTMLElement): void {
  const card = anchor.closest<HTMLElement>(".card");
  const status = card?.querySelector<HTMLElement>(".status");
  if (!status) return;

  // 上一轮还没打完就又点了一次：先把旧的定时器停掉，否则两个定时器会抢着写同一行。
  window.clearInterval(typingTick);
  window.clearTimeout(typingStop);

  // 全文只取一次记在 dataset 上：第二次点击时，状态行里可能只剩半句话。
  status.dataset.fxFull ??= (status.textContent ?? "").trim();
  const full = status.dataset.fxFull;
  if (!full) return;

  // 状态行是 text-align: center 的。若让文字从零开始长，每落一个字整行都会重新居中，
  // 读起来像在抖。先量一次整句宽度，把打字区钉成固定宽，字就不会左右游。
  const ruler = document.createElement("span");
  ruler.textContent = full;
  ruler.style.cssText =
    "position:absolute;visibility:hidden;white-space:pre;font:inherit;letter-spacing:inherit";
  status.append(ruler);
  const width = ruler.getBoundingClientRect().width;
  ruler.remove();

  const holder = document.createElement("span");
  holder.className = "fx-typed";
  holder.style.width = `${width.toFixed(1)}px`;

  const typed = document.createElement("span");
  const caret = document.createElement("span");
  caret.className = "fx-caret";
  holder.append(typed, caret);

  status.textContent = "";
  status.append(holder);

  // 每字 40ms 上下、整句控制在 0.5s 左右：太慢会拖住下一步操作，太快就看不出是“打”的。
  const step = Math.max(28, Math.min(52, 520 / full.length));
  let index = 0;
  typingTick = window.setInterval(() => {
    index += 1;
    typed.textContent = full.slice(0, index);
    if (index < full.length) return;

    window.clearInterval(typingTick);
    // 打完让光标在原地再闪一下，然后收笔：这一步给“打完了”一个明确的收尾。
    typingStop = window.setTimeout(() => {
      status.textContent = full;
      delete status.dataset.fxFull;
    }, 760);
  }, step);
}

/**
 * 孟菲斯主题：从按钮中心飞出一把彩色几何件。
 *
 * 七件以扇形铺开向上飞（-200° 到 -20°），而不是整圈乱撒：按钮在卡片最下面，
 * 往下飞会压到版本号那一行，观感很乱。每件旋转的方向交替，画面才不呆板。
 *
 * @param anchor - 复制按钮。
 * @returns 无返回值。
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

  // 位移用统一模板拼，保证每帧的 transform 函数个数一致，插值才不会跳。
  const frame = (x: number, y: number, spin: number, scale: number) =>
    `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${spin}deg) scale(${scale})`;

  MEMPHIS_SHAPES.forEach((shape, index) => {
    const angle = ((-200 + (index * 180) / last) * Math.PI) / 180;
    // 半径 66–82：44px 时半路还挤在按钮边像碎屑，100px 以上又会飞到主题按钮上，
    // 现在的范围正好落在主题区与复制按钮之间那条空档里。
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

    // 缓动挂在关键帧上、不挂在整段动画上：挂在整段上时，0.2/0.85 这条曲线
    // 会把 380ms 处的进度直接推到 0.95，粒子刚散开就已经在淡出了。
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
        // 停在 0.88 才开始淡：停在 0.78 时粒子只露 200ms，读起来是一闪。
        { transform: frame(dx, dy, spin, 1), opacity: 1, offset: 0.88 },
        { transform: frame(dx * 1.04, dy * 1.04, spin, 0.94), opacity: 0 },
      ],
      {
        duration: 520,
        // 18ms 的错峰：七件同时起跑会像一张贴图散开，错开才有“撒”的感觉。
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
 * 包豪斯主题：先用网格把按钮切成版式，再用一块黑墨从左侧压满整个版面。
 *
 * 为什么最后停在“黑底 + 左侧黄缝 + 三颗原色色标”：前面几版都在按钮外面找空地（上沿扫色条、
 * 右上角盖徽标），但 344×520 里按钮上下只剩 13px 和 8px，任何往外长的东西都会压到
 * 主题按钮或状态行。这一版把动作全部关进按钮自己的矩形里——网格是版式的逻辑，
 * 填墨是印上去的过程，落定的那一帧本身就是“已复制”的样子，不需要额外再加一句提示。
 *
 * 左侧那条 6px 黄缝是构成主义的分割线：黑版全铺会显得像一块色块，
 * 留一条原色压在边上，版面立刻有“被切开”的结构感，也让三色不至于只剩色标那三颗小方块。
 *
 * @param anchor - 复制按钮。
 * @returns 无返回值。
 */
function inkGrid(anchor: HTMLElement): void {
  // 舞台直接挂进按钮：按钮本身就是 `position: relative; overflow: hidden`，
  // `inset: 0` 正好是它的 padding box，坐标不用换算，也不会被卡片的入场缩放带偏
  // （挂在卡片的反馈层上时，实测按钮 288px、层里量出来只有 275px，黑墨两侧漏出红边）。
  const stage = document.createElement("div");
  stage.className = "fx-stage";
  anchor.append(stage);

  const width = anchor.clientWidth;
  const height = anchor.clientHeight;

  // 10 列网格：两端是按钮边缘，所以竖线只画 9 条。列数越少、格子越大，越像版面而不是表格。
  const COLUMNS = 10;
  for (let i = 1; i < COLUMNS; i += 1) {
    const line = document.createElement("span");
    line.className = "fx-grid-v";
    line.style.left = `${((width / COLUMNS) * i).toFixed(2)}px`;
    stage.append(line);
    animate(line, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
      duration: 200,
      // 13ms 的错峰：同时落下来是一块布，逐条落下才读得出“版式在被划出来”。
      delay: i * 13,
      easing: EASE.out,
      fill: "both",
    });
  }

  // 3 行网格，同理只画中间 2 条，横线稍晚一点落下。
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

  // 黑墨：clip-path 从左往右推开。缓动写在关键帧上，不能写进 options——
  // 写在 options 里会作用于整段时间轴，把 0.16 这个停顿点一起拉歪。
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

  // 黄缝：黑墨铺满后从顶端向下顶起一条原色，像版面被切开后露出的底色。
  const seam = document.createElement("span");
  seam.className = "fx-ink-seam";
  stage.append(seam);
  animate(seam, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
    duration: 180,
    delay: 560,
    easing: EASE.out,
    fill: "both",
  });

  // 白字：字形直接抄按钮自己的计算样式，字号字距都和原来一致，换掉文字不会跳版。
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

  // 右端三颗原色色标：印刷版面上标“这是几色版”的位置，也是这一版收尾的落款。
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

  // 留驻：黑版压满后停约 0.8s，让人看清“这就是复制完的样子”，再整层向右抽走——
  // 不淡出：半透明的黑压在红底上会发浑，滑出更像一张印完的纸被拿走。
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
 * 手册主题：一条深蓝标签带从左边贴着按钮滑进来，停一拍，再从右边滑走。
 *
 * 这是标签机出标的动作：带子本身有一条斜切的右端（`clip-path`），
 * 两端被按钮矩形裁掉，所以看起来是“从版面上贴过去”而不是“飞进来一块色块”。
 * 文字用等宽大写，配 0.26em 字距，读起来像打印机压上去的字模。
 *
 * @param anchor - 复制按钮。
 * @returns 无返回值。
 */
function tapeLabel(anchor: HTMLElement): void {
  // 与包豪斯同理：挂在按钮里而不是卡片上，斜切的两端才会被按钮圆角干净地裁掉。
  const stage = document.createElement("div");
  stage.className = "fx-stage";
  anchor.append(stage);

  const tape = document.createElement("div");
  tape.className = "fx-tape";
  tape.innerHTML =
    '<span class="fx-tape-text">COPIED</span><span class="fx-tape-mark">✓</span>';
  stage.append(tape);

  // 入场带一点收势、出场加速离开：一条带子如果匀速进来，会像贴图平推过去。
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
 * 播放当前主题的“复制成功”视觉反馈。
 *
 * 调用前提：调用方已经判断过“减少动态效果”，这里不再重复判断。
 *
 * 这一层只管画面。声音虽然和画面同拍（配方按这里的动画节点排的时间），
 * 但归 `sound.ts` 管，由 `motion.ts` 单独起播——因为“减少动态效果”是视觉偏好，
 * 不该顺带把声音关掉，两条通道各自判断才说得清。
 *
 * @param theme - 当前主题标识。
 * @param anchor - 复制按钮，既当坐标原点也当层级参照。
 * @returns 无返回值。
 * @example
 * playThemeEffect("receipt", elements.copyBtn);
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
