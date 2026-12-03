"use client";

import { createContext, useContext } from "react";
import type { MotionLevel, MotionPreference } from "./types";
import { useHydrated, useReducedMotion } from "./use-reduced-motion";

/** The app-wide setting, provided by <KoshProvider motion>. */
export const KoshMotionContext = createContext<MotionPreference>("auto");

/**
 * The app-wide setting as the server saw it: the provider's motion prop,
 * without the visitor's stored choice (the server cannot read it).
 */
export const KoshServerMotionContext = createContext<MotionPreference>("auto");

const rank = { none: 0, reduced: 1, full: 2 } as const;

/** The calmest of the given settings. "auto" and undefined have no opinion. */
export function calmest(
  ...values: (MotionPreference | undefined)[]
): MotionLevel | undefined {
  const levels = values.filter((v): v is MotionLevel => !!v && v !== "auto");
  if (levels.length === 0) return undefined;
  return levels.reduce((a, b) => (rank[a] < rank[b] ? a : b));
}

/**
 * Resolve one motion level from three places: the component's prop, the
 * app-wide provider, and the operating system. The calmest one wins, so no
 * prop can override an OS request for reduced motion.
 */
export function useMotionLevel(prop?: MotionPreference): MotionLevel {
  // While this component hydrates it must render what the server rendered.
  // The provider sits in the root layout and has usually re-rendered with
  // the visitor's stored choice before a page's content hydrates (Next.js
  // hydrates page segments in a later pass), so read the server's view of
  // the app setting until this component has hydrated. A stored "none"
  // otherwise removes, say, a Pause button the server rendered, and React
  // throws away the server HTML (minified error #418).
  const hydrated = useHydrated();
  const client = useContext(KoshMotionContext);
  const server = useContext(KoshServerMotionContext);
  const app = hydrated ? client : server;
  const os = useReducedMotion() ? "reduced" : "full";
  return [prop, app, os]
    .filter((v): v is MotionLevel => !!v && v !== "auto")
    .reduce((a, b) => (rank[a] < rank[b] ? a : b));
}
