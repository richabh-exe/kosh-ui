"use client";

import { useState, type CSSProperties } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useDrag } from "../stage/use-drag";
import { StageStill } from "../stage/still";
import { useStage } from "../stage/use-stage";
import "../stage/stage.css";
import type { MedalShape } from "./face";
import type { MedalInput, MedalScene } from "./medal";
import { MedalStill } from "./still";
import "./award-medal.css";

export type { MedalShape } from "./face";

export interface MedalData {
  /** Struck around the top, for example "Longest streak". */
  title: string;
  /** The big thing in the middle: a number or a few letters. */
  value?: string | number;
  /** Struck around the bottom, for example "days". */
  detail?: string;
  /** An icon instead of the value: the path of a 24 × 24 SVG icon. */
  emblem?: string;
  /** False shows the bare steel blank. Turning true strikes it. Default true. */
  earned?: boolean;
}

const metals = {
  gold: "#ffce74",
  silver: "#eceff5",
  rose: "#f5ae8c",
} as const;

const enamels = {
  cobalt: ["#2651ed", "#0d1d6b"],
  emerald: ["#0b8566", "#053f33"],
  crimson: ["#d1361b", "#5a0f1c"],
  violet: ["#7a3ff2", "#2c1270"],
  ink: ["#39415c", "#12162a"],
} as const;

export interface AwardMedalProps extends Omit<
  KoshComponentProps<MedalData>,
  "tone"
> {
  /** Lines engraved on the back. Up to four. */
  engraving?: string[];
  shape?: MedalShape;
  /** A named metal, or a hex colour. Default "gold". */
  metal?: keyof typeof metals | (string & {});
  /** Named enamel, or [centre, band] as hex colours. Default "cobalt". */
  enamel?: keyof typeof enamels | [string, string];
  /** Width in px. Never grows past its container. Default 320. */
  size?: number;
  /** Called when it comes to face the other way. */
  onTurn?: (side: "front" | "back") => void;
}

/**
 * An achievement you can pick up. Struck metal, translucent enamel over an
 * engine-turned ground, and an engraved back. Press to turn it over, or drag
 * to spin it. When `earned` turns true it is struck in front of you.
 */
export function AwardMedal({
  data,
  engraving = [],
  shape = "round",
  metal = "gold",
  enamel = "cobalt",
  motion,
  onSettle,
  onTurn,
  className,
  size = 320,
}: AwardMedalProps) {
  const level = useMotionLevel(motion);
  const earned = data.earned ?? true;
  const input: MedalInput = {
    face: {
      title: data.title,
      value: data.value === undefined ? "" : String(data.value),
      detail: data.detail ?? "",
      emblem: data.emblem,
    },
    engraving,
    shape,
    metal: metals[metal as keyof typeof metals] ?? metal,
    enamel:
      typeof enamel === "string"
        ? ([...enamels[enamel]] as [string, string])
        : enamel,
    earned,
  };
  const { canvas, scene, live, ready, wake } = useStage<MedalInput, MedalScene>(
    {
      level,
      input,
      load: () => import("./medal").then((m) => m.createMedal),
      onRest: onSettle,
      limit: 1000,
    },
  );

  const [turned, setTurned] = useState(false);
  // New wording is shown on the front, so that is the side it comes to rest on.
  const key = JSON.stringify(input);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setTurned(false);
  }
  function show(back: boolean) {
    if (back === turned) return;
    setTurned(back);
    onTurn?.(back ? "back" : "front");
  }
  function flip(direction: number) {
    const current = scene.current;
    if (!current) return show(!turned);
    current.flip(direction);
    wake();
    show(current.turned);
  }
  const { pressed, handlers } = useDrag({
    enabled: ready,
    onGrab: () => scene.current?.grab(),
    onDrag: (dx, dy) => {
      scene.current?.drag(dx, dy);
      wake();
    },
    onRelease: (speed) => {
      const current = scene.current;
      if (!current) return;
      current.release(speed * 0.0095);
      wake();
      show(current.turned);
    },
  });

  const words = [
    data.title,
    [data.value, data.detail]
      .filter((w) => w !== undefined && w !== "")
      .join(" "),
  ].filter(Boolean);
  return (
    <div
      className={["k-medal", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-earned={earned}
      style={{ "--medal-size": `${size}px` } as CSSProperties}
    >
      <div
        className="k-stage k-medal__stage"
        data-ready={ready || undefined}
        data-grab={ready || undefined}
      >
        <StageStill
          level={level}
          input={{ ...input, turned }}
          draw={(drawn) => <MedalStill {...drawn} />}
        />
        {live && (
          <canvas ref={canvas} className="k-stage__canvas" aria-hidden="true" />
        )}
        {/* Beside the drawing, not around it: the drawn lettering is art, and
            the button's name says it properly. */}
        <button
          type="button"
          className="k-medal__press"
          aria-label={`Turn over the medal: ${words.join(", ")}${earned ? "" : ", not earned yet"}`}
          aria-pressed={turned}
          {...handlers}
          onClick={() => {
            if (pressed()) flip(1);
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            flip(e.key === "ArrowLeft" ? -1 : 1);
          }}
        />
      </div>
      {engraving.length > 0 && (
        <p className="k-sr-only">
          Engraved on the back: {engraving.join(", ")}
        </p>
      )}
    </div>
  );
}
