"use client";

import { useState } from "react";
import { ApiError, type AiConnection } from "@/lib/api";
import { disconnect, loadAi, setAllowed, useAi } from "@/lib/aiStore";

function day(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function details(connection: AiConnection): string {
  const can = connection.canAdd ? "Can look and add" : "Can look";
  const used = connection.lastUsedAt ? `last used ${day(connection.lastUsedAt)}` : "not used yet";
  return `${can}, connected ${day(connection.createdAt)}, ${used}`;
}

const small = "shrink-0 rounded-sm border border-rule px-4 py-3 text-base text-chalk disabled:opacity-60";

// What is connected right now, and the way to end it. A person sees their own
// apps; the admin sees everyone's, and can keep AI apps away from a name.
export default function AiConnections() {
  const { status, info } = useAi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "loading" || status === "signedOut") return null;
  if (status === "failed" || !info) {
    return (
      <p role="alert" className="flex gap-3 text-base text-alarm">
        The connected apps didn&apos;t load.
        <button type="button" onClick={() => void loadAi()} className="text-chalk underline underline-offset-4">
          Try again
        </button>
      </p>
    );
  }
  if (info.access === "off") {
    return <p className="text-lg text-chalk-dim">AI apps aren&apos;t switched on for this album right now.</p>;
  }

  return (
    <section aria-label="Connected apps" className="flex flex-col gap-4 border-t border-rule pt-6">
      <h2 className="font-display text-2xl font-light">{info.isAdmin ? "Everyone's connected apps" : "Your connected apps"}</h2>
      {error && (
        <p role="alert" className="text-base text-alarm">
          {error}
        </p>
      )}
      {info.connections.length === 0 ? (
        <p className="text-lg text-chalk-dim">None yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {info.connections.map((connection) => (
            <li key={connection.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 text-lg">
                {info.isAdmin ? `${connection.personName}: ${connection.appName}` : connection.appName}
                <span className="block text-base text-chalk-dim">{details(connection)}</span>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Disconnect ${connection.appName} for ${connection.personName}`}
                onClick={() => {
                  if (window.confirm(`Disconnect ${connection.appName}? It stops seeing the album right away.`)) {
                    void run(() => disconnect(connection.id));
                  }
                }}
                className={small}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}

      {info.isAdmin && info.people.length > 0 && (
        <fieldset className="flex flex-col gap-3 border-t border-rule pt-5">
          <legend className="sr-only">Who may connect an AI app</legend>
          <p className="text-base leading-relaxed text-chalk-dim">
            Who may connect an AI app (only you, as admin, see this). Unticking a name also disconnects their apps.
          </p>
          {info.people.map((person) => (
            <label key={person.id} className="flex items-center gap-3 text-lg">
              <input
                type="checkbox"
                checked={person.allowed}
                disabled={busy}
                onChange={(e) => {
                  const allowed = e.target.checked;
                  void run(() => setAllowed(person.id, allowed));
                }}
                className="size-6 accent-foil"
              />
              {person.name}
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}
