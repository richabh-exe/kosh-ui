/**
 * The small amount of WebGL plumbing the Kosh UI 3D components share.
 *
 * There is no 3D library here on purpose. Each scene needs one or two
 * programs, a mesh and a light: a few kilobytes, where a general-purpose
 * engine starts at over a hundred.
 */

/** What a component's scene module returns. `useStage` drives it. */
export interface StageScene<TInput> {
  /** New data or options. The scene moves toward them over its next frames. */
  update(input: TInput): void;
  /** The canvas changed size. Width and height are in device pixels. */
  resize(width: number, height: number): void;
  /**
   * Advance by `dt` seconds and draw. Return true while anything still moves:
   * returning false lets the loop stop, so a settled scene costs nothing.
   */
  frame(dt: number): boolean;
  dispose(): void;
}

export type SceneFactory<TInput, TScene extends StageScene<TInput>> = (
  canvas: HTMLCanvasElement,
  input: TInput,
  /** Ask for frames again, when work finishes outside the loop. */
  wake: () => void,
) => Promise<TScene | null>;

/** Let the browser breathe between slices of heavy work. */
export const pause = () => new Promise<void>((next) => setTimeout(next, 0));

export function getContext(canvas: HTMLCanvasElement) {
  return canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: "low-power",
    // Without a GPU these scenes would run on the processor and hold up the
    // page. The still is the better picture there.
    failIfMajorPerformanceCaveat: true,
  });
}

export interface Program {
  use(): void;
  /** Uniform locations, looked up once. */
  at(name: string): WebGLUniformLocation | null;
  dispose(): void;
}

/**
 * Compile and link without freezing the page.
 *
 * Asking a driver for COMPILE_STATUS waits for the compiler, which on Windows
 * can hold the main thread for hundreds of milliseconds. With
 * KHR_parallel_shader_compile the driver works in the background and we look
 * again next frame. Without it, this is an ordinary compile.
 */
export async function buildProgram(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
): Promise<Program | null> {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ].map(([type, source]) => {
    const shader = gl.createShader(type as number)!;
    gl.shaderSource(shader, source as string);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);

  if (parallel) {
    while (
      !gl.isContextLost() &&
      !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)
    )
      await new Promise((next) => setTimeout(next, 12));
  }
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  if (!linked && !gl.isContextLost() && process.env.NODE_ENV !== "production")
    console.error(
      "Kosh UI: shader failed to build.",
      gl.getProgramInfoLog(program),
      ...shaders.map((shader) => gl.getShaderInfoLog(shader)),
    );
  shaders.forEach((shader) => gl.deleteShader(shader));
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }

  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at(name) {
      let place = places.get(name);
      if (place === undefined) {
        place = gl.getUniformLocation(program, name);
        places.set(name, place);
      }
      return place;
    },
    dispose: () => gl.deleteProgram(program),
  };
}

// ---- Springs ---------------------------------------------------------------

export interface Spring {
  value: number;
  velocity: number;
  to: number;
}

export const spring = (value: number): Spring => ({
  value,
  velocity: 0,
  to: value,
});

/**
 * Advance a spring by `dt` seconds. Returns true while it still moves.
 * Integrated in 4 ms slices, like `useSpringValue`: a stiff spring stepped a
 * whole frame at a time overshoots wildly after a dropped frame.
 */
export function stepSpring(
  s: Spring,
  dt: number,
  stiffness: number,
  damping: number,
  precision = 0.0005,
) {
  let left = dt;
  while (left > 0) {
    const h = Math.min(left, 0.004);
    s.velocity += (-stiffness * (s.value - s.to) - damping * s.velocity) * h;
    s.value += s.velocity * h;
    left -= h;
  }
  if (
    Math.abs(s.value - s.to) < precision &&
    Math.abs(s.velocity) < precision * 10
  ) {
    s.value = s.to;
    s.velocity = 0;
    return false;
  }
  return true;
}

// ---- Colour ----------------------------------------------------------------

/** "#2651ed" to linear light, which is what lighting maths needs. */
export function toLinear(hex: string): [number, number, number] {
  const raw = hex.replace("#", "");
  const full =
    raw.length === 3 ? [...raw].map((c) => c + c).join("") : raw.slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return [0.5, 0.5, 0.5];
  return [n >> 16, (n >> 8) & 255, n & 255].map((byte) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

// ---- Matrices (column-major, as WebGL wants them) --------------------------

export function perspective(fov: number, aspect: number, near = 0.1, far = 60) {
  const f = 1 / Math.tan(fov / 2);
  const d = 1 / (near - far);
  // prettier-ignore
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * d, -1,
    0, 0, 2 * near * far * d, 0,
  ]);
}

