/**
 * 版本信息模块。
 *
 * 版本号只有 `package.json` 一个来源：`vite.config.ts` 的 `define` 在构建
 * （以及 `npm run dev`）时把下面这个标识符替换成字符串字面量，产物里不会
 * 留下任何读取版本号的运行时逻辑。
 *
 * 纯数据，不依赖 DOM 与 chrome API，可直接单测。
 */

/**
 * 由 Vite 的 `define` 在编译期注入的版本号，形如 `x.y.z`。
 *
 * 这里只是类型声明，编译后会被完全擦除。
 */
declare const __APP_VERSION__: string;

/**
 * 当前扩展版本。
 *
 * 未经 Vite 处理的运行环境（例如直接用 Vitest 加载本模块）里没有这个常量，
 * 用 `typeof` 判断可以安全回退到占位值，而不是抛 `ReferenceError`。
 *
 * @example
 * `v${APP_VERSION}`; // => "v" + package.json 里的 version
 */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === "undefined" ? "0.0.0-dev" : __APP_VERSION__;
