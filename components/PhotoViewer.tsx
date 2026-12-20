"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  addComment,
  deleteComment,
  editComment,
  setPreview,
  deletePhoto,
  downloadUrl,
  setFlag,
  ApiError,
  type PhotoDTO,
} from "@/lib/api";
import { appendComment, removeComment, replaceCommentBody, useComments } from "@/lib/commentsStore";
import { setPhotoFlag } from "@/lib/albumStore";
import { setStoredName, useStoredName } from "@/lib/storedName";
import { hidePickNotice, usePickNoticeHidden } from "@/lib/pickNoticeStore";
import { useSession } from "@/lib/sessionStore";
import { useVisibleArea } from "@/lib/viewportStore";
import { makePreviewImage } from "@/lib/imageProcessing";
import { stageUrl } from "@/lib/media";
import { site } from "@/site.config";
import { PhotoCarousel, PhotoCloseUp } from "./PhotoCarousel";

// One photo open over the album: the photo on top, what people said about it
// underneath, the comment box pinned at the bottom.
//
// The parts that are about looking at photos (swiping, arrows, zoom, video)
// are a library's, in PhotoCarousel. What is ours is what no photo library
// has: slideshow picks and comments.
export default function PhotoViewer({
  photos,
  currentId,
  onClose,
  onNavigate,
  onDeleted,
}: {
  photos: PhotoDTO[];
  currentId: string;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const index = photos.findIndex((p) => p.id === currentId);
  const photo = photos[index];

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // A tap on the photo opens the album full screen, where zooming lives.
  const [closeUp, setCloseUp] = useState(false);
  const area = useVisibleArea();
  const typing = area.keyboardOpen;

  // The carousel reports every photo it lands on, including the one it starts
  // on; only a real move is passed up.
  function handleView(viewed: number) {
    const next = photos[viewed];
    if (next && next.id !== currentId) onNavigate(next.id);
  }

  // The viewer covers the whole screen, so Escape has to get you out. The close
  // button takes focus when the viewer opens, so the key reaches this handler
  // without a listener on the window.
  function handleKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    // The close-up and the pick note each close themselves on Escape.
    if (closeUp) return;
    if (e.target instanceof Element && e.target.closest("dialog")) return;
    onClose();
  }

  async function handleDeletePhoto() {
    if (!photo || deleting) return;
    if (!window.confirm("Remove this? This can't be undone.")) return;
    setDeleting(true);
    try {
      await deletePhoto(photo.id);
      onDeleted(photo.id);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "The photo wasn't removed.");
      setDeleting(false);
    }
  }

  if (!photo) return null;

  const isVideo = photo.kind === "video";

  return (
    // Two layers. The outer one covers the whole page in the album's own dark
    // colour, so the album can never show around the viewer, and it takes
    // touches itself (`touch-none`): no dragging the page behind, no pinch or
    // double-tap zoom of the page. The inner one holds the viewer and is sized
    // to the visible area, so with the keyboard up it sits exactly above it.
    <div
      data-modal
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 touch-none overflow-hidden bg-ink outline-none"
    >
      <div
        style={area.height > 0 ? { top: area.offsetTop, height: area.height } : undefined}
        className="absolute inset-x-0 top-0 flex h-dvh flex-col overflow-hidden bg-ink"
      >
        <div
          className={`flex shrink-0 items-center justify-between px-4 ${typing ? "py-1" : "py-3"}`}
        >
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close photo"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-chalk/10 text-2xl text-chalk"
          >
            ✕
          </button>
          <div className="flex items-center gap-2">
            {/* The only download in the app. A plain link, because the server
                sets Content-Disposition and picks the best variant it holds:
                every guest gets the same bytes under the same filename on any
                device, and a link streams straight to disk, which a large
                video could not survive being buffered in memory for. */}
            <a
              href={downloadUrl(photo.id, photo.downloadToken)}
              download
              aria-label={isVideo ? "Download video" : "Download photo"}
              className="whitespace-nowrap rounded-full bg-chalk/10 px-4 py-3 text-base text-chalk"
            >
              Download
            </a>
            {photo.canDelete && (
              <button
                type="button"
                onClick={handleDeletePhoto}
                disabled={deleting}
                aria-label={isVideo ? "Remove video" : "Remove photo"}
                className="whitespace-nowrap rounded-full bg-chalk/10 px-4 py-3 text-base text-alarm disabled:text-chalk-dim"
              >
                {deleting ? "Removing…" : "Remove"}
              </button>
            )}
          </div>
        </div>

        {/* The photo and everything said about it scroll as one page: pushing
            the comments up moves the photo out of the way, so a long thread
            gets the whole screen. Only the bar above and the comment box below
            stay put. */}
        <div className="flex min-h-0 flex-1 touch-pan-y flex-col overflow-y-auto overscroll-contain">
          <div
            className="shrink-0"
            style={{
              height: area.height > 0 ? Math.round(area.height * (typing ? 0.28 : 0.52)) : "50dvh",
            }}
          >
            <PhotoCarousel
              photos={photos}
              index={index}
              onView={handleView}
              // A video is played where it is; only photos open for a closer look.
              onTap={(tapped) => {
                if (photos[tapped]?.kind !== "video") setCloseUp(true);
              }}
            />
          </div>

          <div className="shrink-0 grow border-t border-rule bg-ink-raised px-4 pb-5 pt-3">
            {deleteError && (
              <p role="alert" className="mb-2 text-base text-alarm">
                {deleteError}
              </p>
            )}
            <PhotoDetails key={photo.id} photo={photo} typing={typing} />
          </div>
        </div>

        <CommentForm key={photo.id} photoId={photo.id} />
      </div>

      {closeUp && (
        <PhotoCloseUp
          photos={photos}
          index={index}
          onView={handleView}
          onClose={() => setCloseUp(false)}
        />
      )}
    </div>
  );
}

