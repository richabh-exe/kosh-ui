import { toLinear } from "../stage/gl";
import { DEEP, project, REST, spanOf, survey, TALL, TILT } from "./land";

export const ASPECT = 1.5;
const [WIDE, TALLNESS] = [900, 600];

const toByte = (c: number) =>
  Math.round(
    255 *
      (c <= 0.0031308
        ? c * 12.92
        : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055),
  );
const paint = (rgb: number[], light: number) =>
  "#" +
  rgb
    .map((c) =>
      Math.max(0, Math.min(255, toByte(c * light)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

/** The same block from the same camera, as flat facets. */
export function TerrainStill({
  values,
  min,
  max,
  colors,
  base,
}: {
  values: number[][];
  min: number;
  max: number;
  colors: string[];
  base: string;
}) {
  const [nx, nz] = [27, 15];
  const rows = Math.max(2, values.length);
  const columns = Math.max(2, ...values.map((row) => row.length));
  const [w, d] = spanOf(rows, columns);
  const land = survey(values, min, max, nx, nz);
  const stops = colors.map(toLinear);
  const ramp = (h: number) => {
    const x = Math.max(0, Math.min(1, h)) * (stops.length - 1);
    const k = Math.min(Math.max(0, stops.length - 2), Math.floor(x));
    const b = stops[Math.min(stops.length - 1, k + 1)];
    return stops[k].map(
      (c, i) =>
        (Math.cbrt(c) + (Math.cbrt(b[i]) - Math.cbrt(c)) * (x - k)) ** 3,
    );
  };
  const spot = (i: number, j: number) =>
    [
      ((i / (nx - 1)) * 2 - 1) * w,
      land[j * nx + i] * TALL,
      ((j / (nz - 1)) * 2 - 1) * d,
    ] as const;
  const see = (p: readonly [number, number, number]) => {
    const s = project(p, REST, TILT, ASPECT);
    return {
      text: `${Math.round(s.x * WIDE * 10) / 10} ${Math.round(s.y * TALLNESS * 10) / 10}`,
      depth: s.depth,
    };
  };
  const outline = (points: { text: string }[]) =>
    "M" + points.map((p) => p.text).join("L") + "Z";

  const facets: { d: string; fill: string; depth: number }[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const corners = [
        spot(i, j),
        spot(i + 1, j),
        spot(i + 1, j + 1),
        spot(i, j + 1),
      ];
      const [a, b, c] = corners;
      // Facing the lamp or not, from two edges of the facet.
      const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
      const [vy, vz] = [c[1] - b[1], c[2] - b[2]];
      const n = [-uy / ux, 1, -vy / vz];
      const l = Math.hypot(...n);
      const lamp = Math.max(0, (n[0] * -0.72 + n[1] * 0.68 + n[2] * -0.1) / l);
      const seen = corners.map(see);
      const height = corners.reduce((sum, p) => sum + p[1], 0) / 4 / TALL;
      facets.push({
        d: outline(seen),
        fill: paint(ramp(height), 0.44 + lamp * 0.72),
        // Rounded: the order becomes the order in the HTML, and two engines
        // can differ in the last digit of a sine.
        depth: Math.round(seen.reduce((sum, p) => sum + p.depth, 0) * 1e4),
      });
    }
  facets.sort((a, b) => b.depth - a.depth);

  // Only the two sides that face this camera.
  const body = toLinear(base);
  const front = Array.from({ length: nx }, (_, i) => spot(i, nz - 1));
  const side = Array.from({ length: nz }, (_, j) => spot(nx - 1, j));
  const wall = (top: (readonly [number, number, number])[]) =>
    outline(
      [
        ...top,
        ...[...top].reverse().map((p) => [p[0], -DEEP, p[2]] as const),
      ].map(see),
    );
  const floor = [
    [-w, -DEEP, -d],
    [w, -DEEP, -d],
    [w, -DEEP, d],
    [-w, -DEEP, d],
  ] as const;
  return (
    <svg viewBox={`0 0 ${WIDE} ${TALLNESS}`} aria-hidden="true">
      <path
        d={outline(floor.map(see))}
        fill="#0b1030"
        fillOpacity="0.1"
        stroke="#0b1030"
        strokeOpacity="0.05"
        strokeWidth="26"
        strokeLinejoin="round"
      />
      {facets.map((f, i) => (
        <path key={i} d={f.d} fill={f.fill} stroke={f.fill} strokeWidth="0.8" />
      ))}
      <path d={wall(side)} fill={paint(body, 0.52)} />
      <path d={wall(front)} fill={paint(body, 0.86)} />
    </svg>
  );
}
