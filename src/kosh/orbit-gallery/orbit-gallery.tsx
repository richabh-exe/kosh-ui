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
          }
        }}
      >
        {data.map((slide, i) => {
          let offset = i - index;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
          if (Math.abs(offset) > 2) return null;
          return (
            <div
              key={slide.id}
              className="k-orbit__slide"
              data-slot={offset}
              inert
            >
              {slide.artwork}
            </div>
          );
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
        <div aria-live="polite" aria-atomic="true">
          <strong>{item.title}</strong>
          <span>
            {index + 1} / {count}
            {item.description ? " · " + item.description : ""}
          </span>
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
