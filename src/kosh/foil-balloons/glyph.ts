/**
 * Blow up a letter.
 *
 * Two sheets of foil, sealed along the outline of a glyph and filled with
 * gas, bulge like a soap film: the height obeys Poisson's equation, with zero
 * at the seam. Solving it once per character gives the fat strokes, the tight
 * inner corners and the way a wide stroke swells more than a thin one, for
 * any font and any character. No 3D model of the alphabet is needed.
 */

import { pause } from "../stage/gl";

export interface Glyph {
  /** x, y, height, slope x, slope y, seam distance, along the seam, part. */
  vertices: Float32Array;
  indices: Uint32Array;
  /** How far the next character starts, in character heights. */
  advance: number;
  /** The lowest point of the outline, where the ribbon is tied. */
  tail: [number, number];
}

/** Grid rows across the height of a digit. */
const ROWS = 104;
const PAD = 14;
export const STRIDE = 8;

const inkCanvas = () => {
  const canvas = document.createElement("canvas");
  const ink = canvas.getContext("2d", { willReadFrequently: true });
  return ink;
};

function blur(field: Float32Array, step: number) {
  const out = field.slice();
  for (let i = step; i < field.length - step; i++)
    out[i] = field[i] * 0.5 + (field[i - step] + field[i + step]) * 0.25;
  return out;
}

