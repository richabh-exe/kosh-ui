"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { FlowNumber } from "../flow-number/flow-number";
import { usePlainMotion } from "../motion/motion-ready";
import { durations, springs } from "../motion/tokens";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./story-card.css";

export interface StoryFrame {
  id: string;
  /** A short line above the value: "This year". */
  kicker?: string;
  /** The one insight. A number rolls when it changes. */
  value: string | number;
  /** Text after a numeric value: "days". */
  unit?: string;
  /** The sentence that gives the value its meaning. */
  caption: string;
  /** Optional Kosh UI component shown under the caption. Not included in exports. */
  visual?: ReactNode;
}

export interface StoryCardProps extends KoshComponentProps<StoryFrame[]> {
  /**
   * Milliseconds per frame. Leave unset to advance by tap only. Auto-advance
   * only runs at full motion: at reduced and none the reader taps.
   */
  autoAdvance?: number;
  /** Reserved with aspect-ratio. Default "4:5". */
  aspect?: "9:16" | "4:5" | "1:1";
  onFrameChange?: (index: number) => void;
  /** Show the "Save image" button. Default true. */
  exportable?: boolean;
  /** Accessible name. Default "Story". */
  label?: string;
}

const RATIO = { "9:16": 9 / 16, "4:5": 4 / 5, "1:1": 1 } as const;

/**
 * Draw the current frame to a canvas and download it as a PNG.
 * Drawn by hand with the Canvas API (no dependency): colours and fonts are
 * read from the card itself, so the image matches the theme.
 */
