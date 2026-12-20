"use client";

import Lightbox, { type Slide } from "yet-another-react-lightbox";
import Inline from "yet-another-react-lightbox/plugins/inline";
import Video from "yet-another-react-lightbox/plugins/video";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import { photoUrl, type PhotoDTO } from "@/lib/api";
import { mediaAlt } from "@/lib/media";

// Everything about moving between photos and looking closely at one comes from
// yet-another-react-lightbox rather than our own touch code: the swipe, the
// arrows, pinch and double-tap zoom, pulling down to close, video playback.
//
// It is used twice. `PhotoCarousel` sits inside the viewer, above the comments.
// `PhotoCloseUp` is the same album full screen, opened by a tap on the photo,
// where zooming lives. Both follow the one open photo the page keeps.

function toSlides(photos: PhotoDTO[]): Slide[] {
  return photos.map((photo): Slide =>
    photo.kind === "video"
      ? {
          type: "video",
          poster: photoUrl(photo.id, "thumb"),
          // iPhone clips arrive as QuickTime files; browsers other than Safari
          // only try them when they are described as MP4, which is what they
          // hold inside.
          sources: [
            {
              src: photoUrl(photo.id, "video"),
              type: !photo.mimeType || photo.mimeType === "video/quicktime" ? "video/mp4" : photo.mimeType,
            },
          ],
          ...(photo.width > 0 && photo.height > 0 ? { width: photo.width, height: photo.height } : {}),
        }
      : { src: photoUrl(photo.id, "full"), alt: mediaAlt(photo) },
  );
}

// The album's own colours instead of the library's black.
const palette = {
  root: {
    "--yarl__color_backdrop": "var(--color-ink)",
    "--yarl__color_button": "var(--color-chalk)",
  },
} as const;

// A clip costs a few kilobytes to open rather than the whole file; the bytes
// arrive as the player asks for them.
const videoSettings = { controls: true, playsInline: true, preload: "metadata" } as const;

interface Props {
  photos: PhotoDTO[];
  index: number;
  /** The library moved to another photo (a swipe, an arrow). */
  onView: (index: number) => void;
}

export function PhotoCarousel({ photos, index, onView, onTap }: Props & { onTap: (index: number) => void }) {
  return (
    <Lightbox
      plugins={[Inline, Video]}
      inline={{ style: { width: "100%", height: "100%" } }}
      slides={toSlides(photos)}
      index={index}
      on={{
        view: ({ index: viewed }) => onView(viewed),
        click: ({ index: tapped }) => onTap(tapped),
      }}
      carousel={{ finite: true, padding: 0, spacing: "12px", preload: 1 }}
      // Up-and-down drags are left to the page, so the photo scrolls away with
      // the comments; side-to-side drags change photos.
      controller={{ touchAction: "pan-y", closeOnEscape: false }}
      toolbar={{ buttons: [] }}
      video={videoSettings}
      styles={palette}
    />
  );
}

export function PhotoCloseUp({ photos, index, onView, onClose }: Props & { onClose: () => void }) {
  return (
    <Lightbox
      open
      close={onClose}
      plugins={[Zoom, Video]}
      slides={toSlides(photos)}
      index={index}
      on={{ view: ({ index: viewed }) => onView(viewed) }}
      carousel={{ finite: true, preload: 1 }}
      controller={{ closeOnPullDown: true, closeOnBackdropClick: false }}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      video={videoSettings}
      // The way out sits at the bottom: the top of a phone screen is where the
      // camera and sensors are, and a button there ends up behind them.
      toolbar={{
        buttons: [
          "zoom",
          <button
            key="done"
            type="button"
            onClick={onClose}
            className="rounded-full bg-chalk/15 px-6 py-3 text-base font-semibold text-chalk"
          >
            Done
          </button>,
        ]}}
      styles={{
        ...palette,
        toolbar: {
          top: "auto",
          bottom: 0,
          left: 0,
          justifyContent: "center",
          padding: "12px 12px max(12px, env(safe-area-inset-bottom))",
        },
      }}
    />
  );
}

// The slideshow, flipped through on the album: one picture per slide, with
// the same zoom and the same way out as a photo's close-up.
export function SlidePreview({
  slides,
  title,
  onClose,
}: {
  slides: { src: string; number: number }[];
  title: string;
  onClose: () => void;
}) {
  return (
    <Lightbox
      open
      close={onClose}
      plugins={[Zoom]}
      slides={slides.map((slide) => ({
        src: slide.src,
        alt: `${title}, slide ${slide.number} of ${slides.length}`,
      }))}
      carousel={{ finite: true, preload: 1 }}
      controller={{ closeOnPullDown: true, closeOnBackdropClick: false }}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      toolbar={{
        buttons: [
          "zoom",
          <button
            key="done"
            type="button"
            onClick={onClose}
            className="rounded-full bg-chalk/15 px-6 py-3 text-base font-semibold text-chalk"
          >
            Done
          </button>,
        ],
      }}
      styles={{
        ...palette,
        toolbar: {
          top: "auto",
          bottom: 0,
          left: 0,
          justifyContent: "center",
          padding: "12px 12px max(12px, env(safe-area-inset-bottom))",
        },
      }}
    />
  );
}
