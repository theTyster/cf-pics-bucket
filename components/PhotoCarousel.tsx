"use client";

import { useState, type ReactNode } from "react";
import Lightbox, { ImageSlide, type RenderSlideProps, type Slide, type SlideImage } from "yet-another-react-lightbox";
import Inline from "yet-another-react-lightbox/plugins/inline";
import Video from "yet-another-react-lightbox/plugins/video";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import { photoUrl, type PhotoDTO } from "@/lib/api";
import { displayCopyWidth, mediaAlt, stageUrl } from "@/lib/media";
import { offerDisplayCopy } from "@/lib/viewBackfill";

// Each photo's slide carries the photo itself, so the slide can pick between
// its thumbnail, its display copy and its original.
declare module "yet-another-react-lightbox" {
  interface GenericSlide {
    photo?: PhotoDTO;
  }
}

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
      : // `src` is what the viewer shows; the size is the original's, which is
        // what decides how far the close-up can zoom.
        { src: stageUrl(photo), alt: mediaAlt(photo), width: photo.width, height: photo.height, photo },
  );
}

// One photo in the viewer, drawn from up to three pictures of it, each
// replacing the one before as it arrives:
//
//   1. the thumbnail, which the grid has already loaded, so there is something
//      to look at the moment the photo opens;
//   2. the display copy, a few hundred kilobytes;
//   3. the original, several megabytes, and only in the close-up (`sharpen`)
//      once the display copy has run out of pixels: zoomed in, or on a screen
//      big and dense enough to show the difference.
//
// The picture never steps back down: zooming out again keeps the original.
function PhotoSlide({
  photo,
  slide,
  rect,
  offset,
  zoom = 1,
  sharpen,
  onClick,
}: {
  photo: PhotoDTO;
  slide: SlideImage;
  rect: RenderSlideProps["rect"];
  offset: number;
  zoom?: number;
  sharpen: boolean;
  onClick?: () => void;
}) {
  const thumb = photoUrl(photo.id, "thumb");
  const stage = stageUrl(photo);
  const original = photoUrl(photo.id, "full");
  const [shown, setShown] = useState(thumb);
  // The original would not load although the display copy had; stay on that.
  const [originalFailed, setOriginalFailed] = useState(false);

  // One step at a time: the original is not asked for until the display copy
  // is on screen, so a quick zoom never trades a copy that is nearly here for
  // a long wait on the thumbnail.
  const wanted =
    sharpen && offset === 0 && shown !== thumb && !originalFailed && runsOutOfPixels(photo, rect, zoom)
      ? original
      : stage;
  const rank = (src: string) => (src === original ? 2 : src === stage ? 1 : 0);
  const loading = rank(wanted) > rank(shown) ? wanted : null;

  // Every picture of the photo fills the same box, the one the original would
  // take, so a sharper one arriving changes nothing but the sharpness.
  const fit =
    rect.width / rect.height < photo.width / photo.height
      ? { width: "100%", height: "auto" }
      : { width: "auto", height: "100%" };

  return (
    <>
      <ImageSlide
        key="shown"
        slide={{ ...slide, src: shown }}
        offset={offset}
        rect={rect}
        style={fit}
        onClick={onClick}
      />
      {loading && (
        <ImageSlide
          key={loading}
          slide={{ ...slide, src: loading }}
          rect={rect}
          style={{ ...fit, position: "absolute", visibility: "hidden" }}
          render={{ iconLoading: () => null, iconError: () => null }}
          onLoad={() => {
            setShown(loading);
            // An original shown for want of a display copy: this browser now
            // has what it takes to make one for everybody else.
            if (loading === original) offerDisplayCopy(photo);
          }}
          onError={() => {
            // With only the thumbnail to fall back on, say that the photo did
            // not load. With the display copy on screen, keep it.
            if (shown === thumb) setShown(loading);
            else setOriginalFailed(true);
          }}
        />
      )}
    </>
  );
}

// A display copy is spread over this many screen pixels per pixel of its own
// before the original is fetched to replace it. Loose on purpose: at twice its
// size a photo is still a photo, and the original is ten times the download.
const STRETCH_BEFORE_ORIGINAL = 2;

function runsOutOfPixels(photo: PhotoDTO, rect: RenderSlideProps["rect"], zoom: number): boolean {
  // No display copy: the original is already what is on screen.
  if (!photo.hasView) return false;
  // Zooming in is asking for detail.
  if (zoom > 1) return true;
  const shownWidth = Math.min(rect.width, photo.width * (rect.height / photo.height), photo.width);
  const screenPixels = shownWidth * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
  return screenPixels > displayCopyWidth(photo) * STRETCH_BEFORE_ORIGINAL;
}

// Draws the album's photos with `PhotoSlide`; anything else (a video, a slide
// of the slideshow) is left to the library.
function photoSlideRenderer(sharpen: boolean, onTap?: (photo: PhotoDTO) => void) {
  return function renderPhotoSlide({ slide, rect, offset, zoom }: RenderSlideProps): ReactNode {
    const photo = slide.photo;
    if (!photo || photo.kind !== "photo" || !(photo.width > 0 && photo.height > 0)) return undefined;
    return (
      <PhotoSlide
        photo={photo}
        slide={slide as SlideImage}
        rect={rect}
        offset={offset}
        zoom={zoom}
        sharpen={sharpen}
        onClick={onTap && offset === 0 ? () => onTap(photo) : undefined}
      />
    );
  };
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
      // The stage never fetches an original: the display copy has more pixels
      // than the stage does. A tap opens the close-up, where zooming lives.
      render={{ slide: photoSlideRenderer(false, (photo) => onTap(photos.indexOf(photo))) }}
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
      render={{ slide: photoSlideRenderer(true) }}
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
