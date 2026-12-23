export function initFocusRing(): void {
  const root = document.documentElement;

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") root.dataset.kbd = "";
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    () => {
      delete root.dataset.kbd;
    },
    true,
  );
}
