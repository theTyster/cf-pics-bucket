"use client";

import { useRef, useState } from "react";
import { processImage } from "@/lib/imageProcessing";
import { fileDate } from "@/lib/fileDate";
import { uploadVideo } from "@/lib/videoUpload";
import { uploadPhoto, ApiError, type PhotoDTO } from "@/lib/api";
import { getStoredName, setStoredName, useStoredName } from "@/lib/storedName";
import { useSession } from "@/lib/sessionStore";
import { withTimeout } from "@/lib/xhr";

// Photos go three at a time; they are small and quick. Videos go one at a
// time, after the photos: each video already sends two slices at once, and a
// phone on mobile data has only so much upstream to share out.
const PHOTO_CONCURRENCY = 3;
const VIDEO_CONCURRENCY = 1;
// Reading one photo off the phone's storage and drawing its thumbnail. A file
// the browser can't open must fail, not hold up everything queued behind it.
const PHOTO_READ_TIMEOUT_MS = 45_000;

interface QueueItem {
  name: string;
  isVideo: boolean;
  status: "pending" | "processing" | "uploading" | "done" | "error";
  // Videos are big enough that "uploading" on its own tells nobody anything;
  // photos finish too fast for a bar to be worth drawing.
  progress?: number;
  error?: string;
}

function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || /\.(mp4|m4v|mov|qt|webm)$/i.test(file.name);
}

// Keeps the screen on while a batch goes up. A phone that locks its screen
// suspends the page, and every upload in flight stalls with it. Not every
// browser has this; where it is missing the hint under the button has to do.
async function keepScreenAwake(): Promise<() => void> {
  try {
    if ("wakeLock" in navigator) {
      const lock = await navigator.wakeLock.request("screen");
      return () => void lock.release().catch(() => {});
    }
  } catch {
    // Refused (low battery, not allowed): carry on without it.
  }
  return () => {};
}

