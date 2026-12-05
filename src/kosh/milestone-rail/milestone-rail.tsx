"use client";

import { useState } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import "./milestone-rail.css";

export interface RailMilestone {
  id?: string;
  value: number;
  label: string;
  /** Set alongside onCheckedChange to own this checkpoint in the parent. */
  checked?: boolean;
}

export interface MilestoneRailProps extends KoshComponentProps<number> {
  milestones: readonly RailMilestone[];
  label?: string;
  unit?: string;
  interactive?: boolean;
  onCheckedChange?: (milestone: RailMilestone, checked: boolean) => void;
}

export function MilestoneRail({
  data,
  milestones,
  interactive = true,
  onCheckedChange,
  label = "Milestones",
  unit,
  motion,
  tone = "ink",
  onSettle,
  className,
}: MilestoneRailProps) {
  const level = useMotionLevel(motion);
  const steps = milestones
    .filter((step) => Number.isFinite(step.value))
    .sort((a, b) => a.value - b.value);
  // The live total seeds the next snapshot. Manual checks belong to one reading.
  const [manual, setManual] = useState<{
    total: number;
    edits: Record<string, boolean>;
  }>({ total: data, edits: {} });
  if (!Object.is(manual.total, data)) setManual({ total: data, edits: {} });
  const occurrences = new Map<string, number>();
  const rows = steps.map((step) => {
    const identity = JSON.stringify(
      step.id === undefined ? [step.value, step.label] : [step.id],
    );
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    const key = JSON.stringify([identity, occurrence]);
    const checked = step.checked ?? manual.edits[key] ?? step.value <= data;
    return { step, key, checked };
  });
  const completed = rows.filter((row) => row.checked).length;
  const root = useCssSettle<HTMLElement>(
    JSON.stringify([
      data,
      rows.map((row) => [row.key, row.step.value, row.checked]),
    ]),
    onSettle,
  );
  const next = rows.find((row) => !row.checked)?.step.value;
  return (
    <figure
      ref={root}
      className={["k-milestones", className].filter(Boolean).join(" ")}
      data-tone={tone}
      data-motion={level}
    >
      <figcaption>{label}</figcaption>
      {!steps.length ? (
        <p>No milestones yet</p>
      ) : !Number.isFinite(data) ? (
        <p>Reading unavailable</p>
      ) : (
        <>
          <div className="k-milestones__total">
            {data} {unit}
          </div>
          <div className="k-milestones__progress">
            <progress
              aria-label={`${label} completed`}
              max={rows.length}
              value={completed}
            />
            <span>
              {completed} of {rows.length} checked
            </span>
          </div>
          <ol>
            {rows.map(({ step, key, checked: reached }) => {
              return (
                <li key={key} data-reached={reached}>
                  {interactive ? (
                    <button
                      type="button"
                      className="k-milestones__toggle"
                      aria-label={`${step.label}, ${step.value}${unit ? " " + unit : ""}`}
                      aria-pressed={reached}
                      disabled={step.checked !== undefined && !onCheckedChange}
                      onClick={() => {
                        if (step.checked === undefined)
                          setManual((current) => ({
                            total: data,
                            edits: { ...current.edits, [key]: !reached },
                          }));
                        onCheckedChange?.(step, !reached);
                      }}
                    >
                      <i aria-hidden="true" className="k-milestones__dot">
                        <b>✓</b>
                      </i>
                    </button>
                  ) : (
                    <i aria-hidden="true" className="k-milestones__dot">
                      <b>✓</b>
                    </i>
                  )}
                  <span>
                    {step.label}
                    <small>
                      {step.value} {unit}
                    </small>
                  </span>
                  <span className="k-milestones__state">
                    {reached
                      ? "Reached"
                      : step.value === next
                        ? "Up next"
                        : "Ahead"}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </figure>
  );
}
