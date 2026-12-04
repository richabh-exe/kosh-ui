"use client";

import { useEffect, useRef, useState } from "react";
import { FlowNumber } from "../flow-number/flow-number";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import { useSpringValue } from "../motion/use-spring-value";
import "./split-bar.css";

export interface Share {
  /** Stable identity. */
  id: string;
  label: string;
  value: number;
}

export interface SplitBarProps extends KoshComponentProps<Share[]> {
  /**
   * A fixed whole, e.g. a budget: the unspent rest shows as an empty
   * remainder. Default: the sum of the values.
   */
  total?: number;
  /** Default 6. Smaller shares merge into "Other". */
  maxSegments?: number;
  /** Bar height in px. Default 20. */
  thickness?: number;
  /** Default "below". "hidden" keeps the legend for screen readers only. */
  legend?: "below" | "hidden";
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** The id of one segment to draw in ink. */
  highlight?: string;
  /** Accessible name. Default "Parts of a whole". */
  label?: string;
  /**
   * A one-off entrance: if the bar is off screen when the page loads, its
   * segments grow from the left edge as it scrolls into view. Default false.
   */
  enter?: boolean;
}

type Box = { start: number; width: number };
type Layout = Record<string, Box>;

const OTHER = "__other";
const FILLS = 6;
const ROW = 28;

/** Merge the smallest shares into "Other" so at most `max` segments show. */
function group(data: Share[], max: number): Share[] {
  const positive = data.filter((s) => s.value > 0);
  if (positive.length <= max) return positive;
  const keep = new Set(
    [...positive]
      .sort((a, b) => b.value - a.value)
      .slice(0, Math.max(1, max - 1))
      .map((s) => s.id),
  );
  const rest = positive.filter((s) => !keep.has(s.id));
  return [
    ...positive.filter((s) => keep.has(s.id)),
    {
      id: OTHER,
      label: "Other",
      value: rest.reduce((sum, s) => sum + s.value, 0),
    },
  ];
}

function layoutOf(shares: Share[], whole: number): Layout {
  const layout: Layout = {};
  let start = 0;
  for (const share of shares) {
    const width = whole > 0 ? share.value / whole : 0;
    layout[share.id] = { start, width };
    start += width;
  }
  return layout;
}

const segmentTransform = ({ start, width }: Box) =>
  `translateX(${start * 100}%) scaleX(${Math.max(0, width)})`;
const gapTransform = ({ start }: Box) => `translateX(${start * 100}%)`;

interface Seen {
  signature: string;
  shares: Share[];
  layout: Layout;
  /** Segments that just left: drawn until they have shrunk away. */
  gone: Share[];
  /** Where each segment was first drawn (React never redraws it after). */
  mountedAt: Layout;
  /** A stable fill for each id, in order of first appearance. */
  fills: Record<string, number>;
  /** Segments that grew by more than half a point in the latest update. */
  grew: Record<string, true>;
  updates: number;
}

/**
 * Parts of a whole in one bar. When the shares change, the boundaries
 * slide; a new part grows from its edge and a removed one shrinks away.
 */
