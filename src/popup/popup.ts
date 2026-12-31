import { initFocusRing } from "@/popup/ui/focusRing";
import { PopupApp } from "@/popup/ui/popupApp";

// 先建立键盘焦点环的判定，再启动应用；启动失败由 PopupApp 内部展示错误。
initFocusRing();
void new PopupApp().init();
