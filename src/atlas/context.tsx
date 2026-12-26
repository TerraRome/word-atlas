import { createContext, useContext, useEffect, useState } from "react";
import type { Atlas, Entry } from "./types";

export const AtlasContext = createContext<Atlas | null>(null);

export function useAtlas() {
  const a = useContext(AtlasContext);
  if (!a) throw new Error("Atlas not loaded");
  return a;
}

/**
 * Sync-show cached `peek(id)` immediately, then still call `atlas.entry(id)` so
 * chunks whose translation failed earlier can retry. Errors are suppressed when
 * a cached `hit` is already displayed.
 */
export function loadEntry(
  atlas: Pick<Atlas, "peek" | "entry">,
  id: string,
  onEntry: (e: Entry | undefined) => void,
  onError: (err: string | null) => void,
): () => void {
  const hit = atlas.peek(id);
  onEntry(hit);
  onError(null);
  let live = true;
  atlas.entry(id).then(
    (e) => {
      if (live && e !== hit) onEntry(e);
    },
    (e: Error) => {
      if (live && !hit) onError(e.message);
    },
  );
  return () => {
    live = false;
  };
}

/** Full entry for an id; returns the cached copy synchronously when available. */
export function useEntry(id: string | null | undefined) {
  const atlas = useAtlas();
  const [entry, setEntry] = useState<Entry | undefined>(() => (id ? atlas.peek(id) : undefined));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    return loadEntry(atlas, id, setEntry, setError);
  }, [atlas, id]);
  return { entry: entry?.id === id ? entry : undefined, error };
}

/** Warm the chunks for a list of ids (e.g. a learning session). */
export function prefetch(atlas: Atlas, ids: string[]) {
  return Promise.all(ids.map((id) => atlas.entry(id).catch(() => null)));
}