export default function UploadButton({ onUploaded }: { onUploaded: (photo: PhotoDTO) => void }) {
  const name = useStoredName();
  const session = useSession();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  // Two pickers, not one. On an iPhone the photo picker converts everything
  // that was ticked before it hands a single file to the page, shows nothing
  // while it does, and takes longer the more is ticked; videos are by far the
  // slowest. Asking for photos and videos separately keeps a photo batch quick
  // and makes a video batch a deliberate, smaller pick.
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  // The files behind the queue rows, kept so the ones that failed can be sent
  // again without going back through the phone's picker.
  const filesRef = useRef<File[]>([]);

  const uploading = queue.some(
    (item) => item.status === "pending" || item.status === "processing" || item.status === "uploading"
  );
  const finished = queue.filter((item) => item.status === "done").length;
  const failed = queue.filter((item) => item.status === "error");
  const settled = finished + failed.length;
  const active = queue.find((item) => item.status === "uploading" && item.progress !== undefined);
  const reading = queue.find((item) => item.status === "processing");

  function updateItem(index: number, patch: Partial<QueueItem>) {
    setQueue((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  async function sendOne(index: number) {
    const file = filesRef.current[index];
    if (!file) return;
    updateItem(index, { status: "processing", error: undefined, progress: undefined });
    try {
      if (isVideoFile(file)) {
        // The upload workers outlive the render that started them, so they read
        // the name from the store as each file goes up, not from this render.
        const photo = await uploadVideo(file, getStoredName().trim(), (fraction) =>
          updateItem(index, { status: "uploading", progress: fraction })
        );
        updateItem(index, { status: "done" });
        onUploaded(photo);
      } else {
        const taken = await fileDate(file, true);
        const image = await withTimeout(
          PHOTO_READ_TIMEOUT_MS,
          "This photo took too long to read.",
          processImage(file)
        );
        updateItem(index, { status: "uploading" });
        const { photo } = await uploadPhoto(image, getStoredName().trim(), taken);
        updateItem(index, { status: "done" });
        onUploaded(photo);
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "This file isn't a photo we can read.";
      updateItem(index, { status: "error", error: message });
    }
  }

  // Runs the given rows through a small pool of workers.
  async function drain(indexes: number[], concurrency: number) {
    let cursor = 0;
    async function worker() {
      while (cursor < indexes.length) await sendOne(indexes[cursor++]);
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, indexes.length) }, worker));
  }

  async function run(indexes: number[]) {
    const release = await keepScreenAwake();
    try {
      // Photos first: most of a batch is photos, and they should not have to
      // wait behind a long video. Then videos, smallest first.
      const files = filesRef.current;
      const photos = indexes.filter((i) => !isVideoFile(files[i]));
      const videos = indexes.filter((i) => isVideoFile(files[i])).sort((a, b) => files[a].size - files[b].size);
      await drain(photos, PHOTO_CONCURRENCY);
      await drain(videos, VIDEO_CONCURRENCY);
    } finally {
      release();
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    filesRef.current = fileArray;
    setQueue(fileArray.map((f) => ({ name: f.name, isVideo: isVideoFile(f), status: "pending" })));
    await run(fileArray.map((_, i) => i));
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (videoInputRef.current) videoInputRef.current.value = "";
  }

  async function handleRetryFailed() {
    const indexes = queue.flatMap((item, i) => (item.status === "error" ? [i] : []));
    setQueue((prev) => prev.map((item) => (item.status === "error" ? { ...item, status: "pending" } : item)));
    await run(indexes);
  }

  const videosLeft = queue.filter((item) => item.isVideo && item.status !== "done" && item.status !== "error").length;

  return (
    <div className="flex flex-col gap-2 border-b border-rule bg-ink-raised p-3">
      {/* Someone who picked their name adds under it; only a guest types one. */}
      {session.name ? (
        <p className="px-1 text-base text-chalk-dim">
          Adding as <span className="text-chalk">{session.name}</span>
        </p>
      ) : (
        <input
          type="text"
          aria-label="Your name, shown with the photos you add"
          placeholder="Your name (optional)"
          value={name}
          onChange={(e) => setStoredName(e.target.value)}
          className="px-3 py-2 text-base"
        />
      )}

      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      {uploading ? (
        <button
          type="button"
          disabled
          className="w-full rounded-sm bg-foil-deep px-4 py-4 text-xl font-semibold text-ink/60"
        >
          Added {finished} of {queue.length}…
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="flex-1 rounded-sm bg-foil px-4 py-4 text-xl font-semibold text-ink"
          >
            Add photos
          </button>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="flex-1 rounded-sm border border-foil px-4 py-4 text-xl font-semibold text-foil"
          >
            Add videos
          </button>
        </div>
      )}

      {uploading && (
        <p aria-live="polite" className="text-base leading-relaxed text-chalk-dim">
          Keep this page open and the screen on until it finishes.
          {videosLeft > 0 && ` ${videosLeft} ${videosLeft === 1 ? "video" : "videos"} still to go; videos take longest.`}
          {reading && !active && ` Reading ${reading.name}…`}
          {failed.length > 0 && ` ${failed.length} didn't go through so far.`}
        </p>
      )}

      {active && (
        <div
          role="progressbar"
          aria-label={`Uploading ${active.name}`}
          aria-valuenow={Math.round((active.progress ?? 0) * 100)}
          className="h-1 w-full overflow-hidden rounded-sm bg-ink-sunk"
        >
          <div
            className="h-full bg-foil transition-[width] duration-300"
            style={{ width: `${Math.round((active.progress ?? 0) * 100)}%` }}
          />
        </div>
      )}

      {!uploading && queue.length > 0 && (
        <p role="status" className="text-base text-chalk-dim">
          {failed.length === 0
            ? `All ${settled} added.`
            : `${finished} added, ${failed.length} didn't go through.`}
        </p>
      )}

      {failed.length > 0 && !uploading && (
        <>
          <button
            type="button"
            onClick={handleRetryFailed}
            className="w-full rounded-sm border border-foil px-4 py-3 text-base font-semibold text-foil"
          >
            Try the {failed.length} that failed again
          </button>
          <ul className="max-h-40 overflow-y-auto text-base text-alarm">
            {failed.map((item) => (
              <li key={item.name}>
                {item.name}: {item.error}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
