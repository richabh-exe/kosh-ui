"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { usePlainMotion } from "../motion/motion-ready";
import { durations, springs } from "../motion/tokens";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./activity-feed.css";

export interface FeedItem {
  /** Stable identity. */
  id: string;
  /** ISO timestamp. */
  at: string;
}

export interface ActivityFeedProps<
  T extends FeedItem,
> extends KoshComponentProps<T[]> {
  renderItem: (item: T) => ReactNode;
  /** Rows kept on screen. Older rows leave. Default 6. */
  max?: number;
  /** Row height in px. Fixed, so the list can reserve max × rowHeight. Default 56. */
  rowHeight?: number;
  /**
   * Hold new arrivals while the pointer is over the list or focus is inside
   * it, then show them all at once. Default true.
   */
  pauseOnHover?: boolean;
  /** Disable row announcements when a parent announces the same update. */
  announce?: boolean;
  /** Accessible name for the list. Default "Recent activity". */
  label?: string;
}

interface Seen {
  signature: string;
  ids: string[];
  /** Rows that arrived in the latest update. */
  fresh: Record<string, true>;
  updates: number;
}

/**
 * A list of recent events, newest first. A new item drops in at the top and
 * the existing rows move down to make room.
 */
export function ActivityFeed<T extends FeedItem>({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  renderItem,
  max = 6,
  rowHeight = 56,
  pauseOnHover = true,
  announce = true,
  label = "Recent activity",
}: ActivityFeedProps<T>) {
  const level = useMotionLevel(motion);
  const plain = usePlainMotion(level);

  // While someone is reading (pointer over, or focus inside), the list
  // holds still. A row that moves away as you reach for it is a bug.
  const [held, setHeld] = useState<T[] | null>(null);
  const rows = (held ?? data).slice(0, max);

  const ids = rows.map((row) => row.id);
  const signature = ids.join("|");
  const [seen, setSeen] = useState<Seen>({
    signature,
    ids,
    fresh: {},
    updates: 0,
  });
  if (seen.signature !== signature) {
    const fresh: Record<string, true> = {};
    for (const id of ids) if (!seen.ids.includes(id)) fresh[id] = true;
    setSeen({ signature, ids, fresh, updates: seen.updates + 1 });
  }
  const arrivals = Object.keys(seen.fresh).length;

  // onSettle: when the top row has finished moving, or at once at "none".
  const settledAt = useRef(0);
  const moving = useRef(false);
  const settle = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (settledAt.current === seen.updates) return;
    settledAt.current = seen.updates;
    if (plain) settle();
    else moving.current = true;
  }, [seen.updates, plain]);

  const hold = () => {
    if (pauseOnHover && !held) setHeld(data);
  };
  const release = () => setHeld(null);
  // How many items have arrived since the list was held.
  const waiting = held
    ? data.filter((item) => !held.some((h) => h.id === item.id)).length
    : 0;

  return (
    <div
      className={className ? `k-feed ${className}` : "k-feed"}
      data-motion={level}
      data-tone={tone}
      data-held={held ? "" : undefined}
      // role="log" is a polite live region: a screen reader hears each new
      // row once, and never the whole list again.
      role="log"
      aria-live={announce ? "polite" : "off"}
      aria-label={label}
      aria-relevant="additions"
      style={{ height: max * rowHeight }}
      onPointerEnter={hold}
      onPointerLeave={release}
      onFocus={hold}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) release();
      }}
    >
      {/* Held, with arrivals waiting: say so, and offer to show them. It
          is a real button, so it works from the keyboard too. */}
      {waiting > 0 ? (
        <button type="button" className="k-feed__waiting" onClick={release}>
          {waiting} new
        </button>
      ) : null}
      {/* DOM order is newest first, the same as the visual order. */}
      <ul className="k-feed__list">
        {plain ? (
          rows.map((row, index) => (
            <li
              key={row.id}
              className="k-feed__row"
              style={{
                height: rowHeight,
                transform: `translateY(${index * rowHeight}px)`,
              }}
            >
              {renderItem(row)}
            </li>
          ))
        ) : (
          // initial={false}: rows present on first render do not perform.
          <AnimatePresence initial={false}>
            {rows.map((row, index) => (
              <m.li
                key={row.id}
                className="k-feed__row"
                style={{ height: rowHeight }}
                // New rows start above their place, as one block if several
                // arrived together. Existing rows just get a new `y` target,
                // and their spring carries on from wherever they are: three
                // quick arrivals do not queue three animations.
                initial={{ y: (index - arrivals) * rowHeight, opacity: 0 }}
                animate={{ y: index * rowHeight, opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: durations.fast } }}
                transition={{
                  ...springs.slide,
                  opacity: { duration: durations.fade },
                  delay: seen.fresh[row.id] ? index * 0.03 : 0,
                }}
                onAnimationComplete={() => {
                  if (index === 0 && moving.current) {
                    moving.current = false;
                    onSettle?.();
                  }
                }}
              >
                {/* Signal means "this just changed". It fades on its own. */}
                {seen.fresh[row.id] ? <i className="k-feed__marker" /> : null}
                {renderItem(row)}
              </m.li>
            ))}
          </AnimatePresence>
        )}
      </ul>
    </div>
  );
}
