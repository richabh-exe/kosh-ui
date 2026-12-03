"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./project-marquee.css";

export interface MarqueeItem {
  /** Stable identity. */
  id: string;
}

export interface ProjectMarqueeProps<
  T extends MarqueeItem,
> extends KoshComponentProps<T[]> {
  renderItem: (item: T) => ReactNode;
  /** Pixels per second. Default 40; above 80 is hard to read. */
  speed?: number;
  /** Default "left". */
  direction?: "left" | "right";
  /** Pixels between items. Default 24. */
  gap?: number;
  /** Pixels reserved for the strip. Default 72. */
  height?: number;
  /** Milliseconds an arriving item keeps its "new" mark. Default 8000. */
  newFor?: number;
  /** Pause while the pointer is over the strip. Focus inside always pauses. Default true. */
  pauseOnHover?: boolean;
  /** Accessible name. Default "Recent projects". */
  label?: string;
}

interface Seen {
  signature: string;
  ids: string[];
  fresh: Record<string, true>;
  updates: number;
}

/**
 * A strip of items drifting sideways: a feed you watch go by. It can always
 * be paused, it stops itself off screen, and at reduced motion it is a
 * still row the visitor scrolls by hand.
 */
export function ProjectMarquee<T extends MarqueeItem>({
  data,
  motion,
  tone = "ink",
  className,
  renderItem,
  speed = 40,
  direction = "left",
  gap = 24,
  height = 72,
  newFor = 8000,
  pauseOnHover = true,
  label = "Recent projects",
}: ProjectMarqueeProps<T>) {
  const level = useMotionLevel(motion);

  // While the pointer is over the strip or focus is inside it, new items
  // wait (as in Activity Feed): a card that changes as you reach for it is
  // a bug, and swapping a slot's content would pull focus out of it.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const holding = (pauseOnHover && hovered) || focused;
  const [held, setHeld] = useState<T[] | null>(null);
  if (holding && !held) setHeld(data);
  if (!holding && held) setHeld(null);
  const shown = held ?? data;

  const ids = shown.map((item) => item.id);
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

  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLUListElement>(null);

  // Measured: one copy's width, and whether it is wider than the strip.
  // A marquee that cannot fill its width has nothing to carry: it stays still.
  const [size, setSize] = useState({ copy: 0, fits: true });
  const drifts = level === "full" && !size.fits && size.copy > 0;

  const [stopped, setStopped] = useState(false);
  const [inView, setInView] = useState(true);
  const paused = stopped || (pauseOnHover && hovered) || focused || !inView;

  useEffect(() => {
    const strip = viewport.current;
    const list = copy.current;
    if (!strip || !list) return;
    const measure = () =>
      setSize({
        copy: list.offsetWidth,
        fits: list.offsetWidth <= strip.clientWidth + 1,
      });
    const resize = new ResizeObserver(measure);
    resize.observe(strip);
    resize.observe(list);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(!!entry?.isIntersecting),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // ---- No jump on update -------------------------------------------------
  // After every commit, remember where each item sits in the first copy.
  // When the items change, find the first item that was on screen, see how
  // far the update moved it, and move the animation's clock by the same
  // distance, so that item stays exactly where it was. (Scroll anchoring,
  // done by hand for a transform.)
  const placed = useRef<{ lefts: Record<string, number>; duration: number }>({
    lefts: {},
    duration: 0,
  });
  useLayoutEffect(() => {
    const list = copy.current;
    if (!list) return;
    const lefts: Record<string, number> = {};
    for (const li of Array.from(list.children) as HTMLElement[]) {
      if (li.dataset.id) lefts[li.dataset.id] = li.offsetLeft;
    }
    // Measured here, not taken from state: state lags the DOM by a frame,
    // and for that frame the wider track would run on the old duration.
    // The duration is written here too, and React never sets it, so the
    // two cannot fight.
    const duration = (list.offsetWidth / speed) * 1000;
    root.current?.style.setProperty("--k-marquee-duration", `${duration}ms`);
    const anim = drifts ? track.current?.getAnimations()[0] : undefined;
    const before = placed.current;
    if (anim && before.duration > 0 && typeof anim.currentTime === "number") {
      const offset = ((anim.currentTime % before.duration) * speed) / 1000;
      const anchor = Object.entries(before.lefts)
        .filter(([id, left]) => left >= offset - 1 && lefts[id] !== undefined)
        .sort((a, b) => a[1] - b[1])[0];
      const moved = anchor ? lefts[anchor[0]]! - anchor[1] : 0;
      const next = Math.max(0, offset + moved);
      anim.currentTime = duration > 0 ? ((next / speed) * 1000) % duration : 0;
    }
    placed.current = { lefts, duration };
  }, [seen.updates, size.copy, speed, drifts]);

  // Focusing an item pauses the strip and brings the item fully into view.
  function reveal(id: string) {
    const left = placed.current.lefts[id];
    const anim = track.current?.getAnimations()[0];
    const duration = placed.current.duration;
    if (left === undefined || !anim || duration <= 0) return;
    anim.currentTime = ((Math.max(0, left - 16) / speed) * 1000) % duration;
  }

  function scrollByItem(step: 1 | -1) {
    const strip = viewport.current;
    const first = copy.current?.firstElementChild as HTMLElement | null;
    if (!strip || !first) return;
    strip.scrollBy({
      left: step * (first.offsetWidth + gap),
      behavior: "auto",
    });
  }

  // Slots are keyed by position, and each item's content by its id. An
  // update then replaces the content inside slots and never moves a slot
  // element, so with a constant count and fixed-width items it is no layout
  // shift at all; the anchoring above keeps what is on screen still.
  const items = (hidden: boolean) =>
    shown.map((item, index) => (
      <li
        key={`slot-${index}`}
        data-id={hidden ? undefined : item.id}
        className="k-marquee__item"
        onFocus={hidden ? undefined : () => reveal(item.id)}
      >
        <span
          key={item.id}
          className="k-marquee__content"
          data-new={seen.fresh[item.id] ? "" : undefined}
        >
          {seen.fresh[item.id] ? (
            <span key={seen.updates} className="k-marquee__new">
              <span className="k-sr-only">new</span>
            </span>
          ) : null}
          {renderItem(item)}
        </span>
      </li>
    ));

  return (
    <div
      ref={root}
      className={className ? `k-marquee ${className}` : "k-marquee"}
      data-motion={level}
      data-tone={tone}
      data-drifts={drifts ? "" : undefined}
      data-paused={paused ? "" : undefined}
      style={
        {
          height,
          "--k-marquee-gap": `${gap}px`,
          "--k-marquee-direction": direction === "right" ? "reverse" : "normal",
          "--k-marquee-new-for": `${newFor}ms`,
        } as CSSProperties
      }
    >
      {/* Hover and focus pause the strip, the part being read. They are
          not on the root: the Pause/Play button lives there, and pressing
          Play would otherwise leave focus inside and keep it paused. */}
      <div
        ref={viewport}
        className="k-marquee__viewport"
        // The strip is the labelled region. When it is a still row it
        // scrolls by hand, so it takes focus: keyboard users can then scroll
        // it with the arrow keys even when its items hold nothing focusable.
        role="region"
        aria-label={label}
        tabIndex={drifts ? undefined : 0}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <div ref={track} className="k-marquee__track">
          <ul ref={copy} className="k-marquee__copy">
            {items(false)}
          </ul>
          {/* The second copy makes the loop seamless. Focus and screen
              readers see each item once. */}
          {drifts ? (
            <ul className="k-marquee__copy" aria-hidden="true" inert>
              {items(true)}
            </ul>
          ) : null}
        </div>
      </div>

      {drifts ? (
        <button
          type="button"
          className="k-marquee__control"
          aria-pressed={stopped}
          onClick={() => setStopped((s) => !s)}
        >
          {stopped ? "Play" : "Pause"}
        </button>
      ) : level !== "full" && !size.fits ? (
        <span className="k-marquee__steps">
          <button
            type="button"
            className="k-marquee__control"
            aria-label="Previous"
            onClick={() => scrollByItem(-1)}
          >
            ←
          </button>
          <button
            type="button"
            className="k-marquee__control"
            aria-label="Next"
            onClick={() => scrollByItem(1)}
          >
            →
          </button>
        </span>
      ) : null}
    </div>
  );
}
