"use client";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import "./holo-card.css";

export interface HoloCardData {
  title: string;
  label: string;
  serial: string;
  subtitle?: string;
  detail: string;
}
export interface HoloCardProps extends KoshComponentProps<HoloCardData> {
  finish?: "prism" | "sunset" | "graphite";
  tilt?: number;
  onFlip?: (back: boolean) => void;
}

/** A two-sided pass. Pointer writes stay local to the 3D plane. */
export function HoloCard({
  data,
  finish = "prism",
  tilt = 14,
  motion,
  tone = "ink",
  className,
  onFlip,
  onSettle,
}: HoloCardProps) {
  const level = useMotionLevel(motion);
  const [back, flip] = useState(false);
  const plane = useRef<HTMLSpanElement>(null);
  const strength = Number.isFinite(tilt) ? Math.min(25, Math.max(0, tilt)) : 14;
  const settle = useEffectEvent(() => onSettle?.());
  const key = JSON.stringify([
    back,
    finish,
    data.title,
    data.label,
    data.subtitle,
    data.serial,
    data.detail,
  ]);
  const first = useRef(key);
  useEffect(() => {
    if (first.current === key) return;
    const id = setTimeout(
      () => {
        first.current = key;
        settle();
      },
      level === "full" ? 650 : 0,
    );
    return () => clearTimeout(id);
  }, [key, level]);
  function aim(x: number, y: number) {
    const style = plane.current?.style;
    style?.setProperty("--hc-x", String(x));
    style?.setProperty("--hc-y", String(y));
  }
  function follow(e: PointerEvent<HTMLButtonElement>) {
    if (level !== "full" || e.pointerType === "touch" || !strength) return;
    const box = e.currentTarget.getBoundingClientRect();
    aim(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      ((e.clientY - box.top) / box.height) * 2 - 1,
    );
  }
  function reset() {
    aim(0, 0);
  }
  return (
    <button
      type="button"
      data-motion={level}
      data-tone={tone}
      data-finish={finish}
      className={["k-holo", className].filter(Boolean).join(" ")}
      aria-pressed={back}
      onPointerMove={follow}
      onPointerCancel={reset}
      onPointerLeave={reset}
      onBlur={reset}
      onClick={() => {
        flip(!back);
        onFlip?.(!back);
      }}
    >
      <span
        className="k-holo__plane"
        ref={plane}
        style={{ "--hc-tilt": strength + "deg" } as CSSProperties}
      >
        <span className="k-holo__turn">
          {[false, true].map((reverse) => (
            <span
              key={String(reverse)}
              aria-hidden={reverse !== back}
              className={"k-holo__face" + (reverse ? " k-holo__back" : "")}
            >
              <span className="k-holo__foil" />
              <span className="k-holo__top">
                <span>{data.label}</span>
                <span className="k-holo__star" aria-hidden="true">
                  ✳
                </span>
              </span>
              {reverse ? (
                <span className="k-holo__detail">{data.detail}</span>
              ) : (
                <>
                  <svg
                    className="k-holo__seal"
                    aria-hidden="true"
                    viewBox="-106 -106 212 212"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.15"
                  >
                    {Array.from({ length: 48 }, (_, i) => (
                      <ellipse
                        key={i}
                        cx="30"
                        cy="0"
                        rx="71"
                        ry="32"
                        transform={"rotate(" + i * 7.5 + ")"}
                      />
                    ))}
                  </svg>
                  <span className="k-holo__copy" key={data.title}>
                    <strong>{data.title}</strong>
                    <span>{data.subtitle}</span>
                  </span>
                </>
              )}
              <span className="k-holo__bottom">
                <span>{data.serial}</span>
                <i />
                <span>
                  {reverse ? "Front" : "Flip"} <span aria-hidden="true">↻</span>
                </span>
              </span>
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}
