"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
} from "react";
// `m` is the small Motion component. It can only animate once <LazyMotion>
// (inside KoshProvider) has loaded the feature bundle.
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { FlowNumber } from "../flow-number/flow-number";
import { usePlainMotion } from "../motion/motion-ready";
import { durations, springs } from "../motion/tokens";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import "./rank-list.css";

export interface RankItem {
  /** Stable identity: what lets a row travel instead of being replaced. */
  id: string;
  label: string;
  value: number;
  /** A quiet second line, e.g. "41 plays". */
  meta?: string;
}

/** One row's change of place. null means "not in the top `limit`". */
export interface RankMove {
  id: string;
  from: number | null;
  to: number | null;
}

export interface RankListProps extends KoshComponentProps<RankItem[]> {
  /** Rows shown. Space for exactly this many is reserved. Default 5. */
  limit?: number;
  /** Default "desc": biggest first. */
  order?: "desc" | "asc";
  /** Row height in px. Fixed, so a rank is a position. Default 56. */
  rowHeight?: number;
  /** Number format for values. */
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** A thin share bar under each row: value / top value. Default true. */
  showBars?: boolean;
  /** Accessible name, e.g. "Top artists this week". Default "Ranking". */
  label?: string;
  /** Every change of place in the latest update, for a parent that announces. */
  onRankChange?: (moves: RankMove[]) => void;
  /**
   * A one-off entrance: if the list is off screen when the page loads, its
   * rows rise in as it scrolls into view. Default false.
   */
  enter?: boolean;
}

interface Seen {
  signature: string;
  /** Rank of every item in `data`, 0-based, including those below `limit`. */
  ranks: Record<string, number>;
  /** Places climbed in the latest update, for rows shown now. */
  climbs: Record<string, number>;
  moves: RankMove[];
  updates: number;
}

/**
 * Rank all items. Ties keep their previous order, then fall back to id:
 * without that, equal values would swap on every update, which is motion
 * without meaning.
 */
