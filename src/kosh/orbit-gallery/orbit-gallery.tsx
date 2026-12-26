"use client";

import { useRef, useState, type ReactNode } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import "./orbit-gallery.css";

export interface OrbitSlide {
  id: string;
  title: string;
  artwork: ReactNode;
  description?: string;
}
export interface OrbitGalleryProps extends KoshComponentProps<
  readonly OrbitSlide[]
> {
  activeId?: string;
  onSelect?: (id: string) => void;
  label?: string;
}

export function OrbitGallery({
  data,
  activeId,
  onSelect,
  className,
  label = "Gallery",
  motion,
  tone = "ink",
  onSettle,
}: OrbitGalleryProps) {
  const level = useMotionLevel(motion);
  const [local, setLocal] = useState<string>();
  const gesture = useRef<{ x: number; y: number; pointer: number } | null>(
    null,
  );
  const count = data.length;
  const index = Math.max(
    0,
    data.findIndex((item) => item.id === (activeId ?? local)),
  );
  // The last turn: where it came from, which way it went, and whether it
  // happened at full motion (so a later switch to full replays nothing).
  const [turn, setTurn] = useState({
    index,
    from: index,
    way: 0,
    serial: 0,
    full: false,
  });
  if (turn.index !== index) {
    let step = index - turn.index;
    if (step > count / 2) step -= count;
    if (step < -count / 2) step += count;
    setTurn({
      index,
      from: turn.index,
      way: Math.sign(step),
      serial: turn.serial + 1,
      full: level === "full",
    });
  }
  const moving = turn.full && level === "full" && turn.way !== 0;
  /** Where slide i sits round the ring when `at` is in front. */
  function place(i: number, at: number) {
    let offset = i - at;
    if (offset > count / 2) offset -= count;
    if (offset < -count / 2) offset += count;
    return { offset, lap: (offset - (i - at)) / count };
  }
  const edge = (n: number) => Math.max(-3, Math.min(3, n));
  const item = data[index];
  const root = useCssSettle<HTMLDivElement>(item?.id ?? "", onSettle);
  if (!item) return null;
  function select(next: number) {
    const id = data[(next + count) % count].id;
    if (id === item.id) return;
    if (activeId === undefined) setLocal(id);
    onSelect?.(id);
  }
  return (
    <div
      className={["k-orbit", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={label}
      aria-roledescription="carousel"
      data-motion={level}
      data-tone={tone}
      ref={root}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        select(
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? count - 1
              : index + (e.key === "ArrowRight" ? 1 : -1),
        );
      }}
    >
      <div
        className="k-orbit__stage"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          gesture.current = {
            x: e.clientX,
            y: e.clientY,
            pointer: e.pointerId,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          gesture.current = null;
        }}
        onPointerUp={(e) => {
          const start = gesture.current;
          if (start?.pointer !== e.pointerId) return;
          gesture.current = null;
          const dx = e.clientX - start.x;
          if (
            Math.abs(dx) > 35 &&
            Math.abs(dx) > Math.abs(e.clientY - start.y)
          ) {
            select(index + (dx < 0 ? 1 : -1));
            return;
          }
          // A tap on a neighbour brings that piece to the front.
          if (Math.hypot(dx, e.clientY - start.y) > 6) return;
          const box = e.currentTarget.getBoundingClientRect();
          const at = (e.clientX - box.left) / box.width - 0.5;
          if (Math.abs(at) < 0.18) return;
          const reach = Math.abs(at) > 0.44 && count > 3 ? 2 : 1;
          select(index + Math.sign(at) * reach);
        }}
      >
        {data.flatMap((slide, i) => {
          const now = place(i, index);
          const was = place(i, turn.from);
          // A piece that wraps round the ring never sweeps across the stage.
          // Its element carries on one slot further out and fades (same key,
          // so React keeps the node), and a new one arrives from beyond the
          // far edge.
          const wrapped = was.lap !== now.lap;
          const pieces = [];
          if (
            moving &&
            Math.abs(was.offset) <= 2 &&
            (wrapped || Math.abs(now.offset) > 2)
          )
            pieces.push(
              <div
                key={slide.id + ":" + was.lap}
                className="k-orbit__slide"
                data-slot={edge(was.offset - turn.way)}
                data-from={was.offset}
                data-leaving=""
                inert
              >
                {slide.artwork}
              </div>,
            );
          if (Math.abs(now.offset) <= 2)
            pieces.push(
              <div
                key={slide.id + ":" + now.lap}
                className="k-orbit__slide"
                data-slot={now.offset}
                data-from={
                  moving && (wrapped || Math.abs(was.offset) > 2)
                    ? edge(now.offset + turn.way)
                    : undefined
                }
                inert
              >
                {slide.artwork}
              </div>,
            );
          return pieces;
        })}
      </div>
      <div className="k-orbit__rail">
        <button
          type="button"
          aria-label="Previous slide"
          disabled={count < 2}
          onClick={() => select(index - 1)}
        >
          ←
        </button>
        <div className="k-orbit__caption" aria-live="polite" aria-atomic="true">
          <div key={item.id} data-way={moving ? turn.way : undefined}>
            <strong>{item.title}</strong>
            <span>
              {index + 1} / {count}
              {item.description ? " · " + item.description : ""}
            </span>
          </div>
        </div>
        <button
          type="button"
          aria-label="Next slide"
          disabled={count < 2}
          onClick={() => select(index + 1)}
        >
          →
        </button>
      </div>
    </div>
  );
}
