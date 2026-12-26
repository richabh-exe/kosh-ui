"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useMotionLevel } from "../motion/use-motion-level";
import { useHydrated } from "../motion/use-reduced-motion";
import type { KoshComponentProps } from "../motion/types";
import { SculpturePoster } from "./poster";
import "./kinetic-sculpture.css";
import type { makeSculpture } from "./sculpture";

const names = ["Cobalt", "Coral", "Iris"];
type Scene = NonNullable<ReturnType<typeof makeSculpture>>;

const finishes = ["cobalt", "coral", "iris"] as const;
export type SculptureFinish = (typeof finishes)[number];
export interface KineticSculptureProps extends Partial<
  KoshComponentProps<SculptureFinish>
> {
  /** Optional high-resolution stills, one URL per finish. */
  posters?: Partial<Record<SculptureFinish, string>>;
  onFinishChange?: (finish: SculptureFinish) => void;
}
export function KineticSculpture({
  data,
  posters,
  motion,
  className,
  onSettle,
  onFinishChange,
  tone = "ink",
}: KineticSculptureProps) {
  const level = useMotionLevel(motion);
  const hydrated = useHydrated();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [local, setLocal] = useState<SculptureFinish>("cobalt");
  const finish = data ?? local;
  const poster = posters?.[finish];
  const shape = Math.max(0, finishes.indexOf(finish));
  const currentShape = useRef(shape);
  const settled = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (currentShape.current === shape) return;
    currentShape.current = shape;
    const id = window.setTimeout(settled, level === "full" ? 740 : 0);
    return () => window.clearTimeout(id);
  }, [shape, level]);
  function choose(i: number) {
    if (data === undefined) setLocal(finishes[i]);
    onFinishChange?.(finishes[i]);
  }
  const [flat, setFlat] = useState(false);
  const scene = useRef<Scene | null>(null);
  const drag = useRef<{
    x: number;
    y: number;
    turn: number;
    tilt: number;
  } | null>(null);
  const pose = useRef({ turn: 0, tilt: 0 });
  // Recent pointer samples, to read the flick speed on release.
  const trail = useRef<{ x: number; t: number }[]>([]);
  const frame = useRef(0);
  const [active, setActive] = useState(false);
  const [requested, setRequested] = useState(false);

  // A supplied poster defers GPU work until the first interaction.
  useEffect(() => {
    const target = canvas.current;
    if (!target || poster || requested || !hydrated || level !== "full" || flat)
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setRequested(true);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [poster, hydrated, requested, level, flat]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !requested || level !== "full" || flat) return;
    let closed = false;
    function fallback() {
      if (closed) return;
      setFlat(true);
      setActive(false);
    }
    function stop() {
      cancelAnimationFrame(frame.current);
      drag.current = null;
    }
    target.addEventListener("webglcontextlost", fallback);
    document.addEventListener("visibilitychange", stop);
    import("./sculpture")
      .then(({ makeSculpture }) => {
        if (closed) return;
        target.width = target.height = Math.min(
          1200,
          Math.ceil(target.clientWidth * Math.min(2, window.devicePixelRatio)),
        );
        scene.current = makeSculpture(target) ?? null;
        if (!scene.current) fallback();
        else {
          scene.current.draw(
            pose.current.turn,
            pose.current.tilt,
            currentShape.current,
          );
          setActive(true);
        }
      })
      .catch(fallback);
    return () => {
      closed = true;
      stop();
      target.removeEventListener("webglcontextlost", fallback);
      document.removeEventListener("visibilitychange", stop);
      scene.current?.dispose();
      scene.current = null;
      setActive(false);
    };
  }, [level, requested, flat]);

  useEffect(() => {
    if (!active || level !== "full" || !scene.current) return;
    scene.current.draw(pose.current.turn, pose.current.tilt, shape);
  }, [active, shape, level]);

  function draw(turn: number, tilt: number) {
    pose.current = { turn, tilt: Math.max(-0.64, Math.min(0.6, tilt)) };
    if (level === "full")
      scene.current?.draw(turn, pose.current.tilt, currentShape.current);
  }
  function rotate(by: number) {
    if (level !== "full" || flat) {
      choose((shape + (by > 0 ? 1 : 2)) % 3);
      return;
    }
    setRequested(true);
    cancelAnimationFrame(frame.current);
    const start = performance.now(),
      { turn, tilt } = pose.current;
    function step(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 720));
      draw(turn + by * (1 - (1 - progress) ** 4), tilt * (1 - progress));
      if (progress < 1) frame.current = requestAnimationFrame(step);
    }
    frame.current = requestAnimationFrame(step);
  }
  // Let go mid-drag and the sculpture keeps turning, slowing like a heavy
  // object on a bearing. The speed is read from the last ~80 ms of the drag,
  // or the last two samples when a busy page spaced them further apart.
  function coast() {
    const now = performance.now();
    const samples = trail.current;
    trail.current = [];
    const last = samples[samples.length - 1];
    // Held still before letting go: no flick.
    if (!last || now - last.t > 100) return false;
    const first =
      samples.find((p) => p !== last && last.t - p.t <= 80) ??
      samples[samples.length - 2];
    if (!first || last.t === first.t || last.t - first.t > 200) return false;
    const ms = Math.max(8, last.t - first.t);
    let speed = ((last.x - first.x) / ms) * 0.011; // radians per ms
    if (Math.abs(speed) < 0.0004) return false;
    speed = Math.max(-0.02, Math.min(0.02, speed));
    cancelAnimationFrame(frame.current);
    let then = now;
    function step(time: number) {
      const dt = Math.min(64, time - then);
      then = time;
      speed *= Math.exp(-dt / 380);
      draw(pose.current.turn + speed * dt, pose.current.tilt);
      if (Math.abs(speed) > 0.00005)
        frame.current = requestAnimationFrame(step);
    }
    frame.current = requestAnimationFrame(step);
    return true;
  }
  const live = level === "full" && !flat;
  const locked = data !== undefined && !onFinishChange;
  return (
    <div
      className={["k-sculpture", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
      role="group"
      aria-label="Interactive sculpture"
    >
      <button
        type="button"
        className="k-sculpture__object"
        aria-label={
          live
            ? "Rotate sculpture"
            : locked
              ? names[shape] + " sculpture"
              : "Next sculpture"
        }
        disabled={!live && locked}
        onPointerEnter={() => setRequested(true)}
        onFocus={() => setRequested(true)}
        onPointerDown={(e) => {
          if (!live) return;
          cancelAnimationFrame(frame.current);
          setRequested(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ...pose.current };
          trail.current = [{ x: e.clientX, t: performance.now() }];
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from || !live) return;
          const x = e.clientX,
            y = e.clientY;
          trail.current.push({ x, t: performance.now() });
          if (trail.current.length > 8) trail.current.shift();
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(() =>
            draw(
              from.turn + (x - from.x) * 0.011,
              from.tilt + (y - from.y) * 0.006,
            ),
          );
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(e) => {
          const from = drag.current;
          drag.current = null;
          if (!from) return;
          if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5) {
            rotate(1.3);
            return;
          }
          // Land the last move before coasting from it.
          draw(
            from.turn + (e.clientX - from.x) * 0.011,
            from.tilt + (e.clientY - from.y) * 0.006,
          );
          coast();
        }}
        onClick={(e) => {
          if (e.detail === 0 || !live) rotate(1.3);
        }}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            rotate(e.key === "ArrowLeft" ? -0.9 : 0.9);
          }
        }}
      >
        <span
          style={
            poster
              ? { backgroundImage: "url(" + JSON.stringify(poster) + ")" }
              : undefined
          }
        >
          {!poster && !(active && live) && (
            <SculpturePoster key={shape} shape={shape} />
          )}
        </span>
        {live && (
          <canvas
            ref={canvas}
            data-painted={active || undefined}
            style={{ opacity: active ? 1 : 0 }}
            aria-hidden="true"
          />
        )}
      </button>
      {!locked && (
        <div className="k-sculpture__controls">
          <div
            className="k-sculpture__swatches"
            role="group"
            aria-label="Sculpture finish"
          >
            {names.map((name, i) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={shape === i}
                onClick={() => {
                  choose(i);
                  if (live) rotate(0.7);
                }}
              >
                <i />
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="k-sculpture__hint">
            {names[shape]}
          </span>
        </div>
      )}
    </div>
  );
}