function rank(
  data: RankItem[],
  order: "desc" | "asc",
  previous: Record<string, number>,
) {
  const sorted = [...data].sort((a, b) => {
    const byValue = order === "desc" ? b.value - a.value : a.value - b.value;
    if (byValue !== 0) return byValue;
    const before =
      (previous[a.id] ?? Number.MAX_SAFE_INTEGER) -
      (previous[b.id] ?? Number.MAX_SAFE_INTEGER);
    if (before !== 0) return before;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const ranks: Record<string, number> = {};
  sorted.forEach((item, index) => {
    ranks[item.id] = index;
  });
  return { sorted, ranks };
}

/**
 * A leaderboard for values that keep changing. Rows slide to their new
 * ranks, values and ranks roll, and the row that climbed is marked.
 */
export function RankList({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  limit = 5,
  order = "desc",
  rowHeight = 56,
  format,
  locale = "en-US",
  showBars = true,
  label = "Ranking",
  onRankChange,
  enter = false,
}: RankListProps) {
  const level = useMotionLevel(motion);
  const plain = usePlainMotion(level);
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level);

  const signature = `${order}|${limit}|${data
    .map((item) => `${item.id}:${item.value}`)
    .join(",")}`;

  const [seen, setSeen] = useState<Seen>(() => ({
    signature,
    ranks: rank(data, order, {}).ranks,
    climbs: {},
    moves: [],
    updates: 0,
  }));

  // Ties are broken by the previous ranking, so rank against `seen`.
  const { sorted, ranks } = rank(data, order, seen.ranks);
  if (seen.signature !== signature) {
    const climbs: Record<string, number> = {};
    const moves: RankMove[] = [];
    const ids = new Set([...Object.keys(seen.ranks), ...Object.keys(ranks)]);
    for (const id of ids) {
      const was = seen.ranks[id];
      const now = ranks[id];
      const from = was !== undefined && was < limit ? was : null;
      const to = now !== undefined && now < limit ? now : null;
      if (from !== to) moves.push({ id, from, to });
      // The mark is data: "up 2 since the last update". Rows that fell get
      // none: losing a place is not celebrated.
      if (to !== null && was !== undefined && was > now!)
        climbs[id] = was - now!;
    }
    setSeen({
      signature,
      ranks,
      climbs,
      moves,
      updates: seen.updates + 1,
    });
  }

  const shown = sorted.slice(0, limit);
  const top = Math.max(0, ...shown.map((item) => Math.abs(item.value)));
  const number = new Intl.NumberFormat(locale, format);

  // Tell the parent what moved, once per update.
  const reportedAt = useRef(0);
  const report = useEffectEvent((moves: RankMove[]) => onRankChange?.(moves));
  useEffect(() => {
    if (reportedAt.current === seen.updates) return;
    reportedAt.current = seen.updates;
    if (seen.moves.length > 0) report(seen.moves);
  }, [seen.updates, seen.moves]);

  // onSettle: once every row that moved has arrived, or at once when nothing
  // travels (plain elements, or only values changed: their roll is shorter
  // than the slide would have been).
  const travelling = seen.moves.filter((move) => move.to !== null).length;
  const arrived = useRef({ updates: 0, count: 0 });
  const settle = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (seen.updates === 0) return;
    if (plain || travelling === 0) settle();
  }, [seen.updates, travelling, plain]);
  function rowArrived() {
    if (plain || travelling === 0) return;
    if (arrived.current.updates !== seen.updates) {
      arrived.current = { updates: seen.updates, count: 0 };
    }
    arrived.current.count += 1;
    if (arrived.current.count === travelling) onSettle?.();
  }

  const armed = phase === "armed";
  const entering = phase === "in";
  const below = limit * rowHeight;

  // Visual rows in a stable DOM order (by id), whatever their rank. The order
  // on screen lives only in the transform, so a re-rank never moves nodes.
  const rows = [...shown]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((item) => {
      const place = ranks[item.id] ?? 0;
      const y = place * rowHeight;
      const climb = seen.climbs[item.id];
      const share = top > 0 ? Math.abs(item.value) / top : 0;
      const style = {
        height: rowHeight,
        // A climber passes in front of the row it overtakes. This is a
        // state, not an animation.
        zIndex: climb ? 2 : 1,
      } as CSSProperties;

      const content = (
        <>
          {climb ? (
            <span key={seen.updates} className="k-ranks__flash" />
          ) : null}
          <span className="k-ranks__place">
            <FlowNumber data={place + 1} motion={motion} minChars={2} />
          </span>
          <span className="k-ranks__who">
            <span className="k-ranks__label">{item.label}</span>
            {item.meta ? (
              <span className="k-ranks__meta">{item.meta}</span>
            ) : null}
          </span>
          <span className="k-ranks__climb">
            {climb ? <span key={seen.updates}>▲{climb}</span> : null}
          </span>
          <span className="k-ranks__value">
            <FlowNumber
              data={item.value}
              motion={motion}
              format={format}
              locale={locale}
            />
          </span>
          {showBars ? (
            <span className="k-ranks__track">
              <span
                className="k-ranks__bar"
                style={{ transform: `scaleX(${share})` }}
              />
            </span>
          ) : null}
        </>
      );

      if (plain) {
        return (
          <div
            key={item.id}
            className="k-ranks__row"
            style={{ ...style, transform: `translateY(${y}px)` }}
          >
            {content}
          </div>
        );
      }
      return (
        <m.div
          key={item.id}
          className="k-ranks__row"
          style={style}
          // A row that joins the top `limit` starts one slot below the last
          // row (clipped), and slides up into its rank. Rows already there
          // do not perform on first render.
          initial={{ y: below, opacity: 0 }}
          animate={armed ? { y: y + 12, opacity: 0 } : { y, opacity: 1 }}
          exit={{
            y: below,
            opacity: 0,
            transition: {
              ...springs.slide,
              opacity: { duration: durations.fade },
            },
          }}
          transition={
            armed
              ? { duration: 0 }
              : {
                  ...(entering ? springs.settle : springs.slide),
                  delay: entering ? place * 0.05 : 0,
                  opacity: {
                    duration: durations.fade,
                    delay: entering ? place * 0.05 : 0,
                  },
                }
          }
          onAnimationComplete={rowArrived}
        >
          {content}
        </m.div>
      );
    });

  return (
    <div
      ref={entrance}
      className={className ? `k-ranks ${className}` : "k-ranks"}
      data-motion={level}
      data-tone={tone}
      data-enter={phase === "static" ? undefined : phase}
      style={{ height: limit * rowHeight }}
    >
      <div className="k-ranks__rows" aria-hidden="true">
        {plain ? (
          rows
        ) : (
          <AnimatePresence initial={false}>{rows}</AnimatePresence>
        )}
      </div>

      {/* The accessible version, in rank order: the rows above are visual. */}
      <ol className="k-sr-only" aria-label={label}>
        {shown.map((item) => {
          const climb = seen.climbs[item.id];
          return (
            <li key={item.id}>
              {item.label}: {number.format(item.value)}
              {item.meta ? `, ${item.meta}` : ""}
              {climb ? `, up ${climb}` : ""}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
