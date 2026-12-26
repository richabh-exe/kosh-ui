"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { KoshComponentProps } from "../motion/types";
import { useMotionLevel } from "../motion/use-motion-level";
import { useDrag } from "../stage/use-drag";
import { StageStill } from "../stage/still";
import { useStage } from "../stage/use-stage";
import "../stage/stage.css";
import { project, REST, spanOf, survey, TALL, TILT } from "./land";
import { ASPECT, TerrainStill } from "./still";
import type { TerrainInput, TerrainScene } from "./terrain";
import "./data-terrain.css";

export interface TerrainData {
  /** One list per row, back row first. */
  values: number[][];
  /** Names for the rows and columns, used when a point is inspected. */
  rows: string[];
  columns: string[];
}

const palettes = {
  cobalt: {
    colors: ["#dfe8ff", "#8fb0ff", "#3f63f0", "#1b2fa8", "#ff6a3d"],
    base: "#cfd6ea",
  },
  ember: {
    colors: ["#fff1df", "#ffc37a", "#ff7a45", "#b3261e", "#4a0f2b"],
    base: "#e9d9c7",
  },
  atlas: {
    colors: ["#e9f3e6", "#a9cf9a", "#4f9a63", "#c9a36a", "#fbf6ee"],
    base: "#a08c74",
  },
  night: {
    colors: ["#1c2a63", "#2f57e8", "#5fd4ff", "#fff2b0"],
    base: "#24306a",
  },
} as const;

export interface DataTerrainProps extends Omit<
  KoshComponentProps<TerrainData>,
  "tone"
> {
  /** What the values measure. Read out, and shown with an inspected point. */
  label: string;
  /** A named palette, or colours from low to high and a colour for the block. */
  palette?: keyof typeof palettes | { colors: string[]; base: string };
  /** The value at ground level. Default 0. */
  min?: number;
  /** The value at the tallest peak. Default: the largest value shown. Set it
   * when two datasets should be compared by height. */
  max?: number;
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** Inspect points by pointing or with the arrow keys. Default true. */
  inspect?: boolean;
  /** Adds a "View as table" disclosure with every value. Default false. */
  showTable?: boolean;
}

type Point = [row: number, column: number];

/**
 * A table of numbers as a landscape. Peaks are high values, contour lines
 * mark every tenth of the range, and new data reshapes the ground from where
 * it stands. Drag to turn it; point or use the arrow keys to read a value.
 */
