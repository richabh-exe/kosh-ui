"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { FlowNumber } from "../flow-number/flow-number";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import { useSpringValue } from "../motion/use-spring-value";
import "./gauge.css";

export interface GaugeData {
  value: number;
  /** Default 0. */
  min?: number;
  max: number;
}

export interface GaugeZone {
  from: number;
  to: number;
  label: string;
}

export interface GaugeProps extends KoshComponentProps<GaugeData> {
  /** Width in px. The gauge reserves size × 0.62 size. Default 200. */
  size?: number;
  /** Ticks along the arc. Default 41: one every 2.5% of the range. */
  ticks?: number;
  /** A goal, drawn as a longer tick. */
  target?: number;
  /** Bands of the range, marked by longer ticks and a label (never by colour). */
  zones?: GaugeZone[];
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** Under the number, e.g. "km/h", and part of the accessible text. */
  label?: string;
  /** Fires once each time the value crosses `target` upwards. */
  onTarget?: () => void;
  /**
   * A one-off entrance: if the gauge is off screen when the page loads, the
   * needle sweeps up from the minimum as it scrolls into view. Default false.
   */
  enter?: boolean;
}

// Geometry in viewBox units: a 200 × 124 box, the arc's centre at (100, 110).
const W = 200;
const H = 124;
const CX = 100;
const CY = 110;
const R = 92;
const TICK = 9;
const LONG = 15;
// The needle may overshoot, but never by more than 3° past either end.
const OVER = 3 / 180;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const needleTurn = (f: number) =>
  `rotate(${Math.max(-OVER, Math.min(1 + OVER, f)) * 180}deg)`;

// Rounded to 3 decimals: Math.cos and Math.sin may differ in the last digit
// between the server's engine and the browser's, and an unrounded
// coordinate would make the server HTML and the hydrated SVG disagree.
const round = (v: number) => Math.round(v * 1000) / 1000;

/** A point on the arc: f = 0 is the left end, f = 1 the right. */
function point(f: number, r: number) {
  const a = Math.PI - f * Math.PI;
  return { x: round(CX + r * Math.cos(a)), y: round(CY - r * Math.sin(a)) };
}

function tickLine(f: number, inner: number, outer = R) {
  const a = point(f, inner);
  const b = point(f, outer);
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/**
 * A value inside a range. A needle springs to the new value with a small
 * overshoot, and the ticks light up as it passes them. One spring drives
 * both, so they can never disagree.
 */
export function Gauge({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  size = 200,
  ticks = 41,
  target,
  zones = [],
  format,
  locale = "en-US",
  label,
  onTarget,
  enter = false,
}: GaugeProps) {
  const level = useMotionLevel(motion);
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level);
  const min = data.min ?? 0;
  const span = data.max > min ? data.max - min : 1;
  const toFraction = (v: number) => (v - min) / span;
  const fraction = clamp01(toFraction(data.value));

  const arm = useRef<HTMLSpanElement>(null);
  const lit = useRef<SVGGElement>(null);

  // React renders the needle and the lit ticks once, at the mount value.
  // After that the spring owns them, so React never snaps them back.
  const [mounted] = useState(fraction);

  const marks = Array.from({ length: Math.max(2, ticks) }, (_, i) => {
    const f = i / (Math.max(2, ticks) - 1);
    const value = min + f * span;
    const inZone = zones.some((z) => value >= z.from && value <= z.to);
    return { f, inner: R - (inZone ? LONG : TICK) };
  });

  const armed = phase === "armed";
  useSpringValue(armed ? 0 : fraction, {
    // Waiting off screen: drop to the minimum at once. In view, the spring
    // carries the needle up from there.
    level: armed ? "none" : level,
    preset: phase === "in" ? "settle" : "pop",
    onChange: (f) => {
      if (arm.current) arm.current.style.transform = needleTurn(f);
      const lines = lit.current?.children;
      if (!lines) return;
      const reach = clamp01(f) + 1e-9;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] as SVGLineElement;
        const want = (marks[i]?.f ?? 2) <= reach ? "1" : "0";
        // Write only the ticks the needle has just crossed.
        if (line.style.opacity !== want) line.style.opacity = want;
      }
    },
    onRest: () => {
      if (!armed) onSettle?.();
    },
  });

  // Count upward crossings of the target: the flash plays once per
  // crossing, and dropping below re-arms it.
  const above = target !== undefined && data.value >= target;
  const [crossing, setCrossing] = useState({ above, count: 0 });
  if (crossing.above !== above) {
    setCrossing({ above, count: crossing.count + (above ? 1 : 0) });
  }
  const targetReached = useEffectEvent(() => onTarget?.());
  useEffect(() => {
    // An event, not an animation: it fires at every motion level.
    if (crossing.count > 0) targetReached();
  }, [crossing.count]);

  const number = new Intl.NumberFormat(locale, format);
  const zone = zones.find((z) => data.value >= z.from && data.value <= z.to);
  const valueText = `${number.format(data.value)} of ${number.format(data.max)}${
    label ? ` ${label}` : ""
  }${zone ? `, ${zone.label}` : ""}`;
  const targetF = target !== undefined ? clamp01(toFraction(target)) : null;

  return (
    <div
      ref={entrance}
      className={className ? `k-gauge ${className}` : "k-gauge"}
      data-motion={level}
      data-tone={tone}
      role="meter"
      aria-label={label ?? "Gauge"}
      aria-valuemin={min}
      aria-valuemax={data.max}
      aria-valuenow={Math.max(min, Math.min(data.max, data.value))}
      aria-valuetext={valueText}
      style={{ "--k-gauge-size": `${size}px` } as CSSProperties}
    >
      <svg
        className="k-gauge__dial"
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        focusable="false"
      >
        <g className="k-gauge__off">
          {marks.map((mark) => (
            <line key={mark.f} {...tickLine(mark.f, mark.inner)} />
          ))}
        </g>
        {/* The lit set: the same ticks, each 0 or 1 opacity. */}
        <g ref={lit} className="k-gauge__on">
          {marks.map((mark) => (
            <line
              key={mark.f}
              {...tickLine(mark.f, mark.inner)}
              style={{ opacity: mark.f <= mounted + 1e-9 ? 1 : 0 }}
            />
          ))}
        </g>
        {targetF !== null ? (
          <>
            <line
              className="k-gauge__target"
              {...tickLine(targetF, R - LONG - 6, R + 4)}
            />
            {crossing.above && crossing.count > 0 ? (
              <line
                key={crossing.count}
                className="k-gauge__flash"
                {...tickLine(targetF, R - LONG - 6, R + 4)}
              />
            ) : null}
          </>
        ) : null}
        {zones.map((z) => {
          const mid = clamp01(toFraction((z.from + z.to) / 2));
          const at = point(mid, R - LONG - 14);
          return (
            <text
              key={z.label}
              className="k-gauge__zone"
              x={at.x}
              y={at.y}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {z.label}
            </text>
          );
        })}
      </svg>

      {/* The needle is HTML, so its rotation runs on the compositor. It is
          a short pointer riding the ticks: a full needle from the hub would
          sweep across the number. */}
      <span
        ref={arm}
        className="k-gauge__arm"
        style={{ transform: needleTurn(mounted) }}
      >
        <span className="k-gauge__needle" />
      </span>

      <span className="k-gauge__center" aria-hidden="true">
        <FlowNumber
          data={data.value}
          motion={motion}
          tone={tone}
          format={format}
          locale={locale}
        />
        {label ? <span className="k-gauge__label">{label}</span> : null}
      </span>
    </div>
  );
}
