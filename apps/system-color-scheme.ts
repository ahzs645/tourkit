/** Standalone pages have no host theme, so Tourkit's `.dark` class follows the system setting. */
export function followSystemColorScheme(): void {
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => { document.documentElement.classList.toggle("dark", dark.matches); };
  apply();
  dark.addEventListener("change", apply);
}
