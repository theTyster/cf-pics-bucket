import { site } from "@/site.config";
import { createStore, useStore } from "./store";

// "Your name", remembered on this device and shared by every field that asks
// for it, so typing it once fills it in everywhere.
const STORAGE_KEY = `${site.slug}-name`;

const nameStore = createStore("");

if (typeof window !== "undefined") {
  try {
    nameStore.set(localStorage.getItem(STORAGE_KEY) ?? "");
  } catch {
    // localStorage unavailable (private mode, disabled): start with no name.
  }
}

export function useStoredName(): string {
  return useStore(nameStore);
}

export function getStoredName(): string {
  return nameStore.get();
}

export function setStoredName(name: string): void {
  nameStore.set(name);
  try {
    localStorage.setItem(STORAGE_KEY, name);
  } catch {
    // Not critical: the name still holds for this visit.
  }
}