export async function inflate(
  character: string,
  family: string,
): Promise<Glyph | null> {
  const ink = inkCanvas();
  if (!ink) return null;
  // Every character is measured against a digit, so a comma stays small.
  const size = ROWS * 1.36;
  const font = `800 ${size}px ${family}`;
  ink.font = font;
  const box = ink.measureText(character);
  const digit = ink.measureText("0");
  const cap = digit.actualBoundingBoxAscent;
  const fat = size * 0.072;
  const left = Math.ceil(box.actualBoundingBoxLeft + fat / 2) + PAD;
  const width = left + Math.ceil(box.actualBoundingBoxRight + fat / 2) + PAD;
  const top = Math.ceil(box.actualBoundingBoxAscent + fat / 2) + PAD;
  const height = top + Math.ceil(box.actualBoundingBoxDescent + fat / 2) + PAD;
  if (width < PAD * 2 + 3 || height < PAD * 2 + 3)
    return {
      vertices: new Float32Array(),
      indices: new Uint32Array(),
      advance: box.width / cap,
      tail: [0, 0],
    };

  ink.canvas.width = width;
  ink.canvas.height = height;
  ink.font = font;
  ink.lineJoin = ink.lineCap = "round";
  ink.lineWidth = fat;
  ink.fillText(character, left, top);
  ink.strokeText(character, left, top);
  const pixels = ink.getImageData(0, 0, width, height).data;
  let mask = new Float32Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4 + 3] / 255 - 0.5;
  // Foil cannot hold a sharp corner, and a gentle ramp across the edge lets
  // the seam be placed between pixels.
  for (let i = 0; i < 3; i++) mask = blur(blur(mask, 1), width);
  const inside = (i: number) => mask[i] > 0;

  // ---- Solve for the height, squared.
  const cells: number[] = [];
  for (let i = 0; i < mask.length; i++) if (inside(i)) cells.push(i);
  const steps = [-1, 1, -width, width];
  // Where a neighbour is outside, the seam is a fraction of a cell away.
  const reach = new Float32Array(cells.length * 4);
  const total = new Float32Array(cells.length);
  cells.forEach((i, c) => {
    steps.forEach((step, k) => {
      const next = mask[i + step];
      const gap = next > 0 ? 1 : Math.max(0.12, mask[i] / (mask[i] - next));
      reach[c * 4 + k] = next > 0 ? 1 : -gap;
      total[c] += 1 / gap;
    });
  });
  const film = new Float32Array(width * height);
  const source = 4 / (cap * cap);
  for (let pass = 0; pass < 190; pass++) {
    for (let c = 0; c < cells.length; c++) {
      const i = cells[c];
      const at = c * 4;
      let sum = source;
      if (reach[at] > 0) sum += film[i - 1];
      if (reach[at + 1] > 0) sum += film[i + 1];
      if (reach[at + 2] > 0) sum += film[i - width];
      if (reach[at + 3] > 0) sum += film[i + width];
      film[i] += 1.88 * (sum / total[c] - film[i]);
    }
    if (pass % 24 === 23) await pause();
  }

  // ---- Slopes at every grid point inside.
  const slopeX = new Float32Array(film.length);
  const slopeY = new Float32Array(film.length);
  cells.forEach((i, c) => {
    const side = (k: number) => {
      const r = reach[c * 4 + k];
      // Beyond the seam the film carries on downwards.
      return r > 0 ? film[i + steps[k]] : film[i] - film[i] / -r;
    };
    slopeX[i] = ((side(1) - side(0)) / 2) * cap;
    slopeY[i] = (-(side(3) - side(2)) / 2) * cap;
  });

  // ---- The mesh. Whole cells become two triangles; cells the seam crosses
  // are cut along it, so the outline is smooth at any size.
  const vertices: number[] = [];
  const indices: number[] = [];
  const add = (
    x: number,
    y: number,
    lift: number,
    sx: number,
    sy: number,
    part = 0,
  ) => {
    vertices.push(
      (x - left - box.width / 2) / cap,
      (top - cap / 2 - y) / cap,
      lift,
      sx,
      sy,
      lift,
      0,
      part,
    );
    return vertices.length / STRIDE - 1;
  };
  const points = new Int32Array(film.length).fill(-1);
  const point = (i: number) => {
    if (points[i] < 0)
      points[i] = add(
        i % width,
        Math.floor(i / width),
        Math.sqrt(Math.max(0, film[i])),
        slopeX[i],
        slopeY[i],
      );
    return points[i];
  };
  const seams = new Map<number, number>();
  const seam = (a: number, b: number) => {
    const key = Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1);
    let index = seams.get(key);
    if (index === undefined) {
      const t = mask[a] / (mask[a] - mask[b]);
      const inner = mask[a] > 0 ? a : b;
      index = add(
        (a % width) + ((b % width) - (a % width)) * t,
        Math.floor(a / width) +
          (Math.floor(b / width) - Math.floor(a / width)) * t,
        0,
        slopeX[inner],
        slopeY[inner],
      );
      seams.set(key, index);
    }
    return index;
  };
  const next = new Map<number, number>();
  for (let y = 0; y < height - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      const ring = [i, i + width, i + width + 1, i + 1];
      const count = ring.filter(inside).length;
      if (!count) continue;
      const shape: number[] = [];
      let enter = -1;
      let leave = -1;
      ring.forEach((a, k) => {
        const b = ring[(k + 1) % 4];
        if (inside(a)) shape.push(point(a));
        if (inside(a) !== inside(b)) {
          const s = seam(a, b);
          shape.push(s);
          if (inside(a)) leave = s;
          else enter = s;
        }
      });
      for (let k = 1; k < shape.length - 1; k++)
        indices.push(shape[0], shape[k], shape[k + 1]);
      if (count < 4 && enter >= 0) next.set(leave, enter);
    }
  await pause();

  // ---- Walk the seam, so pleats can be spaced evenly along it, and weld on
  // the flat strip where the two sheets are pressed together.
  const RIM = 0.026;
  let tail: [number, number] = [0, 9];
  const walked: { x: number; y: number; along: number }[] = [];
  while (next.size) {
    const [start] = next.keys();
    const loop: number[] = [];
    let at: number | undefined = start;
    while (at !== undefined && next.has(at)) {
      loop.push(at);
      const following: number | undefined = next.get(at);
      next.delete(at);
      at = following;
    }
    if (loop.length < 8) continue;
    const place = (k: number) => {
      const v = loop[(k + loop.length) % loop.length] * STRIDE;
      return [vertices[v], vertices[v + 1]];
    };
    const lengths = [0];
    for (let k = 1; k <= loop.length; k++) {
      const [ax, ay] = place(k - 1);
      const [bx, by] = place(k);
      lengths.push(lengths[k - 1] + Math.hypot(bx - ax, by - ay));
    }
    // A whole number of pleats, so the seam closes without a jump.
    const around = lengths[loop.length];
    const pleats = Math.max(6, Math.round(around * 17));
    const outer: number[] = [];
    const inner: number[] = [];
    for (let k = 0; k <= loop.length; k++) {
      const [x, y] = place(k);
      const [ax, ay] = place(k - 3);
      const [bx, by] = place(k + 3);
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [nx, ny] = [(by - ay) / l, -(bx - ax) / l];
      const along = (lengths[k] / around) * pleats * Math.PI * 2;
      if (k < loop.length) {
        walked.push({ x, y, along });
        if (y < tail[1]) tail = [x, y];
      }
      for (const [list, far] of [
        [inner, 0],
        [outer, 1],
      ] as const) {
        vertices.push(
          x + nx * RIM * far,
          y + ny * RIM * far,
          0,
          nx,
          ny,
          far,
          along,
          1,
        );
        list.push(vertices.length / STRIDE - 1);
      }
      if (k)
        indices.push(
          inner[k - 1],
          outer[k - 1],
          inner[k],
          inner[k],
          outer[k - 1],
          outer[k],
        );
    }
  }
  for (let v = 0; v < vertices.length; v += STRIDE) {
    if (vertices[v + 7] || vertices[v + 2] > 0.24) continue;
    let best = 1e9;
    for (const w of walked) {
      const d = (w.x - vertices[v]) ** 2 + (w.y - vertices[v + 1]) ** 2;
      if (d < best) {
        best = d;
        vertices[v + 6] = w.along;
      }
    }
    vertices[v + 5] = Math.sqrt(best);
  }
  for (let v = 0; v < vertices.length; v += STRIDE)
    if (!vertices[v + 7] && vertices[v + 2] > 0.24) vertices[v + 5] = 1;

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    advance: box.width / cap,
    tail,
  };
}
