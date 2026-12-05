"use client";

import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import type { KoshComponentProps } from "../motion/types";
import "./bullet-chart.css";

export interface BulletChartProps extends KoshComponentProps<{
  value: number;
  target: number;
}> {
  label?: string;
  unit?: string;
  /** Upper end of the zero-based scale. Defaults to the largest reading or 1. */
  max?: number;
}

export function BulletChart({
  data,
  max,
  label = "Progress",
  unit,
  motion,
  tone = "ink",
  className,
  onSettle,
}: BulletChartProps) {
  const level = useMotionLevel(motion);
  const { value, target } = data;
  const ceiling = max ?? Math.max(value, target, 1);
  const valid =
    [value, target, ceiling].every(Number.isFinite) &&
    value >= 0 &&
    target >= 0 &&
    ceiling > 0;
  const root = useCssSettle<HTMLElement>(
    JSON.stringify([value, target, ceiling]),
    onSettle,
  );
  return (
    <figure
      ref={root}
      className={["k-bullet", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
    >
      <figcaption>{label}</figcaption>
      {valid ? (
        <>
          <div className="k-bullet__reading">
            <strong>{value}</strong> {unit}
          </div>
          <div aria-hidden="true" className="k-bullet__track">
            <div
              className="k-bullet__bar"
              style={{ transform: `scaleX(${Math.min(1, value / ceiling)})` }}
            />
            <div
              className="k-bullet__target"
              style={{
                transform: `translateX(${Math.min(1, target / ceiling) * 100}%)`,
              }}
            />
          </div>
          <div className="k-bullet__legend">
            <span>
              Target {target} {unit}
            </span>
            <span>Scale 0–{ceiling}</span>
          </div>
        </>
      ) : (
        <p>Reading unavailable</p>
      )}
    </figure>
  );
}
