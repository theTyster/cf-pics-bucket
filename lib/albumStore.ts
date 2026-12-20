import { listPhotos, logout, ApiError, type PhotoDTO } from "./api";
import { resetComments } from "./commentsStore";
import { loadSession, resetSession } from "./sessionStore";
import { loadSlideshow, resetSlideshow } from "./slideshowStore";
import { createStore, useStore } from "./store";

export type AuthStatus = "checking" | "signedOut" | "signedIn";

export interface AlbumState {
  authStatus: AuthStatus;
  photos: PhotoDTO[];
  nextCursor: string | null;
  loadingMore: boolean;
  loadError: string | null;
}

const EMPTY: AlbumState = {
  authStatus: "checking",
  photos: [],
  nextCursor: null,
  loadingMore: false,
  loadError: null,
};

const albumStore = createStore<AlbumState>(EMPTY);

export function useAlbum(): AlbumState {
  return useStore(albumStore);
}

// Loading the first page doubles as the auth check: a 401 means signed out.
export function loadFirstPage(): void {
  albumStore.set((prev) => ({ ...prev, loadError: null }));
  listPhotos()
    .then((res) => {
      albumStore.set((prev) => ({
        ...prev,
        authStatus: "signedIn",
        photos: res.photos,
        nextCursor: res.nextCursor,
      }));
      loadSlideshow();
      loadSession();
    })
    .catch((err) => {
      if (err instanceof ApiError && err.status === 401) {
        albumStore.set((prev) => ({ ...prev, authStatus: "signedOut" }));
      } else {
        albumStore.set((prev) => ({
          ...prev,
          authStatus: "signedIn",
          loadError: err instanceof ApiError && err.status === 503 ? err.message : "The album didn't load.",
        }));
      }
    });
}

export async function loadMore(): Promise<void> {
  const { nextCursor, loadingMore } = albumStore.get();
  if (!nextCursor || loadingMore) return;
  albumStore.set((prev) => ({ ...prev, loadingMore: true }));
  try {
    const res = await listPhotos(nextCursor);
    // A success clears the banner; otherwise one flaky page leaves the error
    // sitting there for the rest of the visit.
    albumStore.set((prev) => ({
      ...prev,
      // A photo uploaded during this visit is already in the list, wherever
      // its date put it, so the page it belongs to must not add it again.
      photos: [...prev.photos, ...res.photos.filter((p) => !prev.photos.some((have) => have.id === p.id))],
      nextCursor: res.nextCursor,
      loadError: null,
    }));
  } catch {
    albumStore.set((prev) => ({ ...prev, loadError: "The next batch of photos didn't load." }));
  } finally {
    albumStore.set((prev) => ({ ...prev, loadingMore: false }));
  }
}

// Newest taken first, the same order the server pages in.
function sortsBefore(a: PhotoDTO, b: PhotoDTO): boolean {
  return a.takenAt !== b.takenAt ? a.takenAt > b.takenAt : a.id > b.id;
}

// A new upload goes where its date belongs, not at the top: last week's photo
// uploaded today sits with last week's.
export function addPhoto(photo: PhotoDTO): void {
  albumStore.set((prev) => {
    const at = prev.photos.findIndex((existing) => sortsBefore(photo, existing));
    const photos = [...prev.photos];
    photos.splice(at === -1 ? photos.length : at, 0, photo);
    return { ...prev, photos };
  });
}

export function removePhoto(id: string): void {
  albumStore.set((prev) => ({ ...prev, photos: prev.photos.filter((p) => p.id !== id) }));
}

export function setPhotoFlag(id: string, flagged: boolean, flagCount: number): void {
  albumStore.set((prev) => ({
    ...prev,
    photos: prev.photos.map((p) => (p.id === id ? { ...p, flagged, flagCount } : p)),
  }));
}

export async function signOut(): Promise<void> {
  await logout().catch(() => {});
  // Reset everything, not just the photos: a stale cursor or someone's
  // comments would leak into the next person's visit on a shared phone.
  resetComments();
  resetSession();
  resetSlideshow();
  albumStore.set({ ...EMPTY, authStatus: "signedOut" });
}

// The page opening is the event that starts the first load. In the browser
// only: the static export renders the "checking" state.
if (typeof window !== "undefined") loadFirstPage();
