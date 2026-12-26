"use client";

import { useRef, type PointerEvent } from "react";

/**
 * Turn something by dragging it, and let it go with a flick.
 *
 * `onDrag` gets the distance since the last move in px. `onRelease` gets the
 * sideways speed in px per second, read from the last 80 ms of the drag.
 */
export function useDrag({
  enabled,
  onGrab,
  onDrag,
  onRelease,
}: {
  enabled: boolean;
  onGrab: () => void;
  onDrag: (dx: number, dy: number) => void;
  onRelease: (speed: number) => void;
}) {
  const last = useRef<{ x: number; y: number } | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const trail = useRef<{ x: number; t: number }[]>([]);
  const moved = useRef(false);

  function drop() {
    if (!last.current) return;
    last.current = null;
    const now = performance.now();
    const recent = trail.current.filter((p) => now - p.t < 80);
    const [a, b] = [recent[0], recent[recent.length - 1]];
    const speed = a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0;
    trail.current = [];
    if (moved.current) onRelease(speed);
  }

  return {
    /** Call from onClick: false for the click that only ends a drag. */
    pressed() {
      const dragged = moved.current;
      moved.current = false;
      return !dragged;
    },
    held: last,
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        moved.current = false;
        if (!enabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = last.current = { x: e.clientX, y: e.clientY };
        trail.current = [{ x: e.clientX, t: performance.now() }];
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const from = last.current;
        if (!from) return;
        const { x, y } = start.current;
        if (!moved.current) {
          // A few px of slack, so a press is still a press.
          if (Math.hypot(e.clientX - x, e.clientY - y) < 4) return;
          moved.current = true;
          onGrab();
        }
        trail.current.push({ x: e.clientX, t: performance.now() });
        if (trail.current.length > 12) trail.current.shift();
        onDrag(e.clientX - from.x, e.clientY - from.y);
        last.current = { x: e.clientX, y: e.clientY };
      },
      onPointerUp: drop,
      onPointerCancel: drop,
    },
  };
}
