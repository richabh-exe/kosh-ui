"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useSpringValue } from "../motion/use-spring-value";
import type { GlowColors, GlowRenderer } from "./glow-shader";
import "./glow-backdrop.css";

export interface GlowData {
  /** 0 to 1: how strong the light is. */
  level: number;
  /** Where this update's pulse starts, 0 to 1 within the backdrop. Default: the centre. */
  pulseFrom?: { x: number; y: number };
}

export interface GlowBackdropProps extends KoshComponentProps<GlowData> {
  /** The content on top. */
  children?: ReactNode;
  /** Default "canvas"; "night" for dark sections. */
  surface?: "canvas" | "night";
  /** Controlled pause of the drift. */
  paused?: boolean;
  onPausedChange?: (paused: boolean) => void;
  /** A visible pause button. Default true. */
  pauseControl?: boolean;
}

function rgb(value: string, fallback: [number, number, number]) {
  const hex = value.trim().match(/^#([0-9a-f]{6})$/i)?.[1];
  if (!hex) return fallback;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
}

/**
 * An ambient backdrop driven by a value. Its light sits at the level, each
 * update sends a pulse of signal from where the change happened, and a slow
 * drift says "this is live". The one Kosh piece that uses the GPU.
 */
export function GlowBackdrop({
  data,
  motion,
  tone = "ink",
  onSettle,
  className,
  children,
  surface = "canvas",
  paused: pausedProp,
  onPausedChange,
  pauseControl = true,
}: GlowBackdropProps) {
  const level = useMotionLevel(motion);
  const value = Math.max(0, Math.min(1, data.level));
  const from = data.pulseFrom ?? { x: 0.5, y: 0.5 };

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<GlowRenderer | null>(null);
  const current = useRef(value);

  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [ownPause, setOwnPause] = useState(false);
  const paused = pausedProp ?? ownPause;
  const [hidden, setHidden] = useState(false);

  // Count updates by value, not by object identity: parents often rebuild
  // { level, pulseFrom } on every render, and that is not new data.
  const signature = `${data.level}|${from.x},${from.y}`;
  const [seen, setSeen] = useState({ signature, updates: 0 });
  if (seen.signature !== signature) {
    setSeen({ signature, updates: seen.updates + 1 });
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(!!entry?.isIntersecting),
    );
    observer.observe(el);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  // Load the shader only at "full" and only once the backdrop is on screen.
  // At "reduced" and "none" this never runs, so the file is never fetched.
  const wantsShader = level === "full" && inView;
  useEffect(() => {
    if (!wantsShader || renderer.current) return;
    let cancelled = false;
    void import("./glow-shader").then(({ createGlow }) => {
      const el = root.current;
      const target = canvas.current;
      if (cancelled || !el || !target) return;
      const css = getComputedStyle(el);
      const night = surface === "night";
      const colors: GlowColors = {
        base: rgb(
          css.getPropertyValue(night ? "--k-night" : "--k-canvas"),
          night ? [0.125, 0.141, 0.122] : [0.957, 0.961, 0.949],
        ),
        light: rgb(
          css.getPropertyValue(night ? "--k-night-ink" : "--k-surface"),
          night ? [0.957, 0.961, 0.949] : [1, 1, 1],
        ),
        signal: rgb(css.getPropertyValue("--k-signal"), [0.945, 0.357, 0.208]),
        // Light only ever lifts the canvas toward white, so ink stays
        // readable. On night it lifts toward pale ink, so it is capped to
        // keep pale text on it at 4.5:1 or better.
        maxMix: night ? 0.18 : 1,
      };
      const glow = createGlow(target, colors, setRunning);
      if (!glow) return; // No WebGL: the static layer stays, and that is fine.
      glow.setLevel(current.current);
      renderer.current = glow;
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [wantsShader, surface]);

  useEffect(
    () => () => {
      renderer.current?.dispose();
      renderer.current = null;
    },
    [],
  );

  // Run the drift only while visible, on a visible tab, unpaused, at full.
  useEffect(() => {
    renderer.current?.setRunning(
      ready && level === "full" && inView && !hidden && !paused,
    );
  }, [ready, level, inView, hidden, paused]);

  useSpringValue(value, {
    level,
    preset: "settle",
    onChange: (v) => {
      current.current = v;
      renderer.current?.setLevel(v);
    },
  });

  // Each update sends one pulse from where the change happened.
  const pulse = useEffectEvent(() => renderer.current?.pulse(from.x, from.y));
  const settle = useEffectEvent(() => onSettle?.());
  useEffect(() => {
    if (seen.updates === 0) return;
    pulse();
    if (level === "none") {
      settle();
      return;
    }
    const id = window.setTimeout(settle, 600);
    return () => window.clearTimeout(id);
  }, [seen.updates, level]);

  function togglePause() {
    const next = !paused;
    if (pausedProp === undefined) setOwnPause(next);
    onPausedChange?.(next);
  }

  return (
    <div
      ref={root}
      className={className ? `k-glow ${className}` : "k-glow"}
      data-motion={level}
      data-tone={tone}
      data-surface={surface}
      data-ready={ready && level === "full" ? "" : undefined}
      data-running={running ? "" : undefined}
      style={{ "--k-glow-level": value } as CSSProperties}
    >
      {/* The static layer: the server render, the calm modes, and the
          fallback if WebGL is missing. Its light cross-fades with opacity. */}
      <div className="k-glow__static" aria-hidden="true">
        <div className="k-glow__light" />
        {seen.updates > 0 ? (
          <div
            key={seen.updates}
            className="k-glow__flash"
            style={{ left: `${from.x * 100}%`, top: `${from.y * 100}%` }}
          />
        ) : null}
      </div>
      {level === "full" ? (
        <canvas ref={canvas} className="k-glow__canvas" aria-hidden="true" />
      ) : null}
      <div className="k-glow__content">{children}</div>
      {pauseControl && ready && level === "full" ? (
        <button
          type="button"
          className="k-glow__control"
          aria-pressed={paused}
          aria-label={
            paused ? "Play background animation" : "Pause background animation"
          }
          onClick={togglePause}
        >
          {paused ? "Play" : "Pause"}
        </button>
      ) : null}
    </div>
  );
}
