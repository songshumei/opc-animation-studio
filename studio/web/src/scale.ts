// Interface size: the whole UI (text, buttons, icons, spacing) is scaled with CSS zoom on <body>, so high-resolution
// screens stay readable without changing any layout. Remembered in this browser.
export const SCALES = [0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = Number(localStorage.getItem('ui-zoom')) || 1;
const apply = () => document.documentElement.style.setProperty('--ui-zoom', String(zoom));
apply();

/** The current zoom; mouse positions (clientX/Y) are screen pixels, sizes inside the page are zoom-scaled pixels. */
export const uiZoom = () => zoom;
/** Screen pixels → page pixels (for drag deltas and positions of things placed with left/top). */
export const px = (screen: number) => screen / zoom;

export function setZoom(z: number) {
  zoom = z;
  localStorage.setItem('ui-zoom', String(z));
  apply();
  window.dispatchEvent(new Event('resize'));   // panes that measure the window lay out again
}
