"use client";

import { useState, type ReactNode } from "react";
import type { MotionLevel } from "../motion/types";

/**
 * The drawn version of a scene. New data cross-fades from the old drawing,
 * which is all the motion "reduced" allows; at "none" it is simply replaced.
 */
export function StageStill<TInput>({
  level,
  input,
  draw,
}: {
  level: MotionLevel;
  /** Everything the drawing shows. Plain data: it is compared by value. */
  input: TInput;
  draw: (input: TInput) => ReactNode;
}) {
  const key = JSON.stringify(input);
  const [shown, setShown] = useState<{
    key: string;
    input: TInput;
    old: { key: string; input: TInput } | null;
  }>({ key, input, old: null });
  if (shown.key !== key)
    setShown({ key, input, old: { key: shown.key, input: shown.input } });
  const old = level === "none" || shown.old?.key === key ? null : shown.old;

  return (
    <div className="k-stage__still" aria-hidden="true">
      {old && (
        <div
          key={old.key}
          className="k-stage__drawing"
          data-fade="out"
          onAnimationEnd={() => setShown((s) => ({ ...s, old: null }))}
        >
          {draw(old.input)}
        </div>
      )}
      <div
        key={key}
        className="k-stage__drawing"
        data-fade={old ? "in" : undefined}
      >
        {draw(input)}
      </div>
    </div>
  );
}
