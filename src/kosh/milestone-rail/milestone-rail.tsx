"use client";

import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import "./milestone-rail.css";

export interface MilestoneRailProps extends KoshComponentProps<number> {
  milestones: readonly { value: number; label: string }[];
  label?: string;
  unit?: string;
}

export function MilestoneRail({
  data,
  milestones,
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
  const root = useCssSettle<HTMLElement>(
    JSON.stringify([data, steps.map((step) => [step.value, step.label])]),
    onSettle,
  );
  const next = steps.findIndex((step) => step.value > data);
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
          <ol>
            {steps.map((step, i) => {
              const reached = step.value <= data;
              return (
                <li
                  key={JSON.stringify([step.value, step.label, i])}
                  data-reached={reached}
                >
                  <i aria-hidden="true" className="k-milestones__dot">
                    <b>✓</b>
                  </i>
                  <span>
                    {step.label}
                    <small>
                      {step.value} {unit}
                    </small>
                  </span>
                  <span className="k-milestones__state">
                    {reached
                      ? "Reached"
                      : step.value === steps[next]?.value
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
