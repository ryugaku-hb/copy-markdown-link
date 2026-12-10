/**
 * @fileoverview Vitest 测试配置。
 *
 * 先弄清三个名字的关系：
 * - Vite：打包工具，负责把 src/ 源码构建成浏览器能用的产物（npm run build）。
 * - Vitest：测试运行器，和 Vite 同一家族、复用它的模块转换能力，负责自动找到
 *   测试文件、执行里面的断言（「我预期结果应该是 X」的检查语句），报告通过/失败。
 * - 本文件：告诉 Vitest「怎么跑这个项目的测试」的说明书。Vitest 启动时自动
 *   在项目根目录找到并读取它，不需要在命令里指定。
 *
 * 两条常用命令（定义在 package.json 的 scripts 里）：
 * - npm test            → vitest run：跑一遍全部测试就退出，CI 里用的就是它；
 * - npm run test:watch  → vitest：盯着文件，一有改动自动重跑相关测试，开发时常用。
 *
 * 一个最容易踩的坑：Vitest 虽然和 Vite 同家族，但只要项目里存在
 * vitest.config.ts，它就「只读这一份」，不会和 vite.config.ts 自动合并。
 * 所以下面的别名必须和构建配置手动保持一致，改一处要同步其余几处（详见 alias 处注释）。
 *
 * 另外，本文件自身也在类型检查范围内：tsconfig.node.json 的 include 点名了
 * vitest.config.ts，所以这里写错类型，npm run typecheck 会报错。
 *
 * @module vitest.config
 */

// ===================== 导入区 =====================
// resolve：来自 Node 内置的路径模块，作用是把路径片段拼成「绝对路径」
// （从磁盘根目录开始的完整路径，如 /Users/xxx/项目/src）。它只做字符串运算，
// 不读写磁盘。"node:" 前缀是显式标明「这是 Node 内置模块」的规范写法，
// 和老写法 "path" 指向同一个模块。
import { resolve } from "node:path";
// defineConfig：一个「原样返回传入对象」的辅助函数，本身不改变任何配置，
// 唯一作用是给编辑器提供类型提示——写错字段名、填错值类型时编辑器立刻标红。
// 注意必须从 "vitest/config" 导入而不是从 "vite" 导入：只有这份的类型定义
// 才认识下面的 test 字段；从 vite 导入的话，写 test 配置会被报「没有这个字段」。
import { defineConfig } from "vitest/config";

// ===================== 配置主体 =====================
// export default：把配置对象作为本模块的「默认导出」，Vitest 启动时来读它。
export default defineConfig({
  // ---------- resolve：模块路径解析规则 ----------
  // 这一块和 vite.config.ts 里的 resolve 是同一套概念：告诉工具「代码里的
  // import 路径该怎么对应到真实文件」。这里只配了别名（alias）。
  // 再强调一次：这份配置不会和 vite.config.ts 自动合并（原因见文件头），
  // 两边要手动保持一致。
  resolve: {
    // alias：别名表。键 = 代码里写的简写，值 = 它实际指向的目录。
    // 值必须是绝对路径（相对路径在不同启动目录下会指错地方），所以套一层
    // resolve(__dirname, "src")：__dirname 是「本文件所在目录」的绝对路径
    // （本项目里就是项目根目录），拼上 "src" 得到 src 的绝对路径。
    alias: {
      // "@" 指向 src：测试里可以直接写 import ... from "@/domain/linkFormat"，
      // 不必数 "../../src" 有几层目录，文件挪位置也不用改一堆相对路径。
      //
      // 重要：这份别名在项目里共有四处副本，改任何一处都要同步其余三处——
      // 1. 本文件的 resolve.alias（测试运行时用）；
      // 2. vite.config.ts 的 resolve.alias（开发/构建时用）；
      // 3. tsconfig.app.json 的 paths（src 源码的类型检查与编辑器跳转用）；
      // 4. tsconfig.node.json 的 paths（测试与构建配置的类型检查用）。
      // 不同步的典型症状：类型检查能过但测试报「找不到模块」，或反过来。
      "@": resolve(__dirname, "src"),
    },
  },

  // ---------- test：Vitest 专属配置块 ----------
  // 这里的字段是 Vitest 自己定义的（vite.config.ts 里没有），只在跑测试时生效，
  // 不影响 npm run build 的构建行为。
  test: {
    // environment：测试代码跑在什么「环境」里，也就是有哪些全局对象可用。
    // "node" = 纯 Node 环境：有 process、Buffer，但没有 window、document
    // 这些浏览器对象。
    // 为什么选它：现有 8 个测试文件全是纯逻辑（格式化链接、解析设置等）和
    // 服务层测试（用假对象模拟 chrome API，术语叫「桩」），不碰真实页面，
    // 用 node 最轻量，省掉加载 jsdom（一个在 Node 里模拟浏览器的库）的开销。
    // 将来要测弹窗 DOM 时：先安装 jsdom（npm i -D jsdom，当前项目没装），
    // 再给那批测试文件单独指定环境（文件顶部写 // @vitest-environment jsdom），
    // 不要把这里全局换掉，免得所有测试都背上浏览器的加载成本。
    environment: "node",

    // include：哪些文件算「测试文件」，Vitest 只跑匹配这条规则的文件。
    // "tests/**/*.test.ts" 拆开读：tests/ 目录 + **（任意层级子目录）+
    // *.test.ts（以 .test.ts 结尾的文件名）。
    // 收紧到 .test.ts 后缀是为了防误跑：tests/ 里的辅助代码、src/ 里的
    // 源码就算同名也不会被当成测试执行。
    include: ["tests/**/*.test.ts"],

    // 没写出来的字段都走 Vitest 默认值，这里特别提一个容易疑惑的：
    // globals（默认 false）= 不把 describe / it / expect 注入成全局函数，
    // 所以每个测试文件开头都要显式 import { describe, expect, it } from "vitest"
    // （本项目的测试正是这么写的）。好处是依赖来源一目了然，不靠隐式全局。
  },
});
