import {
  listPhotos,
  listUploaders,
  logout,
  ApiError,
  NO_NAME,
  type PhotoDTO,
  type Uploader,
  type UploaderFilter,
} from "./api";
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
  /** Everyone who has something in the album, for the "Added by" list. */
  uploaders: Uploader[];
  /** Whose photos `photos` holds; null is everyone's. */
  filter: UploaderFilter;
  /** True while there is nothing to show yet because the photos are on their way. */
  loading: boolean;
  /** How many were added since the filter was chosen that it doesn't show. */
  addedOutOfSight: number;
}

const EMPTY: AlbumState = {
  authStatus: "checking",
  photos: [],
  nextCursor: null,
  loadingMore: false,
  loadError: null,
  uploaders: [],
  filter: null,
  loading: false,
  addedOutOfSight: 0,
};

const albumStore = createStore<AlbumState>(EMPTY);

export function useAlbum(): AlbumState {
  return useStore(albumStore);
}

// Counts the times the list was started over. An answer that set out before the
// latest one belongs to a list nobody is looking at any more, and is dropped:
// otherwise a slow reply could put one person's photos under another's name.
let listVersion = 0;

// Starts the list over from the newest photo. It doubles as the auth check: a
// 401 means signed out.
function loadList(onLoaded?: () => void): void {
  const version = ++listVersion;
  albumStore.set((prev) => ({
    ...prev,
    loadError: null,
    loadingMore: false,
    loading: prev.photos.length === 0,
  }));
  listPhotos({ by: albumStore.get().filter })
    .then((res) => {
      if (version !== listVersion) return;
      albumStore.set((prev) => ({
        ...prev,
        authStatus: "signedIn",
        photos: res.photos,
        nextCursor: res.nextCursor,
        loading: false,
      }));
      onLoaded?.();
    })
    .catch((err) => {
      if (version !== listVersion) return;
      if (err instanceof ApiError && err.status === 401) {
        albumStore.set((prev) => ({ ...prev, authStatus: "signedOut", loading: false }));
      } else {
        albumStore.set((prev) => ({
          ...prev,
          authStatus: "signedIn",
          loading: false,
          loadError: err instanceof ApiError && err.status === 503 ? err.message : "The album didn't load.",
        }));
      }
    });
}

function loadUploaders(): void {
  listUploaders()
    .then(({ uploaders }) => albumStore.set((prev) => ({ ...prev, uploaders })))
    .catch(() => {
      // The album works without it; there is just nothing to filter by.
    });
}

// Opening the album: the photos, and everything around them.
export function loadFirstPage(): void {
  loadList(() => {
    loadSlideshow();
    loadSession();
    loadUploaders();
  });
}

// Show one person's photos, or everyone's. The old ones go at once, so what is
// on screen never belongs to someone other than the name that is chosen.
export function filterByUploader(filter: UploaderFilter): void {
  albumStore.set((prev) => ({
    ...prev,
    filter,
    photos: [],
    nextCursor: null,
    addedOutOfSight: 0,
  }));
  loadList();
}

export async function loadMore(): Promise<void> {
  const { nextCursor, loadingMore, filter } = albumStore.get();
  if (!nextCursor || loadingMore) return;
  const version = listVersion;
  albumStore.set((prev) => ({ ...prev, loadingMore: true }));
  try {
    const res = await listPhotos({ by: filter, cursor: nextCursor });
    if (version !== listVersion) return;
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
    if (version !== listVersion) return;
    albumStore.set((prev) => ({ ...prev, loadError: "The next batch of photos didn't load." }));
  } finally {
    // A list started over has already put this back, and may be loading more itself.
    if (version === listVersion) albumStore.set((prev) => ({ ...prev, loadingMore: false }));
  }
}

// Newest taken first, the same order the server pages in.
function sortsBefore(a: PhotoDTO, b: PhotoDTO): boolean {
  return a.takenAt !== b.takenAt ? a.takenAt > b.takenAt : a.id > b.id;
}

/** Whether two names mean the same uploader, the way the server compares them. */
function sameName(a: string | null, b: string | null): boolean {
  return (a ?? NO_NAME).toLowerCase() === (b ?? NO_NAME).toLowerCase();
}

// Keeps the "Added by" list in step with what this visit adds and removes.
function recount(uploaders: Uploader[], name: string | null, change: 1 | -1): Uploader[] {
  if (!uploaders.some((uploader) => sameName(uploader.name, name))) {
    return change === 1 ? [...uploaders, { name, items: 1 }] : uploaders;
  }
  return uploaders
    .map((uploader) =>
      sameName(uploader.name, name) ? { ...uploader, items: uploader.items + change } : uploader
    )
    .filter((uploader) => uploader.items > 0);
}

// A new upload goes where its date belongs, not at the top: last week's photo
// uploaded today sits with last week's. One that the filter doesn't cover stays
// out of the list, and is counted so the album can say where it went.
export function addPhoto(photo: PhotoDTO): void {
  albumStore.set((prev) => {
    const uploaders = recount(prev.uploaders, photo.uploaderName, 1);
    if (prev.filter !== null && !sameName(prev.filter, photo.uploaderName)) {
      return { ...prev, uploaders, addedOutOfSight: prev.addedOutOfSight + 1 };
    }
    const at = prev.photos.findIndex((existing) => sortsBefore(photo, existing));
    const photos = [...prev.photos];
    photos.splice(at === -1 ? photos.length : at, 0, photo);
    return { ...prev, uploaders, photos };
  });
}

export function removePhoto(id: string): void {
  albumStore.set((prev) => {
    const gone = prev.photos.find((p) => p.id === id);
    if (!gone) return prev;
    return {
      ...prev,
      uploaders: recount(prev.uploaders, gone.uploaderName, -1),
      photos: prev.photos.filter((p) => p.id !== id),
    };
  });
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
  // And anything still on its way for the last person is not for the next one.
  listVersion++;
  albumStore.set({ ...EMPTY, authStatus: "signedOut" });
}

// The page opening is the event that starts the first load. In the browser
// only: the static export renders the "checking" state.
if (typeof window !== "undefined") loadFirstPage();
