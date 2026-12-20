import { site } from "@/site.config";
import { getSlideshow, type SlideshowInfo } from "./api";
import { createStore, useStore } from "./store";

const slideshowStore = createStore<SlideshowInfo | null>(null);

// Called once the album has opened, and again after the deck is replaced.
export function loadSlideshow(): void {
  if (!site.slideshow.enabled) return;
  getSlideshow()
    .then((info) => slideshowStore.set(info))
    .catch(() => {
      // The album works without the strip; stay quiet rather than alarm anyone.
    });
}

export function resetSlideshow(): void {
  slideshowStore.set(null);
}

export function useSlideshow(): SlideshowInfo | null {
  return useStore(slideshowStore);
}
