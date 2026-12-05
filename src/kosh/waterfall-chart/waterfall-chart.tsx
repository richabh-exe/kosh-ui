"use client";

import { ChartFrame, formatReading } from "../motion/chart-frame";
import type { KoshComponentProps } from "../motion/types";
import "./waterfall-chart.css";

export interface WaterfallChange {
  id: string;
  label: string;
  change: number;
}
export interface WaterfallChartProps extends KoshComponentProps<
  readonly WaterfallChange[]
> {
  start?: number;
  label?: string;
  unit?: string;
}

export function WaterfallChart({
  data,
  start = 0,
  label = "Running balance",
  unit = "",
  ...props
}: WaterfallChartProps) {
  let balance = start,
    low = Math.min(0, start),
    high = Math.max(0, start);
  const rows = data.map((row) => {
    const before = balance;
    balance += row.change;
    low = Math.min(low, balance);
    high = Math.max(high, balance);
    return { ...row, before, after: balance };
  });
  const span = high - low;
  const position = (value: number) => (span === 0 ? 0.5 : (value - low) / span);
  const marks = Number.isFinite(span)
    ? rows.map((row) => {
        const a = position(row.before),
          b = position(row.after);
        return {
          id: row.id,
          values: [row.before, row.after],
          label: row.label,
          detail:
            `${row.label}: ${row.change >= 0 ? "+" : ""}${formatReading(row.change)} ${unit} · balance ${formatReading(row.after)} ${unit}`.trim(),
          graphic: (
            <span className="k-chart__track" aria-hidden="true">
              <span
                className="k-waterfall__zero"
                style={{ left: `${position(0) * 100}%` }}
              />
              <span
                className="k-chart__span k-waterfall__step"
                data-loss={row.change < 0}
                style={{
                  transform: `translateX(${Math.min(a, b) * 100}%) scaleX(${Math.abs(b - a)})`,
                }}
              />
              <span
                className="k-chart__point"
                data-filled=""
                style={{ transform: `translateX(${b * 100}%)` }}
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
      summary={`Opening ${formatReading(start)} · Closing ${formatReading(balance)} ${unit}`.trim()}
      legend={`${formatReading(low)} to ${formatReading(high)} · Stripes subtract. Dots mark the balance.`}
    />
  );
}
