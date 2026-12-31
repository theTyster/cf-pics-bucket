"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ApiError, removePreview } from "@/lib/api";
import { addPerson, choosePerson, removePerson, useSession } from "@/lib/sessionStore";

// "Who are you?" Shown once after the password, and again from the header when
// someone wants to switch. Picking a name makes what you add yours on any
// device; "Guest" keeps it tied to this one. The admin can edit the list here.
export default function WhoScreen({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  async function run(work: () => Promise<void>, done: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      if (done) onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    void run(async () => {
      await addPerson(name);
      setNewName("");
    }, false);
  }

  const choice = "w-full rounded-sm border border-rule bg-ink-raised px-4 py-4 text-left text-xl text-chalk disabled:opacity-60";

  return (
    <div className="flex min-h-dvh flex-col justify-center px-7 py-16">
      <div className="mx-auto flex w-full max-w-80 flex-col gap-4">
        <h1 className="font-display text-[2.25rem] font-light leading-tight">Who are you?</h1>
        <p className="text-lg leading-relaxed text-chalk-dim">
          Pick your name so your photos and comments stay yours, on any phone.
        </p>

        {error && (
          <p role="alert" className="text-lg text-alarm">
            {error}
          </p>
        )}

        {session.people.length === 0 && session.role !== "admin" && (
          <p className="text-lg leading-relaxed text-chalk-dim">
            No names are on the list yet. Whoever runs the album adds them after signing in with the admin
            password.
          </p>
        )}

        <ul className="flex flex-col gap-2">
          {session.people.map((person) => (
            <li key={person.id} className="flex items-stretch gap-2">
              <button
                type="button"
                disabled={busy}
                aria-pressed={session.name === person.name}
                onClick={() => run(() => choosePerson(person.id), true)}
                className={`${choice} ${session.name === person.name ? "border-foil text-foil" : ""}`}
              >
                {person.name}
              </button>
              {session.role === "admin" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Take ${person.name} off the list`}
                  onClick={() => {
                    if (window.confirm(`Take ${person.name} off the list? Their photos and comments stay.`)) {
                      void run(() => removePerson(person.id), false);
                    }
                  }}
                  className="shrink-0 rounded-sm border border-rule px-4 text-lg text-chalk-dim disabled:opacity-60"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => choosePerson(null), true)}
              className={`${choice} text-chalk-dim`}
            >
              Guest
            </button>
          </li>
        </ul>

        {session.ai && session.named && (
          <Link href="/ai" className="self-start text-base text-foil underline underline-offset-4">
            Use this album with Claude, Gemini or Grok
          </Link>
        )}

        {session.role === "admin" && (
          <form onSubmit={handleAdd} className="mt-2 flex flex-col gap-2 border-t border-rule pt-4">
            <label htmlFor="new-person" className="text-base text-chalk-dim">
              Add a name to the list (only you, as admin, see this)
            </label>
            <div className="flex gap-2">
              <input
                id="new-person"
                type="text"
                autoComplete="off"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="min-w-0 flex-1 px-3 py-3 text-lg"
              />
              <button
                type="submit"
                disabled={busy || !newName.trim()}
                className="shrink-0 rounded-sm bg-foil px-5 py-3 text-lg font-semibold text-ink disabled:bg-foil-deep disabled:text-ink/60"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {session.role === "admin" && (
          <div className="flex flex-col gap-2 border-t border-rule pt-4">
            <p className="text-base leading-relaxed text-chalk-dim">
              Link preview: open a photo and tap &quot;Use as the link preview&quot; to choose the picture shown
              when the album&apos;s link is shared. That one picture is visible without the password.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Take the link preview photo down?")) {
                  void run(async () => {
                    await removePreview();
                  }, false);
                }
              }}
              className="self-start rounded-sm border border-rule px-4 py-3 text-base text-chalk-dim disabled:opacity-60"
            >
              Take the preview photo down
            </button>
          </div>
        )}

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-2 self-start text-base text-chalk-dim underline underline-offset-4"
          >
            Back to the album
          </button>
        )}
      </div>
    </div>
  );
}