/** A rotation: turn about y, then tilt about x, then roll about z. */
export function rotation(turn: number, tilt: number, roll = 0) {
  const [sy, cy] = [Math.sin(turn), Math.cos(turn)];
  const [sx, cx] = [Math.sin(tilt), Math.cos(tilt)];
  const [sz, cz] = [Math.sin(roll), Math.cos(roll)];
  // Rx * Ry * Rz, written out by column.
  // prettier-ignore
  return new Float32Array([
    cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz,
    -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz,
    sy, -sx * cy, cx * cy,
  ]);
}

// ---- Shared GLSL -----------------------------------------------------------

export const HEADER = `#version 300 es
precision highp float;
`;

/** One triangle that covers the canvas. Draw it with 3 vertices, no buffers. */
export const COVER = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * A photographer's studio, written as maths: a soft gradient, a large
 * overhead box, two strip lights and a warm bounce. Metal, glass and foil are
 * mostly made of what they reflect, so this is where the realism comes from.
 * There is no image to download, and `rough` blurs it at no extra cost.
 */
export const STUDIO = `
float softbox(vec3 d, vec3 c, vec3 up, vec2 size, float corner, float soft) {
  float f = dot(d, c);
  if (f <= 0.02) return 0.0;
  vec3 x = normalize(cross(up, c)), y = cross(c, x);
  vec2 p = abs(vec2(dot(d, x), dot(d, y)) / f) - size + corner;
  float edge = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - corner;
  // Brighter toward one end, as a real diffuser is.
  return smoothstep(soft, -soft, edge) * (0.72 + 0.38 * clamp(dot(d, y) / f / size.y, -1.0, 1.0));
}
vec3 studio(vec3 d, float rough) {
  float s = 0.015 + rough * 0.75, dim = 1.0 / (1.0 + rough * 2.2);
  float up = d.y * 0.5 + 0.5;
  vec3 c = mix(vec3(0.10, 0.105, 0.125), vec3(0.62, 0.66, 0.74), smoothstep(0.18, 0.98, up));
  // The horizon: a dark card between floor and wall gives metal its contrast.
  c *= 1.0 - 0.72 * exp(-pow((d.y + 0.05) / (0.16 + rough * 0.3), 2.0));
  c += vec3(0.30, 0.27, 0.25) * smoothstep(-0.15, -0.95, d.y);
  c += vec3(6.2, 6.1, 5.9) * dim * softbox(d, normalize(vec3(-0.45, 0.82, 0.62)), vec3(0, 0, 1), vec2(0.62, 0.36), 0.08, s);
  c += vec3(3.6, 3.8, 4.3) * dim * softbox(d, normalize(vec3(0.95, 0.18, 0.42)), vec3(0, 1, 0), vec2(0.085, 0.80), 0.06, s);
  c += vec3(2.1, 2.2, 2.6) * dim * softbox(d, normalize(vec3(-0.98, 0.05, 0.12)), vec3(0, 1, 0), vec2(0.12, 0.8), 0.06, s);
  c += vec3(1.0, 0.88, 0.77) * dim * softbox(d, normalize(vec3(0.15, -0.55, 0.85)), vec3(0, 1, 0), vec2(0.7, 0.16), 0.08, s + 0.22);
  return c;
}
float schlick(float c, float f0) {
  float m = clamp(1.0 - c, 0.0, 1.0), m2 = m * m;
  return f0 + (1.0 - f0) * m2 * m2 * m;
}
// Filmic curve, then the display's gamma. A curve applied to each channel
// alone turns bright orange yellow and bright blue cyan, so most of it follows
// the strongest channel, which keeps the hue.
vec3 film(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 develop(vec3 x) {
  x = max(x, 0.0);
  float m = max(x.r, max(x.g, x.b)) + 1e-5;
  return pow(mix(film(x), x / m * film(vec3(m)), 0.5), vec3(1.0 / 2.2));
}
// Breaks up banding in slow gradients: half a step of noise, never visible.
float grain(vec2 p) {
  return (fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;
