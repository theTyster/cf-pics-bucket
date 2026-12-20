import { useSyncExternalStore } from "react";

// The part of the screen that is actually visible. On a phone the on-screen
// keyboard covers the bottom of the page without resizing it, so anything
// pinned to "the whole screen" ends up half behind the keyboard, and the
// browser scrolls the page underneath to compensate. A full-screen layer that
// sizes itself to this instead always sits exactly in the visible area.
export interface VisibleArea {
  /** Height of the visible area in CSS pixels; 0 until measured in a browser. */
  height: number;
  /** How far the visible area has been pushed down the page. */
  offsetTop: number;
  /** True while something (the keyboard) is taking a large bite of the screen. */
  keyboardOpen: boolean;
}

const UNMEASURED: VisibleArea = { height: 0, offsetTop: 0, keyboardOpen: false };
// A keyboard takes far more than this; a browser toolbar sliding away takes less.
const KEYBOARD_MIN_PX = 150;

let current = UNMEASURED;

function measure(): VisibleArea {
  const viewport = window.visualViewport;
  // Pinch-zoomed, the visible area is a magnified corner of the page, not a
  // smaller screen. Sizing a layer to it would shrink the layer and read as a
  // keyboard, so keep the last unzoomed measurement until the zoom ends.
  if ((viewport?.scale ?? 1) > 1.02) return current;
  const height = Math.round(viewport?.height ?? window.innerHeight);
  const offsetTop = Math.round(viewport?.offsetTop ?? 0);
  const fullHeight = Math.max(window.innerHeight, document.documentElement.clientHeight);
  const keyboardOpen = fullHeight - height > KEYBOARD_MIN_PX;
  // useSyncExternalStore needs the same object back when nothing changed.
  if (current.height !== height || current.offsetTop !== offsetTop || current.keyboardOpen !== keyboardOpen) {
    current = { height, offsetTop, keyboardOpen };
  }
  return current;
}

function subscribe(listener: () => void): () => void {
  const viewport = window.visualViewport;
  window.addEventListener("resize", listener);
  viewport?.addEventListener("resize", listener);
  viewport?.addEventListener("scroll", listener);
  return () => {
    window.removeEventListener("resize", listener);
    viewport?.removeEventListener("resize", listener);
    viewport?.removeEventListener("scroll", listener);
  };
}

export function useVisibleArea(): VisibleArea {
  return useSyncExternalStore(subscribe, measure, () => UNMEASURED);
}
