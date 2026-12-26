"use client";
import {
  useState,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./split-flap.css";

export interface SplitFlapProps extends KoshComponentProps<string> {
  /** Minimum number of tiles. The display never truncates the value. */
  cells?: number;
  align?: "start" | "end";
  stagger?: number;
  announce?: boolean;
}

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
function tiles(text: string, cells: number, align: "start" | "end") {
  const chars = Array.from(segmenter.segment(text), (s) => s.segment);
  const blanks = Array(Math.max(0, cells - chars.length)).fill(" ") as string[];
  return align === "start" ? [...chars, ...blanks] : [...blanks, ...chars];
}
function Face({ part, letter }: { part: string; letter: string }) {
  return (
    <span className={"k-flap__face " + part}>
      <span>{letter}</span>
    </span>
  );
}
export function SplitFlap({
  data,
  cells = 0,
  align = "start",
  stagger = 45,
  announce = true,
  motion,
  tone = "ink",
  className,
  onSettle,
}: SplitFlapProps) {
  const level = useMotionLevel(motion);
  const count = Number.isFinite(cells)
    ? Math.max(0, Math.min(64, Math.floor(cells)))
    : 0;
  const delay = Number.isFinite(stagger)
    ? Math.max(0, Math.min(120, stagger))
    : 45;
  const chars = useMemo(() => tiles(data, count, align), [data, count, align]);
  const [board, update] = useState({ chars, previous: chars, serial: 0 });
  if (board.chars !== chars)
    update({ chars, previous: board.chars, serial: board.serial + 1 });
  const root = useRef<HTMLDivElement>(null);
  const settle = useEffectEvent(() => onSettle?.());
  const [finished, setFinished] = useState(0);
  useEffect(() => {
    if (board.serial === finished) return;
    let stale = false;
    const animations =
      level === "full"
        ? (root.current?.getAnimations({ subtree: true }) ?? [])
        : [];
    void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (!stale) {
        setFinished(board.serial);
        settle();
      }
    });
    return () => {
      stale = true;
    };
  }, [board.serial, level, finished]);
  if (!chars.length) return null;
  let changed = 0;
  return (
    <div
      ref={root}
      className={["k-flap", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
    >
      <span
        className="k-flap__value"
        aria-live={announce ? "polite" : "off"}
        aria-atomic="true"
      >
        {data}
      </span>
      <div
        className="k-flap__tray"
        style={{
          maxWidth: chars.length * 0.84 + 0.14 + "em",
          marginInline: "auto",
        }}
        aria-hidden="true"
      >
        {chars.map((letter, i) => {
          const old = board.previous[i] ?? " ";
          const turning =
            level === "full" && finished !== board.serial && letter !== old;
          return (
            <span key={i} className="k-flap__cell">
              <Face part="k-flap__top" letter={letter} />
              <Face part="k-flap__bottom" letter={letter} />
              {turning && (
                <span
                  className="k-flap__hinge"
                  key={board.serial}
                  style={
                    {
                      // Gaps shrink along the row: one gesture, not a metronome.
                      "--kf-delay":
                        Math.round(Math.min(360, delay * (changed++) ** 0.85)) +
                        "ms",
                    } as CSSProperties
                  }
                >
                  <Face part="k-flap__bottom" letter={old} />
                  <Face part="k-flap__top k-flap__fall" letter={old} />
                  <Face part="k-flap__bottom k-flap__land" letter={letter} />
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
