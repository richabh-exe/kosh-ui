"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import "./magnetic-dock.css";

export interface DockItem {
  id: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  /** CSS background for this icon. */
  color?: string;
}
export interface MagneticDockProps extends KoshComponentProps<
  readonly DockItem[]
> {
  activeId?: string;
  onSelect?: (id: string) => void;
  label?: string;
  magnification?: number;
}

export function MagneticDock({
  data,
  activeId,
  onSelect,
  label = "Tools",
  magnification = 1.55,
  motion,
  tone = "ink",
  className,
  onSettle,
}: MagneticDockProps) {
  const level = useMotionLevel(motion);
  const [local, setLocal] = useState<string>();
  const selected = activeId ?? local;
  const root = useCssSettle<HTMLDivElement>(selected ?? "", onSettle);
  const frame = useRef(0);
  const zoom = Number.isFinite(magnification)
    ? Math.max(1, Math.min(1.8, magnification))
    : 1.55;
  useEffect(() => {
    const node = root.current;
    return () => {
      cancelAnimationFrame(frame.current);
      node
        ?.querySelectorAll<HTMLElement>(".k-dock__lift")
        .forEach((el) => el.style.removeProperty("transform"));
    };
  }, [root, level, zoom, data.length]);
  // Read the fixed button bounds together, then transform only the artwork.
  function point(clientX?: number) {
    cancelAnimationFrame(frame.current);
    if (level !== "full") return;
    frame.current = requestAnimationFrame(() => {
      const buttons =
        root.current?.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons) return;
      const boxes = Array.from(buttons, (b) => b.getBoundingClientRect());
      buttons.forEach((b, i) => {
        const { left, width } = boxes[i];
        const d =
          clientX === undefined || !width
            ? 4
            : (left + width / 2 - clientX) / width;
        const weight = Math.max(0, 1 - Math.abs(d) / 2);
        const gain = b.disabled ? 0 : (zoom - 1) * weight * weight;
        const shift =
          Math.sign(d) *
          Math.sin((Math.min(1, Math.abs(d)) * Math.PI) / 2) *
          Math.min(1, Math.max(0, 3 - Math.abs(d))) *
          (zoom - 1) *
          width *
          0.46;
        const art = b.querySelector<HTMLElement>(".k-dock__lift");
        if (art)
          art.style.transform =
            "translate(" +
            shift +
            "px," +
            -gain * width * 0.65 +
            "px) scale(" +
            (1 + gain) +
            ")";
      });
    });
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "touch") point(e.clientX);
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
    );
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i === -1) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length;
    buttons[next].focus();
  }
  if (!data.length) return null;
  return (
    <div
      role="group"
      aria-label={label}
      ref={root}
      data-tone={tone}
      data-motion={level}
      className={["k-dock", className].filter(Boolean).join(" ")}
      style={{ width: data.length * 68 + 20 }}
      onPointerMove={move}
      onPointerLeave={() => point()}
      onPointerCancel={() => point()}
      onBlur={() => point()}
      onKeyDown={navigate}
    >
      {data.map((item) => (
        <button
          type="button"
          key={item.id}
          aria-label={item.label}
          disabled={item.disabled}
          aria-pressed={item.id === selected}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) {
              const box = e.currentTarget.getBoundingClientRect();
              point(box.left + box.width / 2);
            }
          }}
          onClick={() => {
            if (activeId === undefined) setLocal(item.id);
            onSelect?.(item.id);
          }}
        >
          <span className="k-dock__lift" aria-hidden="true">
            <span className="k-dock__icon" style={{ background: item.color }}>
              {item.icon}
            </span>
          </span>
          <span className="k-dock__tip" aria-hidden="true">
            {item.label}
          </span>
          <span className="k-dock__dot" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
