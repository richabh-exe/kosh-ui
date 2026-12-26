"use client";
import {
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type TransitionEvent,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import { facing, projection, type SignalLocation } from "./projection";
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
const tenth = (n: number) => Math.round(n * 10) / 10;

/**
 * One turn of the globe. The surface slides the way the new location really
 * lies from the old one: it starts where the city sat in the old view and
 * glides to the centre, further for a longer turn.
 */
interface Turn {
  id: string;
  /** The location turning away, while its layer fades out. */
  from: string;
  x: number;
  y: number;
  /** +1 forward through the list, -1 back. */
  way: number;
  serial: number;
  /** Turned at full motion. A later switch to full replays nothing. */
  full: boolean;
}
function turnTo(
  previous: Turn,
  id: string,
  places: readonly SignalLocation[],
  full: boolean,
): Turn {
  const old = places.find((p) => p.id === previous.id);
  const next = places.find((p) => p.id === id);
  const count = places.length;
  let step =
    places.findIndex((p) => p.id === id) -
    places.findIndex((p) => p.id === previous.id);
  if (step > count / 2) step -= count;
  if (step < -count / 2) step += count;
  let x = 0,
    y = 0;
  if (old && next) {
    const [px, py, pz] = facing(next, old);
    const len = Math.hypot(px, py);
    const arc = Math.asin(Math.min(1, len));
    const angle = pz >= 0 ? arc : Math.PI - arc;
    const travel = 12 + (30 * angle) / Math.PI;
    const [ux, uy] =
      len > 0.02 ? [px / len, py / len] : [Math.sign(step) || 1, 0];
    x = tenth(ux * travel);
    y = tenth(uy * travel);
  }
  return {
    id,
    from: old ? previous.id : "",
    x,
    y,
    way: Math.sign(step),
    serial: previous.serial + 1,
    full,
  };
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
  const currentId = current?.id ?? "";
  const [turn, setTurn] = useState<Turn>({
    id: currentId,
    from: "",
    x: 0,
    y: 0,
    way: 0,
    serial: 0,
    full: false,
  });
  if (turn.id !== currentId)
    setTurn(turnTo(turn, currentId, places, level === "full"));
  const moved = turn.full && level === "full";
  const leaving =
    moved && turn.from !== currentId
      ? places.find((p) => p.id === turn.from)
      : undefined;
  const map = useMemo(
    () => current && projection(current, places),
    [current, places],
  );
  const old = useMemo(
    () => leaving && projection(leaving, places),
    [leaving, places],
  );
  const id = useId().replace(/:/g, "");
  const root = useCssSettle<HTMLDivElement>(currentId, onSettle);
  if (!current || !map) return null;
  function go(i: number) {
    const target = places[(i + places.length) % places.length];
    if (activeId === undefined) setLocal(target.id);
    onSelect?.(target.id);
  }
  function gone(e: TransitionEvent<SVGGElement>, layer: string) {
    if (e.target !== e.currentTarget || e.propertyName !== "opacity") return;
    setTurn((t) => (t.from === layer ? { ...t, from: "" } : t));
  }
  const turned = turn.serial > 0 && moved;
  const layers = [
    ...(leaving && old
      ? [{ place: leaving, map: old, phase: "out", x: -turn.x, y: -turn.y }]
      : []),
    {
      place: current,
      map,
      phase: turned ? "in" : undefined,
      x: turn.x,
      y: turn.y,
    },
  ];
  const offset = (x: number, y: number) =>
    ({ "--kg-x": x + "px", "--kg-y": y + "px" }) as CSSProperties;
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
          <clipPath id={id + "c"}>
            <circle r="100" />
          </clipPath>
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
        {/* The surface turns inside the sphere's outline. */}
        <g clipPath={"url(#" + id + "c)"}>
          {layers.map((layer) => (
            <g
              key={layer.place.id}
              className="k-globe__map"
              data-phase={layer.phase}
              style={layer.phase ? offset(layer.x, layer.y) : undefined}
              onTransitionEnd={(e) =>
                layer.phase === "out" && gone(e, layer.place.id)
              }
            >
              {layer.map.dots.map((d, i) => (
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
            </g>
          ))}
        </g>
        {/* Routes follow the landing: they draw out once the turn settles. */}
        {layers.map((layer) => (
          <g
            key={layer.place.id}
            className="k-globe__routes"
            data-phase={layer.phase}
          >
            {layer.map.routes.map((route) => (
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
        ))}
        {turned && (
          <circle
            key={turn.serial}
            className="k-globe__ripple"
            r="11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        )}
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
        <div role="status" aria-atomic="true" className="k-globe__caption">
          <div key={current.id} data-way={turned ? turn.way : undefined}>
            <strong>{current.name}</strong>
            <span>
              {coordinate(current.latitude, "N", "S")} ·{" "}
              {coordinate(current.longitude, "E", "W")}
            </span>
          </div>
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
