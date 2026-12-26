"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { MotionLevel } from "../motion/types";
import { useHydrated } from "../motion/use-reduced-motion";
import type { SceneFactory, StageScene } from "./gl";

export interface StageOptions<TInput, TScene extends StageScene<TInput>> {
  level: MotionLevel;
  /** Everything the scene draws. Plain data: it is compared by value. */
  input: TInput;
  /** Import the scene. Runs once, the first time the canvas is near view. */
  load: () => Promise<SceneFactory<TInput, TScene>>;
  /** Fires when the scene comes to rest after an update. */
  onRest?: () => void;
  /** Longest canvas side in device pixels. Default 1400. */
  limit?: number;
}

export interface Stage<TScene> {
  canvas: RefObject<HTMLCanvasElement | null>;
  scene: RefObject<TScene | null>;
  /** Render the canvas only while this is true. */
  live: boolean;
  /** The first frame is on screen, so the still can step aside. */
  ready: boolean;
  /** Ask for frames after changing the scene directly. */
  wake: () => void;
}

/**
 * Runs a WebGL scene the way Kosh UI runs any motion: as a layer over
 * something finished.
 *
 *  - The server renders a still. The scene only exists at the "full" level,
 *    and its code is downloaded the first time the canvas nears the screen.
 *  - It draws while something moves and then stops. No idle loop, nothing
 *    while off screen, nothing in a hidden tab.
 *  - No WebGL, a failed shader or a lost context all end the same way: the
 *    still comes back.
 */
export function useStage<TInput, TScene extends StageScene<TInput>>({
  level,
  input,
  load,
  onRest,
  limit = 1400,
}: StageOptions<TInput, TScene>): Stage<TScene> {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TScene | null>(null);
  const loop = useRef({ frame: 0, last: 0, visible: false, owed: false });
  const hydrated = useHydrated();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const live = hydrated && level === "full" && !failed;

  const key = JSON.stringify(input);
  const latest = useEffectEvent(() => input);
  const fetchScene = useEffectEvent(load);
  const rest = useEffectEvent(() => onRest?.());

  const step = useCallback(function step(now: number) {
    const l = loop.current;
    const current = scene.current;
    l.frame = 0;
    if (!current || !l.visible || document.hidden) return;
    // A dropped frame must not become a jump.
    const dt = Math.min(0.05, Math.max(0, (now - l.last) / 1000));
    l.last = now;
    if (current.frame(dt)) l.frame = requestAnimationFrame(step);
    else canvas.current?.dispatchEvent(new Event("k-rest"));
  }, []);

  const wake = useCallback(() => {
    const l = loop.current;
    if (l.frame || !scene.current || !l.visible || document.hidden) return;
    l.last = performance.now();
    l.frame = requestAnimationFrame(step);
  }, [step]);

  useEffect(() => {
    const target = canvas.current;
    if (!live || !target) return;
    const l = loop.current;
    let closed = false;
    let started = false;

    const fit = () => {
      const box = target.getBoundingClientRect();
      // Offset sizes ignore transforms, such as a parent scaling in.
      const width = target.offsetWidth || box.width;
      const height = target.offsetHeight || box.height;
      if (!width || !height) return;
      const ratio = Math.min(
        2,
        window.devicePixelRatio || 1,
        limit / Math.max(width, height),
      );
      const w = Math.max(1, Math.round(width * ratio));
      const h = Math.max(1, Math.round(height * ratio));
      if (target.width === w && target.height === h) return;
      target.width = w;
      target.height = h;
      // Resizing clears the canvas, so draw again before it is seen.
      scene.current?.resize(w, h);
      scene.current?.frame(0);
      wake();
    };
    const settled = () => {
      if (!l.owed) return;
      l.owed = false;
      rest();
    };
    const fail = () => {
      if (closed) return;
      setReady(false);
      setFailed(true);
      settled();
    };
    const start = async () => {
      try {
        // Scenes that draw lettering need the page's font, not a stand-in.
        const [create] = await Promise.all([
          fetchScene(),
          document.fonts?.ready,
        ]);
        if (closed) return;
        fit();
        const made = await create(target, latest(), wake);
        if (closed) return made?.dispose();
        if (!made) return fail();
        scene.current = made;
        made.resize(target.width, target.height);
        // The data may have changed while the shaders compiled.
        made.update(latest());
        made.frame(0);
        setReady(true);
        wake();
      } catch {
        fail();
      }
    };

    const seen = new IntersectionObserver(
      ([entry]) => {
        l.visible = Boolean(entry?.isIntersecting);
        if (!l.visible) return;
        if (!started) {
          started = true;
          void start();
        } else wake();
      },
      { rootMargin: "120px" },
    );
    const sized = new ResizeObserver(fit);
    seen.observe(target);
    sized.observe(target);
    target.addEventListener("webglcontextlost", fail);
    target.addEventListener("k-rest", settled);
    document.addEventListener("visibilitychange", wake);
    return () => {
      closed = true;
      seen.disconnect();
      sized.disconnect();
      target.removeEventListener("webglcontextlost", fail);
      target.removeEventListener("k-rest", settled);
      document.removeEventListener("visibilitychange", wake);
      cancelAnimationFrame(l.frame);
      l.frame = 0;
      l.visible = false;
      scene.current?.dispose();
      scene.current = null;
      setReady(false);
    };
  }, [live, limit, wake]);

  // New data. The still shows it at once; the scene travels to it.
  const shown = useRef(key);
  useEffect(() => {
    if (shown.current === key) return;
    shown.current = key;
    if (scene.current) {
      loop.current.owed = true;
      scene.current.update(latest());
      wake();
    } else rest();
  }, [key, wake]);

  return { canvas, scene, live, ready: ready && live, wake };
}
