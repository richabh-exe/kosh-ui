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
  // What changed last, so only a real change replays: the foil being
  // replaced (it fades out over the new one) and how many prints and flips.
  const text = [
    data.title,
    data.subtitle,
    data.serial,
    data.label,
    data.detail,
  ].join("|");
  const [shown, setShown] = useState({
    finish,
    text,
    ghost: "",
    prints: 0,
    inks: 0,
    flips: 0,
    back,
    full: false,
  });
  if (shown.finish !== finish || shown.text !== text || shown.back !== back)
    setShown({
      finish,
      text,
      // Only a change seen at full motion leaves a fading foil behind.
      ghost:
        shown.finish !== finish
          ? level === "full"
            ? shown.finish
            : ""
          : shown.ghost,
      prints: shown.prints + (shown.text !== text ? 1 : 0),
      inks: shown.inks + (shown.finish !== finish ? 1 : 0),
      flips: shown.flips + (shown.back !== back ? 1 : 0),
      back,
      full: level === "full",
    });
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
      data-flip={shown.flips && shown.full ? shown.flips % 2 : undefined}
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
              {shown.ghost && level === "full" && (
                <span
                  key={shown.ghost + shown.prints}
                  className="k-holo__foil k-holo__ghost"
                  data-finish={shown.ghost}
                  onAnimationEnd={() =>
                    setShown((v) => (v.ghost ? { ...v, ghost: "" } : v))
                  }
                />
              )}
              <span
                className="k-holo__top"
                key={"top" + shown.inks}
                data-ink={shown.inks && shown.full ? "" : undefined}
              >
                <span>{data.label}</span>
                <span className="k-holo__star" aria-hidden="true">
                  ✳
                </span>
              </span>
              {reverse ? (
                <span
                  className="k-holo__detail"
                  key={"detail" + shown.prints}
                  data-print={shown.prints && shown.full ? "" : undefined}
                >
                  {data.detail}
                </span>
              ) : (
                <>
                  <svg
                    className="k-holo__seal"
                    key={"seal" + shown.inks}
                    data-ink={shown.inks && shown.full ? "" : undefined}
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
                  <span
                    className="k-holo__copy"
                    key={"copy" + shown.prints}
                    data-print={shown.prints && shown.full ? "" : undefined}
                  >
                    <strong>{data.title}</strong>
                    <span>{data.subtitle}</span>
                  </span>
                </>
              )}
              <span
                className="k-holo__bottom"
                key={"line" + shown.prints}
                data-print={shown.prints && shown.full ? "" : undefined}
              >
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
