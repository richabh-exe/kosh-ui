"use client";

import { useEffect, useEffectEvent, useRef, type CSSProperties } from "react";
import { FlowNumber } from "../flow-number/flow-number";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { StageStill } from "../stage/still";
import { useStage } from "../stage/use-stage";
import "../stage/stage.css";
import { OrbStill } from "./still";
import type { OrbInput, OrbScene } from "./orb";
import "./liquid-orb.css";

export interface OrbData {
  value: number;
  /** What a full orb means. Default 100. */
  max?: number;
}

const liquids = {
  cobalt: { deep: "#1a2fb8", bright: "#4f7bff" },
  coral: { deep: "#b3260f", bright: "#ff7a4a" },
  mint: { deep: "#0b7a63", bright: "#4ff0c0" },
  amber: { deep: "#96600a", bright: "#ffc233" },
  iris: { deep: "#4a1fa8", bright: "#a883ff" },
} as const;

export type OrbLiquid =
  | keyof typeof liquids
  | { /** Hex. */ deep: string; /** Hex. */ bright: string };

export interface LiquidOrbProps extends Omit<
  KoshComponentProps<OrbData>,
  "tone"
> {
  /** What the value measures. Shown under it and read out with it. */
  label?: string;
  /** A named liquid, or two hex colours. Default "cobalt". */
  liquid?: OrbLiquid;
  /** Width in px. The orb never grows past its container. Default 280. */
  size?: number;
  /** Shown after the number, for example "%" or " GB". */
  suffix?: string;
  prefix?: string;
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** Hide the printed number, when it already appears nearby. */
  hideValue?: boolean;
  /** Fires once each time the value reaches the top from below. */
  onFull?: () => void;
}

/**
 * How full something is, as a glass orb of liquid. The level springs to the
 * new value and the liquid keeps swaying after it arrives, because it has
 * weight. Drag across the glass to slosh it.
 */
export function LiquidOrb({
  data,
  motion,
  onSettle,
  className,
  label,
  liquid = "cobalt",
  size = 280,
  suffix,
  prefix,
  format,
  locale = "en-US",
  hideValue = false,
  onFull,
}: LiquidOrbProps) {
  const level = useMotionLevel(motion);
  const max = data.max !== undefined && data.max > 0 ? data.max : 100;
  const share = Math.max(0, Math.min(1, data.value / max)) || 0;
  const { deep, bright } =
    typeof liquid === "string" ? liquids[liquid] : liquid;
  const { canvas, scene, live, ready, wake } = useStage<OrbInput, OrbScene>({
    level,
    input: { level: share, deep, bright },
    load: () => import("./orb").then((m) => m.createOrb),
    onRest: onSettle,
    limit: 1000,
  });

  const wasFull = useRef(share >= 1);
  const full = useEffectEvent(() => onFull?.());
  useEffect(() => {
    if (share >= 1 && !wasFull.current) full();
    wasFull.current = share >= 1;
  }, [share]);

  const from = useRef<{ x: number; y: number } | null>(null);
  const print = (n: number) =>
    (prefix ?? "") +
    new Intl.NumberFormat(
      locale,
      format ?? { maximumFractionDigits: 0 },
    ).format(n) +
    (suffix ?? "");

  return (
    <div
      className={["k-orb", className].filter(Boolean).join(" ")}
      data-motion={level}
      role="meter"
      aria-label={label ?? "Level"}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.max(0, Math.min(max, data.value))}
      aria-valuetext={`${print(data.value)} of ${print(max)}`}
      style={{ "--orb-size": `${size}px` } as CSSProperties}
    >
      <div
        className="k-stage k-orb__stage"
        data-ready={ready || undefined}
        data-grab={ready || undefined}
        onPointerDown={(e) => {
          from.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const last = from.current;
          if (!last || !scene.current) return;
          const wide = e.currentTarget.offsetWidth || size;
          // Swing the glass one way and the liquid leans the other.
          scene.current.push(
            ((e.clientX - last.x) / wide) * -13,
            ((e.clientY - last.y) / wide) * -9,
          );
          from.current = { x: e.clientX, y: e.clientY };
          wake();
        }}
        onPointerUp={() => {
          from.current = null;
        }}
        onPointerCancel={() => {
          from.current = null;
        }}
      >
        <StageStill
          level={level}
          input={{ share, deep, bright }}
          draw={(input) => <OrbStill {...input} />}
        />
        {live && (
          <canvas
            ref={canvas}
            className="k-stage__canvas"
            data-fade=""
            aria-hidden="true"
          />
        )}
      </div>
      {(!hideValue || label) && (
        <div className="k-orb__text" aria-hidden="true">
          {!hideValue && (
            <FlowNumber
              className="k-orb__value"
              data={data.value}
              motion={motion}
              format={format}
              locale={locale}
              // A plain space at the edge of an inline block collapses.
              prefix={prefix?.replace(/ $/, "\u00a0")}
              suffix={suffix?.replace(/^ /, "\u00a0")}
            />
          )}
          {label && <span className="k-orb__label">{label}</span>}
        </div>
      )}
    </div>
  );
}
