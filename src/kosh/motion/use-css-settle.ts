"use client";

import { useEffect, useEffectEvent, useRef } from "react";

/** Wait for the current CSS transitions. A newer data update supersedes this one. */
export function useCssSettle<T extends HTMLElement>(
  signature: string,
  onSettle?: () => void,
) {
  const root = useRef<T>(null);
  const previous = useRef(signature);
  const hasListener = Boolean(onSettle);
  const notify = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (signature === previous.current) return;
    previous.current = signature;
    if (!hasListener) return;
    let active = true;
    const transitions =
      root.current
        ?.getAnimations({ subtree: true })
        .filter((animation) => "transitionProperty" in animation) ?? [];
    void Promise.allSettled(
      transitions.map((transition) => transition.finished),
    ).then(() => {
      if (active) notify();
    });
    return () => {
      active = false;
    };
  }, [signature, hasListener]);
  return root;
}
