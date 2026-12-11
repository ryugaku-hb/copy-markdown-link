/**
 * Popup 入口文件。
 *
 * 只负责创建应用实例并启动，具体流程见 `ui/popupApp.ts`。
 *
 * 这里没有 try/catch：`ui/elements.ts` 在模块加载阶段就会查询 DOM，
 * 元素缺失时异常在 import 阶段抛出，早于任何语句执行，包一层 catch 也接不住。
 * HTML 与 `elements.ts` 的 id 契约由 `tests/manifest.test.ts` 全量核对，
 * 初始化阶段的业务错误则在 `PopupApp.init()` 内部捕获并展示。
 */

import { initFocusRing } from "@/popup/ui/focusRing";
import { PopupApp } from "@/popup/ui/popupApp";

initFocusRing();
void new PopupApp().init();
