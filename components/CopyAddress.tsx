"use client";

import { useState } from "react";

// The album's address for AI apps, with a button that copies it. The address
// stays selectable for a browser that won't let a page copy.
export default function CopyAddress({ address }: { address: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <code className="select-all break-all rounded-sm border border-rule bg-ink-sunk px-3 py-3 text-base">
        {address}
      </code>
      <button
        type="button"
        onClick={copy}
        className="rounded-sm bg-foil px-5 py-3 text-lg font-semibold text-ink"
      >
        {state === "copied" ? "Copied" : "Copy the address"}
      </button>
      {state === "failed" && (
        <p role="alert" className="text-base text-alarm">
          Your browser didn&apos;t allow that. Press and hold the address to copy it.
        </p>
      )}
    </div>
  );
}
