import {
  addPerson as apiAddPerson,
  choosePerson as apiChoosePerson,
  getSessionInfo,
  removePerson as apiRemovePerson,
  type Person,
  type SessionInfo,
} from "./api";
import { setStoredName } from "./storedName";
import { createStore, useStore } from "./store";

// Who is looking at the album: their role, the name they picked, and the list
// of names there is to pick from. Loaded when the album opens.
export interface SessionState extends SessionInfo {
  loaded: boolean;
  /** True when asking the server who this is did not work. */
  failed: boolean;
}

const EMPTY: SessionState = { loaded: false, failed: false, role: "guest", name: null, named: false, people: [], ai: false };

const sessionStore = createStore<SessionState>(EMPTY);

export function useSession(): SessionState {
  return useStore(sessionStore);
}

function apply(info: SessionInfo): void {
  sessionStore.set({ ...info, loaded: true, failed: false });
  // The picked name also fills the "your name" the rest of the app sends.
  if (info.name) setStoredName(info.name);
}

export function loadSession(): void {
  getSessionInfo()
    .then(apply)
    .catch(() => {
      // The album still works without it; the header says so and offers a retry.
      sessionStore.set((prev) => ({ ...prev, failed: true }));
    });
}

export function resetSession(): void {
  sessionStore.set(EMPTY);
}

/** True when the visitor should be asked who they are before seeing the album. */
export function needsToPick(session: SessionState): boolean {
  // With no names on the list there is nothing to pick, except for the admin,
  // who is the one who adds them.
  return session.loaded && !session.named && (session.people.length > 0 || session.role === "admin");
}

export async function choosePerson(personId: string | null): Promise<void> {
  apply(await apiChoosePerson(personId));
}

export async function addPerson(name: string): Promise<void> {
  const { person } = await apiAddPerson(name);
  sessionStore.set((prev) => ({
    ...prev,
    people: [...prev.people, person].sort((a: Person, b: Person) => a.name.localeCompare(b.name)),
  }));
}

export async function removePerson(id: string): Promise<void> {
  await apiRemovePerson(id);
  sessionStore.set((prev) => ({ ...prev, people: prev.people.filter((p) => p.id !== id) }));
}
