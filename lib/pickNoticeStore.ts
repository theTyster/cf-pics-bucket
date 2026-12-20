import { site } from "@/site.config";
import { createStore, useStore } from "./store";

// Whether this person has asked not to be told again what happens to a photo
// picked for the slideshow. Remembered on this device, like their name.
const STORAGE_KEY = `${site.slug}-hide-pick-notice`;

const hiddenStore = createStore<boolean>(false);

if (typeof window !== "undefined") {
  try {
    hiddenStore.set(localStorage.getItem(STORAGE_KEY) === "1");
  } catch {
    // localStorage unavailable: the notice simply shows each time.
  }
}

export function usePickNoticeHidden(): boolean {
  return useStore(hiddenStore);
}

export function hidePickNotice(): void {
  hiddenStore.set(true);
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Not critical: it still holds for this visit.
  }
}
