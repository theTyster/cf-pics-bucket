"use client";

import { useRef, useState, type MouseEvent } from "react";
import {
  ApiError,
  getSlideshow,
  slideshowDownloadUrl,
  clearSlides,
  putSlide,
  replaceSlideshow,
  slideUrl,
} from "@/lib/api";
import { makeSlideImage } from "@/lib/imageProcessing";
import { loadSlideshow, useSlideshow } from "@/lib/slideshowStore";
import { site } from "@/site.config";
import { SlidePreview } from "./PhotoCarousel";

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Slide pictures arrive named "slide-01.jpg" from the rebuild, or "IMG_1234"
// from a phone's photo library. Either way the number at the end of the name
// is the order; without one, keep the order they were picked in.
function inSlideOrder(files: File[]): File[] {
  const numbered = files.map((file) => ({ file, n: /(\d+)\.[a-z0-9]+$/i.exec(file.name)?.[1] }));
  if (numbered.some((entry) => entry.n === undefined)) return files;
  return numbered.sort((a, b) => Number(a.n) - Number(b.n)).map((entry) => entry.file);
}

// The strip under the header: the slideshow's title slide, a way to flip
// through it, and the nudge that explains what the star on a photo is for.
export default function SlideshowPanel() {
  const info = useSlideshow();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [fetching, setFetching] = useState(false);
  const deckInput = useRef<HTMLInputElement>(null);
  const slidesInput = useRef<HTMLInputElement>(null);

  async function handleReplace(files: FileList | null) {
    const file = files?.[0];
    if (!file || busy) return;
    setBusy("Replacing…");
    setError(null);
    try {
      await replaceSlideshow(file);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The slideshow wasn't replaced.");
    } finally {
      loadSlideshow();
      setBusy(null);
      if (deckInput.current) deckInput.current.value = "";
    }
  }

  async function handleSlides(files: FileList | null) {
    const pictures = inSlideOrder(Array.from(files ?? []));
    if (pictures.length === 0 || busy) return;
    setError(null);
    try {
      setBusy("Getting ready…");
      await clearSlides();
      for (const [index, picture] of pictures.entries()) {
        setBusy(`Adding slide ${index + 1} of ${pictures.length}…`);
        await putSlide(index + 1, await makeSlideImage(picture));
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Not every slide picture went up. Pick them again to retry."
      );
    } finally {
      loadSlideshow();
      setBusy(null);
      if (slidesInput.current) slidesInput.current.value = "";
    }
  }

  // The link on the page may be a day old. Ask the album first: that proves
  // this person is still signed in and the file is there, and brings a fresh
  // link. Anything wrong is said here, never saved as a tiny broken file.
  async function handleDownload(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (fetching) return;
    setFetching(true);
    setError(null);
    try {
      const fresh = await getSlideshow();
      if (!fresh.available || !fresh.downloadToken) {
        setError("The slideshow file isn't on the album right now.");
        return;
      }
      window.location.assign(slideshowDownloadUrl(fresh.downloadToken));
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "You're signed out. Reload the page, sign in and try the download again."
          : "The slideshow didn't download. Check your connection and try again."
      );
    } finally {
      setFetching(false);
    }
  }

  if (!info) return null;

  const slides = info.slides.map((number) => ({ number, src: slideUrl(number, info.slidesVersion) }));
  const count = slides.length;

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
        {info.available && info.downloadToken && (
          <a
            href={slideshowDownloadUrl(info.downloadToken)}
            download
            onClick={handleDownload}
            aria-busy={fetching}
            className="whitespace-nowrap rounded-sm border border-foil px-4 py-3 text-base font-semibold text-foil"
          >
            Download
          </a>
        )}
      </div>

      {count > 0 && (
        <button
          type="button"
          onClick={() => setPreviewing(true)}
          aria-label={`Look through the slideshow, ${count} ${count === 1 ? "slide" : "slides"}`}
          className="relative mx-auto mt-3 block w-full max-w-xl overflow-hidden rounded-sm border border-rule bg-ink"
        >
          {/* Slides are wide; the box keeps its shape while the picture loads. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={slides[0].src} alt="" className="block aspect-video w-full object-contain" />
          <span className="absolute inset-x-0 bottom-0 bg-ink/75 px-3 py-2 text-left text-base font-semibold text-chalk">
            Tap to look through · {count} {count === 1 ? "slide" : "slides"}
          </span>
        </button>
      )}

      <p className="mt-3 text-base leading-relaxed text-chalk-dim">
        Open a photo and tap <span className="text-foil">★ {site.slideshow.pickLabel}</span> to put it forward.{" "}
        {site.slideshow.nudge}
      </p>

      {info.canReplace && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <input
            ref={deckInput}
            type="file"
            accept=".pptx"
            className="hidden"
            onChange={(e) => handleReplace(e.target.files)}
          />
          <input
            ref={slidesInput}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            data-testid="slide-pictures"
            onChange={(e) => handleSlides(e.target.files)}
          />
          {busy ? (
            <p role="status" className="text-base text-chalk-dim">
              {busy}
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => deckInput.current?.click()}
                className="text-base text-chalk-dim underline underline-offset-4"
              >
                Replace the slideshow file
              </button>
              {info.available && (
                <button
                  type="button"
                  onClick={() => slidesInput.current?.click()}
                  className="text-base text-chalk-dim underline underline-offset-4"
                >
                  {count > 0 ? "Replace the slide pictures" : "Add slide pictures"}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-base text-alarm">
          {error}
        </p>
      )}

      {previewing && count > 0 && (
        <SlidePreview slides={slides} title={site.slideshow.heading} onClose={() => setPreviewing(false)} />
      )}
    </section>
  );
}
