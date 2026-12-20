"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  addComment,
  deleteComment,
  deletePhoto,
  downloadUrl,
  photoUrl,
  setFlag,
  ApiError,
  type PhotoDTO,
} from "@/lib/api";
import { mediaAlt } from "@/lib/media";
import { appendComment, removeComment, useComments } from "@/lib/commentsStore";
import { setPhotoFlag } from "@/lib/albumStore";
import { setStoredName, useStoredName } from "@/lib/storedName";
import { hidePickNotice, usePickNoticeHidden } from "@/lib/pickNoticeStore";
import { useVisibleArea } from "@/lib/viewportStore";
import { site } from "@/site.config";
import ZoomLayer from "./ZoomLayer";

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
  const prevPhoto = index > 0 ? photos[index - 1] : null;
  const nextPhoto = index >= 0 && index < photos.length - 1 ? photos[index + 1] : null;

  const { status: commentsStatus, comments } = useComments(currentId);
  const authorName = useStoredName();
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [fullLoaded, setFullLoaded] = useState(false);
  const [flagging, setFlagging] = useState(false);
  // The name is typed once and remembered; after that it is a line of text with
  // a way to change it, not a field in the way of every comment.
  const [editingName, setEditingName] = useState(false);
  // A tap on the photo opens it by itself for zooming. Swiping and the arrows
  // stay with this view; the zoom view has neither.
  const [zooming, setZooming] = useState(false);
  // The note that explains what a slideshow pick does. A native <dialog>: the
  // browser handles the backdrop, focus and Escape.
  const noticeRef = useRef<HTMLDialogElement>(null);
  const noticeHidden = usePickNoticeHidden();
  const [dontRemind, setDontRemind] = useState(false);
  const area = useVisibleArea();
  const typing = area.keyboardOpen;

  // The viewer covers the whole screen, so Escape has to get you out, and the
  // arrows move between photos. The close button takes focus when the viewer
  // opens, so these reach this handler without a listener on the window. The
  // page behind is kept from scrolling by a rule in globals.css.
  function handleKeyDown(e: KeyboardEvent) {
    // Escape inside the pick note closes the note, not the photo.
    if (noticeRef.current?.open) return;
    if (e.key === "Escape") {
      if (zooming) setZooming(false);
      else onClose();
      return;
    }
    // Arrows inside a text field move the caret, not the photo.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (zooming) return;
    if (e.key === "ArrowLeft" && prevPhoto) onNavigate(prevPhoto.id);
    else if (e.key === "ArrowRight" && nextPhoto) onNavigate(nextPhoto.id);
  }

  const touchStartX = useRef<number | null>(null);
  // Set when a touch moved far enough to be a swipe, so the tap that some
  // browsers still report at the end of it does not also open the zoom view.
  const swiped = useRef(false);
  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
    swiped.current = false;
  }
  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) >= 10) swiped.current = true;
    if (Math.abs(delta) < 50) return;
    if (delta > 0 && prevPhoto) onNavigate(prevPhoto.id);
    if (delta < 0 && nextPhoto) onNavigate(nextPhoto.id);
  }

  async function handleDeletePhoto() {
    if (!photo || deleting) return;
    if (!window.confirm("Remove this? This can't be undone.")) return;
    setDeleting(true);
    try {
      await deletePhoto(photo.id);
      onDeleted(photo.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The photo wasn't removed.");
      setDeleting(false);
    }
  }

  async function handleToggleFlag() {
    if (!photo || flagging) return;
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

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!authorName.trim() || !commentBody.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      const { comment } = await addComment(currentId, authorName.trim(), commentBody.trim());
      appendComment(currentId, comment);
      setCommentBody("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Your comment wasn't posted.");
    } finally {
      setPosting(false);
    }
  }

  async function handleDeleteComment(id: string) {
    if (deletingCommentId) return;
    if (!window.confirm("Remove this comment?")) return;
    setDeletingCommentId(id);
    try {
      await deleteComment(id);
      removeComment(currentId, id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The comment wasn't removed.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  if (!photo) return null;

  const isVideo = photo.kind === "video";

  return (
    // Two layers. The outer one covers the whole page in the album's own dark
    // colour, so the album can never show around the viewer, and it takes
    // touches itself (`touch-none`): no dragging the page behind, no pinch or
    // double-tap zoom. The inner one holds the viewer and is sized to the
    // visible area, so with the keyboard up it sits exactly above it.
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
      <div className={`flex shrink-0 items-center justify-between px-4 ${typing ? "py-1" : "py-3"}`}>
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
          {/* The only download in the app. A plain link, because the server sets
              Content-Disposition and picks the best variant it holds: every
              guest gets the same bytes under the same filename whether they are
              on an iPhone, an Android or a laptop, instead of whatever their
              platform's long-press menu happens to grab. A link also streams
              straight to disk, which a 2 GiB video could not survive being
              buffered into a Blob for. */}
          <a
            href={downloadUrl(photo.id, photo.downloadToken)}
            download
            aria-label={isVideo ? "Save video" : "Save photo"}
            className="whitespace-nowrap rounded-full bg-chalk/10 px-4 py-3 text-base text-chalk"
          >
            Save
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

      {/* The photo and everything said about it scroll as one page: pushing the
          comments up moves the photo out of the way, so a long thread gets the
          whole screen. Only the bar above and the comment box below stay put. */}
      <div className="flex min-h-0 flex-1 touch-pan-y flex-col overflow-y-auto overscroll-contain">
      <div
        className="relative flex shrink-0 items-center justify-center overflow-hidden"
        style={{
          height: area.height > 0 ? Math.round(area.height * (typing ? 0.28 : 0.52)) : "50dvh",
        }}
        // Swipe-to-navigate would fight the scrub bar, so a video is driven by
        // its own controls plus the arrows and the keyboard.
        onTouchStart={isVideo ? undefined : handleTouchStart}
        onTouchEnd={isVideo ? undefined : handleTouchEnd}
      >
        {/* The thumbnail is already in the browser cache from the grid, so it
            stands in — blurred up — while the full frame arrives over cell
            data. The only motion in the app, and it answers a tap. A video gets
            the same frame through the native `poster` attribute instead. */}
        {!isVideo && (
          <div
            aria-hidden="true"
            className="absolute inset-6 scale-105 bg-contain bg-center bg-no-repeat blur-2xl transition-opacity duration-300"
            style={{
              backgroundImage: `url(${photoUrl(photo.id, "thumb")})`,
              opacity: fullLoaded ? 0 : 1,
            }}
          />
        )}
        {prevPhoto && (
          <button
            type="button"
            onClick={() => onNavigate(prevPhoto.id)}
            aria-label="Previous photo"
            className="absolute left-2 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-ink/60 text-2xl text-chalk"
          >
            ‹
          </button>
        )}
        {isVideo ? (
          // `preload="metadata"` so opening a clip costs a few kilobytes rather
          // than the whole file; the bytes arrive as the player asks for them,
          // which is why the file endpoint has to honour Range requests.
          <video
            key={photo.id}
            src={photoUrl(photo.id, "video")}
            poster={photoUrl(photo.id, "thumb")}
            aria-label={mediaAlt(photo)}
            controls
            playsInline
            preload="metadata"
            className="relative max-h-full max-w-full"
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={photo.id}
            src={photoUrl(photo.id, "full")}
            alt={mediaAlt(photo)}
            onLoad={() => setFullLoaded(true)}
            onClick={() => {
              if (!swiped.current) setZooming(true);
            }}
            className="relative max-h-full max-w-full cursor-zoom-in object-contain transition-opacity duration-300"
            style={{ opacity: fullLoaded ? 1 : 0 }}
          />
        )}
        {nextPhoto && (
          <button
            type="button"
            onClick={() => onNavigate(nextPhoto.id)}
            aria-label="Next photo"
            className="absolute right-2 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-ink/60 text-2xl text-chalk"
          >
            ›
          </button>
        )}
      </div>

      <div className="shrink-0 grow border-t border-rule bg-ink-raised px-4 pb-5 pt-3">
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

        {(error || commentsStatus === "error") && (
          <p role="alert" className="mb-2 text-base text-alarm">
            {error ?? "The comments didn't load."}
          </p>
        )}

        {commentsStatus === "loading" ? (
          <p className="py-2 text-base text-chalk-dim">Loading comments…</p>
        ) : comments.length === 0 ? (
          // The long nudge steps aside while someone is typing: the keyboard
          // has already taken half the screen.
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
                <div className="min-w-0 leading-relaxed">
                  <p className="text-sm font-semibold text-foil">{comment.authorName}</p>
                  <p className="whitespace-pre-wrap break-words">{comment.body}</p>
                </div>
                {comment.canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDeleteComment(comment.id)}
                    disabled={deletingCommentId === comment.id}
                    aria-label={`Remove comment from ${comment.authorName}`}
                    className="shrink-0 px-2 text-lg text-chalk-dim disabled:opacity-40"
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

      </div>
      </div>

        {/* Set apart from what scrolls above it: its own darker band, a line
            and a shadow, so a comment cut off behind it reads as "there is
            more, scroll" rather than as the end. */}
        <form
          onSubmit={handleAddComment}
          className="relative z-10 flex shrink-0 flex-col gap-2 border-t border-foil-deep/60 bg-ink px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-14px_18px_-6px_rgba(0,0,0,0.65)]"
        >
          {authorName.trim() && !editingName ? (
            <p className="text-base text-chalk-dim">
              Commenting as <span className="text-chalk">{authorName.trim()}</span>{" "}
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="underline underline-offset-4"
              >
                change
              </button>
            </p>
          ) : (
            <input
              type="text"
              aria-label="Your name"
              placeholder="Your name (typed once, remembered)"
              autoComplete="given-name"
              value={authorName}
              onChange={(e) => setStoredName(e.target.value)}
              // Typing the first letter must not swap the field out from under
              // the keyboard, so the field stays for as long as it has focus.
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
            // Return sends, the way a message does; Shift+Return still makes a
            // new line on a real keyboard.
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
      {zooming && !isVideo && (
        <ZoomLayer
          src={photoUrl(photo.id, "full")}
          alt={mediaAlt(photo)}
          onClose={() => setZooming(false)}
        />
      )}
    </div>
    </div>
  );
}