export function SplitBar({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  total,
  maxSegments = 6,
  thickness = 20,
  legend = "below",
  format,
  locale = "en-US",
  highlight,
  label = "Parts of a whole",
  enter = false,
}: SplitBarProps) {
  const level = useMotionLevel(motion);
  // The share being pointed at, by its segment or its legend row.
  const [pointed, setPointed] = useState<string | null>(null);
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level);

  const shares = group(data, maxSegments);
  const sum = shares.reduce((acc, s) => acc + s.value, 0);
  const whole = Math.max(sum, total ?? 0);
  const signature = `${whole}|${shares.map((s) => `${s.id}:${s.value}`).join(",")}`;

  const [seen, setSeen] = useState<Seen>(() => {
    const layout = layoutOf(shares, whole);
    const fills: Record<string, number> = {};
    shares.forEach((s, i) => (fills[s.id] = i % FILLS));
    return {
      signature,
      shares,
      layout,
      gone: [],
      mountedAt: layout,
      fills,
      grew: {},
      updates: 0,
    };
  });
  if (seen.signature !== signature) {
    const layout = layoutOf(shares, whole);
    const ids = new Set(shares.map((s) => s.id));
    const mountedAt = { ...seen.mountedAt };
    const fills = { ...seen.fills };
    let next = Object.keys(fills).length;
    const grew: Record<string, true> = {};
    for (const s of shares) {
      const before = seen.layout[s.id];
      // A new segment is first drawn at zero width at its place, and grows.
      if (!before) mountedAt[s.id] = { start: layout[s.id]!.start, width: 0 };
      if (fills[s.id] === undefined) fills[s.id] = next++ % FILLS;
      if (layout[s.id]!.width - (before?.width ?? 0) > 0.005) grew[s.id] = true;
    }
    setSeen({
      signature,
      shares,
      layout,
      gone: [
        ...seen.gone.filter((s) => !ids.has(s.id)),
        ...seen.shares.filter(
          (s) => !ids.has(s.id) && !seen.gone.some((g) => g.id === s.id),
        ),
      ],
      mountedAt,
      fills,
      grew,
      updates: seen.updates + 1,
    });
  }

  // ---- One spring for every edge ----------------------------------------
  // Animating each segment on its own would let neighbours drift apart,
  // leaving a gap or an overlap mid-flight. Instead one spring counts
  // updates, and each frame every edge is the same blend between the layout
  // on screen when the update arrived and the new one. Neighbours stay
  // glued, and the parts always fill the bar.
  const armed = phase === "armed";
  const target = seen.updates * 2 + (armed ? 1 : 0);
  const nodes = useRef(
    new Map<string, { seg: HTMLElement | null; gap: HTMLElement | null }>(),
  );
  const motionState = useRef({
    value: target,
    base: target,
    from: seen.layout as Layout,
    to: seen.layout as Layout,
    shown: seen.layout as Layout,
  });

  const draw = (layout: Layout) => {
    for (const [id, box] of Object.entries(layout)) {
      const node = nodes.current.get(id);
      if (node?.seg) node.seg.style.transform = segmentTransform(box);
      if (node?.gap) {
        node.gap.style.transform = gapTransform(box);
        node.gap.style.opacity =
          box.start > 0.001 && box.width > 0.001 ? "1" : "0";
      }
    }
  };

  // Runs before the spring's own effect (declared below), so the spring
  // starts toward the new target with `from` and `to` already in place.
  useEffect(() => {
    const st = motionState.current;
    const empty: Layout = {};
    for (const id of Object.keys(seen.layout))
      empty[id] = { start: 0, width: 0 };
    // A leaving segment shrinks to nothing where its neighbours will meet:
    // the new start of whichever segment followed it on screen, or the new
    // end of the bar if it was last.
    const end = Object.values(seen.layout).reduce(
      (max, box) => Math.max(max, box.start + box.width),
      0,
    );
    const goneAt: Layout = {};
    for (const s of seen.gone) {
      const was = st.shown[s.id];
      if (!was) continue;
      const edge = was.start + was.width;
      let meet = end;
      let nearest = Infinity;
      for (const [id, box] of Object.entries(st.shown)) {
        const next = seen.layout[id];
        if (!next || box.start < edge - 1e-6) continue;
        if (box.start < nearest) {
          nearest = box.start;
          meet = next.start;
        }
      }
      goneAt[s.id] = { start: meet, width: 0 };
    }
    st.from = { ...st.shown };
    st.to = armed ? empty : { ...seen.layout, ...goneAt };
    st.base = st.value;
  }, [target, armed, seen.layout, seen.gone]);

  useSpringValue(target, {
    level: armed ? "none" : level,
    preset: "settle",
    precision: 0.001,
    onChange: (value) => {
      const st = motionState.current;
      st.value = value;
      const span = target - st.base;
      const t =
        span === 0 ? 1 : Math.max(0, Math.min(1, (value - st.base) / span));
      const shown: Layout = {};
      for (const id of new Set([
        ...Object.keys(st.from),
        ...Object.keys(st.to),
      ])) {
        const a = st.from[id] ?? st.to[id]!;
        const b = st.to[id] ?? st.from[id]!;
        shown[id] = {
          start: a.start + (b.start - a.start) * t,
          width: a.width + (b.width - a.width) * t,
        };
      }
      st.shown = shown;
      draw(shown);
    },
    onRest: () => {
      if (armed) return;
      if (seen.gone.length > 0) setSeen((s) => ({ ...s, gone: [] }));
      onSettle?.();
    },
  });

  const rows = Math.ceil((maxSegments + 1) / 2);
  const all = [...seen.shares, ...seen.gone];

  // Only a share that is still in the data can be inspected.
  const inspected =
    pointed && seen.shares.some((s) => s.id === pointed) ? pointed : null;
  const point = (id: string, leaving: boolean) =>
    leaving ? undefined : () => setPointed(id);
  const unpoint = () => setPointed(null);

  const fillOf = (id: string) =>
    id === highlight ? "ink" : String(seen.fills[id] ?? 0);

  return (
    <div
      ref={entrance}
      className={className ? `k-split ${className}` : "k-split"}
      data-motion={level}
      data-tone={tone}
      role="group"
      aria-label={label}
      data-inspecting={inspected ? "" : undefined}
    >
      <div
        className="k-split__bar"
        aria-hidden="true"
        style={{ height: thickness }}
      >
        {all.map((s) => {
          const at = seen.mountedAt[s.id] ?? { start: 0, width: 0 };
          const leaving = seen.gone.some((g) => g.id === s.id);
          return (
            <span
              key={s.id}
              className="k-split__segment"
              data-fill={fillOf(s.id)}
              data-active={inspected === s.id ? "" : undefined}
              onPointerEnter={point(s.id, leaving)}
              onPointerLeave={unpoint}
              ref={(el) => {
                const node = nodes.current.get(s.id) ?? {
                  seg: null,
                  gap: null,
                };
                node.seg = el;
                nodes.current.set(s.id, node);
              }}
              style={{ transform: segmentTransform(at) }}
            >
              {seen.grew[s.id] ? (
                <span key={seen.updates} className="k-split__flash" />
              ) : null}
            </span>
          );
        })}
        {all.map((s) => {
          const at = seen.mountedAt[s.id] ?? { start: 0, width: 0 };
          return (
            <span
              key={`gap-${s.id}`}
              className="k-split__gap"
              ref={(el) => {
                const node = nodes.current.get(s.id) ?? {
                  seg: null,
                  gap: null,
                };
                node.gap = el;
                nodes.current.set(s.id, node);
              }}
              style={{
                transform: gapTransform(at),
                opacity: at.start > 0.001 && at.width > 0.001 ? 1 : 0,
              }}
            />
          );
        })}
      </div>

      {/* The legend is the accessible version: real text, in data order. */}
      <ul
        className={legend === "hidden" ? "k-sr-only" : "k-split__legend"}
        style={legend === "hidden" ? undefined : { minHeight: rows * ROW }}
      >
        {all.map((s) => {
          const leaving = seen.gone.some((g) => g.id === s.id);
          const share = whole > 0 && !leaving ? (s.value / whole) * 100 : 0;
          return (
            <li
              key={s.id}
              className="k-split__item"
              // A row on its way out is not part of the data any more.
              aria-hidden={leaving ? true : undefined}
              data-leaving={leaving ? "" : undefined}
              data-active={inspected === s.id ? "" : undefined}
              onPointerEnter={point(s.id, leaving)}
              onPointerLeave={unpoint}
              data-new={
                seen.updates > 0 && seen.mountedAt[s.id]?.width === 0
                  ? ""
                  : undefined
              }
            >
              <span
                className="k-split__swatch"
                data-fill={fillOf(s.id)}
                aria-hidden="true"
              />
              <span className="k-split__name">{s.label}</span>
              <span className="k-split__value">
                <FlowNumber
                  data={leaving ? 0 : s.value}
                  motion={motion}
                  format={format}
                  locale={locale}
                />
              </span>
              <span className="k-split__share">
                <FlowNumber
                  data={Math.round(share * 10) / 10}
                  motion={motion}
                  format={{ maximumFractionDigits: 1 }}
                  locale={locale}
                  suffix="%"
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
