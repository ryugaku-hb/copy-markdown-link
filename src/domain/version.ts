// 构建时由 Vite 的 define 以字符串字面量替换；直接跑源码或测试时该变量不存在。
declare const __APP_VERSION__: string;

/**
 * 当前扩展版本号，用于弹窗底部展示。
 *
 * 非构建环境（Vitest、IDE 直接执行）下退化为 `0.0.0-dev`，
 * 避免引用未注入的全局变量导致 ReferenceError。
 */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === "undefined" ? "0.0.0-dev" : __APP_VERSION__;
