"use client";
import { useId, useMemo, useState } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import { projection, type SignalLocation } from "./projection";
import "./signal-globe.css";
export type { SignalLocation } from "./projection";
export interface SignalGlobeProps extends KoshComponentProps<
  readonly SignalLocation[]
> {
  activeId?: string;
  onSelect?: (id: string) => void;
  label?: string;
}
function coordinate(n: number, plus: string, minus: string) {
  return Math.abs(n).toFixed(2) + "°" + (n < 0 ? minus : plus);
}
export function SignalGlobe({
  data,
  activeId,
  onSelect,
  label = "Locations",
  tone = "ink",
  motion,
  onSettle,
  className,
}: SignalGlobeProps) {
  const level = useMotionLevel(motion);
  const [local, setLocal] = useState<string>();
  const places = useMemo(
    () =>
      data.filter(
        (p) => Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180,
      ),
    [data],
  );
  const index = Math.max(
    0,
    places.findIndex((p) => p.id === (activeId ?? local)),
  );
  const current = places[index];
  const map = useMemo(
    () => current && projection(current, places),
    [current, places],
  );
  const id = useId().replace(/:/g, "");
  const root = useCssSettle<HTMLDivElement>(current?.id ?? "", onSettle);
  if (!current || !map) return null;
  function go(i: number) {
    const target = places[(i + places.length) % places.length];
    if (activeId === undefined) setLocal(target.id);
    onSelect?.(target.id);
  }
  return (
    <div
      className={["k-globe", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={label}
      data-tone={tone}
      data-motion={level}
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          go(index + (e.key === "ArrowRight" ? 1 : -1));
        }
      }}
    >
      <svg viewBox="-142 -127 284 254" aria-hidden="true">
        <defs>
          <radialGradient id={id} cx=".4" cy=".4" r=".65">
            <stop stopColor="#1b2642" />
            <stop offset=".78" stopColor="#070c1e" />
            <stop offset=".99" stopColor="currentColor" stopOpacity=".26" />
          </radialGradient>
        </defs>
        <g fill="none" stroke="currentColor" strokeWidth=".6">
          <circle r="114" strokeDasharray=".7 4.1" opacity=".48" />
          <circle r="100" fill={"url(#" + id + ")"} strokeOpacity=".62" />
          <ellipse
            rx="134"
            ry="36"
            transform="rotate(-24)"
            opacity=".3"
            strokeDasharray="2 3"
          />
        </g>
        <g key={current.id} className="k-globe__map">
          {map.dots.map((d, i) => (
            <path
              key={i}
              stroke="currentColor"
              fill="none"
              strokeLinecap="round"
              strokeWidth={1.1 + i * 0.42}
              opacity={0.4 + i * 0.22}
              d={d}
            />
          ))}
          {map.routes.map((route) => (
            <g key={route.id}>
              <path
                d={route.arc}
                fill="none"
                stroke="#fff"
                strokeWidth=".94"
                opacity={route.visible ? 0.9 : 0.5}
                strokeDasharray={route.visible ? undefined : "2 2"}
              />
              {route.visible && (
                <circle
                  cx={route.x}
                  cy={route.y}
                  r="3"
                  fill="white"
                  stroke="currentColor"
                />
              )}
            </g>
          ))}
        </g>
        <circle r="11" fill="currentColor" opacity=".27" />
        <circle r="6" fill="currentColor" stroke="#fff" strokeWidth="1.6" />
      </svg>
      <div className="k-globe__rail">
        <button
          type="button"
          aria-label="Previous location"
          onClick={() => go(index - 1)}
          disabled={places.length === 1}
        >
          ←
        </button>
        <div role="status" aria-atomic="true">
          <strong>{current.name}</strong>
          <span>
            {coordinate(current.latitude, "N", "S")} ·{" "}
            {coordinate(current.longitude, "E", "W")}
          </span>
        </div>
        <button
          type="button"
          aria-label="Next location"
          onClick={() => go(index + 1)}
          disabled={places.length === 1}
        >
          →
        </button>
      </div>
      <div className="k-globe__progress" aria-hidden="true">
        <i
          style={{ transform: "scaleX(" + (index + 1) / places.length + ")" }}
        />
      </div>
      <span className="k-globe__text">
        {current.name} connects to{" "}
        {places
          .filter((p) => p !== current)
          .map((p) => p.name)
          .join(", ") || "no other locations"}
        .
      </span>
    </div>
  );
}
