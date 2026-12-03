"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useEntrance } from "../motion/use-entrance";
import { useMotionLevel } from "../motion/use-motion-level";
import "./kinetic-headline.css";

export interface KineticHeadlineProps extends KoshComponentProps<string> {
  /** Default "h2". */
  as?: "h1" | "h2" | "h3" | "p";
  /** The unit that moves. Default "word". */
  split?: "word" | "letter";
  /** Lines of height to reserve. Default 1. */
  lines?: number;
  /**
   * Rise in when first scrolled into view. Never runs for a headline that
   * is visible at load. Default true.
   */
  enter?: boolean;
}

interface Unit {
  key: string;
  text: string;
}

interface Seen {
  text: string;
  units: Unit[];
  /** Units that arrived in the latest update. */
  fresh: Record<string, true>;
  /** Units that left in the latest update. */
  gone: Unit[];
  next: number;
  updates: number;
}

function tokenize(text: string, split: "word" | "letter") {
  return split === "word"
    ? text.trim().split(/\s+/).filter(Boolean)
    : Array.from(text);
}

/** Which old units survive into the new text: a longest common subsequence. */
function keep(old: string[], next: string[]) {
  const n = old.length;
  const m = next.length;
  const table: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i]![j] =
        old[i] === next[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const pairs = new Map<number, number>(); // new index → old index
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (old[i] === next[j]) {
      pairs.set(j, i);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const EXIT_MS = 200;
const SETTLE_MS = 420;

/**
 * A headline whose words are data. When the text changes, only the words
 * that changed move: old ones lift out, new ones rise in, and the words
 * that stayed slide to their new places.
 */
export function KineticHeadline({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  as: Tag = "h2",
  split = "word",
  lines = 1,
  enter = true,
}: KineticHeadlineProps) {
  const level = useMotionLevel(motion);
  const [entrance, phase] = useEntrance<HTMLHeadingElement>(enter, level);

  const [seen, setSeen] = useState<Seen>(() => {
    const units = tokenize(data, split).map((text, i) => ({
      key: `u${i}`,
      text,
    }));
    return {
      text: data,
      units,
      fresh: {},
      gone: [],
      next: units.length,
      updates: 0,
    };
  });
  if (seen.text !== data) {
    // Diff against the text on screen now, so an update mid-animation
    // carries on from where things are.
    const tokens = tokenize(data, split);
    const pairs = keep(
      seen.units.map((u) => u.text),
      tokens,
    );
    let next = seen.next;
    const fresh: Record<string, true> = {};
    const kept = new Set<string>();
    const units = tokens.map((text, j) => {
      const from = pairs.get(j);
      if (from !== undefined) {
        kept.add(seen.units[from]!.key);
        return seen.units[from]!;
      }
      const unit = { key: `u${next++}`, text };
      fresh[unit.key] = true;
      return unit;
    });
    setSeen({
      text: data,
      units,
      fresh,
      gone: seen.units.filter((u) => !kept.has(u.key)),
      next,
      updates: seen.updates + 1,
    });
  }

  const exits = useRef<HTMLSpanElement>(null);
  // Where every unit sat after the last commit: layout positions, without
  // the transforms of any running animation.
  const placed = useRef(new Map<string, { left: number; top: number }>());

  useLayoutEffect(() => {
    const el = entrance.current;
    if (!el) return;
    const nodes = Array.from(
      el.querySelectorAll<HTMLElement>(".k-kinetic__unit"),
    );
    const before = placed.current;
    const now = new Map<string, { left: number; top: number }>();
    for (const node of nodes) {
      now.set(node.dataset.key!, {
        left: node.offsetLeft,
        top: node.offsetTop,
      });
    }

    if (seen.updates > 0 && level !== "none") {
      // Kept units: FLIP. The DOM is already in its new layout. Start each
      // unit where it was on screen (its old place plus whatever offset its
      // running animation had), and play it home with a keyed CSS animation.
      for (const node of nodes) {
        const key = node.dataset.key!;
        if (seen.fresh[key]) continue;
        const was = before.get(key);
        const is = now.get(key);
        if (!was || !is) continue;
        const moving = new DOMMatrixReadOnly(getComputedStyle(node).transform);
        const dx = was.left - is.left + moving.m41;
        const dy = was.top - is.top + moving.m42;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        node.style.setProperty("--kh-dx", `${dx}px`);
        node.style.setProperty("--kh-dy", `${dy}px`);
        // Alternating the value restarts the animation on each update.
        node.dataset.flip = String(seen.updates % 2);
      }
      // Gone units: drawn once more where they stood, out of the flow, so
      // the new text lays out at once. They lift and fade, then leave.
      const layer = exits.current;
      if (layer) {
        for (const unit of seen.gone) {
          const at = before.get(unit.key);
          if (!at) continue;
          const ghost = document.createElement("span");
          ghost.className = "k-kinetic__exit";
          ghost.textContent = unit.text;
          ghost.style.left = `${at.left}px`;
          ghost.style.top = `${at.top}px`;
          layer.appendChild(ghost);
          window.setTimeout(() => ghost.remove(), EXIT_MS + 40);
        }
      }
    }
    placed.current = now;
  }, [seen, level, entrance]);

  const settle = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (seen.updates === 0) return;
    if (level === "none") {
      settle();
      return;
    }
    const id = window.setTimeout(settle, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [seen.updates, level]);

  const phaseIn = phase === "in";
  // New units rise 30 ms apart, in reading order.
  const order = new Map(
    seen.units.filter((u) => seen.fresh[u.key]).map((u, i) => [u.key, i]),
  );

  return (
    <Tag
      ref={entrance}
      className={className ? `k-kinetic ${className}` : "k-kinetic"}
      data-motion={level}
      data-tone={tone}
      data-split={split}
      data-enter={phase === "static" ? undefined : phase}
      style={{ "--kh-lines": lines } as CSSProperties}
    >
      {/* What screen readers and search engines read: the real string. */}
      <span className="k-sr-only">{data}</span>
      <span className="k-kinetic__text" aria-hidden="true">
        {seen.units.map((unit, index) => {
          const isNew = !!seen.fresh[unit.key];
          const delay = isNew
            ? 60 + (order.get(unit.key) ?? 0) * 30
            : phaseIn
              ? index * 40
              : undefined;
          return (
            <span key={unit.key}>
              {split === "word" && index > 0 ? " " : null}
              <span
                className="k-kinetic__unit"
                data-key={unit.key}
                data-new={isNew ? String(seen.updates % 2) : undefined}
                style={
                  delay !== undefined
                    ? ({ "--kh-delay": `${delay}ms` } as CSSProperties)
                    : undefined
                }
              >
                {unit.text === " " ? " " : unit.text}
                {isNew ? (
                  <span key={seen.updates} className="k-kinetic__fresh">
                    {unit.text}
                  </span>
                ) : null}
              </span>
            </span>
          );
        })}
      </span>
      <span ref={exits} className="k-kinetic__exits" aria-hidden="true" />
    </Tag>
  );
}
