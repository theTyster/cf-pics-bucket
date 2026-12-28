"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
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

// One photo in the viewer, drawn from up to three pictures of it, each taking
// over from the one before as it arrives:
//
//   1. the thumbnail, which the grid has already loaded, so there is something
//      to look at the moment the photo opens;
//   2. the display copy, a few hundred kilobytes;
//   3. the original, several megabytes, and only in the close-up (`sharpen`)
//      once the display copy has run out of pixels: zoomed in, or on a screen
//      big and dense enough to show the difference.
//
// Each picture is an image of its own, laid over the last one. The one
// underneath stays until the one on top has fully arrived; an image is never
// pointed at a new address, because a phone's browser blanks it while the new
// one decodes. While a sharper picture is on its way a small mark says so.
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
  markHost,
}: {
  photo: PhotoDTO;
  slide: SlideImage;
  rect: RenderSlideProps["rect"];
  offset: number;
  zoom?: number;
  sharpen: boolean;
  onClick?: () => void;
  /** Where the loading mark goes when this slide itself is being zoomed. */
  markHost?: HTMLElement | null;
}) {
  // Sharpest last. A photo with no display copy is shown as its original.
  const pictures = photo.hasView
    ? [photoUrl(photo.id, "thumb"), photoUrl(photo.id, "view"), photoUrl(photo.id, "full")]
    : [photoUrl(photo.id, "thumb"), photoUrl(photo.id, "full")];
  const STAGE = 1;
  const original = pictures.length - 1;
  // The sharpest picture that has arrived, by its place in `pictures`; -1
  // until any has.
  const [best, setBest] = useState(-1);
  // A picture that would not load, so it is not asked for again.
  const [failed, setFailed] = useState<number | null>(null);

  // One step at a time: the original is not asked for until the display copy
  // is on screen.
  const wanted =
    sharpen && offset === 0 && best >= STAGE && failed !== original && runsOutOfPixels(photo, rect, zoom)
      ? original
      : STAGE;
  const arriving = wanted > best && failed !== wanted ? wanted : null;
  // What is on screen, bottom first. Before anything has arrived that is the
  // thumbnail, still loading, alongside the picture that is wanted.
  const layers = [Math.max(best, 0), ...(arriving === null ? [] : [arriving])];

  // Every picture of the photo fills the same box, the one the original would
  // take, so a sharper one arriving changes nothing but the sharpness.
  const fit =
    rect.width / rect.height < photo.width / photo.height
      ? { width: "100%", height: "auto" }
      : { width: "auto", height: "100%" };

  const mark =
    arriving !== null ? (
      <LoadingMark />
    ) : failed === STAGE && best < STAGE ? (
      <p role="alert" className="rounded-sm bg-ink/80 px-4 py-2 text-base text-chalk">
        This photo didn&apos;t load.
      </p>
    ) : null;

  return (
    <div className="relative h-full w-full">
      {layers.map((index) => (
        <ImageSlide
          key={pictures[index]}
          slide={{ ...slide, src: pictures[index] }}
          rect={rect}
          style={{
            ...fit,
            position: "absolute",
            inset: 0,
            margin: "auto",
            // Until it has arrived a picture is see-through, and taps belong
            // to the one under it.
            ...(index > best ? { pointerEvents: "none" } : {}),
          }}
          // The library's own spinner and error sign give way to `mark`.
          render={NO_ICONS}
          onClick={onClick}
          onLoad={() => {
            setBest((have) => Math.max(have, index));
            // An original shown for want of a display copy: this browser now
            // has what it takes to make one for everybody else.
            if (index === original) offerDisplayCopy(photo);
          }}
          onError={() => {
            // A missing thumbnail costs nothing; the picture proper is coming.
            if (index > 0) setFailed(index);
          }}
        />
      ))}
      {mark &&
        // The photo being zoomed is scaled and dragged about, and anything
        // inside it would be too, so its mark is drawn outside it.
        (markHost && offset === 0 ? (
          createPortal(mark, markHost)
        ) : (
          <div className={`absolute ${MARK_PLACE}`}>{mark}</div>
        ))}
    </div>
  );
}

const NO_ICONS = { iconLoading: () => null, iconError: () => null };

// The middle of whatever it is in, and never in the way of a tap.
const MARK_PLACE = "pointer-events-none inset-0 flex items-center justify-center";

// "A sharper picture is coming." A ring on a dark disc, so it reads over any
// photo; it holds back a moment so a picture that arrives at once shows no
// mark at all.
function LoadingMark() {
  return (
    <span
      role="status"
      aria-label="Loading photo"
      className="flex h-12 w-12 animate-late-in items-center justify-center rounded-full bg-ink/70"
    >
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-chalk/30 border-t-chalk" />
    </span>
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
function photoSlideRenderer(
  sharpen: boolean,
  options: { onTap?: (photo: PhotoDTO) => void; markHost?: HTMLElement | null } = {}
) {
  const { onTap, markHost } = options;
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
        markHost={markHost}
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
      render={{ slide: photoSlideRenderer(false, { onTap: (photo) => onTap(photos.indexOf(photo)) }) }}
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
  // The loading mark of the photo in front is drawn here, over the middle of
  // the screen, where zooming and dragging the photo cannot carry it off.
  const [markHost, setMarkHost] = useState<HTMLElement | null>(null);
  return (
    <Lightbox
      open
      close={onClose}
      plugins={[Zoom, Video]}
      slides={toSlides(photos)}
      index={index}
      render={{ slide: photoSlideRenderer(true, { markHost }) }}
      on={{ view: ({ index: viewed }) => onView(viewed) }}
      carousel={{ finite: true, preload: 1 }}
      controller={{ closeOnPullDown: true, closeOnBackdropClick: false }}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      video={videoSettings}
      // The way out sits at the bottom: the top of a phone screen is where the
      // camera and sensors are, and a button there ends up behind them.
      toolbar={{
        buttons: [
          <div key="mark" ref={setMarkHost} className={`fixed ${MARK_PLACE}`} />,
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
  // The viewer goes to whatever slide it is told whenever the album behind it
  // redraws (a photo arriving, more of the grid loading). So it is told the
  // slide the person is on, not the first one.
  const [index, setIndex] = useState(0);
  return (
    <Lightbox
      open
      close={onClose}
      plugins={[Zoom]}
      index={Math.min(index, slides.length - 1)}
      on={{ view: ({ index: viewed }) => setIndex(viewed) }}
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
