"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
// `m` is the small Motion component. It can only animate once <LazyMotion>
// (inside KoshProvider) has loaded the feature bundle.
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { durations, springs } from "../motion/tokens";
import { usePlainMotion } from "../motion/motion-ready";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import "./morph-bars.css";

export interface MorphBar {
  /** Stable identity. This is what makes "from the old value" possible. */
  id: string;
  label: string;
  value: number;
}

export interface MorphBarsProps extends KoshComponentProps<MorphBar[]> {
  /** Fixed scale maximum. Default: a round number above the tallest bar. */
  max?: number;
  /** Default "none": bars stay in the order given. */
  sort?: "none" | "desc" | "asc";
  formatValue?: (value: number) => string;
  /** The plot reserves this height. Default 240. */
  height?: number | string;
  /** The id of one bar to draw in the signal colour. */
  highlight?: string;
  /** Caption for the accessible table. Default "Bar chart". */
  label?: string;
  /**
   * A one-off entrance: if the chart is off screen when the page loads,
   * its bars rise from the baseline as it scrolls into view. Default false.
   */
  enter?: boolean;
}

type Target = { x?: string; y?: string; scaleY?: number; opacity?: number };

function toTransform({ x, y, scaleY }: Target) {
  const move =
    x !== undefined || y !== undefined ? `translate(${x ?? 0}, ${y ?? 0})` : "";
  const scale = scaleY !== undefined ? `scaleY(${scaleY})` : "";
  return `${move} ${scale}`.trim();
}

/**
 * One moving element.
 *
 * When `plain` (at "none", or before the Motion engine has loaded) it is a
 * div with an inline transform. An `m.div` without the engine cannot apply
 * changes to `animate` at all. Motion is the layer on top, so the layer
 * underneath has to work without it.
 */
function Mover({
  plain,
  to,
  from,
  spring,
  delay = 0,
  instant = false,
  className,
  style,
  exits,
  onDone,
  children,
}: {
  plain: boolean;
  to: Target;
  /** Where a newly added element starts. Existing elements ignore it. */
  from?: Target;
  spring: "pop" | "slide";
  delay?: number;
  /** Jump to the target with no animation. */
  instant?: boolean;
  className: string;
  style?: CSSProperties;
  /** Fade out when removed. Needs an <AnimatePresence> ancestor. */
  exits?: boolean;
  onDone?: () => void;
  children?: ReactNode;
}) {
  if (plain) {
    return (
      <div
        className={className}
        style={{ ...style, transform: toTransform(to) }}
      >
        {children}
      </div>
    );
  }
  return (
    <m.div
      className={className}
      style={style}
      // On first render, and for elements that were already there: start at
      // the target. No entrance. A bar added later starts at `from`.
      initial={from ?? false}
      // A spring keeps its velocity when the target changes mid-flight.
      // That is what makes the bars interruptible.
      animate={to}
      exit={exits ? { opacity: 0 } : undefined}
      transition={
        instant
          ? { duration: 0 }
          : {
              ...springs[spring],
              delay,
              opacity: { duration: durations.fade, delay },
            }
      }
      onAnimationComplete={onDone}
    >
      {children}
    </m.div>
  );
}

