import { rotation } from "../stage/gl";

/**
 * The geometry of the block, without any drawing. The still on the server and
 * the scene in the browser both use it, so one lies exactly over the other.
 */

/** Height of the tallest possible peak, and depth of the block below zero. */
export const TALL = 0.62;
export const DEEP = 0.2;
export const REST = -0.62;
export const TILT = 0.6;
export const FAR = 6;
const FOV = 0.43;
export const EYE = [0, 0.08, FAR] as const;

/** A narrow frame steps back rather than cutting the corners off. */
export const fieldOfView = (aspect: number) => FOV * Math.max(1, 1.32 / aspect);

/** Half the width and depth of the block. Longer data, longer block. */
export function spanOf(rows: number, columns: number): [number, number] {
  const ratio = Math.max(0.58, Math.min(1.7, Math.sqrt(columns / rows) * 1.02));
  const area = 0.86;
  return [Math.sqrt(area * ratio), Math.sqrt(area / ratio)];
}

/** Where a point of the block lands on the picture, 0 to 1 from the top left. */
export function project(
  [x, y, z]: readonly [number, number, number],
  spin: number,
  tilt: number,
  aspect: number,
) {
  const m = rotation(spin, tilt);
  const p = [0, 1, 2].map(
    (r) => m[r] * x + m[r + 3] * y + m[r + 6] * z - EYE[r],
  );
  const slope = Math.tan(fieldOfView(aspect) / 2) * -p[2];
  return {
    x: (p[0] / slope / aspect) * 0.5 + 0.5,
    y: 0.5 - (p[1] / slope) * 0.5,
    depth: -p[2],
  };
}

/**
 * A curve through four points that never overshoots them: a plain cubic would
 * invent peaks and dips that are not in the data.
 */
function between(a: number, b: number, c: number, d: number, t: number) {
  const slope = (l: number, m: number, r: number) => {
    const [p, q] = [m - l, r - m];
    return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
  };
  const [m1, m2] = [slope(a, b, c), slope(b, c, d)];
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * b +
    (t3 - 2 * t2 + t) * m1 +
    (3 * t2 - 2 * t3) * c +
    (t3 - t2) * m2
  );
}

/** The ground as a grid of heights, 0 to 1, read through that curve. */
export function survey(
  values: number[][],
  min: number,
  max: number,
  wide: number,
  deep: number,
) {
  const rows = Math.max(1, values.length);
  const columns = Math.max(1, ...values.map((row) => row.length));
  const span = max - min || 1;
  const at = (r: number, c: number) => {
    const row = values[Math.max(0, Math.min(rows - 1, r))];
    const v = row?.[Math.max(0, Math.min(columns - 1, c))] ?? min;
    return Math.max(0, Math.min(1, (v - min) / span));
  };
  const across = new Float32Array(rows * wide);
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < wide; i++) {
      const x = (i / (wide - 1)) * (columns - 1);
      const c = Math.min(Math.max(0, columns - 2), Math.floor(x));
      across[r * wide + i] = between(
        at(r, c - 1),
        at(r, c),
        at(r, c + 1),
        at(r, c + 2),
        x - c,
      );
    }
  const land = new Float32Array(wide * deep);
  const row = (r: number, i: number) =>
    across[Math.max(0, Math.min(rows - 1, r)) * wide + i];
  for (let j = 0; j < deep; j++) {
    const y = (j / (deep - 1)) * (rows - 1);
    const r = Math.min(Math.max(0, rows - 2), Math.floor(y));
    for (let i = 0; i < wide; i++)
      land[j * wide + i] = between(
        row(r - 1, i),
        row(r, i),
        row(r + 1, i),
        row(r + 2, i),
        y - r,
      );
  }
  return land;
}
