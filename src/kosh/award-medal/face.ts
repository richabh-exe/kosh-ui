/**
 * What is struck into the medal, as a signed distance field: how far each
 * point is from the edge of the raised metal, positive inside it. The shader
 * turns distance into a rounded bevel, a shadow and the way enamel climbs a
 * wall, all of it sharp at any size. A plain height map would show 8-bit
 * steps in every curved highlight.
 */

import { pause } from "../stage/gl";

export type MedalShape = "round" | "hexagon" | "bloom";

export interface MedalFace {
  title: string;
  value: string;
  detail: string;
  emblem?: string;
}

export const SIZE = 704;
/** Radius of the ring between the lettering and the centre. */
export const RING = 0.665;

/** Distance from the centre to the outline, at an angle. */
export function outline(shape: MedalShape, angle: number) {
  if (shape === "hexagon") {
    // A hexagon with softened corners: a rounded maximum of its six sides.
    let sum = 0;
    for (let i = 0; i < 6; i++) {
      const c = Math.cos(angle - (i * Math.PI) / 3 - Math.PI / 6);
      if (c > 0) sum += (c / 0.9) ** 22;
    }
    return sum ** (-1 / 22);
  }
  if (shape === "bloom") return 0.965 + 0.035 * Math.cos(angle * 12);
  return 1;
}

/** The largest circle every outline contains. Lettering is laid out in it. */
export const room = (shape: MedalShape) =>
  shape === "hexagon" ? 0.93 : shape === "bloom" ? 0.96 : 1;

type Ink = CanvasRenderingContext2D;

function star(ink: Ink, x: number, y: number, r: number) {
  ink.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 ? r * 0.44 : r;
    ink.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ink.closePath();
  ink.fill();
}

/** Letters around the rim. `bottom` reads left to right along the lower arc. */
function arc(
  ink: Ink,
  text: string,
  font: (size: number) => string,
  radius: number,
  size: number,
  limit: number,
  bottom = false,
) {
  if (!text) return 0;
  const gap = 0.16;
  const measure = (s: number) => {
    ink.font = font(s);
    return [...text].map((c) => ink.measureText(c).width + s * gap);
  };
  let widths = measure(size);
  let sweep = widths.reduce((a, b) => a + b, 0) / radius;
  if (sweep > limit) {
    size *= limit / sweep;
    widths = measure(size);
    sweep = limit;
  }
  let at = -sweep / 2;
  [...text].forEach((letter, i) => {
    const middle = at + widths[i] / radius / 2;
    at += widths[i] / radius;
    ink.save();
    if (bottom) {
      ink.rotate(-middle);
      ink.translate(0, radius);
    } else {
      ink.rotate(middle);
      ink.translate(0, -radius);
    }
    ink.fillText(letter, 0, 0);
    ink.restore();
  });
  return sweep;
}

