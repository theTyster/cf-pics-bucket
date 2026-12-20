import { useSyncExternalStore } from "react";

// A very small external store. Data that arrives from the network or from the
// browser (the album, comments, the saved name) lives in one of these, outside
// React, and components read it with `useStore`. Loading is started by events
// (a tap, a sign-in, the page opening), never by an effect inside a component.
export interface Store<T> {
  readonly initial: T;
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    initial,
    get: () => value,
    set(next) {
      const resolved = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
      if (Object.is(resolved, value)) return;
      value = resolved;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// The server snapshot is always the initial value: the page is exported as
// static HTML, so the first paint in the browser has to match it.
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.initial);
}
