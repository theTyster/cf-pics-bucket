import { ApiError, disconnectAi, getAiInfo, setAiAllowed, type AiInfo } from "./api";
import { createStore, useStore } from "./store";

// Which AI apps are connected to the album. Loaded when the "Use with AI" page
// opens; a visitor who isn't signed in sees the guide without a list.
export interface AiState {
  status: "loading" | "signedOut" | "ready" | "failed";
  info: AiInfo | null;
}

const EMPTY: AiState = { status: "loading", info: null };

const aiStore = createStore<AiState>(EMPTY);

export function useAi(): AiState {
  return useStore(aiStore);
}

export async function loadAi(): Promise<void> {
  try {
    const info = await getAiInfo();
    aiStore.set({ status: "ready", info });
  } catch (err) {
    const signedOut = err instanceof ApiError && err.status === 401;
    aiStore.set((prev) => ({ ...prev, status: signedOut ? "signedOut" : "failed" }));
  }
}

export async function disconnect(id: string): Promise<void> {
  await disconnectAi(id);
  await loadAi();
}

export async function setAllowed(personId: string, allowed: boolean): Promise<void> {
  await setAiAllowed(personId, allowed);
  await loadAi();
}

// Opening the page is the event that loads the list, in the browser only.
if (typeof window !== "undefined") void loadAi();