/** A round scale maximum that leaves about 15% of headroom for overshoot. */
function roundMax(tallest: number) {
  if (tallest <= 0) return 1;
  const target = tallest / 0.85;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step =
    [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(
      (s) => s * magnitude >= target,
    ) ?? 10;
  return step * magnitude;
}

interface Seen {
  signature: string;
  values: Record<string, number>;
  ranks: Record<string, number>;
  count: number;
  /** Bars whose value changed in the latest update. */
  changed: Record<string, true>;
  /** Bars that were added in the latest update. */
  added: Record<string, true>;
  /** Where each bar stood before, if the latest update changed the bar count. */
  resized: { count: number; ranks: Record<string, number> } | null;
  /** Animations the latest update started: "v:id" (value), "x:id" (place). */
  pending: string[];
  updates: number;
}

/**
 * A bar chart for data that updates. Each bar springs from its previous
 * value to the new one, and bars slide to their new places when the order
 * changes. The chart never replays its entrance.
 */
export function MorphBars({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  max,
  sort = "none",
  formatValue = String,
  height = 240,
  highlight,
  label = "Bar chart",
  enter = false,
}: MorphBarsProps) {
  const level = useMotionLevel(motion);
  const plain = usePlainMotion(level);
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level);

  // Where each bar sits, left to right.
  const order = [...data];
  if (sort !== "none") {
    order.sort((a, b) =>
      sort === "desc" ? b.value - a.value : a.value - b.value,
    );
  }
  const ranks: Record<string, number> = {};
  order.forEach((bar, position) => {
    ranks[bar.id] = position;
  });
  const values: Record<string, number> = {};
  for (const bar of data) values[bar.id] = bar.value;
  const count = Math.max(1, data.length);

  const scaleMax = max ?? roundMax(Math.max(0, ...data.map((b) => b.value)));
  const signature = `${scaleMax}|${order.map((b) => `${b.id}:${b.value}`).join(",")}`;

  // Compare with the previous render to learn what the update did.
  const [seen, setSeen] = useState<Seen>({
    signature,
    values,
    ranks,
    count,
    changed: {},
    added: {},
    resized: null,
    pending: [],
    updates: 0,
  });
  if (seen.signature !== signature) {
    const changed: Record<string, true> = {};
    const added: Record<string, true> = {};
    const pending: string[] = [];
    const resized =
      seen.count !== count ? { count: seen.count, ranks: seen.ranks } : null;
    for (const bar of data) {
      const before = seen.values[bar.id];
      if (before === undefined) {
        added[bar.id] = true;
        pending.push(`v:${bar.id}`);
        continue;
      }
      if (before !== bar.value) {
        changed[bar.id] = true;
        pending.push(`v:${bar.id}`);
      }
      if (resized || seen.ranks[bar.id] !== ranks[bar.id]) {
        pending.push(`x:${bar.id}`);
      }
    }
    setSeen({
      signature,
      values,
      ranks,
      count,
      changed,
      added,
      resized,
      pending,
      updates: seen.updates + 1,
    });
  }

  // onSettle: once every animation the latest update started has finished.
  const finished = useRef({ updates: 0, keys: new Set<string>() });
  function done(key: string) {
    if (finished.current.updates !== seen.updates) {
      finished.current = { updates: seen.updates, keys: new Set() };
    }
    const { keys } = finished.current;
    if (keys.has("settled")) return;
    keys.add(key);
    if (seen.pending.length > 0 && seen.pending.every((k) => keys.has(k))) {
      keys.add("settled");
      onSettle?.();
    }
  }
  const settle = useEffectEvent(() => onSettle?.());
  const settledAt = useRef(0);
  useEffect(() => {
    if (settledAt.current === seen.updates) return;
    settledAt.current = seen.updates;
    // Nothing to wait for: plain elements, or nothing actually moved.
    if (plain || seen.pending.length === 0) settle();
  }, [seen.updates, seen.pending.length, plain]);

  const armed = phase === "armed";
  const slots = data.map((bar) => {
    const share = Math.max(0, Math.min(1, bar.value / scaleMax));
    const rank = ranks[bar.id] ?? 0;
    const isNew = !!seen.added[bar.id];
    const stagger = phase === "in" ? rank * 0.04 : 0;

    // The bar count changed, so every slot has a new width and a new place.
    // The layout has already jumped there. A CSS animation (in the
    // stylesheet) starts each bar where it used to be, at the width it used
    // to have, and plays it home. That is FLIP: first, last, invert, play.
    // These two numbers are the "invert": how far the old centre was from
    // the new one, in slot widths, and how wide the bar was relative to now.
    const before = seen.resized?.ranks[bar.id];
    const was = seen.resized?.count ?? count;
    const flipping = seen.resized !== null && before !== undefined;
    const flip = flipping
      ? ({
          "--k-bars-from-x": (before + 0.5) * (count / was) - (rank + 0.5),
          "--k-bars-from-width": count / was,
        } as CSSProperties)
      : undefined;

    return (
      <Mover
        key={bar.id}
        plain={plain}
        className="k-bars__slot"
        // The width is inline, not only in CSS, for the sake of a bar that
        // is leaving: React keeps its last props while it fades, so it
        // keeps its old width and stays exactly where it stood.
        style={{ width: `${100 / count}%` }}
        spring="slide"
        exits
        // Place is a transform too: a slot is one bar wide, so moving it by
        // 100% of itself moves it one place. No layout animation needed.
        to={{ x: `${rank * 100}%`, opacity: 1 }}
        from={isNew ? { x: `${rank * 100}%`, opacity: 0 } : undefined}
        // When the count changes, the slot goes straight to its new place
        // and the CSS animation below does the travelling.
        instant={flipping}
        onDone={() => done(`x:${bar.id}`)}
      >
        <div
          className="k-bars__flip"
          // Alternating the value restarts the animation on each resize.
          data-flip={flipping ? seen.updates % 2 : undefined}
          style={flip}
        >
          {/* Bars grow with scaleY from the baseline, never with height. */}
          <div className="k-bars__stretch">
            <Mover
              plain={plain}
              className="k-bars__bar"
              spring="pop"
              delay={stagger}
              instant={armed}
              to={{ scaleY: armed ? 0 : share }}
              // A new bar has no previous value, so the baseline is honest.
              from={isNew ? { scaleY: 0 } : undefined}
              onDone={() => done(`v:${bar.id}`)}
            >
              {bar.id === highlight ? (
                <span className="k-bars__accent" />
              ) : null}
              {/* A signal flash on the bars that changed, and only those. The
              key remounts it on each update, which restarts the fade. */}
              {seen.changed[bar.id] ? (
                <span key={seen.updates} className="k-bars__flash" />
              ) : null}
            </Mover>
          </div>
          {/* The value rides a full-height rail on the same spring, so it
            stays glued to the top of the bar. */}
          <Mover
            plain={plain}
            className="k-bars__rail"
            spring="pop"
            delay={stagger}
            instant={armed}
            to={{ y: `${(armed ? 1 : 1 - share) * 100}%` }}
            from={isNew ? { y: "100%" } : undefined}
          >
            <span className="k-bars__value">{formatValue(bar.value)}</span>
          </Mover>
          <span className="k-bars__label">{bar.label}</span>
        </div>
      </Mover>
    );
  });

  return (
    <div
      ref={entrance}
      className={className ? `k-bars ${className}` : "k-bars"}
      data-motion={level}
      data-tone={tone}
      data-enter={phase === "static" ? undefined : phase}
    >
      <div
        className="k-bars__plot"
        aria-hidden="true"
        style={{ height, "--k-bars-count": count } as CSSProperties}
      >
        {plain ? (
          slots
        ) : (
          <AnimatePresence initial={false}>{slots}</AnimatePresence>
        )}
      </div>

      {/* The same data for screen readers: the bars above are decoration. */}
      <table className="k-sr-only">
        <caption>{label}</caption>
        <tbody>
          {order.map((bar) => (
            <tr key={bar.id}>
              <th scope="row">{bar.label}</th>
              <td>{formatValue(bar.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
