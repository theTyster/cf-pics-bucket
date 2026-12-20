"use client";

import { useRef, type TouchEvent } from "react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";

// A photo on its own, to look at closely: pinch or double-tap to zoom, drag to
// move around. It opens only from a tap on the photo and has no next or
// previous of its own, so a drag here can never turn into changing photos.
// The gestures come from react-zoom-pan-pinch rather than our own touch code.
export default function ZoomLayer({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  // A swipe down closes the view, the way photo apps do, but only while the
  // photo is not zoomed in: zoomed, the same drag moves around the photo.
  const scale = useRef(1);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  function handleTouchStart(e: TouchEvent) {
    // Two fingers is a pinch, never a swipe, even after one finger lifts.
    swipe.current =
      e.touches.length === 1 && scale.current <= 1.02
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  }
  function handleTouchEnd(e: TouchEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || e.touches.length > 0 || scale.current > 1.02) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (dy > 80 && dy > Math.abs(dx) * 1.5) onClose();
  }

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-ink pt-[env(safe-area-inset-top)]">
      <div
        className="min-h-0 flex-1"
        onTouchStartCapture={handleTouchStart}
        onTouchEndCapture={handleTouchEnd}
        onTouchCancelCapture={() => {
          swipe.current = null;
        }}
      >
        <TransformWrapper
          minScale={1}
          maxScale={8}
          centerOnInit
          onTransform={(_ref, state) => {
            scale.current = state.scale;
          }}
          doubleClick={{ mode: "toggle", step: 2 }}
        >
          <TransformComponent
            wrapperStyle={{ width: "100%", height: "100%" }}
            contentStyle={{ width: "100%", height: "100%" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={alt} draggable={false} className="h-full w-full object-contain" />
          </TransformComponent>
        </TransformWrapper>
      </div>
      {/* The hint and Done sit under the photo, not above it: the top of a
          phone screen is where the camera and sensors are, and a bar there
          ends up behind them. */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <p className="text-sm leading-snug text-chalk-dim">
          Pinch or double-tap to zoom. Swipe down to close.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="whitespace-nowrap rounded-full bg-chalk/10 px-5 py-3 text-base font-semibold text-chalk"
        >
          Done
        </button>
      </div>
    </div>
  );
}
