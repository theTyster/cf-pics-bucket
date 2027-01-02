"use client";

import { filterByUploader, useAlbum } from "@/lib/albumStore";
import { NO_NAME } from "@/lib/api";

// An option's value has to be text, and a name can be any text, so names carry
// a prefix that keeps them apart from "everyone".
const EVERYONE = "everyone";
const NAME_PREFIX = "by:";

// "Added by": show one person's photos and videos, or everyone's. The phone's
// own list control, so it opens as the picker people already know and works
// with a keyboard and a screen reader as it is.
export default function UploaderFilter({ disabled }: { disabled: boolean }) {
  const { uploaders, filter, addedOutOfSight } = useAlbum();

  // With one person's photos in the album there is nothing to choose between.
  if (uploaders.length < 2 && filter === null) return null;

  const total = uploaders.reduce((sum, uploader) => sum + uploader.items, 0);
  const options = uploaders.map(({ name, items }) => ({ name: name ?? NO_NAME, items }));
  // The chosen name stays on the list even after its last photo is removed.
  const chosen =
    filter === null ? undefined : options.find(({ name }) => name.toLowerCase() === filter.toLowerCase());
  if (filter !== null && !chosen) options.push({ name: filter, items: 0 });

  return (
    <div className="px-4 pt-4 pb-2">
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <label htmlFor="uploader-filter" className="whitespace-nowrap text-base text-chalk-dim">
          Added by
        </label>
        <select
          id="uploader-filter"
          // Changing it would take ticked photos off the screen, so it waits
          // until the selection is done.
          disabled={disabled}
          value={filter === null ? EVERYONE : NAME_PREFIX + (chosen?.name ?? filter)}
          onChange={(e) =>
            filterByUploader(e.target.value === EVERYONE ? null : e.target.value.slice(NAME_PREFIX.length))
          }
          className={`min-w-0 flex-1 truncate rounded-sm border bg-ink-sunk px-3 py-3 text-base disabled:opacity-60 ${
            filter === null ? "border-rule text-chalk" : "border-foil text-foil"
          }`}
        >
          <option value={EVERYONE}>Everyone ({total})</option>
          {options.map(({ name, items }) => (
            <option key={name} value={NAME_PREFIX + name}>
              {name || "No name given"} ({items})
            </option>
          ))}
        </select>
      </div>

      {addedOutOfSight > 0 && (
        <p role="status" className="mx-auto mt-2 max-w-xl text-base text-chalk-dim">
          {addedOutOfSight === 1 ? "1 new item was" : `${addedOutOfSight} new items were`} added under another
          name.{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => filterByUploader(null)}
            className="text-foil underline underline-offset-4 disabled:opacity-60"
          >
            Show everyone
          </button>
        </p>
      )}
    </div>
  );
}
