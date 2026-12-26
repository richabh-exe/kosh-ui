"use client";

import { useRef } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { StageStill } from "../stage/still";
import { useStage } from "../stage/use-stage";
import "../stage/stage.css";
import type { BalloonsInput, BalloonsScene } from "./balloons";
import { BalloonsStill } from "./still";
import "./foil-balloons.css";

const foils = {
  gold: ["#ffc562"],
  silver: ["#eceff5"],
  rose: ["#f39bb4"],
  cobalt: ["#2651ed"],
  party: ["#ff5a4a", "#ffc562", "#2651ed", "#7a3ff2"],
} as const;

export interface FoilBalloonsProps extends Omit<
  KoshComponentProps<number | string>,
  "tone"
> {
  /** A named foil, or hex colours that take turns. Default "gold". */
  foil?: keyof typeof foils | string[];
  /** For numbers. Default: grouped, no fraction digits. */
  format?: Intl.NumberFormatOptions;
  locale?: string;
  prefix?: string;
  suffix?: string;
  /** Accessible text. Default: what the balloons spell. */
  label?: string;
}

/**
 * A number worth celebrating, in foil balloons. Each character is inflated
 * from the outline of the page's own font. When the number changes, the
 * digits that changed are let go and new ones fill in their place; the rest
 * stay where they are and get jostled.
 */
export function FoilBalloons({
  data,
  foil = "gold",
  motion,
  onSettle,
  className,
  format,
  locale = "en-US",
  prefix = "",
  suffix = "",
  label,
}: FoilBalloonsProps) {
  const level = useMotionLevel(motion);
  const words =
    typeof data === "number"
      ? new Intl.NumberFormat(
          locale,
          format ?? { maximumFractionDigits: 0 },
        ).format(data)
      : data;
  const text = prefix + words + suffix;
  const chosen = typeof foil === "string" ? [...foils[foil]] : foil;
  const colors = chosen.length ? chosen : [...foils.gold];
  const { canvas, scene, live, ready, wake } = useStage<
    BalloonsInput,
    BalloonsScene
  >({
    level,
    input: { text, colors },
    load: () => import("./balloons").then((m) => m.createBalloons),
    onRest: onSettle,
  });
  const last = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      className={["k-stage k-balloons", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-ready={ready || undefined}
      role="img"
      aria-label={label ?? text}
      onPointerMove={(e) => {
        const current = scene.current;
        const box = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - box.left) / box.width) * 2 - 1;
        const y = 1 - ((e.clientY - box.top) / box.height) * 2;
        const from = last.current;
        last.current = { x, y };
        if (!current || !from) return;
        current.nudge(x, y, x - from.x, y - from.y);
        wake();
      }}
      onPointerLeave={() => {
        last.current = null;
      }}
    >
      <StageStill
        level={level}
        input={{ text, colors }}
        draw={(input) => <BalloonsStill {...input} />}
      />
      {live && (
        <canvas ref={canvas} className="k-stage__canvas" aria-hidden="true" />
      )}
    </div>
  );
}
