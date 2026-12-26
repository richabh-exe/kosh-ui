"use client";

import {
  memo,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { FlowNumber } from "../flow-number/flow-number";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import "./streak-heatmap.css";

export interface StreakDay {
  /** ISO date, "2026-11-11". */
  date: string;
  /** How much was done. 0 means not logged. */
  value: number;
}

export interface StreakHeatmapProps extends KoshComponentProps<StreakDay[]> {
  /** Columns to show. Default 26. */
  weeks?: number;
  /**
   * Upper bounds for intensity levels 1 to 3. Above the last is level 4.
   * Default: a quarter, a half and three quarters of the largest value shown.
   */
  thresholds?: [number, number, number];
  /** 0 for Sunday, 1 for Monday. Default 1. */
  weekStartsOn?: 0 | 1;
  /**
   * The last day of the grid, as an ISO date. Default: the latest date in
   * `data`. The component never reads the clock, so the server and the
   * browser always draw the same grid.
   */
  endDate?: string;
  /** Show the current streak above the grid, with a Flow Number. */
  showCount?: boolean;
  /** Text after the count. Default "day streak". */
  countLabel?: string;
  /** Accessible description. Default: built from the streak and the range. */
  label?: string;
  /**
   * Adds a "View as table" disclosure under the grid, listing every logged
   * day shown. The grid is a picture: this is the same data as text.
   */
  showTable?: boolean;
  /**
   * A one-off entrance: if the grid is off screen when the page loads, its
   * columns fade in from the left as it scrolls into view. Default false.
   */
  enter?: boolean;
  /**
   * Inspect a day: pointing at a cell, or arrowing to it once the grid has
   * focus, lifts that cell and shows its date and value. Default true.
   */
  inspect?: boolean;
  /** Text for an inspected day. Default: "Wed, Nov 11 · 3". */
  describeDay?: (day: StreakDay) => string;
  /** Locale for the default inspect text. Default "en-US". */
  locale?: string;
}

// ---- Dates as whole day numbers -------------------------------------------
// Days since 1970-01-01 in UTC. Integer arithmetic sidesteps time zones and
// daylight-saving changes, which make "add 24 hours" land on the wrong day.

const MS_PER_DAY = 86_400_000;

function toDay(iso: string) {
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

function toIso(day: number) {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** 0 = Sunday. 1970-01-01 was a Thursday. */
function weekday(day: number) {
  return (((day + 4) % 7) + 7) % 7;
}

// ---- The window of days on screen ------------------------------------------

/** What happened to a day in the latest update. */
type DayEvent = "log" | "edit" | "cool" | "drop";

interface Seen {
  /** A fingerprint of everything drawn. Changes only when the picture does. */
  signature: string;
  start: number;
  end: number;
  /** One value per cell, oldest first. -1 for days after `end`. */
  values: number[];
  events: Record<number, DayEvent>;
  /** Counts updates. */
  updates: number;
  /** Counts updates that moved the window, to restart the slide. */
  shifts: number;
  /** How many weeks the last move covered. */
  shiftBy: number;
}

// More new days than this in one update is a new dataset, not a day being
// logged. It arrives without a hundred cells popping at once.
const MAX_EVENTS = 7;

function nextSeen(
  seen: Seen | null,
  signature: string,
  start: number,
  end: number,
  values: number[],
): Seen {
  if (!seen) {
    return {
      signature,
      start,
      end,
      values,
      events: {},
      updates: 0,
      shifts: 0,
      shiftBy: 0,
    };
  }

  const events: Record<number, DayEvent> = {};
  // Last update's fresh cells start cooling now.
  for (const [day, event] of Object.entries(seen.events)) {
    if (event === "log" || event === "edit") events[Number(day)] = "cool";
  }

  const fresh: Record<number, DayEvent> = {};
  let logged = 0;
  values.forEach((value, i) => {
    const day = start + i;
    const j = day - seen.start;
    // What this day was before. Days past the old end were simply not here
    // yet, which is the same as "not logged".
    const before =
      day > seen.end
        ? 0
        : j >= 0 && j < seen.values.length
          ? Math.max(0, seen.values[j] ?? 0)
          : undefined;
    if (before === undefined) return;
    const now = Math.max(0, value);
    if (!before && now) {
      fresh[day] = "log";
      logged += 1;
    } else if (before && now && before !== now) {
      fresh[day] = "edit";
    } else if (before && !now) {
      fresh[day] = "drop";
    }
  });
  if (logged <= MAX_EVENTS) Object.assign(events, fresh);

  const shiftBy = Math.max(0, Math.round((start - seen.start) / 7));
  return {
    signature,
    start,
    end,
    values,
    events,
    updates: seen.updates + 1,
    shifts: seen.shifts + (shiftBy > 0 ? 1 : 0),
    shiftBy,
  };
}

function levelOf(value: number, [a, b, c]: [number, number, number]) {
  if (value <= 0) return 0;
  return value <= a ? 1 : value <= b ? 2 : value <= c ? 3 : 4;
}

/**
 * One week column. memo with primitive props means that when a day is
 * logged, only the one or two columns it touches render again.
 */
const Week = memo(function Week({
  cells,
  order,
  first,
  active,
}: {
  /** Seven cells, each "level" plus an optional event letter: "3", "2l". */
  cells: string;
  /** Column number from the left. Sets the entrance stagger. */
  order: number;
  /** Day number of the column's first cell. */
  first: number;
  /** Row of the inspected cell in this column, or -1. */
  active: number;
}) {
  return (
    <div
      className="k-heatmap__week"
      style={{ "--k-heatmap-order": order } as CSSProperties}
    >
      {cells.split(",").map((cell, day) => {
        const level = cell[0];
        const event = cell[1];
        return (
          <i
            key={day}
            className="k-heatmap__cell"
            data-day={first + day}
            data-active={day === active ? "" : undefined}
            data-level={level}
            data-event={
              event === "l"
                ? "log"
                : event === "e"
                  ? "edit"
                  : event === "c"
                    ? "cool"
                    : event === "d"
                      ? "drop"
                      : undefined
            }
          >
            {/* The signal layer over a fresh cell, kept while it cools. */}
            {event === "l" || event === "e" || event === "c" ? (
              <b className="k-heatmap__fresh" />
            ) : null}
            {event === "l" ? <b className="k-heatmap__ring" /> : null}
          </i>
        );
      })}
    </div>
  );
});

const EVENT_LETTER: Record<DayEvent, string> = {
  log: "l",
  edit: "e",
  cool: "c",
  drop: "d",
};

/**
 * A calendar grid of days, shaded by how much was done. When a day is
 * logged, that one cell pops and sends out a ring.
 */
export function StreakHeatmap({
  data,
  motion,
  tone,
  onSettle,
  className,
  weeks = 26,
  thresholds,
  weekStartsOn = 1,
  endDate,
  showCount = false,
  countLabel = "day streak",
  label,
  showTable = false,
  enter = false,
  inspect = true,
  describeDay,
  locale = "en-US",
}: StreakHeatmapProps) {
  const level = useMotionLevel(motion);
  // 26 columns, 20 ms apart, plus one fade: done well within a second.
  const [entrance, phase] = useEntrance<HTMLDivElement>(enter, level, 1000);

  // Index the data by day, and find the window to draw.
  const byDay = new Map<number, number>();
  let latest = Number.NEGATIVE_INFINITY;
  for (const { date, value } of data) {
    const day = toDay(date);
    byDay.set(day, value);
    if (day > latest) latest = day;
  }
  const end = endDate ? toDay(endDate) : Number.isFinite(latest) ? latest : 0;
  const offset = (weekday(end) - weekStartsOn + 7) % 7;
  const start = end - offset - (weeks - 1) * 7;
  const values = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = start + i;
    return day > end ? -1 : (byDay.get(day) ?? 0);
  });
  const signature = `${start}|${end}|${values.join(",")}`;

  // Compare with the previous picture while rendering (React's pattern for
  // state derived from earlier props). Comparing a fingerprint rather than
  // the array's identity means a parent that rebuilds an identical array on
  // every render does not trigger false updates.
  const [seen, setSeen] = useState<Seen>(() =>
    nextSeen(null, signature, start, end, values),
  );
  if (seen.signature !== signature) {
    setSeen(nextSeen(seen, signature, start, end, values));
  }

  // The streak: the unbroken run of logged days ending today, or ending
  // yesterday if today is not logged yet (the day is not over).
  let run = 0;
  for (
    let day = (byDay.get(end) ?? 0) > 0 ? end : end - 1;
    (byDay.get(day) ?? 0) > 0;
    day--
  ) {
    run++;
  }

  const peak = Math.max(1, ...values);
  const bounds = thresholds ?? [peak * 0.25, peak * 0.5, peak * 0.75];

  // onSettle: after the pop when a day was logged, otherwise at once.
  const settling = useRef(false);
  const settledAt = useRef(0);
  const settle = useEffectEvent(() => onSettle?.());
  const popped = Object.values(seen.events).includes("log");
  useEffect(() => {
    if (settledAt.current === seen.updates) return;
    settledAt.current = seen.updates;
    if (popped && level !== "none") settling.current = true;
    else settle();
  }, [seen.updates, popped, level]);

  // ---- Inspect: one day at a time, by pointer or by arrow keys -----------
  // State holds a day number, not a cell index, so a window that moves on
  // by a week keeps the same day inspected (or drops it when it scrolls out).
  const [inspected, setInspected] = useState<{
    day: number;
    via: "pointer" | "key";
  } | null>(null);
  const shown =
    inspect && inspected && inspected.day >= start && inspected.day <= end
      ? inspected
      : null;
  let readout = "";
  if (shown) {
    const date = toIso(shown.day);
    const value = byDay.get(shown.day) ?? 0;
    readout = describeDay
      ? describeDay({ date, value })
      : `${new Intl.DateTimeFormat(locale, {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }).format(
          new Date(shown.day * MS_PER_DAY),
        )} · ${value > 0 ? value : "not logged"}`;
  }
  const tipCol = shown ? Math.floor((shown.day - start) / 7) : 0;
  const tipRow = shown ? (shown.day - start) % 7 : 0;

  // A label shown by the pointer can be dismissed without moving it
  // (WCAG 1.4.13): Escape anywhere closes it, focused or not.
  const pointing = inspected?.via === "pointer";
  useEffect(() => {
    if (!pointing) return;
    const close = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setInspected(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [pointing]);

  function pointAt(target: EventTarget) {
    const day = (target as HTMLElement).dataset?.day;
    if (day === undefined) return;
    const n = Number(day);
    if (n > end) return; // the blank days after the end date
    if (inspected?.day !== n || inspected.via !== "pointer") {
      setInspected({ day: n, via: "pointer" });
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const step: Record<string, number> = {
      ArrowLeft: -7,
      ArrowRight: 7,
      ArrowUp: -1,
      ArrowDown: 1,
    };
    if (event.key === "Escape") {
      setInspected(null);
      return;
    }
    let day: number;
    if (event.key === "Home") day = start;
    else if (event.key === "End") day = end;
    else if (event.key in step) day = (shown?.day ?? end) + step[event.key]!;
    else return;
    event.preventDefault();
    setInspected({ day: Math.max(start, Math.min(end, day)), via: "key" });
  }

  return (
    <div
      ref={entrance}
      className={className ? `k-heatmap ${className}` : "k-heatmap"}
      data-motion={level}
      data-tone={tone}
      data-enter={phase === "static" ? undefined : phase}
      onAnimationEnd={(event) => {
        if (event.animationName === "k-heatmap-pop" && settling.current) {
          settling.current = false;
          onSettle?.();
        }
      }}
    >
      {showCount ? (
        <p className="k-heatmap__count">
          <FlowNumber data={run} motion={motion} />
          <span>{countLabel}</span>
        </p>
      ) : null}
      {/* One image to a screen reader, not 182 cells. The label carries it. */}
      <div
        className="k-heatmap__grid"
        role="img"
        aria-label={
          label ??
          `Streak: ${run} ${run === 1 ? "day" : "days"}. ${weeks} weeks shown, ending ${toIso(end)}.`
        }
        // Alternating the value restarts the slide when the window moves on.
        data-shift={seen.shifts ? seen.shifts % 2 : undefined}
        style={
          {
            "--k-heatmap-shift": seen.shiftBy,
            "--k-heatmap-tip-col": tipCol,
            "--k-heatmap-tip-row": tipRow,
          } as CSSProperties
        }
        tabIndex={inspect ? 0 : undefined}
        onPointerOver={inspect ? (event) => pointAt(event.target) : undefined}
        onPointerLeave={
          inspect
            ? () => {
                if (inspected?.via === "pointer") setInspected(null);
              }
            : undefined
        }
        onFocus={
          inspect
            ? (event) => {
                // Keyboard focus starts on the latest day. A click that
                // focuses the grid keeps the day under the pointer.
                if (event.target === event.currentTarget && !shown) {
                  setInspected({ day: end, via: "key" });
                }
              }
            : undefined
        }
        onBlur={inspect ? () => setInspected(null) : undefined}
        onKeyDown={inspect ? onKeyDown : undefined}
      >
        {Array.from({ length: weeks }, (_, w) => {
          const first = start + w * 7;
          const cells = Array.from({ length: 7 }, (_, d) => {
            const day = first + d;
            const value = values[w * 7 + d] ?? 0;
            const event = seen.events[day];
            return value < 0
              ? "x"
              : `${levelOf(value, bounds)}${event ? EVENT_LETTER[event] : ""}`;
          }).join(",");
          // Keyed by date, so a column keeps its DOM (and its finished
          // animations) when the window moves on by a week.
          return (
            <Week
              key={first}
              cells={cells}
              order={w}
              first={first}
              active={shown && tipCol === w ? tipRow : -1}
            />
          );
        })}
        {shown ? (
          <span
            className="k-heatmap__tip"
            aria-hidden="true"
            data-side={tipRow < 2 ? "below" : "above"}
            // Thirds, not a fixed column count: "Wed, Nov 11 · not logged" is
            // wider than eight columns, and must not leave the grid's box.
            data-align={
              tipCol < weeks / 3
                ? "start"
                : tipCol >= (weeks * 2) / 3
                  ? "end"
                  : "center"
            }
          >
            {readout}
          </span>
        ) : null}
      </div>
      {inspect ? (
        // The tip is a picture of the value. Keyboard users hear it here.
        <p className="k-sr-only" aria-live="polite">
          {shown?.via === "key" ? readout : ""}
        </p>
      ) : null}
      {showTable ? (
        // Native <details>: keyboard and screen-reader support for free.
        <details className="k-heatmap__details">
          <summary>View as table</summary>
          <table>
            <caption className="k-sr-only">Logged days, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {values
                .map((value, i) => ({ value, day: start + i }))
                .filter((cell) => cell.value > 0)
                .reverse()
                .map((cell) => (
                  <tr key={cell.day}>
                    <th scope="row">{toIso(cell.day)}</th>
                    <td>{cell.value}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </div>
  );
}