export function DataTerrain({
  data,
  label,
  palette = "cobalt",
  min = 0,
  max,
  motion,
  onSettle,
  className,
  format,
  locale = "en-US",
  inspect = true,
  showTable = false,
}: DataTerrainProps) {
  const level = useMotionLevel(motion);
  const { values, rows, columns } = data;
  const flat = values.flat().filter(Number.isFinite);
  const top = max ?? (flat.length ? Math.max(...flat) : 1);
  const look = typeof palette === "string" ? palettes[palette] : palette;
  const input: TerrainInput = {
    values,
    min,
    max: top,
    colors: [...look.colors],
    base: look.base,
  };
  const { canvas, scene, live, ready, wake } = useStage<
    TerrainInput,
    TerrainScene
  >({
    level,
    input,
    load: () => import("./terrain").then((m) => m.createTerrain),
    onRest: onSettle,
  });

  const [active, setActive] = useState<Point | null>(null);
  const [tip, setTip] = useState({ x: 0, y: 0 });
  const root = useRef<HTMLDivElement>(null);
  const [row, column] = active ?? [0, 0];
  const value = values[row]?.[column];
  // Data can shrink under an open inspection.
  const point = active && value !== undefined ? active : null;

  const print = (n: number) =>
    new Intl.NumberFormat(
      locale,
      format ?? { maximumFractionDigits: 1 },
    ).format(n);

  /** Where a point is, on the scene or on the still. */
  function find([r, c]: Point) {
    if (scene.current) return scene.current.place(r, c);
    const [m, n] = [Math.max(2, rows.length), Math.max(2, columns.length)];
    const [w, d] = spanOf(values.length, columns.length);
    const land = survey(values, min, top, n, m);
    return project(
      [
        ((c / (n - 1)) * 2 - 1) * w,
        land[r * n + c] * TALL,
        ((r / (m - 1)) * 2 - 1) * d,
      ],
      REST,
      TILT,
      ASPECT,
    );
  }
  function show(next: Point | null) {
    setActive(next);
    if (next) setTip(find(next));
  }
  const [markRow, markColumn] = point ?? [-1, -1];
  useEffect(() => {
    scene.current?.mark(markRow < 0 ? null : [markRow, markColumn]);
    wake();
  }, [scene, wake, ready, markRow, markColumn]);

  const { held, handlers } = useDrag({
    enabled: ready,
    onGrab: () => {
      setActive(null);
      scene.current?.grab();
    },
    onDrag: (dx, dy) => {
      scene.current?.drag(dx, dy);
      wake();
    },
    onRelease: (speed) => {
      scene.current?.release(speed * 0.008);
      wake();
    },
  });
  function turn(by: number) {
    setActive(null);
    scene.current?.turn(by);
    wake();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") return show(null);
    const move = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    }[e.key];
    if (!move) return;
    e.preventDefault();
    if (!point) {
      // Start from the highest point: it is what the eye went to.
      const best = Math.max(...flat);
      const r = values.findIndex((line) => line.includes(best));
      return show([Math.max(0, r), Math.max(0, values[r]?.indexOf(best) ?? 0)]);
    }
    show([
      Math.max(0, Math.min(values.length - 1, row + move[0])),
      Math.max(0, Math.min(columns.length - 1, column + move[1])),
    ]);
  }

  const peak = flat.length ? Math.max(...flat) : 0;
  const peakRow = values.findIndex((line) => line.includes(peak));
  const peakColumn = values[peakRow]?.indexOf(peak) ?? 0;
  const said = point
    ? `${rows[row]}, ${columns[column]}: ${print(value ?? 0)}`
    : "";
  return (
    <div
      ref={root}
      className={["k-terrain", className].filter(Boolean).join(" ")}
      data-motion={level}
    >
      <div
        className="k-stage k-terrain__stage"
        data-ready={ready || undefined}
        data-grab={ready || undefined}
        role="img"
        aria-label={`${label}. Highest: ${rows[peakRow] ?? ""}, ${columns[peakColumn] ?? ""}, ${print(peak)}.${inspect ? " Use the arrow keys to read values." : ""}`}
        tabIndex={inspect ? 0 : undefined}
        onKeyDown={inspect ? onKeyDown : undefined}
        onBlur={() => show(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !held.current) show(null);
        }}
        {...handlers}
        onPointerMove={(e) => {
          handlers.onPointerMove(e);
          const current = scene.current;
          if (!inspect || !current || held.current) return;
          const box = e.currentTarget.getBoundingClientRect();
          const next = current.pick(
            ((e.clientX - box.left) / box.width) * 2 - 1,
            1 - ((e.clientY - box.top) / box.height) * 2,
          );
          if (next?.[0] === point?.[0] && next?.[1] === point?.[1]) return;
          show(next);
        }}
      >
        <StageStill
          level={level}
          input={input}
          draw={(drawn) => <TerrainStill {...drawn} />}
        />
        {live && (
          <canvas
            ref={canvas}
            className="k-stage__canvas"
            data-fade=""
            aria-hidden="true"
          />
        )}
        {point && (
          <span
            className="k-terrain__tip"
            aria-hidden="true"
            data-side={
              tip.x > 0.72 ? "left" : tip.x < 0.28 ? "right" : undefined
            }
            style={
              {
                left: `${tip.x * 100}%`,
                top: `${tip.y * 100}%`,
              } as CSSProperties
            }
          >
            <b>{print(value ?? 0)}</b>
            <span>
              {rows[row]}, {columns[column]}
            </span>
          </span>
        )}
      </div>
      <p className="k-sr-only" aria-live="polite">
        {said}
      </p>
      {ready && (
        <div className="k-terrain__turn">
          {[
            ["Turn left", -0.6, "M10 3 5 8l5 5"],
            ["Turn right", 0.6, "m6 3 5 5-5 5"],
          ].map(([name, by, path]) => (
            <button
              key={name}
              type="button"
              aria-label={name as string}
              onClick={() => turn(by as number)}
            >
              <svg
                viewBox="0 0 16 16"
                width="16"
                height="16"
                aria-hidden="true"
              >
                <path
                  d={path as string}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ))}
        </div>
      )}
      {showTable && (
        <details className="k-terrain__table">
          <summary>View as table</summary>
          <div tabIndex={0} role="region" aria-label={`${label}, as a table`}>
            <table>
              <thead>
                <tr>
                  <td />
                  {columns.map((name) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {values.map((line, r) => (
                  <tr key={rows[r]}>
                    <th scope="row">{rows[r]}</th>
                    {line.map((n, c) => (
                      <td key={columns[c]}>{print(n)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
