"use client";

import { useRef, useState } from "react";
import { replaceSlideshow, ApiError, SLIDESHOW_FILE_URL } from "@/lib/api";
import { loadSlideshow, useSlideshow } from "@/lib/slideshowStore";
import { site } from "@/site.config";

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// The strip under the header: where the slideshow lives, and the nudge that
// explains what the star on a photo is for.
export default function SlideshowPanel() {
  const info = useSlideshow();
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleReplace(files: FileList | null) {
    const file = files?.[0];
    if (!file || replacing) return;
    setReplacing(true);
    setError(null);
    try {
      await replaceSlideshow(file);
      loadSlideshow();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The slideshow wasn't replaced.");
    } finally {
      setReplacing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  if (!info) return null;

  return (
    <section aria-label={site.slideshow.heading} className="border-b border-rule px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg">
            <span aria-hidden="true" className="text-foil">★ </span>
            {site.slideshow.heading}
          </h2>
          <p className="text-base text-chalk-dim">
            {info.available && info.updatedAt ? `Updated ${formatDay(info.updatedAt)}` : "Coming soon"}
            {info.pickCount > 0 && ` · ${info.pickCount} ${info.pickCount === 1 ? "photo" : "photos"} picked`}
          </p>
        </div>
        {info.available && (
          <a
            href={SLIDESHOW_FILE_URL}
            download
            className="whitespace-nowrap rounded-sm border border-foil px-4 py-3 text-base font-semibold text-foil"
          >
            Download
          </a>
        )}
      </div>

      <p className="mt-3 text-base leading-relaxed text-chalk-dim">
        Open a photo and tap <span className="text-foil">★ {site.slideshow.pickLabel}</span> to put it forward.{" "}
        {site.slideshow.nudge}
      </p>

      {info.canReplace && (
        <div className="mt-3">
          <input
            ref={inputRef}
            type="file"
            accept=".pptx"
            className="hidden"
            onChange={(e) => handleReplace(e.target.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={replacing}
            className="text-base text-chalk-dim underline underline-offset-4 disabled:opacity-60"
          >
            {replacing ? "Replacing…" : "Replace the slideshow file"}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-base text-alarm">
          {error}
        </p>
      )}
    </section>
  );
}
