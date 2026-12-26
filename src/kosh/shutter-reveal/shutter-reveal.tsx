"use client";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./shutter-reveal.css";

export interface ShutterImage {
  src: string;
  alt: string;
}
export interface ShutterRevealProps extends KoshComponentProps<ShutterImage> {
  direction?: "up" | "down" | "left" | "right";
  strips?: number;
  onLoadError?: (src: string) => void;
}

/**
 * Strip i of n leaves after this delay. The gaps shrink along the wave, so
 * the strips read as one gesture gathering speed, not a metronome.
 */
function delay(i: number, n: number) {
  const t = i / (n - 1);
  return Math.round(220 * (1 - (1 - t) * (1 - t))) + "ms";
}

export function ShutterReveal({
  data,
  direction = "up",
  strips = 9,
  motion,
  tone = "ink",
  className,
  onLoadError,
  onSettle,
}: ShutterRevealProps) {
  const level = useMotionLevel(motion);
  const count = Number.isFinite(strips)
    ? Math.min(16, Math.max(2, Math.round(strips)))
    : 9;
  const [image, setImage] = useState(data);
  const [cover, setCover] = useState<ShutterImage | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const report = useEffectEvent((src: string) => onLoadError?.(src));
  const show = useEffectEvent(() => {
    setCover(level === "full" && failed !== image.src ? image : null);
    setImage({ ...data });
    setFailed(null);
  });
  const settle = useEffectEvent(() => onSettle?.());
  const last = useRef(image);
  const initialFailure = useEffectEvent((src: string) => {
    if (image.src === src) {
      setFailed(src);
      report(src);
    }
  });
  useEffect(() => {
    const first = new Image();
    const src = last.current.src;
    first.onerror = () => initialFailure(src);
    first.src = src;
    return () => {
      first.onerror = null;
    };
  }, []);
  // Decode offscreen. Only the latest requested source can take the stage.
  useEffect(() => {
    if (data.src === image.src) return;
    let stale = false;
    const next = new Image();
    next.src = data.src;
    next.decode().then(
      () => {
        if (!stale) show();
      },
      () => {
        if (!stale) report(data.src);
      },
    );
    return () => {
      stale = true;
    };
  }, [data.src, image.src]);
  useEffect(() => {
    if (last.current === image) return;
    let cancelled = false;
    const animations =
      level === "full"
        ? (root.current?.getAnimations({ subtree: true }) ?? [])
        : [];
    void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (cancelled) return;
      last.current = image;
      setCover(null);
      settle();
    });
    return () => {
      cancelled = true;
    };
  }, [image, level]);
  const alt = data.src === image.src ? data.alt : image.alt;
  const alongY = direction === "up" || direction === "down";
  const reverse = direction === "down" || direction === "right";
  return (
    <div
      ref={root}
      className={["k-shutter", className].filter(Boolean).join(" ")}
      data-motion={level}
      data-tone={tone}
      data-direction={direction}
      role={alt ? "img" : "presentation"}
      aria-label={alt || undefined}
    >
      {failed === image.src ? (
        <span className="k-shutter__error">{alt || "Image unavailable"}</span>
      ) : (
        <span
          key={"base:" + image.src}
          className="k-shutter__base"
          aria-hidden="true"
          data-revealing={cover && level === "full" ? "" : undefined}
          style={{ backgroundImage: "url(" + JSON.stringify(image.src) + ")" }}
        />
      )}
      {cover && level === "full" && (
        <div key={image.src} className="k-shutter__cover" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              className="k-shutter__strip"
              style={
                {
                  "--ks-delay": delay(reverse ? count - 1 - i : i, count),
                } as CSSProperties
              }
            >
              <span
                style={{
                  backgroundImage: "url(" + JSON.stringify(cover.src) + ")",
                  ...(alongY
                    ? { width: count * 100 + "%", left: -100 * i + "%" }
                    : { height: count * 100 + "%", top: -100 * i + "%" }),
                }}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
