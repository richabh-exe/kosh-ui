"use client";

import { ChartFrame, formatReading } from "../motion/chart-frame";
import type { KoshComponentProps } from "../motion/types";

export interface PairedReading {
  id: string;
  label: string;
  before: number;
  after: number;
}
export interface DumbbellPlotProps extends KoshComponentProps<
  readonly PairedReading[]
> {
  label?: string;
  unit?: string;
}

export function DumbbellPlot({
  data,
  label = "Paired readings",
  unit = "",
  ...props
}: DumbbellPlotProps) {
  const rows = data.filter(
    (row) => Number.isFinite(row.before) && Number.isFinite(row.after),
  );
  let min = Infinity,
    max = -Infinity;
  for (const row of rows) {
    min = Math.min(min, row.before, row.after);
    max = Math.max(max, row.before, row.after);
  }
  const span = max - min;
  const position = (value: number) => (span === 0 ? 0.5 : (value - min) / span);
  const marks = Number.isFinite(span)
    ? rows.map((row) => {
        const start = position(row.before),
          end = position(row.after);
        return {
          id: row.id,
          values: [row.before, row.after],
          label: row.label,
          detail: `${row.label}: ${formatReading(row.before)} → ${formatReading(row.after)} ${unit} (${row.after >= row.before ? "+" : ""}${formatReading(row.after - row.before)})`,
          graphic: (
            <span className="k-chart__track" aria-hidden="true">
              <span
                className="k-chart__span"
                style={{
                  transform: `translateX(${Math.min(start, end) * 100}%) scaleX(${Math.abs(end - start)})`,
                }}
              />
              <span
                className="k-chart__point"
                style={{ transform: `translateX(${start * 100}%)` }}
              />
              <span
                className="k-chart__point"
                data-filled=""
                style={{ transform: `translateX(${end * 100}%)` }}
              />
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
      summary="○ Before　● After"
      legend={`Shared scale · ${formatReading(min)} to ${formatReading(max)} ${unit}`}
    />
  );
}
