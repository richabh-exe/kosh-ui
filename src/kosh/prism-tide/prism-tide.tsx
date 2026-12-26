"use client";
import { useEffect, useRef, type ReactNode } from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useHydrated } from "../motion/use-reduced-motion";
import { useCssSettle } from "../motion/use-css-settle";
import "./prism-tide.css";

export interface PrismData {
  palette: "lagoon" | "ember" | "iris";
  /** Position along the wave in turns. */
  phase?: number;
}
export interface PrismTideProps extends KoshComponentProps<PrismData> {
  children?: ReactNode;
  interactive?: boolean;
}

// Server and browser trig can differ in the last digit: round anything that
// reaches the HTML, or hydration fails.
const round = (n: number) => Math.round(n * 1000) / 1000;

export function PrismTide({
  children,
  data,
  interactive = true,
  className,
  motion,
  tone = "ink",
  onSettle,
}: PrismTideProps) {
  const level = useMotionLevel(motion);
  const hydrated = useHydrated();
  const phase = Number.isFinite(data.phase) ? data.phase! : 0;
  const palette = data.palette;
  const root = useCssSettle<HTMLDivElement>(palette + ":" + phase, onSettle);
  const canvas = useRef<HTMLCanvasElement>(null);
  const refresh = useRef<(() => void) | null>(null);
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
    refresh.current?.();
  }, [phase, palette]);
  useEffect(() => {
    const host = root.current,
      layer = canvas.current;
    if (!host || !layer || level !== "full" || !hydrated) return;
    let closed = false,
      visible = false,
      loading = false;
    let render: ReturnType<typeof import("./shader").makeTide>;
    let frame = 0,
      started = 0,
      last = 0;
    let x = 0,
      y = 0,
      dx = 0,
      dy = 0;
    // An update eases from what is on screen: colours blend and the phase
    // glides while the ripple runs, instead of snapping on the first frame.
    let shown = phaseRef.current,
      fromPhase = shown,
      toPhase = shown;
    let mixed: number[][] = [],
      fromColors: number[][] = [],
      toColors: number[][] = [];
    function paint(now: number) {
      frame = 0;
      if (!render || !layer || !visible || document.hidden) return;
      const ratio = Math.min(1, Math.max(0, (now - started) / 480));
      const eased = 1 - (1 - ratio) ** 4;
      // Pointer smoothing by elapsed time, the same at 60 Hz and 120 Hz.
      const pull = 1 - Math.exp(-Math.min(0.064, (now - last) / 1000) * 12);
      last = now;
      x += (dx - x) * pull;
      y += (dy - y) * pull;
      shown = fromPhase + (toPhase - fromPhase) * eased;
      mixed = toColors.map((to, i) =>
        to.map(
          (c, j) =>
            (fromColors[i]?.[j] ?? c) + (c - (fromColors[i]?.[j] ?? c)) * eased,
        ),
      );
      render.colors(mixed);
      render.draw(x, y, shown, ratio);
      layer.dataset.ready = "true";
      if (ratio < 1 || Math.abs(dx - x) + Math.abs(dy - y) > 0.002)
        frame = requestAnimationFrame(paint);
    }
    function queue() {
      if (!frame && render && visible && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(paint);
      }
    }
    function reset() {
      dx = dy = 0;
      queue();
    }
    function move(event: PointerEvent) {
      if (event.pointerType === "touch" || !host) return;
      const box = host.getBoundingClientRect();
      dx = (event.clientX - box.left) / box.width - 0.5;
      dy = (event.clientY - box.top) / box.height - 0.5;
      queue();
    }
    function rgb(value: string) {
      const n = parseInt(value.trim().replace("#", ""), 16);
      return Number.isFinite(n)
        ? [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
        : [0, 0, 0];
    }
    function update() {
      if (!host || !render) return;
      const style = getComputedStyle(host);
      const next = ["--kt-dark", "--kt-mid", "--kt-light"].map((name) =>
        rgb(style.getPropertyValue(name)),
      );
      fromColors = mixed.length ? mixed : next;
      toColors = next;
      fromPhase = shown;
      toPhase = phaseRef.current;
      started = performance.now();
      queue();
    }
    function size() {
      if (!layer || !visible) return;
      const scale = Math.min(
        devicePixelRatio,
        1.6,
        1280 / Math.max(1, layer.clientWidth),
        900 / Math.max(1, layer.clientHeight),
      );
      layer.width = Math.max(1, Math.round(layer.clientWidth * scale));
      layer.height = Math.max(1, Math.round(layer.clientHeight * scale));
      queue();
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      if (layer) delete layer.dataset.ready;
      render?.dispose();
      render = undefined;
    }
    const resize = new ResizeObserver(size);
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) {
        cancelAnimationFrame(frame);
        frame = 0;
        return;
      }
      if (render) {
        size();
        return;
      }
      if (loading) return;
      loading = true;
      import("./shader")
        .then(({ makeTide }) => {
          if (closed) return;
          render = makeTide(layer);
          if (!render) return;
          refresh.current = update;
          resize.observe(layer);
          size();
          update();
        })
        .catch(stop);
    });
    view.observe(host);
    layer.addEventListener("webglcontextlost", stop);
    document.addEventListener("visibilitychange", queue);
    if (interactive) {
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", reset);
    }
    return () => {
      closed = true;
      refresh.current = null;
      view.disconnect();
      resize.disconnect();
      stop();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", reset);
      layer.removeEventListener("webglcontextlost", stop);
      document.removeEventListener("visibilitychange", queue);
    };
  }, [level, hydrated, interactive, root]);
  return (
    <div
      ref={root}
      className={["k-tide", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
      data-palette={palette}
    >
      <div
        className="k-tide__print"
        aria-hidden="true"
        style={{
          transform:
            "translateY(" + round(Math.sin(phase * Math.PI * 2) * 6) + "%)",
        }}
      />
      {level === "full" && <canvas aria-hidden="true" ref={canvas} />}
      <div
        className="k-tide__shade"
        aria-hidden="true"
        style={{ opacity: round(0.18 + 0.12 * Math.cos(phase * Math.PI * 2)) }}
      />
      {children}
    </div>
  );
}