function fit(
  ink: Ink,
  text: string,
  font: (size: number) => string,
  size: number,
  width: number,
) {
  ink.font = font(size);
  const wide = ink.measureText(text).width;
  if (wide > width) ink.font = font((size * width) / wide);
  // Centre on the glyphs themselves, not on the line box around them.
  const box = ink.measureText(text);
  return (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
}

function front(
  ink: Ink,
  face: MedalFace,
  scale: number,
  font: (size: number) => string,
) {
  const r = (SIZE / 2) * scale;
  ink.lineWidth = r * 0.026;
  ink.beginPath();
  ink.arc(0, 0, r * RING, 0, Math.PI * 2);
  ink.stroke();

  const band = r * 0.79;
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  const top = arc(ink, face.title.toUpperCase(), font, band, r * 0.135, 3.4);
  const low = arc(
    ink,
    face.detail.toUpperCase(),
    font,
    band,
    r * 0.105,
    1.9,
    true,
  );
  // Stars sit halfway between the two lines, or fill the arc without them.
  if (low) {
    const middle = (top / 2 + (Math.PI - low / 2)) / 2;
    for (const side of [-1, 1])
      star(
        ink,
        Math.sin(middle * side) * band,
        -Math.cos(middle) * band,
        r * 0.055,
      );
  } else {
    const from = top / 2 + 0.22;
    const count = Math.max(1, Math.floor((Math.PI - from) / 0.2));
    for (let i = 0; i <= count * 2; i++) {
      const a = from + ((Math.PI * 2 - from * 2) * i) / (count * 2);
      ink.beginPath();
      ink.arc(
        Math.sin(a) * band,
        -Math.cos(a) * band,
        r * 0.018,
        0,
        Math.PI * 2,
      );
      ink.fill();
    }
  }

  if (face.emblem) {
    // A 24 × 24 icon path, the size every icon set draws at.
    ink.save();
    const scale = (r * 0.8) / 24;
    ink.scale(scale, scale);
    ink.translate(-12, -12);
    ink.fill(new Path2D(face.emblem));
    ink.restore();
  } else if (face.value) {
    ink.textBaseline = "alphabetic";
    const y = fit(ink, face.value, font, r * 0.74, r * 1.02);
    ink.fillText(face.value, 0, y);
  }
}

function back(ink: Ink, lines: string[], font: (size: number) => string) {
  const r = SIZE / 2;
  ink.textAlign = "center";
  ink.textBaseline = "alphabetic";
  const shown = lines.slice(0, 4);
  const step = r * 0.27;
  shown.forEach((line, i) => {
    const y = (i - (shown.length - 1) / 2) * step;
    const room = 2 * Math.sqrt(Math.max(0, 0.56 - (y / r) ** 2)) * r;
    const middle = fit(ink, line, font, r * (i === 0 ? 0.19 : 0.14), room);
    ink.fillText(line, 0, y + middle);
  });
  ink.lineWidth = r * 0.012;
  ink.beginPath();
  ink.arc(0, 0, r * 0.83, 0, Math.PI * 2);
  ink.stroke();
}

/** Squared distance to the nearest seed, one row or column at a time. */
function sweep(
  f: Float32Array,
  offset: number,
  stride: number,
  n: number,
  v: Int32Array,
  z: Float32Array,
  g: Float32Array,
) {
  for (let q = 0; q < n; q++) g[q] = f[offset + q * stride];
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const p = v[k];
      s = (g[q] + q * q - g[p] - p * p) / (2 * q - 2 * p);
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    f[offset + q * stride] = (q - p) * (q - p) + g[p];
  }
}

/** Felzenszwalb and Huttenlocher's exact transform, seeded by coverage. */
async function distance(cover: Uint8ClampedArray, inside: boolean) {
  const n = SIZE;
  const f = new Float32Array(n * n);
  for (let i = 0; i < f.length; i++) {
    const a = cover[i * 4] / 255;
    const c = inside ? 1 - a : a;
    // A half-covered pixel is half a pixel from the edge: sub-pixel accuracy.
    f[i] = c >= 1 ? 0 : c <= 0 ? 1e10 : Math.max(0, 0.5 - c) ** 2;
  }
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const g = new Float32Array(n);
  // A few milliseconds at a time: this runs while the page is in use.
  for (let i = 0; i < n * 2; i++) {
    if (i < n) sweep(f, i, n, n, v, z, g);
    else sweep(f, (i - n) * n, 1, n, v, z, g);
    if (i % 96 === 95) await pause();
  }
  return f;
}

export async function drawField(
  side: { front: MedalFace; shape: MedalShape } | { back: string[] },
  family: string,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ink = canvas.getContext("2d", { willReadFrequently: true });
  const field = new Float32Array(SIZE * SIZE).fill(-1);
  if (!ink) return field;
  ink.fillStyle = "#000";
  ink.fillRect(0, 0, SIZE, SIZE);
  ink.fillStyle = ink.strokeStyle = "#fff";
  ink.translate(SIZE / 2, SIZE / 2);
  const font = (size: number) => `800 ${size}px ${family}`;
  if ("front" in side) front(ink, side.front, room(side.shape), font);
  else back(ink, side.back, font);

  const cover = ink.getImageData(0, 0, SIZE, SIZE).data;
  await pause();
  const outer = await distance(cover, false);
  const inner = await distance(cover, true);
  const unit = 2 / SIZE;
  for (let i = 0; i < field.length; i++)
    field[i] = (Math.sqrt(inner[i]) - Math.sqrt(outer[i])) * unit;
  await pause();
  // Distance has a crease along the middle of every stroke. Struck metal
  // does not: a small blur rounds it off.
  const soft = new Float32Array(field.length);
  for (const step of [1, SIZE]) {
    const from = step === 1 ? field : soft.slice();
    for (let i = step * 2; i < field.length - step * 2; i++)
      soft[i] =
        from[i] * 0.375 +
        (from[i - step] + from[i + step]) * 0.25 +
        (from[i - step * 2] + from[i + step * 2]) * 0.0625;
    await pause();
  }
  return soft;
}
