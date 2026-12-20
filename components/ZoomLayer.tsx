"use client";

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
  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-ink pt-[env(safe-area-inset-top)]">
      <div className="min-h-0 flex-1">
        <TransformWrapper
          minScale={1}
          maxScale={8}
          centerOnInit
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
        <p className="text-base text-chalk-dim">Pinch or double-tap to zoom</p>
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