// What scrolls under the photo: who shared it, the slideshow pick, the comments.
// Keyed by photo in the viewer, so nothing typed or shown for one photo carries
// over to the next.
function PhotoDetails({ photo, typing }: { photo: PhotoDTO; typing: boolean }) {
  const { status: commentsStatus, comments } = useComments(photo.id);
  const authorName = useStoredName();
  const [error, setError] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  // The one comment being reworded, and its text while that happens.
  const [editing, setEditing] = useState<{ id: string; body: string; saving: boolean } | null>(null);
  const [flagging, setFlagging] = useState(false);
  const isAdmin = useSession().role === "admin";
  const [preview, setPreviewState] = useState<"idle" | "saving" | "saved">("idle");
  // The note that explains what a slideshow pick does. A native <dialog>: the
  // browser handles the backdrop, focus and Escape.
  const noticeRef = useRef<HTMLDialogElement>(null);
  const noticeHidden = usePickNoticeHidden();
  const [dontRemind, setDontRemind] = useState(false);

  const isVideo = photo.kind === "video";

  async function handleToggleFlag() {
    if (flagging) return;
    setFlagging(true);
    setError(null);
    try {
      const res = await setFlag(photo.id, !photo.flagged, authorName.trim());
      setPhotoFlag(photo.id, res.flagged, res.flagCount);
      if (res.flagged && !noticeHidden) noticeRef.current?.showModal();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't save. Try again.");
    } finally {
      setFlagging(false);
    }
  }

  async function handleDeleteComment(id: string) {
    if (deletingCommentId) return;
    if (!window.confirm("Remove this comment?")) return;
    setDeletingCommentId(id);
    try {
      await deleteComment(id);
      removeComment(photo.id, id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The comment wasn't removed.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  // Admin only: make this photo the picture chat apps show for the album's
  // link. It says plainly what that means before anything is made public.
  async function handleUseAsPreview() {
    if (preview === "saving") return;
    const ok = window.confirm(
      "Use this photo as the link preview?\n\n" +
        "A small copy of it will be visible to anyone who has the album's link, without the password. " +
        "The rest of the album stays behind the password."
    );
    if (!ok) return;
    setPreviewState("saving");
    setError(null);
    try {
      // The picture the viewer is already showing: bigger than the preview
      // needs, and in the browser's cache by now.
      const res = await fetch(stageUrl(photo));
      if (!res.ok) throw new Error("The photo didn't load.");
      await setPreview(await makePreviewImage(await res.blob()));
      setPreviewState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The link preview wasn't changed.");
      setPreviewState("idle");
    }
  }

  async function handleSaveEdit() {
    if (!editing || editing.saving || !editing.body.trim()) return;
    setEditing({ ...editing, saving: true });
    setError(null);
    try {
      const res = await editComment(editing.id, editing.body.trim());
      replaceCommentBody(photo.id, editing.id, res.body);
      setEditing(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The comment wasn't changed.");
      setEditing({ ...editing, saving: false });
    }
  }

  return (
    <>
      {photo.uploaderName && !typing && (
        <p className="mb-3 text-base text-chalk-dim">Shared by {photo.uploaderName}</p>
      )}

      {!isVideo && site.slideshow.enabled && !typing && (
        <button
          type="button"
          onClick={handleToggleFlag}
          disabled={flagging}
          aria-pressed={photo.flagged}
          className={`mb-3 w-full rounded-sm border px-4 py-3 text-base font-semibold disabled:opacity-60 ${
            photo.flagged ? "border-foil bg-foil text-ink" : "border-foil text-foil"
          }`}
        >
          <span aria-hidden="true">★ </span>
          {photo.flagged ? site.slideshow.pickedLabel : site.slideshow.pickLabel}
          {photo.flagCount > (photo.flagged ? 1 : 0) &&
            ` · ${photo.flagCount} ${photo.flagCount === 1 ? "pick" : "picks"}`}
        </button>
      )}

      {isAdmin && !isVideo && !typing && (
        <button
          type="button"
          onClick={handleUseAsPreview}
          disabled={preview === "saving"}
          className="mb-3 w-full rounded-sm border border-rule px-4 py-3 text-base text-chalk-dim disabled:opacity-60"
        >
          {preview === "saving"
            ? "Setting the link preview…"
            : preview === "saved"
              ? "This is now the link preview"
              : "Use as the link preview (admin)"}
        </button>
      )}

      {(error || commentsStatus === "error") && (
        <p role="alert" className="mb-2 text-base text-alarm">
          {error ?? "The comments didn't load."}
        </p>
      )}

      {commentsStatus === "loading" ? (
        <p className="py-2 text-base text-chalk-dim">Loading comments…</p>
      ) : comments.length === 0 ? (
        // The long nudge steps aside while someone is typing: the keyboard has
        // already taken half the screen.
        !typing && (
          <p className="py-2 text-base leading-relaxed text-chalk-dim">
            {site.slideshow.enabled ? site.slideshow.emptyComments : "No comments yet."}
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <li key={comment.id} className="flex items-start justify-between gap-2 text-base">
              {/* Name on its own line, the comment under it: run together they
                  read as one sentence ("Ty loved this"). */}
              <div className="min-w-0 flex-1 leading-relaxed">
                <p className="text-sm font-semibold text-foil">{comment.authorName}</p>
                {editing?.id === comment.id ? (
                  <div className="mt-1 flex flex-col gap-2">
                    <textarea
                      aria-label="Your comment"
                      rows={3}
                      autoFocus
                      value={editing.body}
                      onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                      className="w-full touch-pan-y resize-none px-3 py-2 text-base leading-snug"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        disabled={editing.saving || !editing.body.trim()}
                        className="rounded-sm bg-foil px-4 py-2 text-base font-semibold text-ink disabled:bg-foil-deep disabled:text-ink/60"
                      >
                        {editing.saving ? "Saving…" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="rounded-sm border border-rule px-4 py-2 text-base text-chalk-dim"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap break-words">{comment.body}</p>
                )}
              </div>
              {comment.canDelete && editing?.id !== comment.id && (
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => setEditing({ id: comment.id, body: comment.body, saving: false })}
                    className="px-2 text-sm text-chalk-dim underline underline-offset-4"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteComment(comment.id)}
                    disabled={deletingCommentId === comment.id}
                    aria-label={`Remove comment from ${comment.authorName}`}
                    className="px-2 text-lg text-chalk-dim disabled:opacity-40"
                  >
                    ✕
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {site.slideshow.enabled && (
        <dialog
          ref={noticeRef}
          aria-labelledby="pick-notice-title"
          onClose={() => {
            if (dontRemind) hidePickNotice();
          }}
          className="m-auto w-[min(22rem,90vw)] rounded-sm border border-rule bg-ink-raised p-5 text-chalk backdrop:bg-black/60"
        >
          <h2 id="pick-notice-title" className="text-lg font-semibold text-foil">
            {site.slideshow.pickedNotice.title}
          </h2>
          <p className="mt-2 text-base leading-relaxed">{site.slideshow.pickedNotice.body}</p>
          <form method="dialog" className="mt-4 flex flex-col gap-4">
            <label className="flex items-center gap-3 text-base text-chalk-dim">
              <input
                type="checkbox"
                checked={dontRemind}
                onChange={(e) => setDontRemind(e.target.checked)}
                className="h-6 w-6 shrink-0 accent-foil"
              />
              {site.slideshow.pickedNotice.dismiss}
            </label>
            <button
              type="submit"
              className="w-full rounded-sm bg-foil px-4 py-3 text-base font-semibold text-ink"
            >
              {site.slideshow.pickedNotice.ok}
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}

// The comment box. Set apart from what scrolls above it: its own darker band, a
// line and a shadow, so a comment cut off behind it reads as "there is more,
// scroll" rather than as the end.
function CommentForm({ photoId }: { photoId: string }) {
  const authorName = useStoredName();
  // Someone who picked their name comments under it and has nothing to type.
  const pickedName = useSession().name;
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The name is typed once and remembered; after that it is a line of text with
  // a way to change it, not a field in the way of every comment.
  const [editingName, setEditingName] = useState(false);

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!authorName.trim() || !commentBody.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      const { comment } = await addComment(photoId, authorName.trim(), commentBody.trim());
      appendComment(photoId, comment);
      setCommentBody("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Your comment wasn't posted.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <form
      onSubmit={handleAddComment}
      className="relative z-10 flex shrink-0 flex-col gap-2 border-t border-foil-deep/60 bg-ink px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-14px_18px_-6px_rgba(0,0,0,0.65)]"
    >
      {error && (
        <p role="alert" className="text-base text-alarm">
          {error}
        </p>
      )}
      {authorName.trim() && !editingName ? (
        <p className="text-base text-chalk-dim">
          Commenting as <span className="text-chalk">{authorName.trim()}</span>{" "}
          {!pickedName && (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="underline underline-offset-4"
            >
              change
            </button>
          )}
        </p>
      ) : (
        <input
          type="text"
          aria-label="Your name"
          placeholder="Your name (typed once, remembered)"
          autoComplete="given-name"
          value={authorName}
          onChange={(e) => setStoredName(e.target.value)}
          // Typing the first letter must not swap the field out from under the
          // keyboard, so the field stays for as long as it has focus.
          onFocus={() => setEditingName(true)}
          onBlur={() => setEditingName(false)}
          className="w-full px-3 py-2 text-base"
        />
      )}
      <textarea
        aria-label="Your comment"
        placeholder={site.slideshow.enabled ? site.slideshow.commentPlaceholder : "Add a comment…"}
        rows={2}
        enterKeyHint="send"
        value={commentBody}
        onChange={(e) => setCommentBody(e.target.value)}
        // Return sends, the way a message does; Shift+Return still makes a new
        // line on a real keyboard.
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="w-full touch-pan-y resize-none px-3 py-2 text-base leading-snug"
      />
      <button
        type="submit"
        disabled={posting || !authorName.trim() || !commentBody.trim()}
        className="w-full rounded-sm bg-foil px-4 py-3 text-base font-semibold text-ink disabled:bg-foil-deep disabled:text-ink/60"
      >
        {posting ? "Posting…" : "Post comment"}
      </button>
    </form>
  );
}
