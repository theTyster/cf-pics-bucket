"use client";

import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import LoginScreen from "@/components/LoginScreen";
import PhotoGrid from "@/components/PhotoGrid";
import PhotoViewer from "@/components/PhotoViewer";
import SelectionBar from "@/components/SelectionBar";
import SlideshowPanel from "@/components/SlideshowPanel";
import UploaderFilter from "@/components/UploaderFilter";
import UploadButton from "@/components/UploadButton";
import { addPhoto, loadFirstPage, loadMore, removePhoto, signOut, useAlbum } from "@/lib/albumStore";
import { loadComments } from "@/lib/commentsStore";
import { loadSession, needsToPick, useSession } from "@/lib/sessionStore";
import WhoScreen from "@/components/WhoScreen";
import { site } from "@/site.config";

export default function Page() {
  // What came from the server lives in the album store; what is only about
  // this screen (which photo is open, what is ticked) stays here.
  const { authStatus, photos, nextCursor, loadingMore, loadError, filter, loading } = useAlbum();
  const session = useSession();
  // The "who are you?" screen, reopened from the header to switch names.
  const [switching, setSwitching] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [saveBusy, setSaveBusy] = useState(false);

  // The bar needs the rows, not just the ids: it weighs the selection and mints
  // its download links from them.
  const selectedPhotos = photos.filter((photo) => selectedIds.has(photo.id));
  const allSelected = photos.length > 0 && selectedIds.size === photos.length;

  // Opening a photo is the event that fetches its comments.
  function openPhoto(id: string) {
    setOpenId(id);
    loadComments(id);
  }

  function handleDeleted(id: string) {
    removePhoto(id);
    setOpenId(null);
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function enterSelection(id: string) {
    setSelectionMode(true);
    setSelectedIds(new Set([id]));
  }

  function exitSelection() {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setSaveBusy(false);
  }

  // A selection too big for one share sheet is saved in rounds: what went to
  // the phone drops out of the selection, the rest stays ticked for the next
  // tap, and the bar closes itself once nothing is left.
  function handleSaved(ids: string[]) {
    const next = new Set(selectedIds);
    for (const id of ids) next.delete(id);
    if (next.size === 0) exitSelection();
    else setSelectedIds(next);
  }

  async function handleSignOut() {
    setOpenId(null);
    exitSelection();
    await signOut();
  }

  // Escape leaves a selection, unless a save is mid-flight (Cancel on the bar
  // is the way to stop one of those, because it also aborts the downloads).
  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && selectionMode && !openId && !saveBusy) exitSelection();
  }

  if (authStatus === "checking") {
    return (
      <div className="flex min-h-dvh items-center justify-center text-lg text-chalk-dim">
        Opening the album…
      </div>
    );
  }

  if (authStatus === "signedOut") {
    return <LoginScreen onSuccess={loadFirstPage} />;
  }

  // Who is signed in decides the first screen (the album, or "who are you?"),
  // so wait for it instead of showing the album and then swapping it out.
  if (!session.loaded && !session.failed) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-lg text-chalk-dim">
        Opening the album…
      </div>
    );
  }

  if (switching || needsToPick(session)) {
    return (
      <WhoScreen
        // Who you are decides what you may remove, so the album is read again.
        onDone={() => {
          setSwitching(false);
          loadFirstPage();
        }}
        onCancel={switching ? () => setSwitching(false) : undefined}
      />
    );
  }

  return (
    // The selection bar is fixed to the bottom of the screen, so the album needs
    // room underneath it or the last row of photos sits behind it, unreachable.
    <div className={`min-h-dvh ${selectionMode ? "pb-24" : ""}`} onKeyDown={handleKeyDown}>
      {/* Pinned to the top only where there is height to spare: on a phone
          turned sideways a pinned header would cover most of the album. */}
      <header className="top-0 z-10 bg-ink [@media(min-height:520px)]:sticky">
        {/* Wraps onto two lines on the narrowest phones instead of pushing the
            page wider than the screen. */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule px-4 py-3">
          <h1 className="whitespace-nowrap font-display text-xl font-light">
            {site.wordmark.before} <span className="text-foil">{site.wordmark.mark}</span> {site.wordmark.after}
          </h1>
          {selectionMode ? (
            // Once everything is ticked, "Select all" is a button that does
            // nothing; the useful action at that point is the opposite one.
            // It takes focus when the selection starts so the keyboard (Escape
            // included) keeps working after "Select" leaves the header.
            <button
              type="button"
              autoFocus
              onClick={() =>
                setSelectedIds(allSelected ? new Set() : new Set(photos.map((photo) => photo.id)))
              }
              className="text-base text-chalk-dim underline underline-offset-4"
            >
              {allSelected ? "Clear" : "Select all"}
            </button>
          ) : (
            <div className="flex items-baseline gap-4">
              {/* Always there once known, so there is one obvious place to see
                  who you are signed in as and to change it. */}
              {session.loaded ? (
                <button
                  type="button"
                  onClick={() => setSwitching(true)}
                  aria-label={`Signed in as ${session.name ?? "Guest"}. Switch`}
                  className="max-w-28 truncate text-base text-foil underline underline-offset-4"
                >
                  {session.name ?? "Guest"}
                </button>
              ) : (
                session.failed && (
                  <button
                    type="button"
                    onClick={loadSession}
                    className="text-base text-alarm underline underline-offset-4"
                  >
                    Names didn&apos;t load
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setSelectionMode(true)}
                className="text-base text-chalk-dim underline underline-offset-4"
              >
                Select
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-base text-chalk-dim underline underline-offset-4"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
        {/* Stays mounted during a selection, deliberately: unmounting it would
            throw away the progress of an upload already in flight. */}
        <UploadButton onUploaded={addPhoto} />
      </header>

      {loadError && (
        <p role="alert" className="flex items-center justify-center gap-3 px-4 py-3 text-base text-alarm">
          {loadError}
          <button
            type="button"
            onClick={loadFirstPage}
            className="text-chalk underline underline-offset-4"
          >
            Try again
          </button>
        </p>
      )}

      {site.slideshow.enabled && <SlideshowPanel />}

      <UploaderFilter disabled={selectionMode} />

      {loading ? (
        <p role="status" className="px-8 py-20 text-center text-lg text-chalk-dim">
          Loading photos…
        </p>
      ) : (
        // When the photos didn't load, the line above says so; "nothing here"
        // would be wrong.
        (photos.length > 0 || !loadError) && (
          <PhotoGrid
            photos={photos}
            emptyText={
              filter === null
                ? "Nothing here yet. Add the first photo with the button above."
                : `Nothing here from ${filter || "anyone without a name"} any more.`
            }
            onSelect={openPhoto}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onEnterSelection={enterSelection}
          />
        )
      )}

      {nextCursor && (
        <div className="flex justify-center pb-10">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="rounded-sm border border-rule px-6 py-3 text-lg text-chalk disabled:text-chalk-dim"
          >
            {loadingMore ? "Loading…" : "Load more photos"}
          </button>
        </div>
      )}

      {session.ai && !selectionMode && (
        <p className="px-4 pb-10 text-center">
          <Link href="/ai" className="text-base text-foil underline underline-offset-4">
            Use this album with Claude, Gemini or Grok
          </Link>
        </p>
      )}

      {selectionMode && (
        <SelectionBar
          selected={selectedPhotos}
          onCancel={exitSelection}
          onSaved={handleSaved}
          onRemoved={(ids) => {
            for (const id of ids) removePhoto(id);
            // Gone from the album, so gone from the selection too.
            handleSaved(ids);
          }}
          onBusyChange={setSaveBusy}
        />
      )}

      {openId && (
        // Keyed by photo: moving to the next one starts the viewer fresh (the
        // half-typed comment, the error line, the blur-up) with no reset code.
        <PhotoViewer
          photos={photos}
          currentId={openId}
          onClose={() => setOpenId(null)}
          onNavigate={openPhoto}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}