async function saveFrame(card: HTMLElement, frame: StoryFrame, ratio: number) {
  // Without this the image may be drawn in a fallback font.
  await document.fonts.ready;
  const style = getComputedStyle(card);
  const width = 1080;
  const height = Math.round(width / ratio);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const family = style.fontFamily;
  const pad = 96;
  ctx.fillStyle = style.backgroundColor;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "alphabetic";

  const muted = style.getPropertyValue("--k-story-muted").trim() || style.color;
  const text = `${frame.value}${frame.unit ? ` ${frame.unit}` : ""}`;

  // Fit the value to the width.
  let size = 300;
  do {
    ctx.font = `600 ${size}px ${family}`;
    size -= 10;
  } while (ctx.measureText(text).width > width - pad * 2 && size > 60);

  // Caption, wrapped, anchored to the bottom.
  ctx.font = `400 52px ${family}`;
  const lines: string[] = [];
  let line = "";
  for (const word of frame.caption.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width - pad * 2 && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  ctx.fillStyle = muted;
  lines.forEach((l, i) => {
    ctx.fillText(l, pad, height - pad - (lines.length - 1 - i) * 68);
  });

  const valueY = height - pad - lines.length * 68 - 40;
  ctx.fillStyle = style.color;
  ctx.font = `600 ${size + 10}px ${family}`;
  ctx.fillText(text, pad, valueY);

  if (frame.kicker) {
    ctx.fillStyle = muted;
    ctx.font = `400 44px ${family}`;
    ctx.fillText(frame.kicker, pad, pad + 44);
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${frame.id}.png`;
  link.click();
  URL.revokeObjectURL(url);
}

function FrameValue({
  frame,
  motion,
}: {
  frame: StoryFrame;
  motion: StoryCardProps["motion"];
}) {
  return (
    <>
      {typeof frame.value === "number" ? (
        // If the data changes while this frame shows, the number rolls.
        // The frame does not replay its entrance.
        <FlowNumber data={frame.value} motion={motion} tone="signal" />
      ) : (
        frame.value
      )}
      {frame.unit ? <span className="k-story__unit">{frame.unit}</span> : null}
    </>
  );
}

// The parts of a frame arrive in order: kicker, then the value, then the
// caption. Each part names the same two states as the frame ("enter" and
// "show"), so Motion passes the frame's state down to them, and each part
// brings its own delay.
const fadeIn = (delay: number) => ({
  enter: { opacity: 0 },
  show: { opacity: 1, transition: { duration: durations.fade, delay } },
});
const PARTS = {
  kicker: fadeIn(0),
  value: {
    enter: { opacity: 0, y: 24, scale: 0.94 },
    show: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        ...springs.pop,
        delay: 0.12,
        opacity: { duration: durations.fade, delay: 0.12 },
      },
    },
  },
  caption: fadeIn(0.4),
  visual: fadeIn(0.5),
};

/**
 * A short sequence of frames, each making one point about your data, that
 * you tap through and can save as an image.
 */
export function StoryCard({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  autoAdvance,
  aspect = "4:5",
  onFrameChange,
  exportable = true,
  label = "Story",
}: StoryCardProps) {
  const level = useMotionLevel(motion);
  const plain = usePlainMotion(level);
  const card = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ index: 0, direction: 1 });
  const [announcement, setAnnouncement] = useState("");
  const [paused, setPaused] = useState(false);

  const count = data.length;
  const index = Math.min(at.index, Math.max(0, count - 1));
  const frame = data[index];
  // Moving content needs the reader's consent: only at full motion.
  const auto = !!autoAdvance && level === "full" && count > 1;

  function go(step: number, announce = true) {
    if (count === 0) return;
    const next = (index + step + count) % count;
    const target = data[next]!;
    if (announce)
      setAnnouncement(
        `Frame ${next + 1} of ${count}. ${target.value}${target.unit ? " " + target.unit : ""}. ${target.caption}`,
      );
    setAt({ index: next, direction: step });
    onFrameChange?.(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight") go(1);
    else if (event.key === "ArrowLeft") go(-1);
    else return;
    event.preventDefault();
  }

  // onSettle at "none", where there is no entrance to wait for.
  const settle = useEffectEvent(() => onSettle?.());
  const settledAt = useRef(index);
  useEffect(() => {
    if (settledAt.current === index) return;
    settledAt.current = index;
    if (plain) settle();
  }, [index, plain]);

  if (!frame) return null;

  const { direction } = at;
  // At "none" these are plain elements. Otherwise the same markup, as
  // Motion elements that take their state from the frame around them.
  const body = plain ? (
    <>
      {frame.kicker ? (
        <span className="k-story__kicker">{frame.kicker}</span>
      ) : null}
      <span className="k-story__value">
        <FrameValue frame={frame} motion={motion} />
      </span>
      <span className="k-story__caption">{frame.caption}</span>
      {frame.visual ? (
        <div className="k-story__visual">{frame.visual}</div>
      ) : null}
    </>
  ) : (
    <>
      {frame.kicker ? (
        <m.span className="k-story__kicker" variants={PARTS.kicker}>
          {frame.kicker}
        </m.span>
      ) : null}
      <m.span className="k-story__value" variants={PARTS.value}>
        <FrameValue frame={frame} motion={motion} />
      </m.span>
      <m.span className="k-story__caption" variants={PARTS.caption}>
        {frame.caption}
      </m.span>
      {frame.visual ? (
        <m.div className="k-story__visual" variants={PARTS.visual}>
          {frame.visual}
        </m.div>
      ) : null}
    </>
  );

  return (
    <div
      ref={card}
      className={className ? `k-story ${className}` : "k-story"}
      data-motion={level}
      data-tone={tone}
      data-paused={paused ? "" : undefined}
      role="group"
      aria-roledescription="story"
      aria-label={label}
      style={{ aspectRatio: String(RATIO[aspect]) }}
      onKeyDown={onKeyDown}
    >
      {/* One segment per frame. The current one fills over `autoAdvance`,
          and its animation ending is what advances the story: pausing the
          animation (the button, hover, or keyboard focus) pauses the story
          exactly, with no second timer to drift out of step. */}
      <div className="k-story__progress" aria-hidden="true">
        {data.map((item, i) => (
          <i
            key={item.id}
            data-state={i < index ? "done" : i === index ? "now" : "next"}
          >
            <b
              key={i === index ? `now-${index}` : "idle"}
              style={
                auto && i === index
                  ? { animationDuration: `${autoAdvance}ms` }
                  : undefined
              }
              data-auto={auto && i === index ? "" : undefined}
              onAnimationEnd={() => go(1, false)}
            />
          </i>
        ))}
      </div>

      {/* Only deliberate navigation speaks. Updating the visible data can already
          have its own announcement in the host page. */}
      <span className="k-sr-only" role="status">
        {announcement}
      </span>
      <div className="k-story__frame">
        <span className="k-sr-only">
          Frame {index + 1} of {count}.
        </span>
        {/* Tap zones for touch and mouse: the left third goes back, the
            rest goes forward. They are hidden from the keyboard and from
            screen readers, which have the real Back and Next buttons. */}
        <div className="k-story__tap" aria-hidden="true">
          <span onClick={() => go(-1)} />
          <span onClick={() => go(1)} />
        </div>
        {plain ? (
          <div className="k-story__body">{body}</div>
        ) : (
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <m.div
              key={frame.id}
              className="k-story__body"
              custom={direction}
              // The one theatrical entrance in Kosh UI: here the frame is the
              // event. Leaving is quick, because the next frame matters more.
              variants={{
                enter: (dir: number) => ({ opacity: 1, x: dir * 16 }),
                show: { opacity: 1, x: 0 },
                exit: (dir: number) => ({
                  opacity: 0,
                  x: dir * -16,
                  transition: { duration: durations.fast },
                }),
              }}
              initial="enter"
              animate="show"
              exit="exit"
              transition={springs.slide}
              onAnimationComplete={(name) => {
                if (name === "show") onSettle?.();
              }}
            >
              {body}
            </m.div>
          </AnimatePresence>
        )}
      </div>

      <div className="k-story__controls">
        <button type="button" onClick={() => go(-1)}>
          Back
        </button>
        {auto ? (
          <button
            type="button"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? "Play" : "Pause"}
          </button>
        ) : null}
        {exportable ? (
          <button
            type="button"
            onClick={() => {
              if (card.current)
                void saveFrame(card.current, frame, RATIO[aspect]);
            }}
          >
            Save image
          </button>
        ) : null}
        <button type="button" className="k-story__next" onClick={() => go(1)}>
          Next
        </button>
      </div>
    </div>
  );
}
