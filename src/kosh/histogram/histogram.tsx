"use client";

import { ChartFrame, formatReading } from "../motion/chart-frame";
import type { KoshComponentProps } from "../motion/types";
import "./histogram.css";

export interface HistogramProps extends KoshComponentProps<readonly number[]> {
  bins?: number;
  label?: string;
  unit?: string;
}

export function Histogram({
  data,
  bins = 6,
  label = "Distribution",
  unit = "",
  ...props
}: HistogramProps) {
  const values = data.filter(Number.isFinite);
  let min = Infinity,
    max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const span = max - min;
  const count =
    min === max
      ? 1
      : Math.max(2, Math.min(12, Math.trunc(Number.isFinite(bins) ? bins : 6)));
  const counts = Array<number>(count).fill(0);
  if (Number.isFinite(span))
    for (const value of values) {
      const index =
        span === 0
          ? 0
          : Math.min(count - 1, Math.floor(((value - min) / span) * count));
      counts[index]!++;
    }
  const peak = Math.max(...counts, 1);
  const marks =
    values.length && Number.isFinite(span)
      ? counts.map((n, i) => {
          const low = formatReading(min + span * (i / count)),
            high = formatReading(min + span * ((i + 1) / count));
          const interval =
            count === 1
              ? low
              : `${low} to ${i === count - 1 ? "" : "under "}${high}`;
          return {
            id: String(i),
            values: [min, max, n],
            label: low,
            detail:
              `${interval} ${unit} · ${n} ${n === 1 ? "observation" : "observations"}`.trim(),
            graphic: (
              <span className="k-histogram__well" aria-hidden="true">
                <span style={{ transform: `scaleY(${n / peak})` }} />
              </span>
            ),
          };
        })
      : [];
  return (
    <ChartFrame
      {...props}
      data={marks}
      label={label}
      columns
      summary={`${values.length} observations`}
      legend={`Bucket start${unit ? " · " + unit : ""}`}
    />
  );
}
