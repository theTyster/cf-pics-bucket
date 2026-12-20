"use client";

import { useRef, useState } from "react";
import { ApiError, deletePhoto, type PhotoDTO } from "@/lib/api";
import { useSession } from "@/lib/sessionStore";
import { canShareFiles, fetchFiles, planShare, saveViaLinks, shareFiles } from "@/lib/saveMedia";

// "Preparing" is the fetch; "ready" waits for a second, fresh tap because iOS
// Safari will not open a share sheet on a gesture that has gone stale — see
// shareFiles in lib/saveMedia.ts.
type Phase = "idle" | "preparing" | "ready" | "saving";

export default function SelectionBar({
  selected,
  onCancel,
  onSaved,
  onRemoved,
  onBusyChange,
}: {
  selected: PhotoDTO[];
  onCancel: () => void;
  /** Drops the saved items from the selection; emptying it closes the bar. */
  onSaved: (ids: string[]) => void;
  /** The admin removed these from the album for everyone. */
  onRemoved: (ids: string[]) => void;
  /** Tells the page while a save is mid-flight, so Escape leaves it alone. */
  onBusyChange: (busy: boolean) => void;
}) {
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [message, setMessage] = useState<string | null>(null);
  // The files fetched for a share, stamped with the selection they were
  // fetched for.
  const [ready, setReady] = useState<{ key: string; files: File[]; ids: string[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Removing many at once is the admin's alone; everyone else removes their
  // own photos one at a time from the photo itself.
  const isAdmin = useSession().role === "admin";
  const [removing, setRemoving] = useState(false);

  async function handleRemove() {
    if (removing || selected.length === 0) return;
    const what = selected.length === 1 ? "this item" : `these ${selected.length} items`;
    if (!window.confirm(`Remove ${what} from the album for everyone? This can't be undone.`)) return;
    setRemoving(true);
    onBusyChange(true);
    setMessage(null);
    const removed: string[] = [];
    let failure: string | null = null;
    // One at a time: each is its own request, and stopping at the first that
    // fails leaves a clear picture of what went and what stayed.
    for (const photo of selected) {
      try {
        await deletePhoto(photo.id);
        removed.push(photo.id);
      } catch (err) {
        failure = err instanceof ApiError ? err.message : "The connection dropped.";
        break;
      }
    }
    setRemoving(false);
    onBusyChange(false);
    if (failure) setMessage(`${removed.length} removed, then it stopped: ${failure} Tap Remove to try the rest.`);
    if (removed.length > 0) onRemoved(removed);
  }

  const count = selected.length;
  // The parent rebuilds `selected` on every render, so the ids are what
  // actually says whether the selection changed.
  const selectionKey = selected.map((photo) => photo.id).join(",");

  // Files fetched for one selection must never be handed to the share sheet
  // after the selection has changed. Rather than resetting state when it
  // changes, "ready" simply stops counting unless its stamp still matches.
  const shownPhase: Phase = phase === "ready" && ready?.key !== selectionKey ? "idle" : phase;
  const busy = shownPhase === "preparing" || shownPhase === "saving";

  function setPhase(next: Phase) {
    setPhaseState(next);
    onBusyChange(next === "preparing" || next === "saving");
  }

  async function handleSave() {
    if (busy || count === 0) return;
    setMessage(null);
    const controller = new AbortController();
    abortRef.current = controller;

    // No file sharing here (desktop, or plain HTTP, where the Web Share API is
    // unavailable): go straight to the per-item downloads, which stream to disk
    // and so have no budget to respect at all.
    if (!canShareFiles()) {
      setPhase("saving");
      await saveViaLinks(selected, controller.signal);
      abortRef.current = null;
      if (controller.signal.aborted) return;
      setPhase("idle");
      onSaved(selected.map((photo) => photo.id));
      return;
    }

    const { batch } = planShare(selected);

    // Nothing fits, which means the item at the head of the selection is bigger
    // on its own than a whole batch — a long video. It can never be held in
    // memory, so it takes the streaming download instead and leaves the queue.
    if (batch.length === 0) {
      const solo = selected[0];
      setPhase("saving");
      await saveViaLinks([solo], controller.signal);
      abortRef.current = null;
      if (controller.signal.aborted) return;
      setPhase("idle");
      setMessage("That one was too large to save with the others, so it downloaded on its own.");
      onSaved([solo.id]);
      return;
    }

    setPhase("preparing");
    setProgress({ done: 0, total: batch.length });
    try {
      const { files, failed } = await fetchFiles(batch, {
        onProgress: (done) => setProgress({ done, total: batch.length }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (files.length === 0) {
        setPhase("idle");
        setMessage("Nothing loaded. Please try again.");
        return;
      }
      // Only what actually arrived is offered to the share sheet, and only
      // those ids leave the selection — anything that failed stays ticked, so
      // tapping Save again retries exactly those.
      const failedIds = new Set(failed.map((photo) => photo.id));
      setReady({ key: selectionKey, files, ids: batch.filter((p) => !failedIds.has(p.id)).map((p) => p.id) });
      if (failed.length > 0) setMessage(`${failed.length} didn't load.`);
      setPhase("ready");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPhase("idle");
      setMessage("Nothing loaded. Please try again.");
    } finally {
      abortRef.current = null;
    }
  }

  async function handleShare() {
    if (shownPhase !== "ready" || !ready) return;
    const { files, ids } = ready;
    setPhase("saving");
    try {
      const outcome = await shareFiles(files);
      if (outcome === "cancelled") {
        // The files are still in hand, so offer the sheet again rather than
        // making the guest download everything a second time.
        setPhase("ready");
        return;
      }
      if (outcome === "unsupported") await saveViaLinks(selected.filter((p) => ids.includes(p.id)));
      const rest = count - ids.length;
      // A selection too big for one batch is not an error, it is a queue: the
      // saved items drop out and the bar comes back offering the remainder.
      setMessage(rest > 0 ? `${ids.length} saved. ${rest} to go — tap Save again.` : null);
      setReady(null);
      setPhase("idle");
      onSaved(ids);
    } catch {
      setPhase("ready");
      setMessage("That didn't save. Please try again.");
    }
  }

  function handleCancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    onCancel();
  }

  const status =
    shownPhase === "preparing"
      ? `Preparing ${progress.done} of ${progress.total}…`
      : shownPhase === "ready"
        ? "Ready"
        : count === 0
          ? "Nothing selected"
          : `${count} selected`;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-ink-raised pb-[env(safe-area-inset-bottom)]">
      {message && (
        <p role="status" className="border-b border-rule px-4 py-2 text-base leading-relaxed text-chalk-dim">
          {message}
        </p>
      )}

      {/* The count gets a line of its own: beside two or three buttons on a
          narrow phone it was squeezed down to "2…". */}
      <p aria-live="polite" className="truncate px-4 pt-2 text-center text-sm text-chalk-dim">
        {status}
      </p>

      <div className="flex items-center gap-3 px-4 pb-3 pt-2">
        <button
          type="button"
          onClick={handleCancel}
          className="mr-auto text-base text-chalk-dim underline underline-offset-4"
        >
          Cancel
        </button>

        {isAdmin && shownPhase !== "ready" && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy || removing || count === 0}
            className="whitespace-nowrap rounded-sm border border-alarm px-4 py-3 text-base font-semibold text-alarm disabled:opacity-50"
          >
            {removing ? "Removing…" : count > 0 ? `Remove ${count}` : "Remove"}
          </button>
        )}

        {shownPhase === "ready" ? (
          <button
            type="button"
            onClick={handleShare}
            className="whitespace-nowrap rounded-sm bg-foil px-5 py-3 text-base font-semibold text-ink"
          >
            Save to Photos
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || removing || count === 0}
            className="whitespace-nowrap rounded-sm bg-foil px-5 py-3 text-base font-semibold text-ink disabled:bg-foil-deep disabled:text-ink/60"
          >
            {shownPhase === "saving" ? "Saving…" : count > 0 ? `Save ${count}` : "Save"}
          </button>
        )}
      </div>
    </div>
  );
}
