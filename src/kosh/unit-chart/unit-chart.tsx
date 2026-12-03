"use client";

import { useEffect, useEffectEvent, useState, type CSSProperties } from "react";
import { FlowNumber } from "../flow-number/flow-number";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import "./unit-chart.css";

export interface UnitChartProps extends KoshComponentProps<number> {
  /** Dots the grid holds. Space for exactly this many is reserved. Default 200. */
  capacity?: number;
  /** Dots per row. Default 20. */
  columns?: number;
  /**
   * Units per dot. Default: 1 while everything fits, else the smallest of
   * 2, 5, 10, 20, 50, 100… that does.
   */
  per?: number;
  /** Dots from the value up to the goal are drawn as empty outlines. */
  goal?: number;
  /** Default "dot". */
  shape?: "dot" | "square";
  /** Under the number, e.g. "workouts this year". */
  label?: string;
  /** What one unit is called, for the "1 dot = 5 workouts" caption. Default "units". */
  unit?: string;
  /**
   * A one-off entrance: if the chart is off screen when the page loads, its
   * dots fill in reading order as it scrolls into view. Default false.
   */
  enter?: boolean;
}

const STEPS = [1, 2, 5];

/** The smallest "nice" units-per-dot that fits `units` into `capacity`. */
function autoPer(units: number, capacity: number) {
  for (let magnitude = 1; magnitude < 1e12; magnitude *= 10) {
    for (const step of STEPS) {
      const per = step * magnitude;
      if (Math.ceil(units / per) <= capacity) return per;
    }
  }
  return 1;
}

interface Seen {
  value: number;
  per: number;
  filled: number;
  /** Dots that arrived in the latest update: [from, to). */
  added: [number, number];
  /** Dots that left in the latest update: [from, to). */
  removed: [number, number];
  /** The latest update changed units-per-dot: every dot means something new. */
  rescaled: boolean;
  updates: number;
}

/**
 * A count you can see, one dot per unit. New units pop in at the end of the
 * grid and removed ones fade out. It never refills from empty.
 */
export function UnitChart({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  capacity = 200,
  columns = 20,
  per: perProp,
  goal,
  shape = "dot",
  label,
  unit = "units",
  enter = false,
}: UnitChartProps) {
  const level = useMotionLevel(motion);
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level, 1300);
  const value = Math.max(0, data);
  const per =
    perProp && perProp > 0
      ? perProp
      : autoPer(Math.max(value, goal ?? 0), capacity);
  const filled = Math.min(capacity, Math.floor(value / per));
  const partial = filled < capacity ? (value % per) / per : 0;

  const [seen, setSeen] = useState<Seen>({
    value,
    per,
    filled,
    added: [0, 0],
    removed: [0, 0],
    rescaled: false,
    updates: 0,
  });
  if (seen.value !== value || seen.per !== per) {
    const samePer = seen.per === per;
    setSeen({
      value,
      per,
      filled,
      // A change of scale redraws everything: it is not a unit event.
      added: samePer && filled > seen.filled ? [seen.filled, filled] : [0, 0],
      removed: samePer && filled < seen.filled ? [filled, seen.filled] : [0, 0],
      rescaled: !samePer,
      updates: seen.updates + 1,
    });
  }

  // onSettle: when the last dot that changed finishes, or at once when
  // nothing will animate.
  const settle = useEffectEvent(() => onSettle?.());
  const [a0, a1] = seen.added;
  const [r0, r1] = seen.removed;
  const last = a1 > a0 ? a1 - 1 : r1 > r0 ? r1 - 1 : -1;
  const waits = last >= 0 || seen.rescaled;
  useEffect(() => {
    if (seen.updates === 0) return;
    if (level === "none" || !waits) settle();
  }, [seen.updates, level, waits]);

  // The pops start 20 ms apart, compressed so the last one starts by 160 ms:
  // a big jump still lands inside the 400 ms update budget.
  const count = a1 - a0;
  const gap = count > 1 ? Math.min(20, 160 / (count - 1)) : 0;
  const goalDots = goal ? Math.min(capacity, Math.ceil(goal / per)) : 0;
  const drawn = Math.max(
    filled + (partial > 0 ? 1 : 0),
    goalDots,
    r1 > r0 ? r1 : 0,
  );
  const rows = Math.ceil(capacity / columns);
  const entering = phase === "in";
  const total = Math.max(1, drawn);

  const dots = Array.from({ length: drawn }, (_, i) => {
    const isNew = i >= a0 && i < a1;
    const leaving = i >= r0 && i < r1;
    const state =
      i < filled
        ? "filled"
        : i === filled && partial > 0
          ? "partial"
          : leaving
            ? "leaving"
            : "empty";
    const style: CSSProperties & Record<string, string | number> = {};
    if (state === "partial") style["--k-units-part"] = partial;
    if (isNew) style["--k-units-delay"] = `${(i - a0) * gap}ms`;
    if (entering) style["--k-units-delay"] = `${(i / total) * 900}ms`;
    return (
      <span
        key={i}
        className="k-units__dot"
        data-state={state}
        // Alternating the value restarts the pop when a dot pops again.
        data-pop={isNew ? seen.updates % 2 : undefined}
        data-last={i === last ? "" : undefined}
        style={style}
      >
        {isNew ? <span key={seen.updates} className="k-units__fresh" /> : null}
      </span>
    );
  });

  return (
    <div
      ref={entrance}
      className={className ? `k-units ${className}` : "k-units"}
      data-motion={level}
      data-tone={tone}
      data-shape={shape}
      data-enter={phase === "static" ? undefined : phase}
      style={
        {
          "--k-units-columns": columns,
          "--k-units-rows": rows,
        } as CSSProperties
      }
      onAnimationEnd={(event) => {
        const target = event.target as HTMLElement;
        const lastDot =
          target.dataset.last !== undefined &&
          /k-units-(pop|out|in)/.test(event.animationName);
        const regrid = event.animationName === "k-units-regrid";
        if (lastDot || regrid) {
          onSettle?.();
        }
      }}
    >
      <div className="k-units__head">
        <span className="k-units__count">
          <FlowNumber data={value} motion={motion} tone={tone} />
          {goal ? <span className="k-sr-only"> of {goal}</span> : null}
        </span>
        {label ? <span className="k-units__label">{label}</span> : null}
        {per > 1 ? (
          // Keyed by the scale, so a new scale flashes the caption.
          <span
            key={per}
            className="k-units__scale"
            data-changed={seen.rescaled ? "" : undefined}
          >
            1 dot = {per.toLocaleString("en-US")} {unit}
          </span>
        ) : null}
      </div>
      {/* Keyed by the scale: a new scale cross-fades the whole grid in. */}
      <div
        key={per}
        className="k-units__grid"
        aria-hidden="true"
        data-rescaled={seen.rescaled ? "" : undefined}
      >
        {dots}
      </div>
    </div>
  );
}
