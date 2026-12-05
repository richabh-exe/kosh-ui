"use client";

import { useId, useState, type ReactNode } from "react";
import type { KoshComponentProps } from "./types";
import { useMotionLevel } from "./use-motion-level";
import { useCssSettle } from "./use-css-settle";
import "./chart-frame.css";

export interface ChartMark {
  id: string;
  label: string;
  detail: string;
  values: readonly number[];
  graphic: ReactNode;
}

/** A single visible readout, with native selection controls for mouse, touch and keyboard. */
export function ChartFrame({
  data,
  label,
  summary,
  legend,
  columns = false,
  motion,
  tone = "ink",
  onSettle,
  className,
}: KoshComponentProps<readonly ChartMark[]> & {
  label: string;
  summary: string;
  legend: string;
  columns?: boolean;
}) {
  const level = useMotionLevel(motion);
  const detailId = useId();
  const [selected, select] = useState<string | null>(null);
  const active = data.find((mark) => mark.id === selected) ?? data[0];
  const root = useCssSettle<HTMLElement>(
    JSON.stringify(data.map((mark) => [mark.id, mark.values])),
    onSettle,
  );
  return (
    <figure
      ref={root}
      className={["k-chart", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
    >
      <figcaption>{label}</figcaption>
      {active ? (
        <>
          <p className="k-chart__summary">{summary}</p>
          <div
            className={columns ? "k-chart__columns" : "k-chart__rows"}
            role="group"
            aria-label={`Inspect ${label}`}
          >
            {data.map((mark) => (
              <button
                key={mark.id}
                type="button"
                aria-label={mark.detail}
                aria-pressed={active.id === mark.id}
                aria-controls={detailId}
                onClick={() => select(mark.id)}
              >
                {mark.graphic}
                <span className="k-chart__label">{mark.label}</span>
              </button>
            ))}
          </div>
          <p className="k-chart__legend">{legend}</p>
          <p className="k-chart__detail" id={detailId}>
            {active.detail}
          </p>
        </>
      ) : (
        <p>No readings available</p>
      )}
    </figure>
  );
}

const numberFormat = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 6,
});
export const formatReading = (value: number) => numberFormat.format(value);
