"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useCssSettle } from "../motion/use-css-settle";
import { springs } from "../motion/tokens";
import "./magnetic-dock.css";

export interface DockItem {
  id: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  /** CSS background for this icon. */
  color?: string;
}
export interface MagneticDockProps extends KoshComponentProps<
  readonly DockItem[]
> {
  activeId?: string;
  onSelect?: (id: string) => void;
  label?: string;
  magnification?: number;
}

/** How far the lens reaches, in buttons either side of the pointer. */
const REACH = 2.5;

interface Spring {
  value: number;
  velocity: number;
  to: number;
}
type Preset = (typeof springs)[keyof typeof springs];

function step(s: Spring, { stiffness, damping, mass }: Preset, dt: number) {
  // 4 ms slices, as in useSpringValue: a whole frame overshoots stiff springs.
  for (let left = dt; left > 0; left -= 0.004) {
    const h = Math.min(left, 0.004);
    s.velocity +=
      ((-stiffness * (s.value - s.to) - damping * s.velocity) / mass) * h;
    s.value += s.velocity * h;
  }
}
const resting = (s: Spring, precision: number) =>
  Math.abs(s.value - s.to) < precision && Math.abs(s.velocity) < precision * 10;

export function MagneticDock({
  data,
  activeId,
  onSelect,
  label = "Tools",
  magnification = 1.55,
  motion,
  tone = "ink",
  className,
  onSettle,
}: MagneticDockProps) {
  const level = useMotionLevel(motion);
  const [local, setLocal] = useState<string>();
  const selected = activeId ?? local;
  const root = useCssSettle<HTMLDivElement>(selected ?? "", onSettle);
  const zoom = Number.isFinite(magnification)
    ? Math.max(1, Math.min(1.8, magnification))
    : 1.55;
  // One pointer position and one presence drive every icon, so each frame is
  // laid out from a single state and no two icons can disagree mid-flight.
  const lens = useRef({
    x: { value: 0, velocity: 0, to: 0 } as Spring,
    on: { value: 0, velocity: 0, to: 0 } as Spring,
    frame: 0,
    last: 0,
    hovered: false,
    warm: 0,
  });

  function layout() {
    const dock = root.current;
    const s = lens.current;
    if (!dock) return;
    const buttons = Array.from(dock.querySelectorAll<HTMLElement>("button"));
    const arts = buttons.map((b) =>
      b.querySelector<HTMLElement>(".k-dock__lift"),
    );
    const tips = buttons.map((b) =>
      b.querySelector<HTMLElement>(".k-dock__tip"),
    );
    const dots = buttons.map((b) =>
      b.querySelector<HTMLElement>(".k-dock__dot"),
    );
    const doors = Array.from(
      dock.querySelectorAll<HTMLElement>(".k-dock__shelf > i"),
    );
    const presence = Math.max(0, s.on.value);
    const clear = () => {
      for (const el of [...arts, ...tips])
        el?.style.removeProperty("transform");
      for (const el of dots) el?.style.removeProperty("translate");
      for (const el of doors) el.style.removeProperty("transform");
    };
    if (presence < 0.001 && s.on.to === 0) return clear();

    // Read everything first. Buttons never move, so their boxes are layout.
    const origin = dock.getBoundingClientRect().left;
    const boxes = buttons.map((b) => b.getBoundingClientRect());
    if (boxes.some((box) => Math.abs(box.top - boxes[0].top) > 1))
      return clear(); // wrapped rows
    const centers = boxes.map((box) => box.left - origin + box.width / 2);
    const sizes = arts.map((a) => a?.offsetWidth ?? 0);
    const pitch = boxes[0].width || 1;
    const n = buttons.length;

    // Each icon grows on a cosine bell around the pointer.
    const scale = centers.map((c, i) => {
      const d = Math.abs(c - s.x.value) / pitch;
      const bell = d < REACH ? (1 + Math.cos((Math.PI * d) / REACH)) / 2 : 0;
      const off = (buttons[i] as HTMLButtonElement).disabled;
      return 1 + (off ? 0 : (zoom - 1) * bell * presence);
    });
    // Lay the grown icons side by side, gaps growing with their neighbours,
    // so they can never overlap.
    const laid = [centers[0]];
    for (let i = 1; i < n; i++) {
      const gap = centers[i] - centers[i - 1] - (sizes[i] + sizes[i - 1]) / 2;
      laid.push(
        laid[i - 1] +
          (sizes[i - 1] * scale[i - 1]) / 2 +
          (gap * (scale[i - 1] + scale[i])) / 2 +
          (sizes[i] * scale[i]) / 2,
      );
    }
    // Keep the point under the pointer where it is, so the icon you see is
    // the button you would click.
    const x = s.x.value;
    let mapped: number;
    if (x <= centers[0]) mapped = laid[0] + (x - centers[0]) * scale[0];
    else if (x >= centers[n - 1])
      mapped = laid[n - 1] + (x - centers[n - 1]) * scale[n - 1];
    else {
      let j = 0;
      while (centers[j + 1] < x) j++;
      const t = (x - centers[j]) / (centers[j + 1] - centers[j]);
      mapped = laid[j] + t * (laid[j + 1] - laid[j]);
    }
    const anchor = x - mapped;

    const px = (v: number) => Math.round(v * 100) / 100;
    for (let i = 0; i < n; i++) {
      const shift = laid[i] + anchor - centers[i];
      const rise = (scale[i] - 1) * sizes[i];
      const lift = rise * 0.1;
      const art = arts[i];
      if (art)
        art.style.transform = `translate(${px(shift)}px, ${px(-lift)}px) scale(${px(scale[i])})`;
      const tip = tips[i];
      if (tip)
        tip.style.transform = `translate(${px(shift)}px, ${px(-rise - lift)}px)`;
      const dot = dots[i];
      if (dot) dot.style.translate = `${px(shift)}px 0`;
    }
    // The shelf: two halves slide apart to hold the outermost icons.
    const first = laid[0] + anchor - (sizes[0] * scale[0]) / 2;
    const last = laid[n - 1] + anchor + (sizes[n - 1] * scale[n - 1]) / 2;
    const grow = [
      Math.max(0, centers[0] - sizes[0] / 2 - first),
      Math.max(0, last - centers[n - 1] - sizes[n - 1] / 2),
    ];
    if (doors[0]) doors[0].style.transform = `translateX(${px(-grow[0])}px)`;
    if (doors[1]) doors[1].style.transform = `translateX(${px(grow[1])}px)`;
  }

  function tick(now: number) {
    const s = lens.current;
    const dt = s.last ? Math.min(0.064, (now - s.last) / 1000) : 0;
    s.last = now;
    step(s.x, springs.settle, dt);
    // Gather with a little life, let go without a bounce.
    step(s.on, s.on.to > 0 ? springs.pop : springs.settle, dt);
    layout();
    if (resting(s.x, 0.05) && resting(s.on, 0.0005)) {
      s.x.value = s.x.to;
      s.on.value = s.on.to;
      s.x.velocity = s.on.velocity = 0;
      layout();
      s.frame = 0;
      return;
    }
    s.frame = requestAnimationFrame(tick);
  }
  function aim(x: number | null) {
    const s = lens.current;
    if (level !== "full") return;
    if (x === null) s.on.to = 0;
    else {
      // Arriving from outside: start the lens where the pointer is.
      if (s.on.value < 0.05 && s.on.to === 0) {
        s.x.value = x;
        s.x.velocity = 0;
      }
      s.x.to = x;
      s.on.to = 1;
    }
    if (!s.frame) {
      s.last = 0; // the first frame sets the clock
      s.frame = requestAnimationFrame(tick);
    }
  }
  function toDock(clientX: number) {
    return clientX - (root.current?.getBoundingClientRect().left ?? 0);
  }
  function centerOf(el: Element) {
    const box = el.getBoundingClientRect();
    return toDock(box.left + box.width / 2);
  }
  function focusedButton() {
    return root.current?.querySelector("button:focus-visible") ?? null;
  }

  // Back to rest whenever the level, size or contents change.
  useEffect(() => {
    const s = lens.current;
    const dock = root.current;
    return () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
      s.on.value = s.on.to = 0;
      s.on.velocity = 0;
      s.hovered = false;
      clearTimeout(s.warm);
      dock?.removeAttribute("data-warm");
      if (dock) {
        for (const el of dock.querySelectorAll<HTMLElement>(
          ".k-dock__lift, .k-dock__tip, .k-dock__shelf > i",
        ))
          el.style.removeProperty("transform");
        for (const el of dock.querySelectorAll<HTMLElement>(".k-dock__dot"))
          el.style.removeProperty("translate");
      }
    };
  }, [root, level, zoom, data.length]);

  function enter() {
    const s = lens.current;
    s.hovered = true;
    clearTimeout(s.warm);
    // After the first label has faded in, the next ones switch instantly.
    s.warm = window.setTimeout(
      () => root.current?.setAttribute("data-warm", ""),
      160,
    );
  }
  function leave() {
    const s = lens.current;
    s.hovered = false;
    clearTimeout(s.warm);
    root.current?.removeAttribute("data-warm");
    const focused = focusedButton();
    aim(focused ? centerOf(focused) : null);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") return;
    if (!lens.current.hovered) enter();
    aim(toDock(e.clientX));
  }
  function blur(e: FocusEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    if (!lens.current.hovered) aim(null);
  }
  // The magnified icon rises above its button. A click on that part lands on
  // the dock's reach area, so pass it to the button underneath.
  function reach(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const top = e.currentTarget.getBoundingClientRect().top;
    if (e.clientY >= top) return;
    const hit = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
    ).find((b) => {
      const box = b.getBoundingClientRect();
      return e.clientX >= box.left && e.clientX < box.right;
    });
    hit?.click();
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
    );
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i === -1) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length;
    buttons[next].focus();
  }
  if (!data.length) return null;
  return (
    <div
      role="group"
      aria-label={label}
      ref={root}
      data-tone={tone}
      data-motion={level}
      className={["k-dock", className].filter(Boolean).join(" ")}
      style={
        {
          width: data.length * 68 + 20,
          "--kd-reach": Math.round((zoom - 1) * 57 + 8) + "px",
        } as CSSProperties
      }
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") enter();
      }}
      onPointerMove={move}
      onPointerLeave={leave}
      onPointerCancel={leave}
      onBlur={blur}
      onClick={reach}
      onKeyDown={navigate}
    >
      <span className="k-dock__shelf" aria-hidden="true">
        <i />
        <i />
      </span>
      {data.map((item) => (
        <button
          type="button"
          key={item.id}
          aria-label={item.label}
          disabled={item.disabled}
          aria-pressed={item.id === selected}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible"))
              aim(centerOf(e.currentTarget));
          }}
          onClick={() => {
            if (activeId === undefined) setLocal(item.id);
            onSelect?.(item.id);
          }}
        >
          <span className="k-dock__lift" aria-hidden="true">
            <span className="k-dock__icon" style={{ background: item.color }}>
              {item.icon}
            </span>
          </span>
          <span className="k-dock__tip" aria-hidden="true">
            {item.label}
          </span>
          <span className="k-dock__dot" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
