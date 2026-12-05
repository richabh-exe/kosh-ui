"use client";

import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import "./range-band.css";

export interface RangeBandProps extends KoshComponentProps<number> {
  domain: readonly [number, number];
  range: readonly [number, number];
  label?: string;
  unit?: string;
}

export function RangeBand({
  data,
  domain: [min, max],
  range: [low, high],
  label = "Reading",
  unit,
  tone = "ink",
  motion,
  className,
  onSettle,
}: RangeBandProps) {
  const level = useMotionLevel(motion);
  const root = useCssSettle<HTMLElement>(
    JSON.stringify([data, min, max, low, high]),
    onSettle,
  );
  const valid =
    [data, min, max, low, high, max - min].every(Number.isFinite) &&
    min < max &&
    min <= low &&
    low <= high &&
    high <= max;
  const position = (n: number) =>
    (Math.min(max, Math.max(min, n)) - min) / (max - min);
  const status =
    data < low ? "Below range" : data > high ? "Above range" : "In range";
  return (
    <figure
      ref={root}
      className={["k-range", className].filter(Boolean).join(" ")}
      data-tone={tone}
      data-motion={level}
    >
      <figcaption>{label}</figcaption>
      {valid ? (
        <>
          <div className="k-range__reading">
            <strong>{data}</strong> {unit}
            <span>{status}</span>
          </div>
          <div className="k-range__track" aria-hidden="true">
            <div
              className="k-range__interval"
              style={{
                transform: `translateX(${position(low) * 100}%) scaleX(${position(high) - position(low)})`,
              }}
            />
            <div
              className="k-range__pointer"
              style={{ transform: `translateX(${position(data) * 100}%)` }}
            />
          </div>
          <div className="k-range__axis">
            <span className="k-sr-only">Scale from</span>
            <span>{min}</span>
            <span>
              <span className="k-sr-only">to </span>
              {max}
            </span>
          </div>
          <div className="k-range__key">
            Preferred range {low}–{high} {unit}
          </div>
        </>
      ) : (
        <p>Reading unavailable</p>
      )}
    </figure>
  );
}
