import { listComments, type CommentDTO } from "./api";
import { createStore, useStore } from "./store";

export interface CommentsEntry {
  status: "loading" | "ready" | "error";
  comments: CommentDTO[];
}

const LOADING: CommentsEntry = { status: "loading", comments: [] };

const commentsStore = createStore<Record<string, CommentsEntry>>({});

function patch(photoId: string, entry: CommentsEntry) {
  commentsStore.set((prev) => ({ ...prev, [photoId]: entry }));
}

// Called when a photo is opened. Comments already in hand stay on screen while
// the fresh list arrives.
export function loadComments(photoId: string): void {
  if (!commentsStore.get()[photoId]) patch(photoId, LOADING);
  listComments(photoId)
    .then((res) => patch(photoId, { status: "ready", comments: res.comments }))
    .catch(() => {
      const current = commentsStore.get()[photoId];
      patch(photoId, { status: "error", comments: current?.comments ?? [] });
    });
}

export function appendComment(photoId: string, comment: CommentDTO): void {
  const current = commentsStore.get()[photoId];
  patch(photoId, { status: "ready", comments: [...(current?.comments ?? []), comment] });
}

export function replaceCommentBody(photoId: string, commentId: string, body: string): void {
  const current = commentsStore.get()[photoId];
  if (!current) return;
  patch(photoId, { ...current, comments: current.comments.map((c) => (c.id === commentId ? { ...c, body } : c)) });
}

export function removeComment(photoId: string, commentId: string): void {
  const current = commentsStore.get()[photoId];
  if (!current) return;
  patch(photoId, { ...current, comments: current.comments.filter((c) => c.id !== commentId) });
}

export function resetComments(): void {
  commentsStore.set({});
}

export function useComments(photoId: string): CommentsEntry {
  return useStore(commentsStore)[photoId] ?? LOADING;
}
